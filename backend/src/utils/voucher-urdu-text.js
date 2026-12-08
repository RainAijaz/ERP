const { supportsVoucherRemarksUr } = require("./localized-name");
const { localizePurchaseNote } = require("./report-localization");
const { translateUrduWithFallback } = require("./translate");

const hasUrduText = (text) => /\p{Script=Arabic}/u.test(text);

const translateVoucherTextToUrdu = async (text, max = 1000) => {
  const source = String(text ?? "").trim().slice(0, max);
  if (!source) return null;
  if (hasUrduText(source)) return source;
  const localizedNote = localizePurchaseNote(source, "ur");
  if (localizedNote !== source) return localizedNote;

  try {
    const result = await translateUrduWithFallback({ text: source });
    const translated = String(result?.translated ?? "").trim().slice(0, max);
    return hasUrduText(translated) ? translated : null;
  } catch (err) {
    console.error("Error in VoucherUrduText:", err);
    return null;
  }
};

const prepareVoucherRemarksFields = async (db, remarks) =>
  (await supportsVoucherRemarksUr(db))
    ? { remarks_ur: await translateVoucherTextToUrdu(remarks) }
    : {};

const voucherRemarksUpdateFields = (db, remarks, { remarks_ur } = {}) =>
  remarks_ur === undefined ? {} : {
    remarks_ur: db.raw(
      `CASE WHEN remarks IS NOT DISTINCT FROM ?
         THEN COALESCE(NULLIF(NULLIF(BTRIM(remarks_ur), ''), BTRIM(remarks)), ?)
         ELSE ? END`,
      [remarks ?? null, remarks_ur, remarks_ur],
    ),
  };

module.exports = { prepareVoucherRemarksFields, translateVoucherTextToUrdu, voucherRemarksUpdateFields };
