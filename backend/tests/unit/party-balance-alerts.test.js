const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");
const createKnex = require("knex");

const root = path.resolve(__dirname, "../..");
const role = { adminRoleSqlPredicate: async () => "rt.is_admin = true" };
const load = (relative, replacements = {}) => {
  const filename = path.join(root, relative);
  const localRequire = createRequire(filename);
  const context = { module: { exports: {} }, console, URLSearchParams,
    setInterval, clearInterval, setTimeout, clearTimeout,
    require: (name) => Object.prototype.hasOwnProperty.call(replacements, name)
      ? replacements[name] : localRequire(name) };
  vm.runInNewContext(fs.readFileSync(filename, "utf8"), context, { filename });
  return context.module.exports;
};
const service = load("src/services/administration/party-balance-alert-service.js", {
  "../../utils/admin-role": role,
});
const NOW = new Date("2026-12-23T08:00:00Z");

test("balance direction excludes zero, normal balances and dual-role parties", () => {
  for (const [type, value, expected] of [
    ["SUPPLIER", 1, "receivable"], ["SUPPLIER", -1, null],
    ["CUSTOMER", -1, "payable"], ["CUSTOMER", 1, null],
    ["CUSTOMER", 0, null], ["SUPPLIER", 0, null],
    ["BOTH", 10, null], ["BOTH", -10, null],
  ]) assert.equal(service.reversalType(type, value), expected);
  assert.throws(() => service.reversalType("SUPPLIER", "invalid"), /Invalid/);
  assert.match(service.ledgerLink("SUPPLIER", 1, "2026-12-23"), /supplier-ledger.*party_id=1/);
});

const enabled = process.env.PARTY_BALANCE_TEST_DB === "1";
let db;
before(async () => {
  if (!enabled) return;
  // Only the disposable CI service is accepted; never fall back to an ERP DB.
  const url = new URL(process.env.PARTY_BALANCE_TEST_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/party_balance_test");
  db = createKnex({ client: "pg", connection: url.href, pool: { min: 0, max: 8 } });
  await db.raw("DROP SCHEMA IF EXISTS erp CASCADE; CREATE SCHEMA erp");
  await db.raw(
    "CREATE TABLE erp.role_templates(id bigint PRIMARY KEY,is_admin boolean NOT NULL);" +
    "CREATE TABLE erp.users(id bigint PRIMARY KEY,primary_role_id bigint,status text);" +
    "CREATE TABLE erp.parties(id bigint PRIMARY KEY,party_type text,name text,name_ur text);" +
    "CREATE TABLE erp.voucher_header(id bigint PRIMARY KEY,status text);" +
    "CREATE TABLE erp.gl_batch(id bigint PRIMARY KEY,source_voucher_id bigint);" +
    "CREATE TABLE erp.gl_entry(id bigserial PRIMARY KEY,batch_id bigint,party_id bigint,branch_id bigint,entry_date date,dr numeric(18,2) DEFAULT 0,cr numeric(18,2) DEFAULT 0);" +
    "CREATE TABLE erp.notification(id bigserial PRIMARY KEY,user_id bigint,type text,approval_request_id bigint,branch_id bigint,title text,body text,link text,is_read boolean DEFAULT false,read_at timestamptz,created_at timestamptz DEFAULT now());"
  );
  await require("../../src/database/migrations/20261223_000135_party_balance_alerts").up(db);
});
after(async () => { if (db) await db.destroy(); });
beforeEach(async () => {
  if (!enabled) return;
  await db.raw("TRUNCATE erp.notification, erp.party_balance_alert, erp.party_balance_alert_pending, erp.gl_entry, erp.gl_batch, erp.voucher_header, erp.parties, erp.users, erp.role_templates RESTART IDENTITY CASCADE");
  await db("erp.role_templates").insert([{ id: 1, is_admin: true }, { id: 2, is_admin: false }]);
  await db("erp.users").insert([
    { id: 1, primary_role_id: 1, status: "Active" },
    { id: 2, primary_role_id: 2, status: "Active" },
    { id: 3, primary_role_id: 1, status: "Inactive" },
    { id: 4, primary_role_id: 1, status: "Active" },
  ]);
  await db("erp.parties").insert([
    { id: 1, party_type: "SUPPLIER", name: "Supplier A" },
    { id: 2, party_type: "CUSTOMER", name: "Customer B" },
    { id: 3, party_type: "BOTH", name: "Dual party" },
  ]);
  await db("erp.voucher_header").insert([{ id: 1, status: "APPROVED" }, { id: 2, status: "DRAFT" }]);
  await db("erp.gl_batch").insert([{ id: 1, source_voucher_id: 1 }, { id: 2, source_voucher_id: 2 }]);
  await db("erp.party_balance_alert_pending").delete();
});
const entry = (party_id, dr, cr, extra = {}) => db("erp.gl_entry").insert({
  party_id, dr, cr, batch_id: 1, branch_id: 1, entry_date: "2026-12-23", ...extra,
});
const drain = (now = NOW) => service.drainBalanceAlerts({ knex: db, now });
const snapshot = () => service.loadPartyBalanceAlerts({ knex: db, isAdmin: true, now: NOW });
const dbtest = (name, fn) => test(name, { skip: !enabled }, fn);

dbtest("supplier/customer reversals notify every active admin and appear on dashboard", async () => {
  await entry(1, 100, 0);
  await entry(2, 0, 200);
  await drain();
  const data = await snapshot();
  assert.equal(data.suppliers, 1);
  assert.equal(data.customers, 1);
  assert.equal(data.total, 2);
  assert.equal(data.supplierAmount, "100.00");
  assert.equal(data.customerAmount, "200.00");
  const notifications = await db("erp.notification").orderBy("user_id");
  assert.equal(notifications.length, 4);
  assert.deepEqual([...new Set(notifications.map((row) => Number(row.user_id)))], [1, 4]);
  assert.equal(data.items[0].partyId, "2");
});

dbtest("stable reversal sends once; zero resolves it and a new crossing sends again", async () => {
  await entry(1, 100, 0);
  await drain();
  await entry(1, 20, 0);
  await Promise.all([drain(), drain()]);
  assert.equal((await db("erp.notification")).length, 2);
  await entry(1, 0, 120);
  await drain();
  assert.equal((await snapshot()).total, 0);
  assert.ok((await db("erp.notification")).every((row) => row.is_read));
  await entry(1, 1, 0);
  await drain();
  assert.equal((await db("erp.notification")).length, 4);
  assert.equal((await db("erp.party_balance_alert").first()).episode, 2);
});

dbtest("transient in-transaction reversal and rollback produce no alerts", async () => {
  await db.transaction(async (trx) => {
    await trx("erp.gl_entry").insert({ party_id: 1, batch_id: 1, entry_date: "2026-12-23", dr: 100 });
    await trx("erp.gl_entry").insert({ party_id: 1, batch_id: 1, entry_date: "2026-12-23", cr: 100 });
  });
  await drain();
  assert.equal((await snapshot()).total, 0);
  await assert.rejects(db.transaction(async (trx) => {
    await trx("erp.gl_entry").insert({ party_id: 1, batch_id: 1, entry_date: "2026-12-23", dr: 200 });
    throw new Error("rollback");
  }), /rollback/);
  await drain();
  assert.equal((await db("erp.notification")).length, 0);
});

dbtest("draft, rejected and future entries do not warn before they become posted/current", async () => {
  await entry(1, 100, 0, { batch_id: 2 });
  await entry(2, 0, 100, { entry_date: "2026-12-24" });
  await entry(3, 100, 0);
  await drain();
  assert.equal((await snapshot()).total, 0);
  await db("erp.voucher_header").where("id", 2).update({ status: "APPROVED" });
  await drain();
  assert.equal((await snapshot()).suppliers, 1);
  await db("erp.voucher_header").where("id", 2).update({ status: "REJECTED" });
  await drain();
  assert.equal((await snapshot()).total, 0);
  await service.enqueueBalanceReview(db);
  await drain(new Date("2026-12-24T08:00:00Z"));
  assert.equal((await snapshot()).customers, 1);
});

dbtest("update/delete and party-type changes re-evaluate the current balance", async () => {
  await entry(1, 100, 0);
  await drain();
  await db("erp.parties").where("id", 1).update({ party_type: "CUSTOMER" });
  await drain();
  assert.equal((await snapshot()).total, 0);
  await db("erp.gl_entry").where("party_id", 1).update({ dr: 0, cr: 100 });
  await drain();
  assert.equal((await snapshot()).customers, 1);
  await db("erp.gl_entry").where("party_id", 1).delete();
  await drain();
  assert.equal((await snapshot()).total, 0);
});

dbtest("balances consolidate branches instead of warning about offsetting branch positions", async () => {
  await entry(1, 100, 0, { branch_id: 1 });
  await entry(1, 0, 200, { branch_id: 2 });
  await drain();
  assert.equal((await snapshot()).total, 0);
});

dbtest("notification failure preserves the committed voucher and durable retry queue", async () => {
  await entry(1, 100, 0);
  await db.raw("ALTER TABLE erp.notification ADD CONSTRAINT test_notification_failure CHECK (type <> 'PARTY_BALANCE_REVERSAL')");
  try {
    await assert.rejects(drain());
    assert.equal((await db("erp.gl_entry")).length, 1);
    assert.ok((await db("erp.party_balance_alert_pending")).length > 0);
    assert.equal((await db("erp.party_balance_alert")).length, 0);
  } finally {
    await db.raw("ALTER TABLE erp.notification DROP CONSTRAINT test_notification_failure");
  }
  await drain();
  assert.equal((await snapshot()).total, 1);
});

dbtest("non-admin access is denied and a demoted admin cannot read reversal history", async () => {
  await assert.rejects(service.loadPartyBalanceAlerts({ knex: db, isAdmin: false }), /Forbidden/);
  await entry(1, 100, 0);
  await drain();
  const bell = load("src/utils/in-app-notifications.js", {
    "./admin-role": role, "./approval-notifications": {},
    "./approval-events": {}, "../services/administration/party-balance-alert-service": service,
  });
  assert.equal((await bell.listNotifications(db, 1)).items.length, 1);
  await db("erp.users").where("id", 1).update({ primary_role_id: 2 });
  assert.equal((await bell.listNotifications(db, 1)).items.length, 0);
  assert.equal(await bell.getUnreadCount(db, 1), 0);
});

dbtest("PostgreSQL notifications reach the admin live stream after commit", async () => {
  const events = [];
  const { EventEmitter } = require("node:events");
  const streams = require("../../src/utils/approval-events");
  const request = new EventEmitter();
  request.user = { id: (await db("erp.users").where("id", 1).first()).id };
  const chunks = [];
  const response = { writableEnded: false, status() {}, setHeader() {},
    write(chunk) { chunks.push(chunk); } };
  streams.registerApprovalStream(request, response);
  const worker = load("src/services/administration/party-balance-alert-worker.js", {
    "../../utils/admin-role": role,
    "../../utils/approval-events": { notifyUser: (event) => { events.push(event); streams.notifyUser(event); } },
    "../../utils/in-app-notifications": { getUnreadCount: async () => 1 },
    "./party-balance-alert-service": service,
  });
  const stop = worker.startPartyBalanceAlertWorker({ knex: db });
  const waitFor = async (condition) => {
    const until = Date.now() + 8000;
    while (!condition()) {
      if (Date.now() > until) throw new Error("Live event timed out");
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  try {
    await waitFor(() => events.some((event) => event.event === "party_balance_changed"));
    events.length = 0;
    await db.transaction(async (trx) => {
      await trx("erp.gl_entry").insert({ party_id: 1, batch_id: 1, entry_date: "2000-01-01", dr: 100 });
      await new Promise((resolve) => setTimeout(resolve, 80));
      assert.equal(events.filter((event) => event.event === "notification").length, 0);
    });
    await waitFor(() => events.filter((event) => event.event === "notification").length === 2);
    assert.deepEqual(events.filter((event) => event.event === "notification").map((event) => Number(event.userId)).sort(), [1, 4]);
    assert.ok(chunks.some((chunk) => chunk === "event: notification\n"));
  } finally {
    await stop();
    request.emit("close");
  }
});


test("balance-alert route rejects guests/restricted users before reading company balances", async () => {
  const handlers = new Map();
  const router = { use() {}, post() {}, get(route, ...callbacks) { handlers.set(route, callbacks.at(-1)); } };
  let reads = 0;
  const filename = path.join(root, "src/routes/ui-routes.js");
  const context = { module: { exports: {} }, console, require: (name) => {
    if (name === "express") return { Router: () => router };
    if (name === "../middleware/access/role-permissions") return { requirePermission: () => () => {} };
    if (name === "../services/administration/party-balance-alert-service") {
      return { loadPartyBalanceAlerts: async () => { reads++; return { total: 0, items: [] }; } };
    }
    return {};
  } };
  vm.runInNewContext(fs.readFileSync(filename, "utf8"), context, { filename });
  const handler = handlers.get("/dashboard/balance-alerts");
  const response = () => ({ code: 200, status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; }, set() {} });
  for (const [user, status] of [[null, 401], [{ id: 2, isAdmin: false }, 403]]) {
    const res = response();
    await handler({ user }, res, (error) => { throw error; });
    assert.equal(res.code, status);
    assert.equal(reads, 0);
  }
  const res = response();
  await handler({ user: { id: 1, isAdmin: true } }, res, (error) => { throw error; });
  assert.equal(reads, 1);
  assert.equal(res.body.status, "ok");
});
