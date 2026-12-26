"use strict";

// The movement ledger is authoritative. The balance table is a derived cache and
// can drift after old postings, reversals or repairs; never treat it as extra stock.
const positiveId = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new TypeError("Invalid WIP identity");
  return id;
};

const wipLedgerBalanceQuery = (trx) => trx("erp.wip_dept_ledger as wl")
  .select("wl.branch_id", "wl.stock_state", "wl.sku_id", "wl.dept_id")
  .sum({
    qty_pairs: trx.raw("CASE WHEN wl.direction = 1 THEN wl.qty_pairs ELSE -wl.qty_pairs END"),
    cost_value: trx.raw("CASE WHEN wl.direction = 1 THEN wl.cost_value ELSE -wl.cost_value END"),
  })
  .max({ last_activity_date: "wl.txn_date" })
  .count({ ledger_entries: "*" })
  .groupBy("wl.branch_id", "wl.stock_state", "wl.sku_id", "wl.dept_id");

const loadLedgerWipBalancesTx = async ({
  trx, branchId, skuIds = null, deptId = null, stockState = "ON_HAND",
}) => {
  const branch = positiveId(branchId);
  if (!["ON_HAND", "IN_TRANSIT"].includes(stockState)) throw new TypeError("Invalid WIP stock state");
  let query = wipLedgerBalanceQuery(trx)
    .where({ "wl.branch_id": branch, "wl.stock_state": stockState });
  if (skuIds !== null) {
    if (!Array.isArray(skuIds)) throw new TypeError("Invalid WIP SKU filter");
    if (!skuIds.length) return [];
    query = query.whereIn("wl.sku_id", [...new Set(skuIds.map(positiveId))]);
  }
  if (deptId !== null) query = query.where("wl.dept_id", positiveId(deptId));
  const rows = await query;
  return rows.map((row) => {
    const pairs = Number(row.qty_pairs);
    const cost = Number(row.cost_value);
    if (!Number.isSafeInteger(pairs) || !Number.isFinite(cost)) {
      throw new RangeError("Invalid WIP ledger total");
    }
    // Keep negative totals visible: replacing them with zero hides missing movements.
    return { ...row, qty_pairs: pairs, cost_value: Number(cost.toFixed(2)) };
  });
};

// Serializes competing reads/withdrawals of the same pool inside a posting
// transaction, including an empty pool that has no balance row to SELECT FOR UPDATE.
const lockWipPoolTx = async ({ trx, branchId, skuId, deptId, stockState = "ON_HAND" }) => {
  if (!trx.isTransaction) return;
  const key = ["erp.wip", positiveId(branchId), stockState, positiveId(skuId), positiveId(deptId)].join(":");
  await trx.raw("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", [key]);
};

module.exports = { wipLedgerBalanceQuery, loadLedgerWipBalancesTx, lockWipPoolTx };
