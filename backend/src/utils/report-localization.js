const { resolveTranslation } = require("../middleware/core/locale");
const { resolveLocale } = require("./localized-name");

const unitKeys = new Map([
  ...["kg", "kgs", "kilogram", "kilograms"].map((code) => [code, "report_unit_kilogram"]),
  ...["g", "gm", "gms", "gram", "grams"].map((code) => [code, "report_unit_gram"]),
  ...["pair", "pairs", "pr"].map((code) => [code, "pairs"]),
  ...["dozen", "dozens", "dzn"].map((code) => [code, "dozens"]),
  ...["pc", "pcs", "piece", "pieces"].map((code) => [code, "report_unit_piece"]),
  ...["m", "mtr", "meter", "metre"].map((code) => [code, "report_unit_meter"]),
  ...["l", "ltr", "liter", "litre"].map((code) => [code, "report_unit_liter"]),
]);

const voucherKeys = new Map([
  ["PI", "voucher_kind_purchase_invoice"],
  ["PR", "voucher_kind_purchase_return"],
  ["CASH_VOUCHER", "cash_voucher"],
  ["BANK_VOUCHER", "bank_voucher"],
  ["JOURNAL_VOUCHER", "journal_voucher"],
  ["SALES_VOUCHER", "voucher_kind_sale"],
  ["SALES_ORDER", "voucher_kind_sales_order"],
  ["PAYROLL_GUARANTEE", "guarantee_adjustment"],
]);

const localizeReportUnit = (code, name, locale) => {
  if (resolveLocale(locale) !== "ur") return code || name || "";
  const label = String(name || "").trim();
  if (/[\u0600-\u06ff]/.test(label)) return label;
  const key = unitKeys.get(String(code || "").trim().toLowerCase()) || unitKeys.get(label.toLowerCase());
  return key ? resolveTranslation("ur", key) : label || code || "";
};

const localizeReportVoucher = (code, locale) => {
  const key = voucherKeys.get(String(code || "").trim().toUpperCase());
  return key && resolveLocale(locale) === "ur" ? resolveTranslation("ur", key) : code || "";
};

const localizePurchaseNote = (note, locale) =>
  resolveLocale(locale) === "ur" && /^rate\s+not\s+confirmed[.!]?$/i.test(String(note || "").trim())
    ? resolveTranslation("ur", "report_rate_not_confirmed")
    : note || "";

const localizeBillReference = (reference, locale) =>
  resolveLocale(locale) === "ur" && /^(?:#\s*bill|bill\s*#)$/i.test(String(reference || "").trim())
    ? resolveTranslation("ur", "report_bill_reference")
    : reference || "";

module.exports = {
  localizeBillReference,
  localizePurchaseNote,
  localizeReportUnit,
  localizeReportVoucher,
};
