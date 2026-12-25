const { test, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const createKnex = require("knex");
const { markWhatsAppFailuresHandled: handle } = require("../../src/services/administration/whatsapp-notification-service");
const migration = require("../../src/database/migrations/20261225_000136_seed_whatsapp_notification_entity_type");

const enabled = process.env.WHATSAPP_HANDLED_TEST_DB === "1";
const dbtest = (name, fn) => test(name, { skip: !enabled }, fn);
let db;
const req = {
  user: { id: 7, isAdmin: false },
  ip: "127.0.0.1",
  applyBranchScope: (query, column) => query.where(column, 1),
};

before(async () => {
  if (!enabled) return;
  // Explicit disposable local database only; never use the application's DB.
  const url = new URL(process.env.WHATSAPP_HANDLED_TEST_URL);
  assert.ok(["localhost", "127.0.0.1"].includes(url.hostname));
  assert.equal(url.pathname, "/whatsapp_handled_test");
  db = createKnex({ client: "pg", connection: url.href, pool: { min: 0, max: 4 } });
  await db.raw("CREATE SCHEMA erp");
  await db.raw(`
    CREATE TABLE erp.branches(id bigint PRIMARY KEY);
    CREATE TABLE erp.users(id bigint PRIMARY KEY);
    CREATE TABLE erp.permission_scope_registry(scope_type text, scope_key text, description text, module_group text, UNIQUE(scope_type, scope_key));
  `);
  // Use the real audit definitions, including all FK constraints. A fixture
  // without the entity registry FK would incorrectly pass the broken action.
  const ddl = fs.readFileSync(path.join(__dirname, "../../src/database/ddl/010_administration.sql"), "utf8");
  for (const table of ["entity_type_registry", "audit_action_registry", "activity_log"]) {
    const start = ddl.indexOf(`CREATE TABLE IF NOT EXISTS erp.${table} (`);
    assert.ok(start >= 0, `Missing real DDL for ${table}`);
    await db.raw(ddl.slice(start, ddl.indexOf("\n);", start) + 4));
  }
  await db.raw("CREATE TABLE erp.approval_request(entity_type text REFERENCES erp.entity_type_registry(code))");
  await require("../../src/database/migrations/20260715_000093_add_whatsapp_payment_notifications").up(db);
  await require("../../src/database/migrations/20260716_000096_add_whatsapp_notification_retry").up(db);
  await db("erp.branches").insert([{ id: 1 }, { id: 2 }]);
  await db("erp.users").insert({ id: 7 });
  await db("erp.audit_action_registry").insert({ code: "UPDATE", name: "Update" });
});

beforeEach(async () => {
  if (!enabled) return;
  await db.raw("TRUNCATE erp.activity_log, erp.approval_request, erp.whatsapp_notification_log RESTART IDENTITY");
  await migration.up(db);
  await db("erp.whatsapp_notification_log").insert([
    { id: 1, branch_id: 1, status: "FAILED" },
    { id: 2, branch_id: 2, status: "FAILED" },
    { id: 3, branch_id: 1, status: "SENT" },
    { id: 4, branch_id: 1, status: "QUEUED" },
    { id: 5, branch_id: 1, status: "FAILED", resolved_at: "2026-12-01T00:00:00Z" },
    { id: 6, branch_id: 1, status: "FAILED" },
  ].map(row => ({ recipient_kind: "SUPPLIER", failure_reason: "send_error", message_body: "original message", ...row })));
});
after(async () => { if (db) await db.destroy(); });

dbtest("missing audit entity reproduces 23503 and migration repairs the same action", async () => {
  await migration.down(db);
  await assert.rejects(handle({ knex: db, req }), err =>
    err.code === "23503" && err.constraint === "activity_log_entity_type_fkey");
  assert.equal((await db("erp.whatsapp_notification_log").where({ id: 1 }).first()).resolved_at, null);
  assert.equal((await db("erp.activity_log")).length, 0);
  await migration.up(db);
  assert.equal(await handle({ knex: db, req }), 2);
  const log = await db("erp.activity_log").first();
  assert.equal(log.entity_type, "WHATSAPP_NOTIFICATION");
  assert.equal(log.entity_id, "ALL");
  assert.equal(log.context_json.affectedCount, 2);
});

dbtest("bulk handling preserves messages and only changes unresolved failures in scope", async () => {
  const original = await db("erp.whatsapp_notification_log").orderBy("id");
  assert.equal(await handle({ knex: db, req }), 2);
  const rows = await db("erp.whatsapp_notification_log").orderBy("id");
  for (let i = 0; i < rows.length; i++) {
    const { resolved_at: actual, ...rest } = rows[i];
    const { resolved_at: previous, ...before } = original[i];
    assert.deepEqual(rest, before);
    if ([1, 6].includes(Number(rows[i].id))) assert.ok(actual);
    else assert.deepEqual(actual, previous);
  }
  assert.equal(await handle({ knex: db, req }), 0);
  assert.equal((await db("erp.activity_log")).length, 1);
});

dbtest("admin can handle all branches with valid audit foreign keys", async () => {
  assert.equal(await handle({ knex: db, req: { user: { id: 7, isAdmin: true } } }), 3);
  const log = await db("erp.activity_log").first();
  assert.equal(log.branch_id, null);
  assert.deepEqual(log.context_json.branchIds.sort(), [1, 2]);
});

dbtest("individual handling uses the registered entity and obeys branch and status scope", async () => {
  for (const id of ["2", "3", "4", "5"]) assert.equal(await handle({ knex: db, req, id }), 0);
  assert.equal(await handle({ knex: db, req, id: "1" }), 1);
  const log = await db("erp.activity_log").first();
  assert.equal(log.entity_id, "1");
  assert.equal(log.context_json.affectedCount, 1);
});

dbtest("invalid IDs and unavailable identity or branch scope cannot mutate rows", async () => {
  for (const id of ["", "0", "-1", "1 OR 1=1", "9007199254740992"]) {
    await assert.rejects(handle({ knex: db, req, id }));
  }
  await assert.rejects(handle({ knex: db, req: {} }));
  await assert.rejects(handle({ knex: db, req: { user: { id: 7, isAdmin: false } } }));
  assert.equal((await db("erp.activity_log")).length, 0);
});

dbtest("other audit failures still roll back the complete handling transaction", async () => {
  await assert.rejects(handle({ knex: db, req: { ...req, user: { id: 999, isAdmin: false } } }),
    err => err.code === "23503" && err.constraint === "activity_log_user_id_fkey");
  assert.equal((await db("erp.whatsapp_notification_log").where({ id: 1 }).first()).resolved_at, null);
  assert.equal((await db("erp.activity_log")).length, 0);
});

dbtest("simultaneous bulk clicks only acknowledge and audit each failure once", async () => {
  const counts = await Promise.all([handle({ knex: db, req }), handle({ knex: db, req })]);
  assert.equal(counts.reduce((sum, count) => sum + count, 0), 2);
  assert.equal((await db("erp.activity_log")).length, 1);
});

dbtest("migration reruns and rollback preserve existing audit and approval references", async () => {
  await migration.up(db);
  assert.equal((await db("erp.entity_type_registry").where({ code: "WHATSAPP_NOTIFICATION" })).length, 1);
  await handle({ knex: db, req });
  await migration.down(db);
  assert.ok(await db("erp.entity_type_registry").where({ code: "WHATSAPP_NOTIFICATION" }).first());
  await db("erp.activity_log").delete();
  await db("erp.approval_request").insert({ entity_type: "WHATSAPP_NOTIFICATION" });
  await migration.down(db);
  assert.ok(await db("erp.entity_type_registry").where({ code: "WHATSAPP_NOTIFICATION" }).first());
  await db("erp.approval_request").delete();
  await migration.down(db);
  assert.equal(await db("erp.entity_type_registry").where({ code: "WHATSAPP_NOTIFICATION" }).first(), undefined);
});

dbtest("fresh-install seed registers the same code and permits handling", async () => {
  await migration.down(db);
  const seeds = fs.readFileSync(path.join(__dirname, "../../src/database/ddl/092_seeds.sql"), "utf8");
  const start = seeds.indexOf("INSERT INTO erp.entity_type_registry");
  await db.raw(seeds.slice(start, seeds.indexOf(";", start) + 1));
  assert.equal(await handle({ knex: db, req }), 2);
});
