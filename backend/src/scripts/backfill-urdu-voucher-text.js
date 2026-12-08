require("dotenv").config();

const knex = require("../db/knex");
const { supportsVoucherRemarksUr } = require("../utils/localized-name");
const { translateVoucherTextToUrdu } = require("../utils/voucher-urdu-text");

const TAG = "[urdu-voucher-text-backfill]";
const DEFAULT_LIMIT = 500;
const missingUrdu = (source, target) =>
  `NULLIF(BTRIM(${source}), '') IS NOT NULL
   AND (NULLIF(BTRIM(${target}), '') IS NULL OR BTRIM(${target}) = BTRIM(${source}))`;

const normalizeText = (value, max = 1000) =>
  String(value || "")
    .trim()
    .slice(0, max);

const parseLimit = (value) => {
  const parsed = Number(value || 0);
  if (!Number.isInteger(parsed) || parsed <= 0) return DEFAULT_LIMIT;
  return Math.min(parsed, 5000);
};

const translationCache = new Map();

const toUrdu = async (text, max) => {
  const source = normalizeText(text, max);
  const key = `${max}:${source}`;
  if (!translationCache.has(key)) {
    translationCache.set(key, translateVoucherTextToUrdu(source, max));
  }
  return translationCache.get(key);
};

const lineSource = "meta->>'description'";
const lineTarget = "meta->>'description_ur'";
const missingLineUrdu = missingUrdu(lineSource, lineTarget);
const missingHeaderUrdu = missingUrdu("remarks", "remarks_ur");

const fetchLineRows = (limit, afterId) =>
  knex("erp.voucher_line")
    .select("id", knex.raw(`${lineSource} as description`))
    .where("id", ">", afterId)
    .whereRaw(missingLineUrdu)
    .orderBy("id", "asc")
    .limit(limit);

const fetchHeaderRows = async (limit, afterId) => {
  if (!(await supportsVoucherRemarksUr())) return [];

  return knex("erp.voucher_header")
    .select("id", "remarks")
    .where("id", ">", afterId)
    .whereRaw(missingHeaderUrdu)
    .whereRaw("remarks !~ ?", ["^\\[(AUTO|AUTO_BANK_SETTLEMENT)\\]"])
    .orderBy("id", "asc")
    .limit(limit);
};

const backfillLines = async ({ apply, limit, afterId }) => {
  const rows = await fetchLineRows(limit, afterId);
  let updated = 0;
  for (const row of apply ? rows : []) {
    const descriptionUr = await toUrdu(row.description, 500);
    if (!descriptionUr || descriptionUr === row.description.trim()) continue;
    updated += await knex("erp.voucher_line")
      .where({ id: row.id })
      .whereRaw(`${lineSource} = ?`, [row.description])
      .whereRaw(missingLineUrdu)
      .update({
        meta: knex.raw("jsonb_set(meta, '{description_ur}', to_jsonb(?::text))", [descriptionUr]),
      });
  }
  return { scanned: rows.length, updated, lastId: rows.at(-1)?.id || afterId };
};

const backfillHeaders = async ({ apply, limit, afterId }) => {
  const rows = await fetchHeaderRows(limit, afterId);
  let updated = 0;
  for (const row of apply ? rows : []) {
    const remarksUr = await toUrdu(row.remarks, 1000);
    if (!remarksUr || remarksUr === row.remarks.trim()) continue;
    updated += await knex("erp.voucher_header")
      .where({ id: row.id, remarks: row.remarks })
      .whereRaw(missingHeaderUrdu)
      .update({ remarks_ur: remarksUr });
  }
  return { scanned: rows.length, updated, lastId: rows.at(-1)?.id || afterId };
};

const run = async () => {
  const apply = process.env.APPLY === "1";
  const limit = parseLimit(process.env.LIMIT);
  const lineAfterId = process.env.AFTER_LINE_ID || "0";
  const headerAfterId = process.env.AFTER_HEADER_ID || "0";

  const [lineResult, headerResult] = await Promise.all([
    backfillLines({ apply, limit, afterId: lineAfterId }),
    backfillHeaders({ apply, limit, afterId: headerAfterId }),
  ]);

  console.log(
    `${TAG} mode=${apply ? "apply" : "dry-run"} limit=${limit} line_scanned=${lineResult.scanned} line_updated=${lineResult.updated} line_last_id=${lineResult.lastId} header_scanned=${headerResult.scanned} header_updated=${headerResult.updated} header_last_id=${headerResult.lastId}`,
  );
};

run()
  .catch((err) => {
    console.error(`${TAG} fatal`, err);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await knex.destroy();
    } catch (err) {
      console.error(`${TAG} failed to close db`, err);
    }
  });
