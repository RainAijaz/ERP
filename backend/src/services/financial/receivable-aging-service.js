// Customer receipts are on-account, not allocated to individual invoices.
// Reconcile to the approved party ledger, applying unallocated credits to the
// oldest debit first (including opening balances and non-invoice adjustments).
// Net entries within a voucher first so its own receipt only reduces that sale.
// All money arithmetic stays in PostgreSQL numeric, without rounding in JS.
const buildOutstandingCustomerInvoicesQuery = (knex, { asOf, branchIds = [] }) => {
  const movements = knex("erp.gl_entry as ge")
    .join("erp.parties as p", "p.id", "ge.party_id")
    .leftJoin("erp.gl_batch as gb", "gb.id", "ge.batch_id")
    .leftJoin("erp.voucher_header as vh", "vh.id", "gb.source_voucher_id")
    .whereRaw("UPPER(COALESCE(p.party_type::text, '')) IN ('CUSTOMER', 'BOTH')")
    .where("ge.entry_date", "<=", asOf)
    .where(function approvedOrManual() {
      this.whereNull("vh.id").orWhere("vh.status", "APPROVED");
    })
    .modify(qb => { if (branchIds.length) qb.whereIn("ge.branch_id", branchIds); })
    .groupBy("ge.party_id", "gb.source_voucher_id", "ge.entry_date")
    .select("ge.party_id", "gb.source_voucher_id as voucher_id", "ge.entry_date")
    .select(knex.raw("SUM(COALESCE(ge.dr,0) - COALESCE(ge.cr,0)) as amount"));

  const agedDebits = knex("customer_movements as m")
    .select("m.*")
    .select(knex.raw(`LEAST(GREATEST(m.amount, 0), GREATEST(
      SUM(m.amount) OVER (PARTITION BY m.party_id)
      - COALESCE(SUM(GREATEST(m.amount, 0)) OVER (
        PARTITION BY m.party_id
        ORDER BY m.entry_date DESC, m.voucher_id DESC NULLS LAST
        ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
      ), 0), 0)) as outstanding_amount`));

  return knex.with("customer_movements", movements)
    .with("aged_customer_debits", agedDebits)
    .from("aged_customer_debits as ad")
    .join("erp.sales_header as sh", function matchingCustomer() {
      this.on("sh.voucher_id", "ad.voucher_id")
        .andOn("sh.customer_party_id", "ad.party_id");
    })
    .join("erp.voucher_header as ivh", "ivh.id", "sh.voucher_id")
    .where("ivh.voucher_type_code", "SALES_VOUCHER")
    .where("sh.payment_type", "CREDIT")
    .where("ad.outstanding_amount", ">", 0)
    .select("ad.party_id", "ad.voucher_id", "ad.outstanding_amount", "sh.payment_due_date");
};

const buildOverdueCustomerInvoiceCountQuery = (knex, options) => {
  const overdue = buildOutstandingCustomerInvoicesQuery(knex, options)
    .whereNotNull("sh.payment_due_date")
    .where("sh.payment_due_date", "<", options.asOf);
  return knex.from(overdue.as("overdue_invoices"))
    .countDistinct("voucher_id as count").first().timeout(12000, { cancel: true });
};

module.exports = { buildOutstandingCustomerInvoicesQuery, buildOverdueCustomerInvoiceCountQuery };
