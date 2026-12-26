"use strict";

const { createHash } = require("node:crypto");
const { insertActivityLog } = require("../../utils/audit-log");
const { isAdminRoleRow } = require("../../utils/admin-role");
const { lockWipPoolTx } = require("./wip-availability-service");

const inspectWipPoolTx = async ({ trx, branchId, skuId, deptId, stockState = "ON_HAND" }) => {
  // Validate scope before reading any rows. Totals below come from the exact
  // ledger rows included in the fingerprint, not an earlier READ COMMITTED query.
  for (const id of [branchId, skuId, deptId]) {
    if (!Number.isSafeInteger(Number(id)) || Number(id) <= 0) throw new TypeError("Invalid WIP identity");
  }
  if (!["ON_HAND", "IN_TRANSIT"].includes(stockState)) throw new TypeError("Invalid WIP stock state");
  const identity = { branch_id: Number(branchId), sku_id: Number(skuId),
    dept_id: Number(deptId), stock_state: stockState };
  const ledger = await trx("erp.wip_dept_ledger").where(identity)
    .select("id", "direction", "qty_pairs", "cost_value", "txn_date", "source_voucher_id")
    .orderBy("id");
  const cached = await trx("erp.wip_dept_balance").where(identity)
    .select("qty_pairs", "cost_value", "last_activity_date").first();
  const expected = ledger.reduce((sum, row) => {
    const sign = Number(row.direction) === 1 ? 1 : -1;
    sum.qty_pairs += sign * Number(row.qty_pairs);
    sum.cost_cents += sign * Math.round(Number(row.cost_value) * 100);
    if (!sum.last_activity_date || row.txn_date > sum.last_activity_date) sum.last_activity_date = row.txn_date;
    return sum;
  }, { qty_pairs: 0, cost_cents: 0, last_activity_date: null });
  if (!Number.isSafeInteger(expected.qty_pairs) || !Number.isSafeInteger(expected.cost_cents)) {
    throw new RangeError("Invalid WIP ledger total");
  }
  expected.cost_value = expected.cost_cents / 100;
  delete expected.cost_cents;
  const snapshot = { identity, ledger, cached: cached || null };
  const fingerprint = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  return {
    identity, ledger, cached: cached || null, expected, fingerprint,
    difference_pairs: Number(cached?.qty_pairs || 0) - Number(expected.qty_pairs),
    difference_cost: Number((Number(cached?.cost_value || 0) - Number(expected.cost_value)).toFixed(2)),
    repairable: ledger.length > 0 && Number(expected.qty_pairs) >= 0 && Number(expected.cost_value) >= 0,
  };
};

// Maintenance command only, deliberately not an end-user CRUD endpoint. A
// restricted account cannot write or gain approval rights through this command.
// It repairs the derived cache only; no voucher or historical movement is rewritten.
const applyWipCacheReconciliationTx = async ({
  trx, branchId, skuId, deptId, stockState = "ON_HAND", actorId, expectedFingerprint,
}) => {
  if (!trx.isTransaction) throw new Error("WIP cache repair requires a transaction");
  const actor = await trx("erp.users as u")
    .join("erp.role_templates as r", "r.id", "u.primary_role_id")
    .select("u.id", "u.status", "r.name", "r.is_admin")
    .where("u.id", Number(actorId)).first();
  if (!actor || String(actor.status).trim().toLowerCase() !== "active" || !isAdminRoleRow(actor)) {
    throw new Error("An active administrator must run WIP cache maintenance");
  }
  if (!/^[a-f0-9]{64}$/.test(String(expectedFingerprint || ""))) {
    throw new Error("A reviewed WIP pool fingerprint is required");
  }
  await lockWipPoolTx({ trx, branchId, skuId, deptId, stockState });
  const preview = await inspectWipPoolTx({ trx, branchId, skuId, deptId, stockState });
  if (preview.fingerprint !== expectedFingerprint) {
    throw new Error("WIP records changed; generate and review a fresh preview");
  }
  if (!preview.repairable) {
    throw new Error("Missing or negative ledger totals require movement reconciliation, not a cache repair");
  }
  if (!preview.difference_pairs && !preview.difference_cost) return { ...preview, applied: false };
  const after = {
    qty_pairs: preview.expected.qty_pairs, cost_value: preview.expected.cost_value,
    last_activity_date: preview.expected.last_activity_date,
  };
  await trx("erp.wip_dept_balance").insert({ ...preview.identity, ...after })
    .onConflict(["branch_id", "stock_state", "sku_id", "dept_id"]).merge(after);
  await insertActivityLog(trx, {
    userId: actor.id, branchId, entityType: "WIP_BALANCE_CACHE",
    entityId: [skuId, deptId, stockState].join(":"), action: "RECONCILE",
    context: { before: preview.cached, after, fingerprint: preview.fingerprint,
      ledger_entry_ids: preview.ledger.map((row) => row.id),
      reason: "Rebuild derived balance from posted WIP movements; vouchers unchanged" },
  });
  return { ...preview, applied: true };
};

module.exports = { inspectWipPoolTx, applyWipCacheReconciliationTx };
