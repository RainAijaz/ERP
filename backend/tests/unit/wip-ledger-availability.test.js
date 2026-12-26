"use strict";

const { test, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const knexFactory = require("knex");
const fs = require("node:fs");
const path = require("node:path");
const ejs = require("ejs");

const url = process.env.WIP_RECONCILIATION_TEST_URL;
if (!url || new URL(url).pathname !== "/wip_reconciliation_test") {
  throw new Error("Run only against the isolated wip_reconciliation_test database");
}
const db = knexFactory({ client: "pg", connection: url, pool: { min: 0, max: 6 } });
const { loadLedgerWipBalancesTx } = require("../../src/services/production/wip-availability-service");
const { getCurrentWipBalanceTx, moveWipPairsTx, rollbackWipLedgerBySourceVoucherTx } =
  require("../../src/services/production/wip-pool");
const { inspectWipPoolTx, applyWipCacheReconciliationTx } =
  require("../../src/services/production/wip-cache-reconciliation-service");

before(async () => {
  await db.raw("CREATE SCHEMA IF NOT EXISTS erp");
  await db.raw(`
    CREATE TABLE erp.wip_dept_ledger (
      id bigserial primary key, branch_id bigint not null, sku_id bigint not null,
      dept_id bigint not null, stock_state text not null default 'ON_HAND',
      direction int not null check(direction in (-1,1)), qty_pairs int not null,
      cost_value numeric(18,2) not null, txn_date date not null,
      source_voucher_id bigint not null
    );
    CREATE TABLE erp.wip_dept_balance (
      branch_id bigint not null, sku_id bigint not null, dept_id bigint not null,
      stock_state text not null default 'ON_HAND',
      qty_pairs int not null check(qty_pairs >= 0),
      cost_value numeric(18,2) not null check(cost_value >= 0),
      last_activity_date date,
      primary key(branch_id, stock_state, sku_id, dept_id)
    );
    CREATE TABLE erp.voucher_header(
      id bigint primary key, voucher_type_code text, branch_id bigint, voucher_date date, status text
    );
    CREATE TABLE erp.wip_count_header(voucher_id bigint primary key, dept_id bigint);
    CREATE TABLE erp.voucher_line(voucher_header_id bigint, line_no int, sku_id bigint, qty int, meta jsonb);
    CREATE TABLE erp.role_templates(id bigint primary key, name text, is_admin boolean);
    CREATE TABLE erp.users(id bigint primary key, status text, primary_role_id bigint);
    CREATE TABLE erp.activity_log(
      id bigserial primary key, branch_id bigint, user_id bigint,
      entity_type text, entity_id text, voucher_type_code text,
      action text, ip_address text, context_json jsonb
    );
  `);
});

beforeEach(async () => {
  await db.raw("TRUNCATE erp.wip_dept_ledger, erp.wip_dept_balance, erp.users, erp.role_templates, erp.activity_log, erp.voucher_header, erp.wip_count_header, erp.voucher_line RESTART IDENTITY");
  await db("erp.role_templates").insert([
    { id: 1, name: "Renamed administrator", is_admin: true },
    { id: 2, name: "Admin", is_admin: false },
  ]);
  await db("erp.users").insert([
    { id: 1, status: "Active", primary_role_id: 1 },
    { id: 2, status: "Active", primary_role_id: 2 },
    { id: 3, status: "Inactive", primary_role_id: 1 },
  ]);
});

after(async () => { await db.destroy(); });

const { applyDepartmentWipCountTx } = require("../../src/services/production/department-wip-count-service");

const identity = { branch_id: 2, sku_id: 1631, dept_id: 57, stock_state: "ON_HAND" };
const args = { branchId: 2, skuId: 1631, deptId: 57, stockState: "ON_HAND" };
const credit = (overrides = {}) => ({
  ...identity, direction: 1, qty_pairs: 3936, cost_value: 3936,
  txn_date: "2026-12-22", source_voucher_id: 100, ...overrides,
});
const seedP100 = async () => {
  // P100: 328 dozen printed, 278.5 dozen moved out => 49.5 dozen.
  // The derived cache incorrectly claims 93.5 dozen, a 44 dozen discrepancy.
  await db("erp.wip_dept_ledger").insert([
    credit(),
    credit({ direction: -1, qty_pairs: 3342, cost_value: 3342,
      txn_date: "2026-12-23", source_voucher_id: 101 }),
  ]);
  await db("erp.wip_dept_balance").insert({
    ...identity, qty_pairs: 1122, cost_value: 1122, last_activity_date: "2026-12-23",
  });
};

test("P100 availability uses 49.5 dozen in the ledger, not 93.5 in the cache", async () => {
  await seedP100();
  const pool = await getCurrentWipBalanceTx({ trx: db, ...args });
  assert.equal(pool.qty_pairs, 594);
  assert.equal(pool.cost_value, 594);
  const rows = await loadLedgerWipBalancesTx({ trx: db, branchId: 2 });
  assert.equal(rows[0].qty_pairs / 12, 49.5);
  assert.equal((await db("erp.wip_dept_balance").first()).qty_pairs, 1122);
});

test("branch, department and transit identities do not add unrelated stock", async () => {
  await seedP100();
  await db("erp.wip_dept_ledger").insert([
    credit({ branch_id: 1, qty_pairs: 600, cost_value: 600 }),
    credit({ dept_id: 58, qty_pairs: 552, cost_value: 552 }),
    credit({ stock_state: "IN_TRANSIT", qty_pairs: 276, cost_value: 276 }),
  ]);
  assert.equal((await getCurrentWipBalanceTx({ trx: db, ...args })).qty_pairs, 594);
  assert.equal((await getCurrentWipBalanceTx({ trx: db, ...args, stockState: "IN_TRANSIT" })).qty_pairs, 276);
  assert.equal((await getCurrentWipBalanceTx({ trx: db, ...args, deptId: 58 })).qty_pairs, 552);
});

test("a changed route does not turn Embroidery stock into Printing stock", async () => {
  await db("erp.wip_dept_ledger").insert(credit({ dept_id: 58, qty_pairs: 552, cost_value: 552 }));
  assert.equal(await getCurrentWipBalanceTx({ trx: db, ...args }), undefined);
  assert.equal((await getCurrentWipBalanceTx({ trx: db, ...args, deptId: 58 })).qty_pairs, 552);
});

test("dispatch, receipt and reversal conserve quantity and cost across branches", async () => {
  await seedP100();
  await db.transaction(async (trx) => {
    await moveWipPairsTx({ trx, fromBranchId: 2, toBranchId: 1, toStockState: "IN_TRANSIT",
      skuId: 1631, deptId: 57, qtyPairs: 276, voucherId: 1430, txnDate: "2026-12-24" });
    assert.equal((await getCurrentWipBalanceTx({ trx, ...args })).qty_pairs, 318);
    assert.equal((await getCurrentWipBalanceTx({ trx, ...args, branchId: 1, stockState: "IN_TRANSIT" })).qty_pairs, 276);
    await moveWipPairsTx({ trx, fromBranchId: 1, fromStockState: "IN_TRANSIT",
      toBranchId: 1, skuId: 1631, deptId: 57, qtyPairs: 276, voucherId: 1212, txnDate: "2026-12-25" });
    const atDestination = await getCurrentWipBalanceTx({ trx, ...args, branchId: 1 });
    assert.equal(atDestination.qty_pairs, 276);
    assert.equal(atDestination.cost_value, 276);
    assert.equal((await getCurrentWipBalanceTx({ trx, ...args, branchId: 1, stockState: "IN_TRANSIT" })).qty_pairs, 0);
    await rollbackWipLedgerBySourceVoucherTx({ trx, voucherId: 1212 });
    await rollbackWipLedgerBySourceVoucherTx({ trx, voucherId: 1430 });
    assert.equal((await getCurrentWipBalanceTx({ trx, ...args })).qty_pairs, 594);
    assert.equal((await getCurrentWipBalanceTx({ trx, ...args })).cost_value, 594);
  });
});

test("competing transfers cannot both spend the same ledger balance", async () => {
  await seedP100();
  const results = await Promise.allSettled([200,201].map((voucherId) => db.transaction((trx) =>
    moveWipPairsTx({ trx, fromBranchId: 2, toBranchId: 1, toStockState: "IN_TRANSIT",
      skuId: 1631, deptId: 57, qtyPairs: 400, voucherId, txnDate: "2026-12-24" }))));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.filter((r) => r.status === "rejected").length, 1);
  assert.equal((await getCurrentWipBalanceTx({ trx: db, ...args })).qty_pairs, 194);
});

test("administrator cache repair is fingerprinted, audited and preserves movements", async () => {
  await seedP100();
  const before = await inspectWipPoolTx({ trx: db, ...args });
  assert.equal(before.difference_pairs, 528);
  const result = await db.transaction((trx) => applyWipCacheReconciliationTx({
    trx, ...args, actorId: 1, expectedFingerprint: before.fingerprint,
  }));
  assert.equal(result.applied, true);
  assert.equal((await db("erp.wip_dept_balance").first()).qty_pairs, 594);
  assert.equal((await db("erp.wip_dept_balance").first()).cost_value, "594.00");
  assert.equal(Number((await db("erp.wip_dept_ledger").count("* as count").first()).count), 2);
  const audit = await db("erp.activity_log").first();
  assert.equal(audit.user_id, "1");
  assert.equal(audit.context_json.before.qty_pairs, 1122);
  assert.equal(audit.context_json.after.qty_pairs, 594);
  const again = await inspectWipPoolTx({ trx: db, ...args });
  const second = await db.transaction((trx) => applyWipCacheReconciliationTx({
    trx, ...args, actorId: 1, expectedFingerprint: again.fingerprint,
  }));
  assert.equal(second.applied, false);
  assert.equal(Number((await db("erp.activity_log").count("* as count").first()).count), 1);
});

test("restricted and inactive accounts cannot run maintenance even with a matching preview", async () => {
  await seedP100();
  const preview = await inspectWipPoolTx({ trx: db, ...args });
  for (const actorId of [2,3,999]) {
    await assert.rejects(db.transaction((trx) => applyWipCacheReconciliationTx({
      trx, ...args, actorId, expectedFingerprint: preview.fingerprint,
    })), /active administrator/);
  }
  assert.equal((await db("erp.wip_dept_balance").first()).qty_pairs, 1122);
  assert.equal(Number((await db("erp.activity_log").count("* as count").first()).count), 0);
});

test("stale previews roll back without a partial repair", async () => {
  await seedP100();
  const preview = await inspectWipPoolTx({ trx: db, ...args });
  await db("erp.wip_dept_ledger").insert(credit({ qty_pairs: 12, cost_value: 12 }));
  await assert.rejects(db.transaction((trx) => applyWipCacheReconciliationTx({
    trx, ...args, actorId: 1, expectedFingerprint: preview.fingerprint,
  })), /records changed/);
  assert.equal((await db("erp.wip_dept_balance").first()).qty_pairs, 1122);
  assert.equal(Number((await db("erp.activity_log").count("* as count").first()).count), 0);
});

test("missing or negative ledger totals are visible and cannot be repaired by deleting stock", async () => {
  await db("erp.wip_dept_balance").insert({ ...identity, qty_pairs: 12, cost_value: 12 });
  let preview = await inspectWipPoolTx({ trx: db, ...args });
  assert.equal(preview.repairable, false);
  await assert.rejects(db.transaction((trx) => applyWipCacheReconciliationTx({
    trx, ...args, actorId: 1, expectedFingerprint: preview.fingerprint,
  })), /movement reconciliation/);
  await db("erp.wip_dept_ledger").insert(credit({ direction: -1, qty_pairs: 12, cost_value: 12 }));
  const pool = await getCurrentWipBalanceTx({ trx: db, ...args });
  assert.equal(pool.qty_pairs, -12);
  preview = await inspectWipPoolTx({ trx: db, ...args });
  assert.equal(preview.repairable, false);
  assert.equal((await db("erp.wip_dept_balance").first()).qty_pairs, 12);
});

test("invalid and empty identity filters fail closed; SQL text cannot broaden the scope", async () => {
  await assert.rejects(loadLedgerWipBalancesTx({ trx: db, branchId: "2 OR 1=1" }), /Invalid WIP identity/);
  await assert.rejects(loadLedgerWipBalancesTx({ trx: db, branchId: 2, skuIds: ["1631;DROP TABLE erp.users"] }), /Invalid WIP identity/);
  await assert.rejects(loadLedgerWipBalancesTx({ trx: db, branchId: 2, stockState: "ANY" }), /Invalid WIP stock state/);
  assert.deepEqual(await loadLedgerWipBalancesTx({ trx: db, branchId: 2, skuIds: [] }), []);
});

test("database failures propagate instead of returning cached phantom stock", async () => {
  const broken = () => { throw new Error("Connection timed out"); };
  await assert.rejects(loadLedgerWipBalancesTx({ trx: broken, branchId: 2 }), /Connection timed out/);
});

test("the updated transfer view still compiles with the shared voucher UI", () => {
  const source = fs.readFileSync(path.join(__dirname, "../../src/views/vouchers/stn/index.ejs"), "utf8");
  assert.doesNotThrow(() => ejs.compile(source, { client: true }));
});

test("a physical count compares against ledger stock, not the overstated cache", async () => {
  await seedP100();
  const last = await db("erp.wip_dept_ledger").max({ id: "id" }).first();
  await db("erp.voucher_header").insert({
    id: 9000, voucher_type_code: "STOCK_COUNT_ADJ", branch_id: 2,
    voucher_date: "2026-12-26", status: "APPROVED",
  });
  await db("erp.wip_count_header").insert({ voucher_id: 9000, dept_id: 57 });
  await db("erp.voucher_line").insert({
    voucher_header_id: 9000, line_no: 1, sku_id: 1631, qty: 42,
    meta: { system_qty: 594, system_cost: 594, system_ledger_id: Number(last.id) },
  });
  await db.transaction((trx) => applyDepartmentWipCountTx({ trx, voucherId: 9000 }));
  assert.equal((await getCurrentWipBalanceTx({ trx: db, ...args })).qty_pairs, 42);
  const movement = await db("erp.wip_dept_ledger").where("source_voucher_id", 9000).first();
  assert.equal(movement.qty_pairs, 552);
  assert.equal(movement.direction, -1);
  assert.equal(movement.cost_value, "552.00");
  await db.transaction((trx) => applyDepartmentWipCountTx({ trx, voucherId: 9000 }));
  assert.equal(Number((await db("erp.wip_dept_ledger").where("source_voucher_id",9000).count("* as count").first()).count), 1);
});
