// Current department output still awaiting its next step. Use the same ON_HAND
// WIP ledger as the department balance report; transit and warehouse FG/SFG are
// separate stocks. FIFO ages only the inbound pairs that have not left yet.
const buildProductionWipSummaryQuery = (knex, { asOf, branchIds = [] }) => {
  const movements = knex("erp.wip_dept_ledger as wl")
    .join("erp.voucher_header as vh", "vh.id", "wl.source_voucher_id")
    .join("erp.skus as s", "s.id", "wl.sku_id")
    .join("erp.variants as v", "v.id", "s.variant_id")
    .join("erp.items as i", "i.id", "v.item_id")
    .where({ "wl.stock_state": "ON_HAND", "vh.status": "APPROVED" })
    .whereIn("i.item_type", ["FG", "SFG"])
    .where("wl.txn_date", "<=", asOf)
    .modify(qb => { if (branchIds.length) qb.whereIn("wl.branch_id", branchIds); })
    .select("wl.id", "wl.branch_id", "wl.sku_id", "wl.dept_id", "wl.txn_date", "wl.direction", "wl.qty_pairs");
  const remaining = knex("wip_movements as m").select("m.*")
    .select(knex.raw(`LEAST(CASE WHEN m.direction = 1 THEN m.qty_pairs ELSE 0 END,
      GREATEST(SUM(m.direction * m.qty_pairs) OVER (
        PARTITION BY m.branch_id, m.sku_id, m.dept_id
      ) - COALESCE(SUM(CASE WHEN m.direction = 1 THEN m.qty_pairs ELSE 0 END) OVER (
        PARTITION BY m.branch_id, m.sku_id, m.dept_id
        ORDER BY m.txn_date DESC, m.id DESC
        ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
      ), 0), 0)) as pending_pairs`));
  return knex.with("wip_movements", movements).with("remaining_wip", remaining)
    .from("remaining_wip as rw")
    .join("erp.departments as d", "d.id", "rw.dept_id")
    .where("rw.pending_pairs", ">", 0)
    .groupBy("d.id", "d.name", "d.name_ur")
    .select("d.id as department_id", "d.name", "d.name_ur")
    .sum("rw.pending_pairs as pending_pairs")
    .min("rw.txn_date as oldest_pending_date")
    .select(knex.raw("(?::date - MIN(rw.txn_date))::integer as waiting_days", [asOf]))
    .orderBy("pending_pairs", "desc").orderBy("d.id", "asc")
    .timeout(12000, { cancel: true });
};

module.exports = { buildProductionWipSummaryQuery };
