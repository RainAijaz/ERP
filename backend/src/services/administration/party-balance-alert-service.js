"use strict";

// Signed posted ledger balance: debit = receivable, credit = payable.
// Consolidated across branches, independent of dashboard date/branch filters.
const { adminRoleSqlPredicate } = require("../../utils/admin-role");
const { resolveTranslation } = require("../../middleware/core/locale");
const { HttpError } = require("../../middleware/errors/http-error");
const { resolveDashboardPeriod } = require("./dashboard-period-service");

const TYPE = "PARTY_BALANCE_REVERSAL";
const ALERT = "erp.party_balance_alert";
const PENDING = "erp.party_balance_alert_pending";
const BATCH_SIZE = 100;

const reversalType = (partyType, balance) => {
  const type = String(partyType || "").trim().toUpperCase();
  const value = Number(balance);
  if (!Number.isFinite(value)) throw new TypeError("Invalid party balance");
  if (type === "SUPPLIER" && value > 0) return "receivable";
  if (type === "CUSTOMER" && value < 0) return "payable";
  // A BOTH party intentionally trades on both sides and has no abnormal side.
  return null;
};

const ledgerLink = (partyType, partyId, asOf) => {
  const route = partyType === "SUPPLIER" ? "purchases/supplier-ledger" : "sales/customer-ledger";
  const params = new URLSearchParams({
    party_id: String(partyId), load_report: "1", filter_branch_id: "0", to_date: asOf,
  });
  return "/reports/" + route + "?" + params;
};

const getActiveAdminIds = async (knex, predicate) => {
  const rows = await knex("erp.users as u")
    .join("erp.role_templates as rt", "rt.id", "u.primary_role_id")
    .whereRaw(predicate)
    .whereRaw("lower(trim(u.status)) = 'active'")
    .select("u.id");
  return rows.map((row) => row.id);
};

const currentBalance = async (knex, partyId, asOf) => {
  const row = await knex("erp.gl_entry as ge")
    .leftJoin("erp.gl_batch as gb", "gb.id", "ge.batch_id")
    .leftJoin("erp.voucher_header as vh", "vh.id", "gb.source_voucher_id")
    .where("ge.party_id", partyId)
    .where("ge.entry_date", "<=", asOf)
    .where((qb) => qb.whereNull("vh.id").orWhere("vh.status", "APPROVED"))
    .select(knex.raw("COALESCE(SUM(ge.dr - ge.cr), 0)::numeric(20,2) as balance"))
    .first().timeout(8000, { cancel: true });
  return row.balance;
};

// Only called inside the serialized worker transaction. Queue rows are retained
// if anything fails, so notification failures cannot roll back a saved voucher.
const reconcileParty = async ({ trx, partyId, asOf, getRecipients }) => {
  const party = await trx("erp.parties").where("id", partyId)
    .first("id", "party_type", "name", "name_ur");
  const previous = await trx(ALERT).where("party_id", partyId).first();
  const partyType = party ? String(party.party_type).toUpperCase() : previous?.party_type;
  const balance = party ? await currentBalance(trx, partyId, asOf) : "0.00";
  const direction = party ? reversalType(partyType, balance) : null;
  const active = Boolean(direction);
  if (!previous && !active) return false;
  const opened = active && (!previous?.active || previous.party_type !== partyType);
  const episode = Number(previous?.episode || 0) + (opened ? 1 : 0);
  const changed = opened || previous.active !== active ||
    Number(previous.balance) !== Number(balance) || previous.party_type !== partyType;
  const values = {
    party_type: partyType, balance, active, episode, updated_at: trx.fn.now(),
    opened_at: opened ? trx.fn.now() : previous?.opened_at || null,
    resolved_at: active ? null : (previous?.active ? trx.fn.now() : previous?.resolved_at || null),
  };
  const [alert] = previous
    ? await trx(ALERT).where("id", previous.id).update(values).returning(["id"])
    : await trx(ALERT).insert({ party_id: partyId, ...values }).returning(["id"]);

  if (previous?.active && (!active || opened)) {
    await trx("erp.notification").where({
      party_balance_alert_id: alert.id, balance_alert_episode: previous.episode, is_read: false,
    }).update({ is_read: true, read_at: trx.fn.now() });
  }
  if (!opened) return changed;

  const recipients = await getRecipients();
  const key = partyType === "SUPPLIER" ? "supplier_balance_receivable" : "customer_balance_payable";
  const title = resolveTranslation("en", key);
  const amount = String(balance).replace(/^-/, "");
  const context = {
    partyId: String(partyId), partyType, name: party.name, nameUr: party.name_ur,
    amount, direction, episode,
  };
  if (recipients.length) {
    const inserted = await trx("erp.notification").insert(recipients.map((userId) => ({
      user_id: userId, type: TYPE, party_balance_alert_id: alert.id,
      balance_alert_episode: episode, title,
      body: party.name + " · " + resolveTranslation("en", direction) + ": " + amount,
      context_json: context, link: ledgerLink(partyType, partyId, asOf),
    }))).onConflict(["party_balance_alert_id", "balance_alert_episode", "user_id"])
      .ignore().returning("id");
    for (const row of inserted) {
      await trx.raw("SELECT pg_notify(?, ?)", ["erp_party_balance_notification", String(row.id)]);
    }
  }
  return true;
};

const drainBalanceAlerts = async ({ knex, now = new Date() }) => {
  const asOf = resolveDashboardPeriod({ now }).today;
  const predicate = await adminRoleSqlPredicate({ table: "rt" });
  return knex.transaction(async (trx) => {
    await trx.raw("SET LOCAL statement_timeout = '8s'");
    await trx.raw("SET LOCAL lock_timeout = '2s'");
    // One short batch at a time across Node processes; never hold locks on GL.
    const lock = await trx.raw("SELECT pg_try_advisory_xact_lock(834761, 1) AS acquired");
    if (!lock.rows[0].acquired) return { processed: 0, more: false };
    const pending = await trx(PENDING).orderBy("transaction_id").orderBy("party_id")
      .forUpdate().skipLocked().limit(BATCH_SIZE);
    if (!pending.length) return { processed: 0, more: false };
    let recipients;
    const getRecipients = () => recipients ??= getActiveAdminIds(trx, predicate);
    let changed = false;
    const partyIds = [...new Set(pending.map((row) => String(row.party_id)))].sort();
    for (const partyId of partyIds) {
      changed = await reconcileParty({ trx, partyId, asOf, getRecipients }) || changed;
    }
    await trx(PENDING).whereIn(["transaction_id", "party_id"],
      pending.map((row) => [row.transaction_id, row.party_id])).delete();
    if (changed) await trx.raw("SELECT pg_notify(?, '')", ["erp_party_balance_changed"]);
    return { processed: pending.length, more: pending.length === BATCH_SIZE };
  });
};

// Recheck on startup and at business-date rollover, including future-dated
// postings that have just become current and parties whose type was changed.
const enqueueBalanceReview = (knex) => knex.raw(
  "INSERT INTO erp.party_balance_alert_pending (transaction_id, party_id) " +
  "SELECT txid_current(), p.id FROM erp.parties p " +
  "WHERE upper(p.party_type::text) IN ('SUPPLIER','CUSTOMER') " +
  "OR EXISTS (SELECT 1 FROM erp.party_balance_alert a WHERE a.party_id=p.id AND a.active) " +
  "ON CONFLICT DO NOTHING",
);

const loadPartyBalanceAlerts = async ({ knex, isAdmin, now = new Date() }) => {
  if (!isAdmin) throw new HttpError(403, "Forbidden");
  const [totals, rows] = await Promise.all([
    knex(ALERT).where("active", true).select("party_type")
      .count("* as count").sum("balance as balance").groupBy("party_type")
      .timeout(8000, { cancel: true }),
    knex(ALERT + " as a").join("erp.parties as p", "p.id", "a.party_id")
      .where("a.active", true).orderByRaw("abs(a.balance) DESC").orderBy("a.party_id")
      .limit(25).select("a.party_id", "a.party_type", "a.balance", "p.name", "p.name_ur")
      .timeout(8000, { cancel: true }),
  ]);
  const summary = { suppliers: 0, customers: 0, supplierAmount: "0", customerAmount: "0" };
  for (const row of totals) {
    const supplier = row.party_type === "SUPPLIER";
    summary[supplier ? "suppliers" : "customers"] = Number(row.count);
    summary[supplier ? "supplierAmount" : "customerAmount"] = String(row.balance).replace(/^-/, "");
  }
  const asOf = resolveDashboardPeriod({ now }).today;
  return {
    ...summary, total: summary.suppliers + summary.customers, asOf,
    items: rows.map((row) => ({
      partyId: String(row.party_id), partyType: row.party_type,
      name: row.name, nameUr: row.name_ur, amount: String(row.balance).replace(/^-/, ""),
      direction: row.party_type === "SUPPLIER" ? "receivable" : "payable",
      href: ledgerLink(row.party_type, row.party_id, asOf),
    })),
  };
};

module.exports = {
  TYPE, reversalType, ledgerLink, currentBalance, getActiveAdminIds,
  drainBalanceAlerts, enqueueBalanceReview, loadPartyBalanceAlerts,
};
