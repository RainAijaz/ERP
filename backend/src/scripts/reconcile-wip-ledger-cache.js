"use strict";

// Read-only by default. Explicitly scopes every inspection to one SKU.
// Example:
// node src/scripts/reconcile-wip-ledger-cache.js --sku-id=1631 --branch-id=2
// Cache-only repair (never changes a route, dispatch, receipt or production):
// node src/scripts/reconcile-wip-ledger-cache.js --sku-id=1631 --branch-id=2 \
//   --dept-id=57 --stock-state=ON_HAND --actor-id=1 --expect=HASH --apply-cache
require("dotenv").config();
const knex = require("../db/knex");
const { inspectWipPoolTx, applyWipCacheReconciliationTx } =
  require("../services/production/wip-cache-reconciliation-service");

const run = async (argv = process.argv.slice(2)) => {
  const value = (name) => argv.find((arg) => arg.startsWith("--" + name + "="))?.split("=").slice(1).join("=");
  const id = (name, required = false) => {
    const raw = value(name);
    if (!raw && !required) return null;
    const number = Number(raw);
    if (!Number.isSafeInteger(number) || number <= 0) throw new Error("Invalid --" + name);
    return number;
  };
  const skuId = id("sku-id", true);
  const branchId = id("branch-id");
  const deptId = id("dept-id");
  const apply = argv.includes("--apply-cache");
  const stockState = value("stock-state") || "ON_HAND";
  if (apply && (!branchId || !deptId)) throw new Error("Cache repair requires --branch-id and --dept-id");
  const result = await knex.transaction(async (trx) => {
    if (!apply) await trx.raw("SET TRANSACTION READ ONLY");
    if (apply) {
      return applyWipCacheReconciliationTx({
        trx, skuId, branchId, deptId, stockState,
        actorId: id("actor-id", true), expectedFingerprint: value("expect"),
      });
    }
    const sku = await trx("erp.skus as s").join("erp.variants as v", "v.id", "s.variant_id")
      .select("s.id", "s.sku_code", "v.item_id").where("s.id", skuId).first();
    if (!sku) throw new Error("SKU not found");
    const identities = new Map();
    for (const table of ["erp.wip_dept_ledger", "erp.wip_dept_balance"]) {
      let query = trx(table).distinct("branch_id", "dept_id", "stock_state").where("sku_id", skuId);
      if (branchId) query = query.where("branch_id", branchId);
      if (deptId) query = query.where("dept_id", deptId);
      for (const row of await query) identities.set([row.branch_id, row.dept_id, row.stock_state].join(":"), row);
    }
    const pools = [];
    for (const row of [...identities.values()].sort((a,b) =>
      Number(a.branch_id) - Number(b.branch_id) || Number(a.dept_id) - Number(b.dept_id) ||
      String(a.stock_state).localeCompare(String(b.stock_state)))) {
      pools.push(await inspectWipPoolTx({
        trx, skuId, branchId: row.branch_id, deptId: row.dept_id, stockState: row.stock_state,
      }));
    }
    let dispatchQuery = trx("erp.stock_transfer_out_header as sth")
      .join("erp.voucher_header as vh", "vh.id", "sth.voucher_id")
      .join("erp.voucher_line as vl", "vl.voucher_header_id", "vh.id")
      .leftJoin("erp.production_stages as ps", "ps.id", "sth.stage_id")
      .where({ "vl.sku_id": skuId, "sth.is_wip_transfer": true })
      .select("vh.id", "vh.voucher_no", "vh.branch_id", "vh.voucher_date", "vh.status",
        "sth.dest_branch_id", "sth.received_voucher_id", "sth.stage_id", "sth.next_stage_id",
        "ps.name as recorded_source_stage", "ps.dept_id as recorded_source_dept_id",
        "vl.qty", "vl.meta");
    if (branchId) dispatchQuery = dispatchQuery.where("vh.branch_id", branchId);
    const transfers = await dispatchQuery.orderBy("vh.id");
    const routeVersions = await trx("erp.bom_header as bh")
      .leftJoin("erp.bom_stage_routing as bsr", "bsr.bom_id", "bh.id")
      .leftJoin("erp.production_stages as ps", "ps.id", "bsr.stage_id")
      .where("bh.item_id", sku.item_id)
      .select("bh.id as bom_id", "bh.version_no", "bh.status", "bsr.sequence_no",
        "bsr.stage_id", "ps.name as stage_name", "ps.dept_id")
      .orderBy("bh.version_no").orderBy("bsr.sequence_no");
    return {
      mode: "READ_ONLY", sku, pools, transfers, route_versions: routeVersions,
      next_step: "Review dispatch, receipt and downstream production together. A latest-route comparison cannot safely rewrite historical WIP.",
    };
  });
  console.log(JSON.stringify(result, null, 2));
};

module.exports = { run };
if (require.main === module) run()
  .catch((err) => { console.error("Error in WipLedgerReconciliation:", err.message); process.exitCode = 1; })
  .finally(() => knex.destroy());
