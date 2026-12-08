const knex = require("../../db/knex");
const { HttpError } = require("../../middleware/errors/http-error");
const { queueAuditLog } = require("../../utils/audit-log");
const {
  logVoucherApprovalWriteTx,
} = require("../../utils/approval-activity-log");
const { toLocalDateOnly } = require("../../utils/date-only");
const { resolveLocale } = require("../../utils/localized-name");
const { prepareVoucherRemarksFields, voucherRemarksUpdateFields } = require("../../utils/voucher-urdu-text");
const { resolveTranslation } = require("../../middleware/core/locale");
const {
  resolveVoucherApprovalRequiredTx,
} = require("../../utils/voucher-approval-policy");
const {
  findPendingVoucherApprovalTx,
  resolvePendingVoucherApprovalsTx,
} = require("../../utils/voucher-approval-sync");
const { syncVoucherGlPostingTx } = require("../financial/gl-posting-service");
const {
  buildStockShortfallMessageTx,
} = require("../../utils/stock-rollback-diagnostics");

const {
  resolveNegativeStockRoutingTx,
} = require("../inventory/negative-stock-approval");

const PURCHASE_VOUCHER_TYPES = {
  goodsReceiptNote: "GRN",
  generalPurchase: "PI",
  purchaseReturn: "PR",
};
const PURCHASE_CATEGORIES = {
  rawMaterial: "RAW_MATERIAL",
  asset: "ASSET",
  consumable: "CONSUMABLE",
  mixed: "MIXED",
};
const PURCHASE_ASSET_ACCOUNT_GROUP_CODE = "fixed_assets";
const PURCHASE_ASSET_CONTROL_ACCOUNT_CODE = "gl_fixed_assets_control";

const PURCHASE_RETURN_REASONS = [
  "DAMAGED",
  "WRONG_ITEM",
  "QUALITY_ISSUE",
  "EXCESS_QTY",
  "RATE_DISPUTE",
  "LATE_DELIVERY",
  "OTHER",
];
const PURCHASE_PAYMENT_TYPES = ["CASH", "CREDIT"];
let approvalRequestHasVoucherTypeCodeColumn;
let stockBalanceRmTableSupport;
let stockLedgerTableSupport;
let stockBalanceRmColorColumnSupport;
let stockBalanceRmSizeColumnSupport;
let stockLedgerColorColumnSupport;
let stockLedgerSizeColumnSupport;
let assetColumnSupport;
let purchaseGrnHeaderCategoryColumnSupport;
let purchaseInvoiceHeaderCategoryColumnSupport;
let purchaseReturnHeaderCategoryColumnSupport;
let purchaseReturnHeaderPaymentTypeColumnSupport;
let purchaseReturnHeaderNotesColumnSupport;

// RM stock identity in this project is branch + state + item + (color,size when schema supports it).
const RM_BALANCE_CONFLICT_TARGET_SQL =
  "(branch_id, stock_state, item_id, COALESCE(color_id, 0), COALESCE(size_id, 0))";

const normalizeText = (value, max = 1000) => {
  const text = String(value || "").trim();
  if (!text) return null;
  return text.slice(0, max);
};

const toPositiveInt = (value) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
};

const toPositiveNumber = (value, decimals = 4) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Number(n.toFixed(decimals));
};

const parseVoucherNo = (value) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
};

const normalizePaymentType = (value) => {
  const text = String(value || "CREDIT")
    .trim()
    .toUpperCase();
  return PURCHASE_PAYMENT_TYPES.includes(text) ? text : "CREDIT";
};

const normalizePurchaseCategory = (value) => {
  const text = String(value || PURCHASE_CATEGORIES.rawMaterial)
    .trim()
    .toUpperCase();
  if (text === PURCHASE_CATEGORIES.asset) return PURCHASE_CATEGORIES.asset;
  if (text === PURCHASE_CATEGORIES.consumable) return PURCHASE_CATEGORIES.consumable;
  if (text === PURCHASE_CATEGORIES.mixed) return PURCHASE_CATEGORIES.mixed;
  return PURCHASE_CATEGORIES.rawMaterial;
};

const normalizeReturnReason = (value) => {
  const text = String(value || "")
    .trim()
    .toUpperCase();
  return PURCHASE_RETURN_REASONS.includes(text) ? text : null;
};

const normalizeColorId = (value) => {
  const id = Number(value || 0);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const normalizeSizeId = (value) => {
  const id = Number(value || 0);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const toDateOnly = toLocalDateOnly;

const isPgUndefinedRelationError = (err, tableName = "") => {
  if (!err) return false;
  const code = String(err.code || "").trim();
  const message = String(err.message || "");
  if (code !== "42P01") return false;
  if (!tableName) return true;
  return message.toLowerCase().includes(String(tableName).toLowerCase());
};

const safeFirstMissingRelation = async (queryPromise, tableName) => {
  try {
    return await queryPromise;
  } catch (err) {
    if (isPgUndefinedRelationError(err, tableName)) {
      console.error("Error in PurchaseVoucherService:", err);
      return null;
    }
    throw err;
  }
};

const canDo = (req, scopeType, scopeKey, action) => {
  const check = req?.res?.locals?.can;
  if (typeof check !== "function") return false;
  return check(scopeType, scopeKey, action);
};

const canApproveVoucherAction = (req, scopeKey) =>
  req?.user?.isAdmin === true || canDo(req, "VOUCHER", scopeKey, "approve");

const canForceStockRollback = (req) => req?.user?.isAdmin === true;

const requiresApprovalForAction = async (trx, voucherTypeCode, action) => {
  return resolveVoucherApprovalRequiredTx({
    trx,
    voucherTypeCode,
    action,
  });
};

const hasApprovalRequestVoucherTypeCodeColumnTx = async (trx) => {
  if (typeof approvalRequestHasVoucherTypeCodeColumn === "boolean") {
    return approvalRequestHasVoucherTypeCodeColumn;
  }
  try {
    approvalRequestHasVoucherTypeCodeColumn = await trx.schema
      .withSchema("erp")
      .hasColumn("approval_request", "voucher_type_code");
    return approvalRequestHasVoucherTypeCodeColumn;
  } catch (err) {
    console.error("Error in PurchaseVoucherSaveService:", err);
    approvalRequestHasVoucherTypeCodeColumn = false;
    return false;
  }
};

// Stock tables/columns can differ across deployed DB versions, so detect features at runtime.
const tableExistsTx = async (trx, tableName) => {
  try {
    const row = await trx.raw("SELECT to_regclass(?) AS reg", [tableName]);
    const value = row?.rows?.[0]?.reg || row?.[0]?.reg || null;
    return Boolean(value);
  } catch (err) {
    return false;
  }
};

const hasColumnTx = async (trx, schemaName, tableName, columnName) => {
  try {
    return trx.schema.withSchema(schemaName).hasColumn(tableName, columnName);
  } catch (err) {
    return false;
  }
};

const hasPurchaseHeaderCategoryColumnTx = async ({ trx, tableName }) => {
  if (tableName === "purchase_grn_header_ext") {
    if (typeof purchaseGrnHeaderCategoryColumnSupport === "boolean") {
      return purchaseGrnHeaderCategoryColumnSupport;
    }
    purchaseGrnHeaderCategoryColumnSupport = await hasColumnTx(
      trx,
      "erp",
      "purchase_grn_header_ext",
      "purchase_category",
    );
    return purchaseGrnHeaderCategoryColumnSupport;
  }
  if (tableName === "purchase_invoice_header_ext") {
    if (typeof purchaseInvoiceHeaderCategoryColumnSupport === "boolean") {
      return purchaseInvoiceHeaderCategoryColumnSupport;
    }
    purchaseInvoiceHeaderCategoryColumnSupport = await hasColumnTx(
      trx,
      "erp",
      "purchase_invoice_header_ext",
      "purchase_category",
    );
    return purchaseInvoiceHeaderCategoryColumnSupport;
  }
  if (tableName === "purchase_return_header_ext") {
    if (typeof purchaseReturnHeaderCategoryColumnSupport === "boolean") {
      return purchaseReturnHeaderCategoryColumnSupport;
    }
    purchaseReturnHeaderCategoryColumnSupport = await hasColumnTx(
      trx,
      "erp",
      "purchase_return_header_ext",
      "purchase_category",
    );
    return purchaseReturnHeaderCategoryColumnSupport;
  }
  return false;
};

const hasPurchaseReturnPaymentTypeColumnTx = async (trx) => {
  if (typeof purchaseReturnHeaderPaymentTypeColumnSupport === "boolean")
    return purchaseReturnHeaderPaymentTypeColumnSupport;
  purchaseReturnHeaderPaymentTypeColumnSupport = await hasColumnTx(
    trx, "erp", "purchase_return_header_ext", "payment_type",
  );
  return purchaseReturnHeaderPaymentTypeColumnSupport;
};

const hasPurchaseReturnNotesColumnTx = async (trx) => {
  if (typeof purchaseReturnHeaderNotesColumnSupport === "boolean")
    return purchaseReturnHeaderNotesColumnSupport;
  purchaseReturnHeaderNotesColumnSupport = await hasColumnTx(
    trx, "erp", "purchase_return_header_ext", "notes",
  );
  return purchaseReturnHeaderNotesColumnSupport;
};

const getAssetColumnSupportTx = async (trx) => {
  if (assetColumnSupport) return assetColumnSupport;
  const [hasName, hasNameUr] = await Promise.all([
    hasColumnTx(trx, "erp", "assets", "name"),
    hasColumnTx(trx, "erp", "assets", "name_ur"),
  ]);
  assetColumnSupport = { name: hasName, name_ur: hasNameUr };
  return assetColumnSupport;
};

const hasStockBalanceRmTableTx = async (trx) => {
  if (typeof stockBalanceRmTableSupport === "boolean")
    return stockBalanceRmTableSupport;
  stockBalanceRmTableSupport = await tableExistsTx(trx, "erp.stock_balance_rm");
  return stockBalanceRmTableSupport;
};

const hasStockLedgerTableTx = async (trx) => {
  if (typeof stockLedgerTableSupport === "boolean")
    return stockLedgerTableSupport;
  stockLedgerTableSupport = await tableExistsTx(trx, "erp.stock_ledger");
  return stockLedgerTableSupport;
};

const hasStockBalanceRmColorColumnTx = async (trx) => {
  if (typeof stockBalanceRmColorColumnSupport === "boolean")
    return stockBalanceRmColorColumnSupport;
  stockBalanceRmColorColumnSupport = await hasColumnTx(
    trx,
    "erp",
    "stock_balance_rm",
    "color_id",
  );
  return stockBalanceRmColorColumnSupport;
};

const hasStockBalanceRmSizeColumnTx = async (trx) => {
  if (typeof stockBalanceRmSizeColumnSupport === "boolean")
    return stockBalanceRmSizeColumnSupport;
  stockBalanceRmSizeColumnSupport = await hasColumnTx(
    trx,
    "erp",
    "stock_balance_rm",
    "size_id",
  );
  return stockBalanceRmSizeColumnSupport;
};

const hasStockBalanceRmVariantDimensionsTx = async (trx) => {
  const [hasColor, hasSize] = await Promise.all([
    hasStockBalanceRmColorColumnTx(trx),
    hasStockBalanceRmSizeColumnTx(trx),
  ]);
  return hasColor && hasSize;
};

const hasStockLedgerColorColumnTx = async (trx) => {
  if (typeof stockLedgerColorColumnSupport === "boolean")
    return stockLedgerColorColumnSupport;
  stockLedgerColorColumnSupport = await hasColumnTx(
    trx,
    "erp",
    "stock_ledger",
    "color_id",
  );
  return stockLedgerColorColumnSupport;
};

const hasStockLedgerSizeColumnTx = async (trx) => {
  if (typeof stockLedgerSizeColumnSupport === "boolean")
    return stockLedgerSizeColumnSupport;
  stockLedgerSizeColumnSupport = await hasColumnTx(
    trx,
    "erp",
    "stock_ledger",
    "size_id",
  );
  return stockLedgerSizeColumnSupport;
};

const hasStockLedgerVariantDimensionsTx = async (trx) => {
  const [hasColor, hasSize] = await Promise.all([
    hasStockLedgerColorColumnTx(trx),
    hasStockLedgerSizeColumnTx(trx),
  ]);
  return hasColor && hasSize;
};

// Purchase stock posting is allowed only when both ledger + RM balance infrastructure exist.
const ensurePurchaseStockInfraTx = async (trx) => {
  const [hasLedger, hasRmBalance] = await Promise.all([
    hasStockLedgerTableTx(trx),
    hasStockBalanceRmTableTx(trx),
  ]);
  if (!hasLedger) {
    throw new HttpError(
      400,
      "Stock ledger infrastructure is unavailable for purchase stock posting",
    );
  }
  if (!hasRmBalance) {
    throw new HttpError(
      400,
      "RM stock balance infrastructure is unavailable for purchase stock posting",
    );
  }
};

const normalizeRmDimensionId = (value) => toPositiveInt(value);
const roundQty3 = (value) => Number(Number(value || 0).toFixed(3));
const roundCost2 = (value) => Number(Number(value || 0).toFixed(2));
const roundUnitCost6 = (value) => Number(Number(value || 0).toFixed(6));

const resolveUnitCost = ({ qty = 0, value = 0, wac = 0 }) => {
  const normalizedQty = Number(qty || 0);
  const normalizedValue = Number(value || 0);
  const normalizedWac = Number(wac || 0);
  if (normalizedQty > 0 && normalizedValue > 0) {
    return roundUnitCost6(normalizedValue / normalizedQty);
  }
  if (normalizedWac > 0) return roundUnitCost6(normalizedWac);
  return 0;
};

// Normalize stock row identity so PI/PR always hit a single deterministic RM balance bucket.
const buildRmStockIdentity = ({
  branchId,
  stockState = "ON_HAND",
  itemId,
  colorId = null,
  sizeId = null,
}) => ({
  branchId: toPositiveInt(branchId),
  stockState:
    String(stockState || "ON_HAND")
      .trim()
      .toUpperCase() || "ON_HAND",
  itemId: toPositiveInt(itemId),
  colorId: normalizeRmDimensionId(colorId),
  sizeId: normalizeRmDimensionId(sizeId),
});

// Reusable WHERE builder keeps every stock read/write scoped to the same identity rules.
const applyRmStockIdentityWhere = ({
  query,
  identity,
  alias = "",
  supportsVariantDimensions = true,
}) => {
  const prefix = alias ? `${alias}.` : "";
  const chained = query
    .where(`${prefix}branch_id`, Number(identity.branchId))
    .where(
      `${prefix}stock_state`,
      String(identity.stockState || "ON_HAND")
        .trim()
        .toUpperCase() || "ON_HAND",
    )
    .where(`${prefix}item_id`, Number(identity.itemId));
  if (!supportsVariantDimensions) return chained;
  return chained
    .whereRaw(`COALESCE(${prefix}color_id, 0) = ?`, [
      Number(identity.colorId || 0),
    ])
    .whereRaw(`COALESCE(${prefix}size_id, 0) = ?`, [
      Number(identity.sizeId || 0),
    ]);
};

// Upsert seed row prevents missing-balance races before we update qty/value.
const ensureRmBalanceSeedTx = async ({
  trx,
  identity,
  supportsVariantDimensions = true,
}) => {
  if (!identity?.branchId || !identity?.itemId) return;
  const payload = {
    branch_id: Number(identity.branchId),
    stock_state:
      String(identity.stockState || "ON_HAND")
        .trim()
        .toUpperCase() || "ON_HAND",
    item_id: Number(identity.itemId),
    qty: 0,
    value: 0,
    wac: 0,
    last_txn_at: trx.fn.now(),
  };
  if (supportsVariantDimensions) {
    payload.color_id = identity.colorId || null;
    payload.size_id = identity.sizeId || null;
  }
  const seedQuery = trx("erp.stock_balance_rm").insert(payload);
  if (supportsVariantDimensions) {
    seedQuery.onConflict(trx.raw(RM_BALANCE_CONFLICT_TARGET_SQL)).ignore();
  } else {
    seedQuery.onConflict(["branch_id", "stock_state", "item_id"]).ignore();
  }
  await seedQuery;
};

// Every stock movement is journaled in stock_ledger; color/size is included only when supported.
const insertRmStockLedgerTx = async ({
  trx,
  branchId,
  itemId,
  colorId = null,
  sizeId = null,
  voucherId,
  voucherLineId = null,
  txnDate,
  direction,
  qty,
  unitCost,
  value,
}) => {
  const payload = {
    branch_id: Number(branchId),
    category: "RM",
    stock_state: "ON_HAND",
    item_id: toPositiveInt(itemId),
    sku_id: null,
    voucher_header_id: Number(voucherId),
    voucher_line_id: toPositiveInt(voucherLineId),
    txn_date: txnDate,
    direction: Number(direction),
    qty: roundQty3(qty),
    qty_pairs: 0,
    unit_cost: roundUnitCost6(unitCost),
    value: roundCost2(value),
  };

  if (await hasStockLedgerVariantDimensionsTx(trx)) {
    payload.color_id = normalizeRmDimensionId(colorId);
    payload.size_id = normalizeRmDimensionId(sizeId);
  }

  await trx("erp.stock_ledger").insert(payload);
};

// ---------------------------------------------------------------------------
// SFG SKU stock posting.
// SFG items purchased from a supplier are variant/SKU-tracked (like production
// output), NOT item-level like RM. Their stock must live in stock_balance_sku
// and stock_ledger with category 'SFG', sku_id set, and integer qty_pairs — so
// production and every SFG report (which read category='SFG') see them.
// These mirror the proven helpers in inventory-voucher-service.js.
// ---------------------------------------------------------------------------

const wacFromQtyValue = (qty, value) => {
  const q = Number(qty || 0);
  if (!Number.isFinite(q) || Math.abs(q) <= 0.0005) return 0;
  const ratio = Math.abs(Number(value || 0)) / Math.abs(q);
  return Number.isFinite(ratio) ? roundUnitCost6(ratio) : 0;
};

const computeNonNegativeWac = (qty, value) => {
  const numericQty = Number(qty || 0);
  const numericValue = Number(value || 0);
  if (!Number.isFinite(numericQty) || Math.abs(numericQty) <= 0.0005) return 0;
  if (!Number.isFinite(numericValue)) return 0;
  const ratio = Math.abs(numericValue) / Math.abs(numericQty);
  return Number.isFinite(ratio) ? roundUnitCost6(ratio) : 0;
};

// item_type for the given item ids, so posting can branch RM vs SFG.
const loadItemTypeMapTx = async ({ trx, itemIds = [] }) => {
  const normalized = [
    ...new Set((itemIds || []).map((id) => toPositiveInt(id)).filter(Boolean)),
  ];
  if (!normalized.length) return new Map();
  const rows = await trx("erp.items")
    .select("id", "item_type")
    .whereIn("id", normalized);
  return new Map(
    rows.map((row) => [
      Number(row.id),
      String(row.item_type || "").trim().toUpperCase(),
    ]),
  );
};

// Resolve the SFG SKU behind an (item, color, size) purchase line. Validation
// already guarantees exactly one active variant+SKU exists for the combo.
const resolveSfgSkuIdTx = async ({ trx, itemId, colorId = null, sizeId = null }) => {
  const normalizedItemId = toPositiveInt(itemId);
  if (!normalizedItemId) return null;
  const normalizedColorId = toPositiveInt(colorId);
  const normalizedSizeId = toPositiveInt(sizeId);
  const row = await trx("erp.variants as v")
    .join("erp.skus as k", "k.variant_id", "v.id")
    .where("v.item_id", normalizedItemId)
    .where("v.is_active", true)
    .where("k.is_active", true)
    .modify((q) => {
      if (normalizedColorId) q.where("v.color_id", normalizedColorId);
      else q.whereNull("v.color_id");
      if (normalizedSizeId) q.where("v.size_id", normalizedSizeId);
      else q.whereNull("v.size_id");
    })
    .select("k.id as sku_id")
    .orderBy("k.id", "asc")
    .first();
  return row ? Number(row.sku_id) : null;
};

// SFG IN (PI): add whole pairs to stock_balance_sku at WAC and journal a
// category='SFG' ledger row keyed by sku_id.
const applySfgSkuStockInTx = async ({
  trx,
  branchId,
  skuId,
  qtyPairsIn,
  valueIn = 0,
  voucherId,
  voucherLineId = null,
  voucherDate,
}) => {
  const normalizedBranchId = toPositiveInt(branchId);
  const normalizedSkuId = toPositiveInt(skuId);
  const normalizedQtyPairsIn = Math.round(Number(qtyPairsIn || 0));
  const normalizedValueIn = roundCost2(Number(valueIn || 0));
  if (!normalizedBranchId || !normalizedSkuId || normalizedQtyPairsIn <= 0) {
    return;
  }

  await trx("erp.stock_balance_sku")
    .insert({
      branch_id: normalizedBranchId,
      stock_state: "ON_HAND",
      category: "SFG",
      is_packed: false,
      sku_id: normalizedSkuId,
      qty_pairs: 0,
      value: 0,
      wac: 0,
      last_txn_at: trx.fn.now(),
    })
    .onConflict(["branch_id", "stock_state", "category", "is_packed", "sku_id"])
    .ignore();

  const row = await trx("erp.stock_balance_sku")
    .select("qty_pairs", "value")
    .where({
      branch_id: normalizedBranchId,
      stock_state: "ON_HAND",
      category: "SFG",
      is_packed: false,
      sku_id: normalizedSkuId,
    })
    .first()
    .forUpdate();

  const nextQtyPairs = Number(row?.qty_pairs || 0) + normalizedQtyPairsIn;
  const nextValue = roundCost2(Number(row?.value || 0) + normalizedValueIn);
  const nextWac = wacFromQtyValue(nextQtyPairs, nextValue);

  await trx("erp.stock_balance_sku")
    .where({
      branch_id: normalizedBranchId,
      stock_state: "ON_HAND",
      category: "SFG",
      is_packed: false,
      sku_id: normalizedSkuId,
    })
    .update({
      qty_pairs: nextQtyPairs,
      value: nextValue,
      wac: nextWac,
      last_txn_at: trx.fn.now(),
    });

  const unitCost =
    normalizedQtyPairsIn > 0
      ? roundUnitCost6(normalizedValueIn / normalizedQtyPairsIn)
      : 0;
  await trx("erp.stock_ledger").insert({
    branch_id: normalizedBranchId,
    category: "SFG",
    stock_state: "ON_HAND",
    item_id: null,
    sku_id: normalizedSkuId,
    voucher_header_id: Number(voucherId),
    voucher_line_id: toPositiveInt(voucherLineId),
    txn_date: voucherDate,
    direction: 1,
    qty: 0,
    qty_pairs: normalizedQtyPairsIn,
    unit_cost: unitCost,
    value: normalizedValueIn,
  });
};

// SFG OUT (PR): consume whole pairs at current WAC with negative-stock guard,
// and journal a category='SFG' ledger row.
const applySfgSkuStockOutTx = async ({
  trx,
  branchId,
  skuId,
  qtyPairsOut,
  voucherId,
  voucherLineId = null,
  voucherDate,
}) => {
  const normalizedBranchId = toPositiveInt(branchId);
  const normalizedSkuId = toPositiveInt(skuId);
  const normalizedQtyPairsOut = Math.round(Number(qtyPairsOut || 0));
  if (!normalizedBranchId || !normalizedSkuId || normalizedQtyPairsOut <= 0) {
    return;
  }

  const balanceRow = await trx("erp.stock_balance_sku")
    .select("qty_pairs", "value", "wac")
    .where({
      branch_id: normalizedBranchId,
      stock_state: "ON_HAND",
      category: "SFG",
      is_packed: false,
      sku_id: normalizedSkuId,
    })
    .first()
    .forUpdate();

  const availableQtyPairs = Number(balanceRow?.qty_pairs || 0);
  const availableValue = Number(balanceRow?.value || 0);
  // Shortfalls are measured during validation and routed by the voucher's Neg. Stock
  // control; by the time the posting runs the outcome is already sanctioned.
  const unitCost = resolveUnitCost({
    qty: availableQtyPairs,
    value: availableValue,
    wac: balanceRow?.wac,
  });
  const consumedValue = roundCost2(normalizedQtyPairsOut * unitCost);
  const nextQtyPairs = availableQtyPairs - normalizedQtyPairsOut;
  const nextValueRaw = roundCost2(availableValue - consumedValue);
  const nextValue = nextQtyPairs === 0 ? 0 : Math.max(nextValueRaw, 0);
  const nextWac = wacFromQtyValue(nextQtyPairs, nextValue);

  await trx("erp.stock_balance_sku")
    .where({
      branch_id: normalizedBranchId,
      stock_state: "ON_HAND",
      category: "SFG",
      is_packed: false,
      sku_id: normalizedSkuId,
    })
    .update({
      qty_pairs: nextQtyPairs,
      value: nextValue,
      wac: nextWac,
      last_txn_at: trx.fn.now(),
    });

  await trx("erp.stock_ledger").insert({
    branch_id: normalizedBranchId,
    category: "SFG",
    stock_state: "ON_HAND",
    item_id: null,
    sku_id: normalizedSkuId,
    voucher_header_id: Number(voucherId),
    voucher_line_id: toPositiveInt(voucherLineId),
    txn_date: voucherDate,
    direction: -1,
    qty: 0,
    qty_pairs: normalizedQtyPairsOut,
    unit_cost: unitCost,
    value: -consumedValue,
  });
};

// Rollback add-back for a reversed SFG OUT ledger row.
const addBackSfgSkuStockFromLedgerTx = async ({ trx, row }) => {
  const branchId = toPositiveInt(row?.branch_id);
  const skuId = toPositiveInt(row?.sku_id);
  const qtyPairs = Math.round(Number(row?.qty_pairs || 0));
  const value = roundCost2(Math.abs(Number(row?.value || 0)));
  if (!branchId || !skuId || qtyPairs <= 0) return;

  await trx("erp.stock_balance_sku")
    .insert({
      branch_id: branchId,
      stock_state: "ON_HAND",
      category: "SFG",
      is_packed: false,
      sku_id: skuId,
      qty_pairs: 0,
      value: 0,
      wac: 0,
      last_txn_at: trx.fn.now(),
    })
    .onConflict(["branch_id", "stock_state", "category", "is_packed", "sku_id"])
    .ignore();

  const target = await trx("erp.stock_balance_sku")
    .select("qty_pairs", "value")
    .where({
      branch_id: branchId,
      stock_state: "ON_HAND",
      category: "SFG",
      is_packed: false,
      sku_id: skuId,
    })
    .first()
    .forUpdate();

  const nextQtyPairs = Number(target?.qty_pairs || 0) + qtyPairs;
  const nextValue = roundCost2(Number(target?.value || 0) + value);
  const nextWac = wacFromQtyValue(nextQtyPairs, nextValue);

  await trx("erp.stock_balance_sku")
    .where({
      branch_id: branchId,
      stock_state: "ON_HAND",
      category: "SFG",
      is_packed: false,
      sku_id: skuId,
    })
    .update({
      qty_pairs: nextQtyPairs,
      value: nextValue,
      wac: nextWac,
      last_txn_at: trx.fn.now(),
    });
};

// Rollback removal for a reversed SFG IN ledger row.
const removeSfgSkuStockFromLedgerTx = async ({ trx, row, allowNegative = false }) => {
  const branchId = toPositiveInt(row?.branch_id);
  const skuId = toPositiveInt(row?.sku_id);
  const qtyPairs = Math.round(Number(row?.qty_pairs || 0));
  const value = roundCost2(Math.abs(Number(row?.value || 0)));
  if (!branchId || !skuId || qtyPairs <= 0) return;

  const target = await trx("erp.stock_balance_sku")
    .select("qty_pairs", "value")
    .where({
      branch_id: branchId,
      stock_state: "ON_HAND",
      category: "SFG",
      is_packed: false,
      sku_id: skuId,
    })
    .first()
    .forUpdate();
  if (!target) return;

  // SFG SKU balances may legitimately be negative (controlled negative
  // inventory), so reverse exactly — do NOT clamp — to restore the prior value.
  const nextQtyPairs = allowNegative
    ? Number(target.qty_pairs || 0) - qtyPairs
    : Math.max(Number(target.qty_pairs || 0) - qtyPairs, 0);
  const nextValueRaw = roundCost2(Number(target.value || 0) - value);
  const nextValue = nextQtyPairs === 0 ? 0 : nextValueRaw;
  const nextWac = wacFromQtyValue(nextQtyPairs, nextValue);

  await trx("erp.stock_balance_sku")
    .where({
      branch_id: branchId,
      stock_state: "ON_HAND",
      category: "SFG",
      is_packed: false,
      sku_id: skuId,
    })
    .update({
      qty_pairs: nextQtyPairs,
      value: nextValue,
      wac: nextWac,
      last_txn_at: trx.fn.now(),
    });
};

const rebuildPurchaseStockBalancesFromLedgerTx = async ({
  trx,
  rmIdentities = [],
  skuIdentities = [],
}) => {
  const supportsRmVariants = await hasStockBalanceRmVariantDimensionsTx(trx);
  const supportsLedgerVariants = await hasStockLedgerVariantDimensionsTx(trx);

  for (const identity of rmIdentities) {
    if (!identity?.branchId || !identity?.itemId) continue;
    await ensureRmBalanceSeedTx({
      trx,
      identity,
      supportsVariantDimensions: supportsRmVariants,
    });

    const query = trx("erp.stock_ledger as sl")
      .select(
        trx.raw(
          "COALESCE(SUM(CASE WHEN sl.direction = 1 THEN COALESCE(sl.qty, 0) ELSE -COALESCE(sl.qty, 0) END), 0) as qty",
        ),
        trx.raw("COALESCE(SUM(COALESCE(sl.value, 0)), 0) as value"),
      )
      .where({
        branch_id: Number(identity.branchId),
        stock_state: String(identity.stockState || "ON_HAND")
          .trim()
          .toUpperCase() || "ON_HAND",
        category: "RM",
        item_id: Number(identity.itemId),
      });

    if (supportsLedgerVariants && (identity.colorId || identity.sizeId)) {
      query.whereRaw("COALESCE(sl.color_id, 0) = ?", [
        Number(identity.colorId || 0),
      ]);
      query.whereRaw("COALESCE(sl.size_id, 0) = ?", [
        Number(identity.sizeId || 0),
      ]);
    } else if (supportsLedgerVariants) {
      query.whereNull("sl.color_id").whereNull("sl.size_id");
    }

    const row = await query.first();
    const nextQty = roundQty3(Number(row?.qty || 0));
    const nextValue = roundCost2(Number(row?.value || 0));
    const nextWac = computeNonNegativeWac(nextQty, nextValue);

    await trx("erp.stock_balance_rm")
      .where({
        branch_id: Number(identity.branchId),
        stock_state: String(identity.stockState || "ON_HAND")
          .trim()
          .toUpperCase() || "ON_HAND",
        item_id: Number(identity.itemId),
      })
      .modify((builder) => {
        if (supportsRmVariants) {
          builder.whereRaw("COALESCE(color_id, 0) = ?", [
            Number(identity.colorId || 0),
          ]);
          builder.whereRaw("COALESCE(size_id, 0) = ?", [
            Number(identity.sizeId || 0),
          ]);
        }
      })
      .update({
        qty: nextQty,
        value: nextValue,
        wac: nextWac,
        last_txn_at: trx.fn.now(),
      });
  }

  for (const identity of skuIdentities) {
    if (!identity?.branchId || !identity?.skuId) continue;
    const category = String(identity.category || "SFG")
      .trim()
      .toUpperCase();

    await trx("erp.stock_balance_sku")
      .insert({
        branch_id: Number(identity.branchId),
        stock_state: String(identity.stockState || "ON_HAND")
          .trim()
          .toUpperCase() || "ON_HAND",
        category,
        is_packed: false,
        sku_id: Number(identity.skuId),
        qty_pairs: 0,
        value: 0,
        wac: 0,
        last_txn_at: trx.fn.now(),
      })
      .onConflict(["branch_id", "stock_state", "category", "is_packed", "sku_id"])
      .ignore();

    const row = await trx("erp.stock_ledger as sl")
      .select(
        trx.raw(
          "COALESCE(SUM(CASE WHEN sl.direction = 1 THEN COALESCE(sl.qty_pairs, 0) ELSE -COALESCE(sl.qty_pairs, 0) END), 0) as qty_pairs",
        ),
        trx.raw("COALESCE(SUM(COALESCE(sl.value, 0)), 0) as value"),
      )
      .where({
        branch_id: Number(identity.branchId),
        stock_state: String(identity.stockState || "ON_HAND")
          .trim()
          .toUpperCase() || "ON_HAND",
        category,
        sku_id: Number(identity.skuId),
      })
      .first();

    const nextQtyPairs = Math.round(Number(row?.qty_pairs || 0));
    const nextValue = roundCost2(Number(row?.value || 0));
    const nextWac = computeNonNegativeWac(nextQtyPairs, nextValue);

    await trx("erp.stock_balance_sku")
      .where({
        branch_id: Number(identity.branchId),
        stock_state: String(identity.stockState || "ON_HAND")
          .trim()
          .toUpperCase() || "ON_HAND",
        category,
        is_packed: false,
        sku_id: Number(identity.skuId),
      })
      .update({
        qty_pairs: nextQtyPairs,
        value: nextValue,
        wac: nextWac,
        last_txn_at: trx.fn.now(),
      });
  }
};

const loadPurchaseVoucherStockLinesTx = async ({ trx, voucherId }) =>
  trx("erp.voucher_line as vl")
    .select("vl.id", "vl.item_id", "vl.qty", "vl.rate", "vl.amount", "vl.meta")
    .where({ "vl.voucher_header_id": voucherId, "vl.line_kind": "ITEM" })
    .orderBy("vl.line_no", "asc");

const buildRmRateIdentityKey = ({ itemId, colorId = null, sizeId = null }) => {
  const normalizedItemId = Number(toPositiveInt(itemId) || 0);
  const normalizedColorId = Number(normalizeRmDimensionId(colorId) || 0);
  const normalizedSizeId = Number(normalizeRmDimensionId(sizeId) || 0);
  return `${normalizedItemId}:${normalizedColorId}:${normalizedSizeId}`;
};

const buildRmRateIdentitiesFromLines = (lines = []) => {
  const identities = [];
  const seen = new Set();
  (lines || []).forEach((row) => {
    const itemId = toPositiveInt(row?.item_id);
    if (!itemId) return;
    const colorId =
      normalizeRmDimensionId(row?.meta?.color_id) ||
      normalizeRmDimensionId(row?.meta?.rm_color_id);
    const sizeId =
      normalizeRmDimensionId(row?.meta?.size_id) ||
      normalizeRmDimensionId(row?.meta?.rm_size_id);
    const key = buildRmRateIdentityKey({ itemId, colorId, sizeId });
    if (seen.has(key)) return;
    seen.add(key);
    identities.push({
      itemId: Number(itemId),
      colorId: normalizeRmDimensionId(colorId),
      sizeId: normalizeRmDimensionId(sizeId),
    });
  });
  return identities;
};

const loadHistoricalWeightedAvgRateTx = async ({
  trx,
  itemId,
  colorId = null,
  sizeId = null,
  supportsLedgerVariantDimensions = true,
}) => {
  const query = trx("erp.stock_ledger as sl")
    .join("erp.voucher_header as vh", "vh.id", "sl.voucher_header_id")
    .select(
      trx.raw("COALESCE(SUM(sl.qty), 0) as total_qty"),
      trx.raw("COALESCE(SUM(sl.qty * sl.unit_cost), 0) as total_value"),
    )
    .where("sl.category", "RM")
    .where("sl.stock_state", "ON_HAND")
    .where("sl.direction", 1)
    .where("vh.voucher_type_code", PURCHASE_VOUCHER_TYPES.generalPurchase)
    .where("vh.status", "APPROVED")
    .where("sl.item_id", Number(itemId));

  if (supportsLedgerVariantDimensions) {
    query
      .whereRaw("COALESCE(sl.color_id, 0) = ?", [Number(colorId || 0)])
      .whereRaw("COALESCE(sl.size_id, 0) = ?", [Number(sizeId || 0)]);
  }

  const row = await query.first();
  const totalQty = Number(row?.total_qty || 0);
  const totalValue = Number(row?.total_value || 0);
  if (!Number.isFinite(totalQty) || totalQty <= 0) return null;
  if (!Number.isFinite(totalValue)) return null;
  return Number((totalValue / totalQty).toFixed(4));
};

const syncRmWeightedAverageRatesTx = async ({ trx, identities = [] }) => {
  const normalized = Array.isArray(identities) ? identities : [];
  if (!normalized.length) return;
  if (!(await tableExistsTx(trx, "erp.rm_purchase_rates"))) return;

  const supportsLedgerVariantDimensions =
    await hasStockLedgerVariantDimensionsTx(trx);

  for (const identity of normalized) {
    const itemId = toPositiveInt(identity?.itemId);
    if (!itemId) continue;
    const colorId = normalizeRmDimensionId(identity?.colorId);
    const sizeId = normalizeRmDimensionId(identity?.sizeId);

    const historicalAvg = await loadHistoricalWeightedAvgRateTx({
      trx,
      itemId,
      colorId,
      sizeId,
      supportsLedgerVariantDimensions,
    });

    const updateQuery = trx("erp.rm_purchase_rates")
      .where({ rm_item_id: Number(itemId), is_active: true })
      .whereRaw("COALESCE(color_id, 0) = ?", [Number(colorId || 0)])
      .whereRaw("COALESCE(size_id, 0) = ?", [Number(sizeId || 0)])
      .update({
        avg_purchase_rate:
          historicalAvg !== null ? historicalAvg : trx.raw("purchase_rate"),
      });
    await updateQuery;
  }
};

// Rollback helper for prior OUT rows: add qty/value back to balance.
const addBackRmStockFromLedgerTx = async ({ trx, row }) => {
  const branchId = toPositiveInt(row?.branch_id);
  const itemId = toPositiveInt(row?.item_id);
  const colorId = normalizeRmDimensionId(row?.color_id);
  const sizeId = normalizeRmDimensionId(row?.size_id);
  const qty = roundQty3(Number(row?.qty || 0));
  const value = roundCost2(Math.abs(Number(row?.value || 0)));
  const stockState =
    String(row?.stock_state || "ON_HAND")
      .trim()
      .toUpperCase() || "ON_HAND";
  const supportsVariantDimensions =
    await hasStockBalanceRmVariantDimensionsTx(trx);
  const identity = buildRmStockIdentity({
    branchId,
    stockState,
    itemId,
    colorId,
    sizeId,
  });
  if (!identity.branchId || !identity.itemId || qty <= 0) return;

  await ensureRmBalanceSeedTx({
    trx,
    identity,
    supportsVariantDimensions,
  });

  const existingQuery = trx("erp.stock_balance_rm")
    .select("qty", "value")
    .forUpdate();
  applyRmStockIdentityWhere({
    query: existingQuery,
    identity,
    supportsVariantDimensions,
  });
  const existing = await existingQuery.first();
  const nextQty = roundQty3(Number(existing?.qty || 0) + qty);
  const nextValue = roundCost2(Number(existing?.value || 0) + value);
  const nextWac = computeNonNegativeWac(nextQty, nextValue);

  const updateQuery = trx("erp.stock_balance_rm").update({
    qty: nextQty,
    value: nextValue,
    wac: nextWac,
    last_txn_at: trx.fn.now(),
  });
  applyRmStockIdentityWhere({
    query: updateQuery,
    identity,
    supportsVariantDimensions,
  });
  await updateQuery;
};

// Rollback helper for prior IN rows: remove qty/value from balance.
const removeRmStockFromLedgerTx = async ({ trx, row, allowNegative = false }) => {
  const branchId = toPositiveInt(row?.branch_id);
  const itemId = toPositiveInt(row?.item_id);
  const colorId = normalizeRmDimensionId(row?.color_id);
  const sizeId = normalizeRmDimensionId(row?.size_id);
  const qty = roundQty3(Number(row?.qty || 0));
  const value = roundCost2(Math.abs(Number(row?.value || 0)));
  const stockState =
    String(row?.stock_state || "ON_HAND")
      .trim()
      .toUpperCase() || "ON_HAND";
  const supportsVariantDimensions =
    await hasStockBalanceRmVariantDimensionsTx(trx);
  const identity = buildRmStockIdentity({
    branchId,
    stockState,
    itemId,
    colorId,
    sizeId,
  });
  if (!identity.branchId || !identity.itemId || qty <= 0) return;

  const existingQuery = trx("erp.stock_balance_rm")
    .select("qty", "value")
    .forUpdate();
  applyRmStockIdentityWhere({
    query: existingQuery,
    identity,
    supportsVariantDimensions,
  });
  const existing = await existingQuery.first();
  const availableQty = Number(existing?.qty || 0);
  const availableValue = Number(existing?.value || 0);
  if (!allowNegative && (availableQty < qty || availableValue < value - 0.05)) {
    const rmItem = await trx("erp.items")
      .select("code", "name")
      .where({ id: itemId })
      .first();
    const subjectLabel = rmItem
      ? `${rmItem.name} (${rmItem.code})`
      : `RM item #${itemId}`;
    const message = await buildStockShortfallMessageTx({
      trx,
      category: "RM",
      branchId,
      stockState,
      itemId,
      colorId,
      sizeId,
      afterLedgerId: row?.id,
      shortfallQty: availableQty < qty ? roundQty3(qty - availableQty) : 0.001,
      availableQty,
      subjectLabel,
      metric: availableQty < qty ? "qty" : "value",
    });
    throw new HttpError(400, message);
  }
  const nextQtyRaw = roundQty3(availableQty - qty);
  const nextQty = allowNegative ? nextQtyRaw : Math.max(nextQtyRaw, 0);
  const nextValueRaw = roundCost2(availableValue - value);
  const nextValue = allowNegative
    ? nextValueRaw
    : nextQty > 0
      ? Math.max(nextValueRaw, 0)
      : 0;
  const nextWac = computeNonNegativeWac(nextQty, nextValue);

  const updateQuery = trx("erp.stock_balance_rm").update({
    qty: nextQty,
    value: nextValue,
    wac: nextWac,
    last_txn_at: trx.fn.now(),
  });
  applyRmStockIdentityWhere({
    query: updateQuery,
    identity,
    supportsVariantDimensions,
  });
  await updateQuery;
};

// Idempotency strategy: before reposting a voucher, reverse all its previous RM ledger impact.
const rollbackPurchaseStockLedgerByVoucherTx = async ({
  trx,
  voucherId,
  allowNegative = false,
  rebuildBalances = false,
}) => {
  const normalizedVoucherId = toPositiveInt(voucherId);
  if (!normalizedVoucherId) return;
  if (!(await hasStockLedgerTableTx(trx))) return;
  const hasVariantDimensions = await hasStockLedgerVariantDimensionsTx(trx);
  const selectColumns = [
    "id",
    "branch_id",
    "category",
    "stock_state",
    "item_id",
    "sku_id",
    "direction",
    "qty",
    "qty_pairs",
    "value",
  ];
  if (hasVariantDimensions) {
    selectColumns.splice(selectColumns.length - 1, 0, "color_id", "size_id");
  }

  const rows = await trx("erp.stock_ledger")
    .select(selectColumns)
    .where({ voucher_header_id: normalizedVoucherId })
    .orderBy("id", "desc");

  const rmIdentities = new Map();
  const skuIdentities = new Map();

  const rememberRmIdentity = (row) => {
    const branchId = toPositiveInt(row?.branch_id);
    const itemId = toPositiveInt(row?.item_id);
    if (!branchId || !itemId) return;
    const colorId = hasVariantDimensions ? normalizeRmDimensionId(row?.color_id) : null;
    const sizeId = hasVariantDimensions ? normalizeRmDimensionId(row?.size_id) : null;
    const key = `${branchId}:${itemId}:${colorId || 0}:${sizeId || 0}`;
    if (rmIdentities.has(key)) return;
    rmIdentities.set(key, {
      branchId,
      stockState: String(row?.stock_state || "ON_HAND").trim().toUpperCase() || "ON_HAND",
      itemId,
      colorId,
      sizeId,
    });
  };

  const rememberSkuIdentity = (row) => {
    const branchId = toPositiveInt(row?.branch_id);
    const skuId = toPositiveInt(row?.sku_id);
    if (!branchId || !skuId) return;
    const category = String(row?.category || "").trim().toUpperCase();
    const key = `${branchId}:${category}:${skuId}`;
    if (skuIdentities.has(key)) return;
    skuIdentities.set(key, {
      branchId,
      stockState: String(row?.stock_state || "ON_HAND").trim().toUpperCase() || "ON_HAND",
      category,
      skuId,
    });
  };

  for (const row of rows) {
    const category = String(row?.category || "")
      .trim()
      .toUpperCase();
    const direction = Number(row?.direction || 0);

    if (category === "SFG" || category === "FG") {
      rememberSkuIdentity(row);
      // Reverse the SKU-level impact (SFG purchases / returns).
      if (direction === -1) {
        await addBackSfgSkuStockFromLedgerTx({ trx, row });
        continue;
      }
      if (direction === 1) {
        await removeSfgSkuStockFromLedgerTx({ trx, row, allowNegative });
        continue;
      }
      throw new HttpError(
        400,
        `Unexpected stock ledger direction (${direction}) while rolling back voucher ${normalizedVoucherId}`,
      );
    }

    if (category !== "RM") continue;
    rememberRmIdentity(row);
    if (direction === -1) {
      await addBackRmStockFromLedgerTx({ trx, row });
      continue;
    }
    if (direction === 1) {
      await removeRmStockFromLedgerTx({ trx, row, allowNegative });
      continue;
    }
    throw new HttpError(
      400,
      `Unexpected stock ledger direction (${direction}) while rolling back voucher ${normalizedVoucherId}`,
    );
  }

  if (rows.length) {
    await trx("erp.stock_ledger")
      .where({ voucher_header_id: normalizedVoucherId })
      .del();
  }

  if (rebuildBalances && (rmIdentities.size || skuIdentities.size)) {
    await rebuildPurchaseStockBalancesFromLedgerTx({
      trx,
      rmIdentities: [...rmIdentities.values()],
      skuIdentities: [...skuIdentities.values()],
    });
  }
};

// PI posts RM IN by item+color+size and updates WAC balance.
const applyPurchaseVoucherStockInTx = async ({
  trx,
  voucherId,
  branchId,
  voucherDate,
}) => {
  const rows = await loadPurchaseVoucherStockLinesTx({ trx, voucherId });
  if (!rows.length) return;
  const supportsVariantDimensions =
    await hasStockBalanceRmVariantDimensionsTx(trx);
  const supportsLedgerVariantDimensions =
    await hasStockLedgerVariantDimensionsTx(trx);
  const itemTypeById = await loadItemTypeMapTx({
    trx,
    itemIds: rows.map((row) => row?.item_id),
  });

  for (const row of rows) {
    const voucherLineId = toPositiveInt(row?.id);
    const itemId = toPositiveInt(row?.item_id);
    const qtyIn = roundQty3(Number(row?.qty || 0));
    if (!itemId || qtyIn <= 0) continue;

    const colorId =
      normalizeRmDimensionId(row?.meta?.color_id) ||
      normalizeRmDimensionId(row?.meta?.rm_color_id);
    const sizeId =
      normalizeRmDimensionId(row?.meta?.size_id) ||
      normalizeRmDimensionId(row?.meta?.rm_size_id);

    const unitRate =
      Number(row?.rate || 0) > 0
        ? Number(row?.rate || 0)
        : qtyIn > 0 && Number(row?.amount || 0) > 0
          ? Number(row?.amount || 0) / qtyIn
          : 0;

    // SFG purchases are SKU-tracked: post whole pairs to stock_balance_sku +
    // a category='SFG' ledger row, instead of RM item-level stock.
    if (itemTypeById.get(itemId) === "SFG") {
      const skuId = await resolveSfgSkuIdTx({ trx, itemId, colorId, sizeId });
      if (!skuId) {
        throw new HttpError(
          400,
          `No SKU (variant) found for semi-finished item ${itemId} with the selected color/size`,
        );
      }
      await applySfgSkuStockInTx({
        trx,
        branchId,
        skuId,
        qtyPairsIn: Math.round(qtyIn),
        valueIn: roundCost2(qtyIn * Number(unitRate || 0)),
        voucherId,
        voucherLineId,
        voucherDate,
      });
      continue;
    }

    if (
      (colorId || sizeId) &&
      (!supportsVariantDimensions || !supportsLedgerVariantDimensions)
    ) {
      throw new HttpError(
        400,
        "RM color/size stock tracking is unavailable. Run latest stock variant migration.",
      );
    }

    const identity = buildRmStockIdentity({
      branchId,
      stockState: "ON_HAND",
      itemId,
      colorId,
      sizeId,
    });
    await ensureRmBalanceSeedTx({
      trx,
      identity,
      supportsVariantDimensions,
    });

    const existingQuery = trx("erp.stock_balance_rm")
      .select("qty", "value")
      .forUpdate();
    applyRmStockIdentityWhere({
      query: existingQuery,
      identity,
      supportsVariantDimensions,
    });
    const existing = await existingQuery.first();

    const valueIn = roundCost2(qtyIn * Number(unitRate || 0));

    const nextQty = roundQty3(Number(existing?.qty || 0) + qtyIn);
    const nextValue = roundCost2(Number(existing?.value || 0) + valueIn);
    const nextWac = computeNonNegativeWac(nextQty, nextValue);

    const updateQuery = trx("erp.stock_balance_rm").update({
      qty: nextQty,
      value: nextValue,
      wac: nextWac,
      last_txn_at: trx.fn.now(),
    });
    applyRmStockIdentityWhere({
      query: updateQuery,
      identity,
      supportsVariantDimensions,
    });
    await updateQuery;

    await insertRmStockLedgerTx({
      trx,
      branchId,
      itemId,
      colorId,
      sizeId,
      voucherId,
      voucherLineId,
      txnDate: voucherDate,
      direction: 1,
      qty: qtyIn,
      unitCost: unitRate,
      value: valueIn,
    });
  }
};

// PR posts RM OUT by item+color+size using current WAC and strict negative-stock protection.
const applyPurchaseVoucherStockOutTx = async ({
  trx,
  voucherId,
  branchId,
  voucherDate,
}) => {
  const rows = await loadPurchaseVoucherStockLinesTx({ trx, voucherId });
  if (!rows.length) return;
  const supportsVariantDimensions =
    await hasStockBalanceRmVariantDimensionsTx(trx);
  const supportsLedgerVariantDimensions =
    await hasStockLedgerVariantDimensionsTx(trx);
  const itemTypeById = await loadItemTypeMapTx({
    trx,
    itemIds: rows.map((row) => row?.item_id),
  });

  for (const row of rows) {
    const voucherLineId = toPositiveInt(row?.id);
    const itemId = toPositiveInt(row?.item_id);
    const qtyOut = roundQty3(Number(row?.qty || 0));
    if (!itemId || qtyOut <= 0) continue;

    const colorId =
      normalizeRmDimensionId(row?.meta?.color_id) ||
      normalizeRmDimensionId(row?.meta?.rm_color_id);
    const sizeId =
      normalizeRmDimensionId(row?.meta?.size_id) ||
      normalizeRmDimensionId(row?.meta?.rm_size_id);

    // SFG return: take whole pairs OUT of the SKU balance/ledger.
    if (itemTypeById.get(itemId) === "SFG") {
      const skuId = await resolveSfgSkuIdTx({ trx, itemId, colorId, sizeId });
      if (!skuId) {
        throw new HttpError(
          400,
          `No SKU (variant) found for semi-finished item ${itemId} with the selected color/size`,
        );
      }
      await applySfgSkuStockOutTx({
        trx,
        branchId,
        skuId,
        qtyPairsOut: Math.round(qtyOut),
        voucherId,
        voucherLineId,
        voucherDate,
      });
      continue;
    }

    if (
      (colorId || sizeId) &&
      (!supportsVariantDimensions || !supportsLedgerVariantDimensions)
    ) {
      throw new HttpError(
        400,
        "RM color/size stock tracking is unavailable. Run latest stock variant migration.",
      );
    }

    const identity = buildRmStockIdentity({
      branchId,
      stockState: "ON_HAND",
      itemId,
      colorId,
      sizeId,
    });
    const balanceQuery = trx("erp.stock_balance_rm")
      .select("qty", "value", "wac")
      .forUpdate();
    applyRmStockIdentityWhere({
      query: balanceQuery,
      identity,
      supportsVariantDimensions,
    });
    const balanceRow = await balanceQuery.first();

    const availableQty = Number(balanceRow?.qty || 0);
    const availableValue = Number(balanceRow?.value || 0);
    // Shortfalls are measured during validation and routed by the voucher's Neg. Stock
    // control; by the time the posting runs the outcome is already sanctioned.
    const unitCost = resolveUnitCost({
      qty: availableQty,
      value: availableValue,
      wac: balanceRow?.wac,
    });
    const consumedValue = roundCost2(qtyOut * unitCost);
    const nextQtyRaw = availableQty - qtyOut;
    const nextValueRaw = availableValue - consumedValue;
    const nextQty = roundQty3(nextQtyRaw);
    const nextValue = nextQty === 0 ? 0 : roundCost2(nextValueRaw);
    const nextWac = nextQty > 0 ? roundUnitCost6(Math.max(nextValue, 0) / nextQty) : 0;

    const updateQuery = trx("erp.stock_balance_rm").update({
      qty: nextQty,
      value: nextValue,
      wac: nextWac,
      last_txn_at: trx.fn.now(),
    });
    applyRmStockIdentityWhere({
      query: updateQuery,
      identity,
      supportsVariantDimensions,
    });
    await updateQuery;

    await insertRmStockLedgerTx({
      trx,
      branchId,
      itemId,
      colorId,
      sizeId,
      voucherId,
      voucherLineId,
      txnDate: voucherDate,
      direction: -1,
      qty: qtyOut,
      unitCost,
      value: -consumedValue,
    });
  }
};

// Single entrypoint for purchase stock sync:
// 1) rollback old ledger impact
// 2) if approved, re-apply PI(IN) or PR(OUT)
const loadPurchaseCategoryByVoucherTx = async ({
  trx,
  voucherId,
  voucherTypeCode,
}) => {
  const normalizedVoucherTypeCode = String(voucherTypeCode || "")
    .trim()
    .toUpperCase();
  if (normalizedVoucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase) {
    const supportsCategoryColumn = await hasPurchaseHeaderCategoryColumnTx({
      trx,
      tableName: "purchase_invoice_header_ext",
    });
    const ext = await safeFirstMissingRelation(
      trx("erp.purchase_invoice_header_ext")
        .select(
          ...(supportsCategoryColumn
            ? ["purchase_category"]
            : [trx.raw("NULL::text as purchase_category")]),
        )
        .where({ voucher_id: voucherId })
        .first(),
      "erp.purchase_invoice_header_ext",
    );
    return normalizePurchaseCategory(ext?.purchase_category);
  }
  if (normalizedVoucherTypeCode === PURCHASE_VOUCHER_TYPES.purchaseReturn) {
    const supportsCategoryColumn = await hasPurchaseHeaderCategoryColumnTx({
      trx,
      tableName: "purchase_return_header_ext",
    });
    const ext = await safeFirstMissingRelation(
      trx("erp.purchase_return_header_ext")
        .select(
          ...(supportsCategoryColumn
            ? ["purchase_category"]
            : [trx.raw("NULL::text as purchase_category")]),
        )
        .where({ voucher_id: voucherId })
        .first(),
      "erp.purchase_return_header_ext",
    );
    return normalizePurchaseCategory(ext?.purchase_category);
  }
  if (normalizedVoucherTypeCode === PURCHASE_VOUCHER_TYPES.goodsReceiptNote) {
    const supportsCategoryColumn = await hasPurchaseHeaderCategoryColumnTx({
      trx,
      tableName: "purchase_grn_header_ext",
    });
    const ext = await safeFirstMissingRelation(
      trx("erp.purchase_grn_header_ext")
        .select(
          ...(supportsCategoryColumn
            ? ["purchase_category"]
            : [trx.raw("NULL::text as purchase_category")]),
        )
        .where({ voucher_id: voucherId })
        .first(),
      "erp.purchase_grn_header_ext",
    );
    return normalizePurchaseCategory(ext?.purchase_category);
  }
  return PURCHASE_CATEGORIES.rawMaterial;
};

// Reads the ON_HAND balance for whichever bucket a purchase line posts against. SFG
// lines are SKU-keyed on the is_packed:false bucket, mirroring the posting helpers.
const readPurchaseBucketBalanceTx = async ({
  trx,
  branchId,
  itemId,
  colorId,
  sizeId,
  isSfg,
}) => {
  if (isSfg) {
    const skuId = await resolveSfgSkuIdTx({
      trx,
      itemId,
      colorId: colorId || null,
      sizeId: sizeId || null,
    });
    if (!skuId) return { key: `SFG:${itemId}:${colorId || 0}:${sizeId || 0}`, available: 0 };
    const row = await trx("erp.stock_balance_sku")
      .select("qty_pairs")
      .where({
        branch_id: Number(branchId),
        stock_state: "ON_HAND",
        category: "SFG",
        is_packed: false,
        sku_id: Number(skuId),
      })
      .first();
    return { key: `SKU:${skuId}`, available: Number(row?.qty_pairs || 0) };
  }

  const supportsVariantDimensions =
    await hasStockBalanceRmVariantDimensionsTx(trx);
  const identity = buildRmStockIdentity({
    branchId,
    stockState: "ON_HAND",
    itemId,
    colorId,
    sizeId,
  });
  const query = trx("erp.stock_balance_rm").select("qty");
  applyRmStockIdentityWhere({ query, identity, supportsVariantDimensions });
  const row = await query.first();
  return {
    key: `RM:${itemId}:${colorId || 0}:${sizeId || 0}`,
    available: Number(row?.qty || 0),
  };
};

// A Purchase Return sends stock back to the supplier. If the branch no longer holds it,
// posting drives the bucket negative -- the condition the Neg. Stock control governs.
// The running claim keeps two lines on one bucket from each seeing the full balance.
const collectPurchaseReturnShortfallsTx = async ({
  trx,
  branchId,
  validated,
  excludeVoucherId = null,
}) => {
  const lines = Array.isArray(validated?.lines) ? validated.lines : [];
  const itemLines = lines.filter(
    (line) =>
      String(line?.line_kind || "ITEM").toUpperCase() === "ITEM" &&
      toPositiveInt(line?.item_id) &&
      Number(line?.qty || 0) > 0,
  );
  if (!itemLines.length) return [];

  const itemTypeById = await loadItemTypeMapTx({
    trx,
    itemIds: itemLines.map((line) => line.item_id),
  });

  // On edit the voucher's own posted quantity is still sitting in the ledger; add it
  // back so re-saving an unchanged return does not look like a fresh shortfall.
  const alreadyPosted = new Map();
  if (toPositiveInt(excludeVoucherId)) {
    const postedLines = await loadPurchaseVoucherStockLinesTx({
      trx,
      voucherId: Number(excludeVoucherId),
    });
    for (const line of postedLines) {
      const itemId = toPositiveInt(line?.item_id);
      if (!itemId) continue;
      const colorId =
        normalizeRmDimensionId(line?.meta?.color_id) ||
        normalizeRmDimensionId(line?.meta?.rm_color_id);
      const sizeId =
        normalizeRmDimensionId(line?.meta?.size_id) ||
        normalizeRmDimensionId(line?.meta?.rm_size_id);
      const isSfg = itemTypeById.get(itemId) === "SFG";
      const { key } = await readPurchaseBucketBalanceTx({
        trx,
        branchId,
        itemId,
        colorId,
        sizeId,
        isSfg,
      });
      alreadyPosted.set(key, (alreadyPosted.get(key) || 0) + Number(line.qty || 0));
    }
  }

  const claimed = new Map();
  const shortfalls = [];

  for (const line of itemLines) {
    const itemId = toPositiveInt(line.item_id);
    const colorId =
      normalizeRmDimensionId(line?.color_id) ||
      normalizeRmDimensionId(line?.meta?.color_id);
    const sizeId =
      normalizeRmDimensionId(line?.size_id) ||
      normalizeRmDimensionId(line?.meta?.size_id);
    const isSfg = itemTypeById.get(itemId) === "SFG";
    const { key, available } = await readPurchaseBucketBalanceTx({
      trx,
      branchId,
      itemId,
      colorId,
      sizeId,
      isSfg,
    });
    const effectiveAvailable = available + Number(alreadyPosted.get(key) || 0);

    const qty = Number(line.qty || 0);
    const previouslyClaimed = Number(claimed.get(key) || 0);
    const totalClaimed = previouslyClaimed + qty;
    claimed.set(key, totalClaimed);
    const shortQty =
      Math.max(totalClaimed - effectiveAvailable, 0) -
      Math.max(previouslyClaimed - effectiveAvailable, 0);

    if (shortQty > 0.0005) {
      shortfalls.push({
        line_no: line.line_no ?? null,
        item_name: line.item_name || null,
        short_qty: shortQty,
        available_qty: Math.max(effectiveAvailable - previouslyClaimed, 0),
      });
    }
  }

  return shortfalls;
};

// Editing or deleting a Purchase Invoice pulls its received quantity back out. If the
// material has since been consumed, that reversal is what drives stock negative.
const collectPurchaseReversalShortfallsTx = async ({
  trx,
  branchId,
  voucherId,
}) => {
  const normalizedVoucherId = toPositiveInt(voucherId);
  if (!normalizedVoucherId) return [];
  if (!(await hasStockLedgerTableTx(trx))) return [];

  const hasLedgerVariants = await hasStockLedgerVariantDimensionsTx(trx);
  const cols = ["item_id", "sku_id", "qty", "qty_pairs", "category", "stock_state"];
  if (hasLedgerVariants) cols.push("color_id", "size_id");

  const rows = await trx("erp.stock_ledger")
    .select(cols)
    .where({ voucher_header_id: normalizedVoucherId, direction: 1 });
  if (!rows.length) return [];

  const supportsVariantDimensions =
    await hasStockBalanceRmVariantDimensionsTx(trx);
  const buckets = new Map();

  for (const row of rows) {
    const stockState =
      String(row?.stock_state || "ON_HAND").trim().toUpperCase() || "ON_HAND";
    const skuId = toPositiveInt(row?.sku_id);
    if (skuId) {
      const key = `SKU:${skuId}:${stockState}`;
      const entry = buckets.get(key) || {
        kind: "SKU",
        skuId,
        stockState,
        category: String(row?.category || "SFG").trim().toUpperCase(),
        total: 0,
      };
      entry.total += Number(row?.qty_pairs || 0);
      buckets.set(key, entry);
      continue;
    }
    const itemId = toPositiveInt(row?.item_id);
    if (!itemId) continue;
    const colorId = hasLedgerVariants ? normalizeRmDimensionId(row?.color_id) : null;
    const sizeId = hasLedgerVariants ? normalizeRmDimensionId(row?.size_id) : null;
    const key = `RM:${itemId}:${colorId || 0}:${sizeId || 0}:${stockState}`;
    const entry = buckets.get(key) || {
      kind: "RM",
      itemId,
      colorId,
      sizeId,
      stockState,
      total: 0,
    };
    entry.total = roundQty3(entry.total + Number(row?.qty || 0));
    buckets.set(key, entry);
  }

  const shortfalls = [];
  for (const entry of buckets.values()) {
    if (!(entry.total > 0)) continue;
    let available = 0;
    if (entry.kind === "SKU") {
      const balance = await trx("erp.stock_balance_sku")
        .select("qty_pairs")
        .where({
          branch_id: Number(branchId),
          stock_state: entry.stockState,
          category: entry.category,
          is_packed: false,
          sku_id: Number(entry.skuId),
        })
        .first();
      available = Number(balance?.qty_pairs || 0);
    } else {
      const identity = buildRmStockIdentity({
        branchId,
        stockState: entry.stockState,
        itemId: entry.itemId,
        colorId: entry.colorId,
        sizeId: entry.sizeId,
      });
      const query = trx("erp.stock_balance_rm").select("qty");
      applyRmStockIdentityWhere({ query, identity, supportsVariantDimensions });
      const balance = await query.first();
      available = Number(balance?.qty || 0);
    }

    if (available + 0.0005 < entry.total) {
      shortfalls.push({
        line_no: null,
        short_qty: entry.total - available,
        available_qty: available,
      });
    }
  }

  return shortfalls;
};

// PR posts stock out directly; PI/GRN only go short when an edit or delete reverses a
// receipt whose material is already gone.
const collectPurchaseNegativeStockShortfallsTx = async ({
  trx,
  req,
  voucherTypeCode,
  validated = null,
  existingVoucherId = null,
}) => {
  const code = String(voucherTypeCode || "").trim().toUpperCase();
  if (code === PURCHASE_VOUCHER_TYPES.purchaseReturn) {
    if (!validated) return [];
    return collectPurchaseReturnShortfallsTx({
      trx,
      branchId: req.branchId,
      validated,
      excludeVoucherId: existingVoucherId,
    });
  }
  if (!toPositiveInt(existingVoucherId)) return [];
  return collectPurchaseReversalShortfallsTx({
    trx,
    branchId: req.branchId,
    voucherId: existingVoucherId,
  });
};

const syncPurchaseVoucherStockTx = async ({
  trx,
  voucherId,
  voucherTypeCode,
  allowNegativeRollback = false,
}) => {
  const normalizedVoucherId = toPositiveInt(voucherId);
  if (!normalizedVoucherId) return;
  const normalizedVoucherTypeCode = String(voucherTypeCode || "")
    .trim()
    .toUpperCase();
  if (
    normalizedVoucherTypeCode !== PURCHASE_VOUCHER_TYPES.generalPurchase &&
    normalizedVoucherTypeCode !== PURCHASE_VOUCHER_TYPES.purchaseReturn
  ) {
    return;
  }

  const header = await trx("erp.voucher_header")
    .select("id", "branch_id", "voucher_date", "status")
    .where({ id: normalizedVoucherId })
    .first();
  if (!header) return;
  const purchaseCategory = await loadPurchaseCategoryByVoucherTx({
    trx,
    voucherId: normalizedVoucherId,
    voucherTypeCode: normalizedVoucherTypeCode,
  });
  if (
    purchaseCategory === PURCHASE_CATEGORIES.asset ||
    purchaseCategory === PURCHASE_CATEGORIES.consumable
  ) {
    return;
  }
  // MIXED: stock sync proceeds — loadPurchaseVoucherStockLinesTx filters to
  // line_kind='ITEM' only, so consumable ACCOUNT lines are naturally skipped.
  const voucherLines = await loadPurchaseVoucherStockLinesTx({
    trx,
    voucherId: normalizedVoucherId,
  });
  const rmRateIdentities = buildRmRateIdentitiesFromLines(voucherLines);

  await ensurePurchaseStockInfraTx(trx);

  // For PI: if stock_ledger already reflects the current lines (same items, qtys, and
  // rates), there is nothing to repost — only non-stock fields like discount or
  // description changed. Skip the rollback so that edits succeed even when the
  // material has been partially or fully consumed downstream.
  // Only safe while the voucher stays APPROVED: on delete/reject (status flips
  // away from APPROVED) the ledger impact MUST be rolled back, so never skip it.
  if (
    normalizedVoucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase &&
    String(header.status || "").toUpperCase() === "APPROVED"
  ) {
    const hasLedgerSupport = await hasStockLedgerTableTx(trx);
    if (hasLedgerSupport) {
      const hasLedgerVariants = await hasStockLedgerVariantDimensionsTx(trx);
      const ledgerCols = ["item_id", "sku_id", "qty", "qty_pairs", "unit_cost"];
      if (hasLedgerVariants) ledgerCols.push("color_id", "size_id");
      const existingLedgerRows = await trx("erp.stock_ledger")
        .select(ledgerCols)
        .where({ voucher_header_id: normalizedVoucherId, direction: 1 });
      // Item types + SFG sku resolution so SFG (SKU-keyed) lines compare too.
      const idempotencyItemTypeById = await loadItemTypeMapTx({
        trx,
        itemIds: voucherLines.map((line) => line?.item_id),
      });
      if (existingLedgerRows.length > 0) {
        const existingMap = new Map();
        for (const row of existingLedgerRows) {
          const skuId = toPositiveInt(row.sku_id);
          if (skuId) {
            // SFG/FG ledger row: keyed by sku, quantity is whole pairs.
            existingMap.set(`SKU:${skuId}`, {
              qty: Math.round(Number(row.qty_pairs || 0)),
              rate: roundUnitCost6(Number(row.unit_cost || 0)),
            });
            continue;
          }
          const colorId = hasLedgerVariants ? Number(normalizeRmDimensionId(row.color_id) || 0) : 0;
          const sizeId = hasLedgerVariants ? Number(normalizeRmDimensionId(row.size_id) || 0) : 0;
          existingMap.set(`RM:${Number(row.item_id)}:${colorId}:${sizeId}`, {
            qty: roundQty3(Number(row.qty || 0)),
            rate: roundUnitCost6(Number(row.unit_cost || 0)),
          });
        }
        const newLineMap = new Map();
        let hasNewItemLines = false;
        for (const line of voucherLines) {
          const itemId = toPositiveInt(line.item_id);
          if (!itemId) continue;
          const lineQty = roundQty3(Number(line.qty || 0));
          if (lineQty <= 0) continue;
          hasNewItemLines = true;
          const colorId = Number(normalizeRmDimensionId(line.meta?.color_id || line.meta?.rm_color_id) || 0);
          const sizeId = Number(normalizeRmDimensionId(line.meta?.size_id || line.meta?.rm_size_id) || 0);
          if (idempotencyItemTypeById.get(itemId) === "SFG") {
            const skuId = await resolveSfgSkuIdTx({
              trx,
              itemId,
              colorId: colorId || null,
              sizeId: sizeId || null,
            });
            if (skuId) {
              newLineMap.set(`SKU:${skuId}`, {
                qty: Math.round(lineQty),
                rate: roundUnitCost6(Number(line.rate || 0)),
              });
            }
            continue;
          }
          newLineMap.set(`RM:${itemId}:${colorId}:${sizeId}`, {
            qty: lineQty,
            rate: roundUnitCost6(Number(line.rate || 0)),
          });
        }
        if (hasNewItemLines && existingMap.size === newLineMap.size) {
          let allMatch = true;
          for (const [key, existingEntry] of existingMap.entries()) {
            const newEntry = newLineMap.get(key);
            if (!newEntry || newEntry.qty !== existingEntry.qty || newEntry.rate !== existingEntry.rate) {
              allMatch = false;
              break;
            }
          }
          if (allMatch) {
            await syncRmWeightedAverageRatesTx({ trx, identities: rmRateIdentities });
            return;
          }
        }
      }
    }
  }

  await rollbackPurchaseStockLedgerByVoucherTx({
    trx,
    voucherId: normalizedVoucherId,
    allowNegative: allowNegativeRollback === true,
    rebuildBalances: allowNegativeRollback === true,
  });
  if (String(header.status || "").toUpperCase() !== "APPROVED") {
    await syncRmWeightedAverageRatesTx({
      trx,
      identities: rmRateIdentities,
    });
    return;
  }

  if (normalizedVoucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase) {
    await applyPurchaseVoucherStockInTx({
      trx,
      voucherId: normalizedVoucherId,
      branchId: Number(header.branch_id),
      voucherDate: toDateOnly(header.voucher_date),
    });
    await syncRmWeightedAverageRatesTx({
      trx,
      identities: rmRateIdentities,
    });
    return;
  }

  await applyPurchaseVoucherStockOutTx({
    trx,
    voucherId: normalizedVoucherId,
    branchId: Number(header.branch_id),
    voucherDate: toDateOnly(header.voucher_date),
  });
  await syncRmWeightedAverageRatesTx({
    trx,
    identities: rmRateIdentities,
  });
};

const validateSupplierTx = async ({ trx, req, supplierPartyId }) => {
  const normalizedSupplierId = toPositiveInt(supplierPartyId);
  if (!normalizedSupplierId) throw new HttpError(400, "Supplier is required");

  let supplierQuery = trx("erp.parties as p")
    .select("p.id", "p.name", "p.party_type")
    .where({ "p.id": normalizedSupplierId, "p.is_active": true })
    .whereRaw("upper(coalesce(p.party_type::text, '')) in ('SUPPLIER','BOTH')");

  supplierQuery = supplierQuery.where(function wherePartyScope() {
    this.where("p.branch_id", req.branchId).orWhereExists(
      function wherePartyBranchMap() {
        this.select(1)
          .from("erp.party_branch as pb")
          .whereRaw("pb.party_id = p.id")
          .andWhere("pb.branch_id", req.branchId);
      },
    );
  });

  const supplier = await supplierQuery.first();
  if (!supplier)
    throw new HttpError(400, "Supplier is invalid for current branch");

  return {
    id: Number(supplier.id),
    name: supplier.name,
  };
};

const validateCashAccountTx = async ({ trx, req, cashPaidAccountId }) => {
  const normalizedAccountId = toPositiveInt(cashPaidAccountId);
  if (!normalizedAccountId)
    throw new HttpError(400, "Cash paid account is required for cash purchase");

  const account = await trx("erp.accounts as a")
    .leftJoin(
      "erp.account_posting_classes as apc",
      "apc.id",
      "a.posting_class_id",
    )
    .select("a.id", "apc.code as posting_class_code")
    .where({ "a.id": normalizedAccountId, "a.is_active": true })
    .whereExists(function branchAccess() {
      this.select(1)
        .from("erp.account_branch as ab")
        .whereRaw("ab.account_id = a.id")
        .andWhere("ab.branch_id", req.branchId);
    })
    .first();

  if (!account)
    throw new HttpError(400, "Cash paid account is invalid for current branch");

  const postingClassCode = String(account.posting_class_code || "")
    .trim()
    .toLowerCase();
  if (postingClassCode !== "cash" && postingClassCode !== "bank") {
    throw new HttpError(400, "Cash paid account must be a cash/bank account");
  }

  return Number(account.id);
};

const resolveAssetPurchaseAccountIdTx = async ({ trx, req }) => {
  const rows = await trx("erp.accounts as a")
    .join("erp.account_groups as ag", "ag.id", "a.subgroup_id")
    .select("a.id", "a.code")
    .where({
      "a.is_active": true,
      "ag.is_active": true,
    })
    .whereRaw("lower(coalesce(ag.code, '')) = ?", [
      PURCHASE_ASSET_ACCOUNT_GROUP_CODE,
    ])
    .whereExists(function branchAccess() {
      this.select(1)
        .from("erp.account_branch as ab")
        .whereRaw("ab.account_id = a.id")
        .andWhere("ab.branch_id", req.branchId);
    })
    .orderBy("a.id", "asc");

  if (!rows.length) {
    throw new HttpError(
      400,
      "Fixed asset posting account is not configured for current branch",
    );
  }
  const preferredRow = rows.find(
    (row) =>
      String(row.code || "")
        .trim()
        .toLowerCase() === PURCHASE_ASSET_CONTROL_ACCOUNT_CODE,
  );
  if (preferredRow) {
    return Number(preferredRow.id);
  }
  if (rows.length > 1) {
    throw new HttpError(
      400,
      "Multiple fixed asset posting accounts are configured for current branch. Configure a single account or use gl_fixed_assets_control.",
    );
  }

  return Number(rows[0].id);
};

const fetchAssetMapTx = async ({ trx, req, assetIds = [] }) => {
  const normalized = [
    ...new Set((assetIds || []).map((id) => toPositiveInt(id)).filter(Boolean)),
  ];
  if (!normalized.length) return new Map();

  const assetColumns = await getAssetColumnSupportTx(trx);
  const displayNameExpr =
    String(req?.locale || "en").toLowerCase() === "ur" && assetColumns.name_ur
      ? "COALESCE(a.name_ur, a.name, a.description, a.asset_code) as asset_name"
      : assetColumns.name
        ? "COALESCE(a.name, a.description, a.asset_code) as asset_name"
        : "COALESCE(a.description, a.asset_code) as asset_name";

  const rows = await trx("erp.assets as a")
    .leftJoin("erp.asset_type_registry as atr", "atr.code", "a.asset_type_code")
    .select(
      "a.id",
      "a.asset_type_code",
      knex.raw(displayNameExpr),
      "atr.name as asset_type_name",
    )
    .whereIn("a.id", normalized)
    .where({ "a.is_active": true })
    .where(function whereAssetScope() {
      this.whereNull("a.home_branch_id").orWhere(
        "a.home_branch_id",
        req.branchId,
      );
    });

  return new Map(rows.map((row) => [Number(row.id), row]));
};

const validateColorIdsTx = async ({ trx, colorIds = [] }) => {
  const normalized = [
    ...new Set((colorIds || []).map((id) => toPositiveInt(id)).filter(Boolean)),
  ];
  if (!normalized.length) return new Set();

  const rows = await trx("erp.colors")
    .select("id")
    .whereIn("id", normalized)
    .where({ is_active: true });
  const found = new Set(rows.map((row) => Number(row.id)));
  if (found.size !== normalized.length)
    throw new HttpError(400, "One or more selected colors are invalid");

  return found;
};

const validateSizeIdsTx = async ({ trx, sizeIds = [] }) => {
  const normalized = [
    ...new Set((sizeIds || []).map((id) => toPositiveInt(id)).filter(Boolean)),
  ];
  if (!normalized.length) return new Set();

  const rows = await trx("erp.sizes")
    .select("id")
    .whereIn("id", normalized)
    .where({ is_active: true });
  const found = new Set(rows.map((row) => Number(row.id)));
  if (found.size !== normalized.length)
    throw new HttpError(400, "One or more selected sizes are invalid");

  return found;
};

const fetchRmColorPolicyByItemTx = async ({ trx, itemIds = [] }) => {
  const normalizedItemIds = [
    ...new Set((itemIds || []).map((id) => toPositiveInt(id)).filter(Boolean)),
  ];
  if (!normalizedItemIds.length) return new Map();

  const rows = await trx("erp.rm_purchase_rates as r")
    .select("r.rm_item_id", "r.color_id")
    .whereIn("r.rm_item_id", normalizedItemIds)
    .where({ "r.is_active": true });

  const policyByItemId = new Map();
  rows.forEach((row) => {
    const itemId = Number(row.rm_item_id);
    if (!policyByItemId.has(itemId)) {
      policyByItemId.set(itemId, {
        hasAnyRate: true,
        hasColorless: false,
        colorIds: new Set(),
      });
    }
    const policy = policyByItemId.get(itemId);
    const colorId = toPositiveInt(row.color_id);
    if (colorId) {
      policy.colorIds.add(colorId);
    } else {
      policy.hasColorless = true;
    }
  });

  return policyByItemId;
};

const fetchRmSizePolicyByItemTx = async ({ trx, itemIds = [] }) => {
  const normalizedItemIds = [
    ...new Set((itemIds || []).map((id) => toPositiveInt(id)).filter(Boolean)),
  ];
  if (!normalizedItemIds.length) return new Map();

  const rows = await trx("erp.rm_purchase_rates as r")
    .select("r.rm_item_id", "r.size_id")
    .whereIn("r.rm_item_id", normalizedItemIds)
    .where({ "r.is_active": true });

  const policyByItemId = new Map();
  rows.forEach((row) => {
    const itemId = Number(row.rm_item_id);
    if (!policyByItemId.has(itemId)) {
      policyByItemId.set(itemId, {
        hasAnyRate: true,
        hasSizeless: false,
        sizeIds: new Set(),
      });
    }
    const policy = policyByItemId.get(itemId);
    const sizeId = toPositiveInt(row.size_id);
    if (sizeId) {
      policy.sizeIds.add(sizeId);
    } else {
      policy.hasSizeless = true;
    }
  });

  return policyByItemId;
};

const fetchRawMaterialMapTx = async ({ trx, itemIds = [] }) => {
  const normalized = [
    ...new Set((itemIds || []).map((id) => toPositiveInt(id)).filter(Boolean)),
  ];
  if (!normalized.length) return new Map();

  const rows = await trx("erp.items as i")
    .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
    .select(
      "i.id",
      "i.name",
      "i.item_type",
      "i.base_uom_id",
      "u.name as base_uom_name",
    )
    .whereIn("i.id", normalized)
    .where({ "i.is_active": true })
    .whereRaw("upper(coalesce(i.item_type::text, '')) IN ('RM', 'SFG')");

  return new Map(rows.map((row) => [Number(row.id), row]));
};

// Identity key for an SFG variant as it can be expressed on a purchase line,
// which only carries color + size (SFG variants never use grade/packing).
// NULL dimensions collapse to 0 so a "no color"/"no size" line matches a
// colorless/sizeless variant exactly.
const sfgVariantKey = (itemId, colorId, sizeId) =>
  `${Number(itemId)}|${Number(colorId) || 0}|${Number(sizeId) || 0}`;

// Set of every active SFG (item, color, size) combination that resolves to a
// real, active SKU/variant. Used to reject purchase lines whose chosen
// color/size does not correspond to an actual defined variant of the SFG.
const fetchSfgVariantKeySetTx = async ({ trx, itemIds = [] }) => {
  const normalized = [
    ...new Set((itemIds || []).map((id) => toPositiveInt(id)).filter(Boolean)),
  ];
  if (!normalized.length) return new Set();

  const rows = await trx("erp.variants as v")
    .join("erp.items as i", "i.id", "v.item_id")
    .join("erp.skus as k", "k.variant_id", "v.id")
    .select("v.item_id", "v.color_id", "v.size_id")
    .whereIn("v.item_id", normalized)
    .whereRaw("upper(coalesce(i.item_type::text, '')) = 'SFG'")
    .where("v.is_active", true)
    .where("k.is_active", true);

  return new Set(
    rows.map((row) => sfgVariantKey(row.item_id, row.color_id, row.size_id)),
  );
};

const fetchExpenseAccountMapTx = async ({ trx, req, accountIds = [] }) => {
  const normalized = [
    ...new Set((accountIds || []).map((id) => toPositiveInt(id)).filter(Boolean)),
  ];
  if (!normalized.length) return new Map();

  const rows = await trx("erp.accounts as a")
    .select("a.id", "a.code", "a.name")
    .where({ "a.is_active": true })
    .whereIn("a.id", normalized)
    .whereExists(function branchAccess() {
      this.select(1)
        .from("erp.account_branch as ab")
        .whereRaw("ab.account_id = a.id")
        .andWhere("ab.branch_id", req.branchId);
    });

  return new Map(rows.map((row) => [Number(row.id), row]));
};

const normalizeAndValidateLinesTx = async ({
  trx,
  req,
  voucherTypeCode,
  purchaseCategory = PURCHASE_CATEGORIES.rawMaterial,
  rawLines = [],
}) => {
  const lines = Array.isArray(rawLines) ? rawLines : [];
  if (!lines.length) throw new HttpError(400, "Voucher lines are required");

  const normalizedCategory = normalizePurchaseCategory(purchaseCategory);

  if (normalizedCategory === PURCHASE_CATEGORIES.asset) {
    const assetIds = lines
      .map((line) => toPositiveInt(line?.asset_id || line?.assetId))
      .filter(Boolean);
    const assetMap = await fetchAssetMapTx({ trx, req, assetIds });
    if (assetMap.size !== assetIds.length) {
      throw new HttpError(400, "One or more selected assets are invalid");
    }
    const assetAccountId = await resolveAssetPurchaseAccountIdTx({ trx, req });

    return lines.map((line, index) => {
      const lineNo = index + 1;
      const assetId = toPositiveInt(line?.asset_id || line?.assetId);
      const asset = assetMap.get(Number(assetId));
      if (!asset) throw new HttpError(400, `Line ${lineNo}: asset is invalid`);

      const qty = toPositiveNumber(line?.qty, 3);
      if (!qty) {
        throw new HttpError(
          400,
          `Line ${lineNo}: quantity must be greater than zero`,
        );
      }

      let rate = 0;
      if (voucherTypeCode !== PURCHASE_VOUCHER_TYPES.goodsReceiptNote) {
        rate = toPositiveNumber(line?.rate, 4);
        if (!rate) {
          throw new HttpError(
            400,
            `Line ${lineNo}: rate must be greater than zero`,
          );
        }
      }

      return {
        line_no: lineNo,
        line_kind: "ACCOUNT",
        account_id: assetAccountId,
        qty: Number(qty.toFixed(3)),
        rate: Number(rate.toFixed(4)),
        amount: Number((qty * rate).toFixed(2)),
        meta: {
          asset_id: Number(assetId),
          asset_type_code: String(asset.asset_type_code || "").toUpperCase(),
        },
        asset_id: Number(assetId),
        asset_name: asset.asset_name || "",
        asset_type_code: String(asset.asset_type_code || "").toUpperCase(),
        asset_type_name: asset.asset_type_name || "",
      };
    });
  }

  if (normalizedCategory === PURCHASE_CATEGORIES.consumable) {
    const accountIds = lines
      .map((line) => toPositiveInt(line?.account_id || line?.accountId))
      .filter(Boolean);
    const uniqueAccountIds = [...new Set(accountIds)];
    const accountMap = await fetchExpenseAccountMapTx({ trx, req, accountIds: uniqueAccountIds });
    if (accountMap.size !== uniqueAccountIds.length) {
      throw new HttpError(400, "One or more selected expense accounts are invalid");
    }

    const departmentIds = lines
      .map((line) => toPositiveInt(line?.department_id || line?.departmentId))
      .filter(Boolean);
    const uniqueDepartmentIds = [...new Set(departmentIds)];
    let validDepartmentIds = new Set();
    if (uniqueDepartmentIds.length) {
      const deptRows = await trx("erp.departments")
        .select("id")
        .whereIn("id", uniqueDepartmentIds)
        .where({ is_active: true });
      validDepartmentIds = new Set(deptRows.map((r) => Number(r.id)));
    }

    return lines.map((line, index) => {
      const lineNo = index + 1;
      const accountId = toPositiveInt(line?.account_id || line?.accountId);
      if (!accountId) throw new HttpError(400, `Line ${lineNo}: expense account is required`);
      const account = accountMap.get(Number(accountId));
      if (!account) throw new HttpError(400, `Line ${lineNo}: expense account is invalid`);

      const qty = toPositiveNumber(line?.qty, 3);
      if (!qty) throw new HttpError(400, `Line ${lineNo}: quantity must be greater than zero`);

      // A GRN records received quantity only; the General Purchase prices it later.
      let rate = 0;
      if (voucherTypeCode !== PURCHASE_VOUCHER_TYPES.goodsReceiptNote) {
        rate = toPositiveNumber(line?.rate, 4);
        if (!rate) throw new HttpError(400, `Line ${lineNo}: rate must be greater than zero`);
      }

      const departmentId = toPositiveInt(line?.department_id || line?.departmentId);
      if (departmentId && !validDepartmentIds.has(departmentId)) {
        throw new HttpError(400, `Line ${lineNo}: selected department is invalid`);
      }

      return {
        line_no: lineNo,
        line_kind: "ACCOUNT",
        account_id: accountId,
        qty: Number(qty.toFixed(3)),
        rate: Number(rate.toFixed(4)),
        amount: Number((qty * rate).toFixed(2)),
        meta: {
          description: normalizeText(line?.description, 500) || null,
          department_id: departmentId || null,
        },
      };
    });
  }

  const itemIds = lines
    .map((line) => toPositiveInt(line?.item_id || line?.itemId))
    .filter(Boolean);
  const uniqueItemIds = [...new Set(itemIds)];
  const itemMap = await fetchRawMaterialMapTx({ trx, itemIds: uniqueItemIds });
  if (itemMap.size !== uniqueItemIds.length)
    throw new HttpError(400, "One or more items are invalid");

  const colorIds = lines
    .map((line) => normalizeColorId(line?.color_id || line?.colorId))
    .filter(Boolean);
  await validateColorIdsTx({ trx, colorIds });
  const sizeIds = lines
    .map((line) => normalizeSizeId(line?.size_id || line?.sizeId))
    .filter(Boolean);
  await validateSizeIdsTx({ trx, sizeIds });
  const rmColorPolicyByItem = await fetchRmColorPolicyByItemTx({
    trx,
    itemIds,
  });
  const rmSizePolicyByItem = await fetchRmSizePolicyByItemTx({ trx, itemIds });
  const sfgVariantKeySet = await fetchSfgVariantKeySetTx({
    trx,
    itemIds: uniqueItemIds,
  });

  return lines.map((line, index) => {
    const lineNo = index + 1;
    const itemId = toPositiveInt(line?.item_id || line?.itemId);
    const item = itemMap.get(Number(itemId));
    if (!item)
      throw new HttpError(400, `Line ${lineNo}: item is invalid`);

    const qty = toPositiveNumber(line?.qty, 3);
    if (!qty)
      throw new HttpError(
        400,
        `Line ${lineNo}: quantity must be greater than zero`,
      );

    const colorId = normalizeColorId(line?.color_id || line?.colorId);
    const colorPolicy = rmColorPolicyByItem.get(Number(itemId));
    if (colorPolicy?.hasAnyRate) {
      const hasAllowedColors = colorPolicy.colorIds.size > 0;
      if (colorId) {
        if (!colorPolicy.colorIds.has(Number(colorId))) {
          throw new HttpError(
            400,
            `Line ${lineNo}: selected color is invalid for selected raw material`,
          );
        }
      } else if (hasAllowedColors && !colorPolicy.hasColorless) {
        throw new HttpError(
          400,
          `Line ${lineNo}: color is required for selected raw material`,
        );
      }
    }

    const sizeId = normalizeSizeId(line?.size_id || line?.sizeId);
    const sizePolicy = rmSizePolicyByItem.get(Number(itemId));
    if (sizePolicy?.hasAnyRate) {
      const hasAllowedSizes = sizePolicy.sizeIds.size > 0;
      if (sizeId) {
        if (!sizePolicy.sizeIds.has(Number(sizeId))) {
          throw new HttpError(
            400,
            `Line ${lineNo}: selected size is invalid for selected raw material`,
          );
        }
      } else if (hasAllowedSizes && !sizePolicy.hasSizeless) {
        throw new HttpError(
          400,
          `Line ${lineNo}: size is required for selected raw material`,
        );
      }
    }

    // SFG items are variant/SKU-tracked: the chosen color/size must resolve to
    // an actual defined SKU (variant) for this semi-finished item. This forces
    // the user to pin down a real variant instead of an arbitrary combination.
    if (String(item.item_type || "").toUpperCase() === "SFG") {
      if (!sfgVariantKeySet.has(sfgVariantKey(itemId, colorId, sizeId))) {
        throw new HttpError(
          400,
          `Line ${lineNo}: selected color/size does not match any defined SKU (variant) for this semi-finished item`,
        );
      }
      // SFG stock is tracked in whole pairs (integer qty_pairs), so fractional
      // quantities cannot be represented in the SKU ledger/balance.
      if (Math.abs(qty - Math.round(qty)) > 0.0005) {
        throw new HttpError(
          400,
          `Line ${lineNo}: semi-finished quantity must be a whole number of pairs`,
        );
      }
    }

    let rate = 0;
    if (voucherTypeCode !== PURCHASE_VOUCHER_TYPES.goodsReceiptNote) {
      rate = toPositiveNumber(line?.rate, 4);
      if (!rate)
        throw new HttpError(
          400,
          `Line ${lineNo}: rate must be greater than zero`,
        );
    }

    const baseUomId = toPositiveInt(item.base_uom_id);
    const inputUomId = toPositiveInt(line?.uom_id || line?.uomId);
    if (!baseUomId)
      throw new HttpError(400, `Line ${lineNo}: item has no base unit`);
    if (inputUomId && inputUomId !== baseUomId)
      throw new HttpError(
        400,
        `Line ${lineNo}: unit must match item base unit`,
      );

    return {
      line_no: lineNo,
      line_kind: "ITEM",
      item_id: Number(itemId),
      uom_id: baseUomId,
      qty: Number(qty.toFixed(3)),
      rate: Number(rate.toFixed(4)),
      amount: Number((qty * rate).toFixed(2)),
      meta: {
        color_id: colorId || undefined,
        size_id: sizeId || undefined,
      },
      item_name: item.name,
      color_id: colorId || null,
      size_id: sizeId || null,
    };
  });
};

// For PR vouchers with mixed line types (RAW_MATERIAL + CONSUMABLE in same voucher).
// Each element in rawLines must have a `line_type` field: "RAW_MATERIAL" or "CONSUMABLE".
const normalizeAndValidateMixedPrLinesTx = async ({ trx, req, rawLines }) => {
  const lines = Array.isArray(rawLines) ? rawLines : [];
  if (!lines.length) throw new HttpError(400, "Voucher lines are required");

  const rmRawLines = [];
  const consumableRawLines = [];
  lines.forEach((line) => {
    const lt = String(line?.line_type || "RAW_MATERIAL").trim().toUpperCase();
    if (lt === "CONSUMABLE") consumableRawLines.push(line);
    else rmRawLines.push(line);
  });

  let nextLineNo = 1;
  const result = [];

  if (rmRawLines.length) {
    const rmLines = await normalizeAndValidateLinesTx({
      trx,
      req,
      voucherTypeCode: PURCHASE_VOUCHER_TYPES.purchaseReturn,
      purchaseCategory: PURCHASE_CATEGORIES.rawMaterial,
      rawLines: rmRawLines,
    });
    rmLines.forEach((line) => {
      result.push({ ...line, line_no: nextLineNo++ });
    });
  }

  if (consumableRawLines.length) {
    const consumableLines = await normalizeAndValidateLinesTx({
      trx,
      req,
      voucherTypeCode: PURCHASE_VOUCHER_TYPES.purchaseReturn,
      purchaseCategory: PURCHASE_CATEGORIES.consumable,
      rawLines: consumableRawLines,
    });
    consumableLines.forEach((line) => {
      result.push({ ...line, line_no: nextLineNo++ });
    });
  }

  return result;
};

const getNextVoucherNoTx = async (trx, branchId, voucherTypeCode) => {
  const latest = await trx("erp.voucher_header")
    .where({ branch_id: branchId, voucher_type_code: voucherTypeCode })
    .max({ value: "voucher_no" })
    .first();
  return Number(latest?.value || 0) + 1;
};
// A GRN line and the General Purchase line that consumes it must describe the same
// thing, but "the same thing" differs per category: raw material is an item variant,
// an asset is a specific asset, a consumable is an expense account. Line kind plus
// meta already encodes this, so the category is derived from the line itself rather
// than trusting the header's purchase_category.
const grnLineCategory = ({ line_kind: lineKind, asset_id: assetId }) =>
  String(lineKind || "ITEM").toUpperCase() === "ITEM"
    ? PURCHASE_CATEGORIES.rawMaterial
    : toPositiveInt(assetId)
      ? PURCHASE_CATEGORIES.asset
      : PURCHASE_CATEGORIES.consumable;

// Identity used to match a GRN line against a purchase line. Keys of different
// categories can never collide, so a mismatched pairing simply finds no partner.
const grnLineIdentityKey = (line) => {
  switch (grnLineCategory(line)) {
    case PURCHASE_CATEGORIES.asset:
      return `AS:${toPositiveInt(line.asset_id) || 0}`;
    case PURCHASE_CATEGORIES.consumable:
      return `CN:${toPositiveInt(line.account_id) || 0}`;
    default:
      return `RM:${toPositiveInt(line.item_id) || 0}:${toPositiveInt(line.color_id) || 0}:${toPositiveInt(line.size_id) || 0}`;
  }
};

// Purchase lines carry asset/account identity on the line itself, GRN pool rows carry
// it alongside pool bookkeeping — both shapes expose the same fields, so one key
// builder serves both sides of the match.
const purchaseLineIdentityKey = (line) =>
  grnLineIdentityKey({
    line_kind: line.line_kind,
    asset_id: line.asset_id ?? line.meta?.asset_id,
    account_id: line.account_id,
    item_id: line.item_id,
    color_id: line.color_id,
    size_id: line.size_id,
  });

// Auto-allocation matcher. Deliberately looser than the payload validator below:
// a purchase line that leaves colour/size blank may draw from any variant of the
// item, which is long-standing raw-material behaviour. Asset and consumable lines
// have a single identity, so for them loose and strict matching coincide.
const grnPoolMatchesPurchaseLine = (pool, line) => {
  const category = grnLineCategory(pool);
  if (category !== grnLineCategory({ line_kind: line.line_kind, asset_id: line.asset_id }))
    return false;

  if (category === PURCHASE_CATEGORIES.asset)
    return toPositiveInt(pool.asset_id) === toPositiveInt(line.asset_id);
  if (category === PURCHASE_CATEGORIES.consumable)
    return toPositiveInt(pool.account_id) === toPositiveInt(line.account_id);

  if (Number(pool.item_id) !== Number(line.item_id)) return false;
  if (line.color_id && toPositiveInt(pool.color_id) !== toPositiveInt(line.color_id))
    return false;
  if (line.size_id && toPositiveInt(pool.size_id) !== toPositiveInt(line.size_id))
    return false;
  return true;
};

const loadOpenGrnPoolsTx = async ({
  trx,
  branchId,
  supplierPartyId = null,
  preferredGrnVoucherNo = null,
  excludePurchaseVoucherId = null,
}) => {
  try {
    let grnLinesQuery = trx("erp.voucher_header as vh")
      .join("erp.purchase_grn_header_ext as ghe", "ghe.voucher_id", "vh.id")
      .join("erp.voucher_line as vl", "vl.voucher_header_id", "vh.id")
      .select(
        "vh.id as grn_voucher_id",
        "vh.voucher_no as grn_voucher_no",
        "vh.voucher_date",
        "ghe.supplier_party_id",
        knex.raw(
          "COALESCE(NULLIF(ghe.supplier_reference_no, ''), NULLIF(vh.book_no, ''), NULL) as grn_reference_no",
        ),
        "vl.id as grn_line_id",
        "vl.line_no as grn_line_no",
        "vl.line_kind",
        "vl.item_id",
        "vl.account_id",
        "vl.qty",
        knex.raw(
          "CASE WHEN coalesce(vl.meta->>'color_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'color_id')::int ELSE NULL END as color_id",
        ),
        knex.raw(
          "CASE WHEN coalesce(vl.meta->>'size_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'size_id')::int ELSE NULL END as size_id",
        ),
        knex.raw(
          "CASE WHEN coalesce(vl.meta->>'asset_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'asset_id')::int ELSE NULL END as asset_id",
        ),
        knex.raw(
          "CASE WHEN coalesce(vl.meta->>'department_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'department_id')::int ELSE NULL END as department_id",
        ),
        knex.raw("NULLIF(vl.meta->>'description', '') as line_description"),
      )
      .where({
        "vh.branch_id": branchId,
        "vh.voucher_type_code": PURCHASE_VOUCHER_TYPES.goodsReceiptNote,
        "vh.status": "APPROVED",
      })
      // ITEM = raw material, ACCOUNT = asset or consumable (distinguished by meta).
      .whereIn("vl.line_kind", ["ITEM", "ACCOUNT"]);

    if (supplierPartyId) {
      grnLinesQuery = grnLinesQuery.andWhere(
        "ghe.supplier_party_id",
        supplierPartyId,
      );
    }

    const grnLines = await grnLinesQuery
      .orderBy("vh.voucher_date", "asc")
      .orderBy("vh.voucher_no", "asc")
      .orderBy("vl.line_no", "asc");
    if (!grnLines.length) return [];

    const grnLineIds = grnLines.map((line) => Number(line.grn_line_id));

    let allocationQuery = trx("erp.purchase_grn_invoice_alloc as a")
      .join("erp.voucher_line as pl", "pl.id", "a.purchase_voucher_line_id")
      .join("erp.voucher_header as pvh", "pvh.id", "pl.voucher_header_id")
      .select("a.grn_voucher_line_id")
      .sum({ qty_allocated: "a.qty_allocated" })
      .whereIn("a.grn_voucher_line_id", grnLineIds)
      .where("pvh.voucher_type_code", PURCHASE_VOUCHER_TYPES.generalPurchase)
      .whereNot("pvh.status", "REJECTED")
      .groupBy("a.grn_voucher_line_id");

    const excludedVoucherId = toPositiveInt(excludePurchaseVoucherId);
    if (excludedVoucherId) {
      allocationQuery = allocationQuery.whereNot("pvh.id", excludedVoucherId);
    }

    const allocationRows = await allocationQuery;
    const allocatedByLineId = new Map(
      allocationRows.map((row) => [
        Number(row.grn_voucher_line_id),
        Number(row.qty_allocated || 0),
      ]),
    );

    const preferredVoucherNo = parseVoucherNo(preferredGrnVoucherNo);
    const pools = grnLines
      .map((line) => {
        const qty = Number(line.qty || 0);
        const allocated = Number(
          allocatedByLineId.get(Number(line.grn_line_id)) || 0,
        );
        const openQty = Number((qty - allocated).toFixed(3));
        const identity = {
          line_kind: String(line.line_kind || "ITEM").toUpperCase(),
          item_id: toPositiveInt(line.item_id),
          account_id: toPositiveInt(line.account_id),
          asset_id: toPositiveInt(line.asset_id),
          color_id: toPositiveInt(line.color_id),
          size_id: toPositiveInt(line.size_id),
        };
        return {
          grn_voucher_id: Number(line.grn_voucher_id),
          grn_voucher_no: Number(line.grn_voucher_no),
          grn_voucher_date: toDateOnly(line.voucher_date),
          supplier_party_id: Number(line.supplier_party_id),
          grn_reference_no: normalizeText(line.grn_reference_no, 120),
          grn_line_id: Number(line.grn_line_id),
          grn_line_no: Number(line.grn_line_no),
          ...identity,
          department_id: toPositiveInt(line.department_id),
          description: normalizeText(line.line_description, 500),
          purchase_category: grnLineCategory(identity),
          identity_key: grnLineIdentityKey(identity),
          open_qty: openQty,
        };
      })
      .filter((line) => line.open_qty > 0);

    pools.sort((a, b) => {
      if (preferredVoucherNo) {
        const ap = a.grn_voucher_no === preferredVoucherNo ? 0 : 1;
        const bp = b.grn_voucher_no === preferredVoucherNo ? 0 : 1;
        if (ap !== bp) return ap - bp;
      }
      if (a.grn_voucher_date !== b.grn_voucher_date)
        return a.grn_voucher_date.localeCompare(b.grn_voucher_date);
      if (a.grn_voucher_no !== b.grn_voucher_no)
        return a.grn_voucher_no - b.grn_voucher_no;
      return a.grn_line_no - b.grn_line_no;
    });

    return pools;
  } catch (err) {
    if (
      isPgUndefinedRelationError(err, "erp.purchase_grn_header_ext") ||
      isPgUndefinedRelationError(err, "erp.purchase_grn_invoice_alloc")
    ) {
      console.error("Error in PurchaseVoucherService:", err);
      return [];
    }
    throw err;
  }
};

const getReferencedGrnMetaTx = async ({ trx, branchId, grnVoucherNo }) => {
  const normalizedGrnVoucherNo = parseVoucherNo(grnVoucherNo);
  if (!normalizedGrnVoucherNo) return { exists: false, referenceNo: null };

  try {
    const row = await trx("erp.voucher_header as vh")
      .leftJoin("erp.purchase_grn_header_ext as ghe", "ghe.voucher_id", "vh.id")
      .select("vh.id", "vh.book_no", "ghe.supplier_reference_no")
      .where({
        "vh.branch_id": branchId,
        "vh.voucher_type_code": PURCHASE_VOUCHER_TYPES.goodsReceiptNote,
        "vh.voucher_no": normalizedGrnVoucherNo,
        "vh.status": "APPROVED",
      })
      .first();

    if (!row) return { exists: false, referenceNo: null };
    return {
      exists: true,
      referenceNo: normalizeText(row.supplier_reference_no || row.book_no, 120),
    };
  } catch (err) {
    if (!isPgUndefinedRelationError(err, "erp.purchase_grn_header_ext"))
      throw err;

    const fallback = await trx("erp.voucher_header as vh")
      .select("vh.id", "vh.book_no")
      .where({
        "vh.branch_id": branchId,
        "vh.voucher_type_code": PURCHASE_VOUCHER_TYPES.goodsReceiptNote,
        "vh.voucher_no": normalizedGrnVoucherNo,
        "vh.status": "APPROVED",
      })
      .first();

    if (!fallback) return { exists: false, referenceNo: null };
    return {
      exists: true,
      referenceNo: normalizeText(fallback.book_no, 120),
    };
  }
};

const buildGrnAllocationPlanTx = async ({
  trx,
  branchId,
  supplierPartyId,
  lines,
  preferredGrnVoucherNo = null,
  excludePurchaseVoucherId = null,
  restrictToPreferredVoucher = false,
}) => {
  const pools = await loadOpenGrnPoolsTx({
    trx,
    branchId,
    supplierPartyId,
    preferredGrnVoucherNo,
    excludePurchaseVoucherId,
  });
  const preferredVoucherNo = parseVoucherNo(preferredGrnVoucherNo);
  const scopedPools =
    preferredVoucherNo && restrictToPreferredVoucher
      ? pools.filter(
          (pool) => Number(pool.grn_voucher_no) === Number(preferredVoucherNo),
        )
      : pools;

  const mutablePools = scopedPools.map((pool) => ({ ...pool }));
  const allocationByLineNo = new Map();

  for (const line of lines) {
    let remainingQty = Number(line.qty || 0);
    const lineAllocations = [];

    for (const pool of mutablePools) {
      if (remainingQty <= 0) break;
      if (!grnPoolMatchesPurchaseLine(pool, line)) continue;
      if (pool.open_qty <= 0) continue;

      const qtyAllocated = Number(
        Math.min(remainingQty, pool.open_qty).toFixed(3),
      );
      if (qtyAllocated <= 0) continue;

      pool.open_qty = Number((pool.open_qty - qtyAllocated).toFixed(3));
      remainingQty = Number((remainingQty - qtyAllocated).toFixed(3));

      lineAllocations.push({
        grn_voucher_line_id: pool.grn_line_id,
        qty_allocated: qtyAllocated,
        unit_rate: Number(line.rate || 0),
        amount: Number((qtyAllocated * Number(line.rate || 0)).toFixed(2)),
      });
    }

    if (remainingQty > 0) {
      throw new HttpError(
        400,
        `Line ${line.line_no}: insufficient unreferenced GRN quantity for ${line.item_name || line.asset_name || "this line"}`,
      );
    }

    allocationByLineNo.set(Number(line.line_no), lineAllocations);
  }

  return allocationByLineNo;
};

const normalizeGrnAllocationsPayload = (raw = null) => {
  if (!raw || typeof raw !== "object") return null;
  const list = Array.isArray(raw.allocations) ? raw.allocations : [];
  return {
    grn_reference_voucher_no: parseVoucherNo(raw.grn_reference_voucher_no),
    allocations: list
      .map((entry) => ({
        line_no: Number(entry?.line_no || 0),
        grn_voucher_line_id: Number(entry?.grn_voucher_line_id || 0),
        qty_allocated: Number(entry?.qty_allocated || 0),
      }))
      .filter(
        (entry) =>
          Number.isInteger(entry.line_no) &&
          entry.line_no > 0 &&
          Number.isInteger(entry.grn_voucher_line_id) &&
          entry.grn_voucher_line_id > 0 &&
          Number.isFinite(entry.qty_allocated) &&
          entry.qty_allocated > 0,
      ),
  };
};

const buildGrnAllocationPlanFromPayloadTx = async ({
  trx,
  branchId,
  supplierPartyId,
  lines,
  grnReferenceVoucherNo,
  rawGrnAllocations,
  excludePurchaseVoucherId = null,
}) => {
  const normalizedPayload = normalizeGrnAllocationsPayload(rawGrnAllocations);
  if (!normalizedPayload?.allocations?.length) return null;
  const payloadReference = parseVoucherNo(
    normalizedPayload.grn_reference_voucher_no,
  );
  if (
    payloadReference &&
    Number(payloadReference) !== Number(grnReferenceVoucherNo)
  ) {
    throw new HttpError(
      400,
      "GRN allocation payload does not match selected GRN reference",
    );
  }

  const pools = await loadOpenGrnPoolsTx({
    trx,
    branchId,
    supplierPartyId,
    preferredGrnVoucherNo: grnReferenceVoucherNo,
    excludePurchaseVoucherId,
  });

  const scopedPools = pools.filter(
    (pool) => Number(pool.grn_voucher_no) === Number(grnReferenceVoucherNo),
  );
  if (!scopedPools.length) {
    throw new HttpError(400, "Selected GRN has no open quantity");
  }

  const lineByNo = new Map(lines.map((line) => [Number(line.line_no), line]));
  const availableByGrnLineId = new Map(
    scopedPools.map((pool) => [
      Number(pool.grn_line_id),
      Number(pool.open_qty || 0),
    ]),
  );
  const allocByGrnLineId = new Map();
  const allocByPurchaseLineNo = new Map();

  normalizedPayload.allocations.forEach((entry) => {
    const purchaseLine = lineByNo.get(Number(entry.line_no));
    if (!purchaseLine) {
      throw new HttpError(
        400,
        `GRN allocation has invalid voucher line no ${entry.line_no}`,
      );
    }

    const pool = scopedPools.find(
      (row) => Number(row.grn_line_id) === Number(entry.grn_voucher_line_id),
    );
    if (!pool) {
      throw new HttpError(
        400,
        `GRN allocation references unavailable GRN line ${entry.grn_voucher_line_id}`,
      );
    }
    // The purchase row was populated from this GRN line, so the two must describe
    // exactly the same item variant / asset / expense account.
    if (pool.identity_key !== purchaseLineIdentityKey(purchaseLine)) {
      throw new HttpError(
        400,
        `Line ${purchaseLine.line_no}: GRN line does not match voucher line`,
      );
    }

    const qtyAllocated = Number(Number(entry.qty_allocated || 0).toFixed(3));
    const usedForGrnLine = Number(
      allocByGrnLineId.get(Number(entry.grn_voucher_line_id)) || 0,
    );
    const nextForGrnLine = Number((usedForGrnLine + qtyAllocated).toFixed(3));
    const available = Number(
      availableByGrnLineId.get(Number(entry.grn_voucher_line_id)) || 0,
    );
    if (nextForGrnLine - available > 0.0005) {
      throw new HttpError(
        400,
        `GRN line ${pool.grn_line_no}: allocated quantity exceeds open quantity`,
      );
    }
    allocByGrnLineId.set(Number(entry.grn_voucher_line_id), nextForGrnLine);

    const list = allocByPurchaseLineNo.get(Number(entry.line_no)) || [];
    list.push({
      grn_voucher_line_id: Number(entry.grn_voucher_line_id),
      qty_allocated: qtyAllocated,
      unit_rate: Number(purchaseLine.rate || 0),
      amount: Number(
        (qtyAllocated * Number(purchaseLine.rate || 0)).toFixed(2),
      ),
    });
    allocByPurchaseLineNo.set(Number(entry.line_no), list);
  });

  for (const line of lines) {
    const list = allocByPurchaseLineNo.get(Number(line.line_no)) || [];
    const allocatedQty = Number(
      list
        .reduce((sum, row) => sum + Number(row.qty_allocated || 0), 0)
        .toFixed(3),
    );
    if (Math.abs(allocatedQty - Number(line.qty || 0)) > 0.0005) {
      throw new HttpError(
        400,
        `Line ${line.line_no}: allocated GRN quantity must match line quantity`,
      );
    }
  }

  return allocByPurchaseLineNo;
};

const deletePurchaseAllocationsByVoucherTx = async ({ trx, voucherId }) => {
  const lineIds = await trx("erp.voucher_line")
    .pluck("id")
    .where({ voucher_header_id: voucherId });

  if (!lineIds.length) return;
  await trx("erp.purchase_grn_invoice_alloc")
    .whereIn("purchase_voucher_line_id", lineIds)
    .del();
};

const insertVoucherLinesTx = async ({ trx, voucherId, lines }) => {
  const lineRows = lines.map((line) => ({
    voucher_header_id: voucherId,
    line_no: line.line_no,
    line_kind: line.line_kind || "ITEM",
    item_id: line.item_id || null,
    sku_id: null,
    account_id: line.account_id || null,
    party_id: null,
    labour_id: null,
    employee_id: null,
    uom_id: line.uom_id || null,
    qty: line.qty,
    rate: line.rate,
    amount: line.amount,
    meta: line.meta || {},
  }));

  return trx("erp.voucher_line").insert(lineRows).returning(["id", "line_no"]);
};

const insertPurchaseAllocationsTx = async ({
  trx,
  insertedLines,
  allocationByLineNo,
}) => {
  if (!insertedLines?.length || !allocationByLineNo?.size) return;

  const lineIdByNo = new Map(
    insertedLines.map((line) => [Number(line.line_no), Number(line.id)]),
  );
  const rows = [];

  for (const [lineNo, allocations] of allocationByLineNo.entries()) {
    const purchaseVoucherLineId = lineIdByNo.get(Number(lineNo));
    if (!purchaseVoucherLineId) continue;

    (allocations || []).forEach((allocation) => {
      rows.push({
        purchase_voucher_line_id: purchaseVoucherLineId,
        grn_voucher_line_id: Number(allocation.grn_voucher_line_id),
        qty_allocated: Number(allocation.qty_allocated),
        unit_rate: Number(allocation.unit_rate || 0),
        amount: Number(allocation.amount || 0),
      });
    });
  }

  if (!rows.length) return;
  await trx("erp.purchase_grn_invoice_alloc").insert(rows);
};

const upsertHeaderExtensionTx = async ({
  trx,
  voucherId,
  voucherTypeCode,
  purchaseCategory = PURCHASE_CATEGORIES.rawMaterial,
  supplierPartyId,
  referenceNo,
  description,
  paymentType = "CREDIT",
  cashPaidAccountId = null,
  returnReason = null,
  grnReferenceVoucherNo = null,
  finalDiscount = 0,
}) => {
  const normalizedPurchaseCategory =
    normalizePurchaseCategory(purchaseCategory);
  if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.goodsReceiptNote) {
    const supportsCategoryColumn = await hasPurchaseHeaderCategoryColumnTx({
      trx,
      tableName: "purchase_grn_header_ext",
    });
    const insertPayload = {
      voucher_id: voucherId,
      supplier_party_id: supplierPartyId,
      supplier_reference_no: referenceNo,
      description,
    };
    if (supportsCategoryColumn) {
      insertPayload.purchase_category = normalizedPurchaseCategory;
    }
    const mergePayload = {
      supplier_party_id: supplierPartyId,
      supplier_reference_no: referenceNo,
      description,
    };
    if (supportsCategoryColumn) {
      mergePayload.purchase_category = normalizedPurchaseCategory;
    }
    await trx("erp.purchase_grn_header_ext")
      .insert(insertPayload)
      .onConflict("voucher_id")
      .merge(mergePayload);
    return;
  }

  if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase) {
    const supportsCategoryColumn = await hasPurchaseHeaderCategoryColumnTx({
      trx,
      tableName: "purchase_invoice_header_ext",
    });
    const normalizedGrnReferenceNo =
      normalizedPurchaseCategory === PURCHASE_CATEGORIES.rawMaterial
        ? grnReferenceVoucherNo
        : null;
    const discountNote = finalDiscount > 0 ? String(Number(finalDiscount.toFixed(2))) : null;
    const insertPayload = {
      voucher_id: voucherId,
      supplier_party_id: supplierPartyId,
      payment_type: paymentType,
      cash_paid_account_id: cashPaidAccountId,
      po_voucher_id: null,
      notes: discountNote,
      grn_reference_voucher_no: normalizedGrnReferenceNo,
    };
    if (supportsCategoryColumn) {
      insertPayload.purchase_category = normalizedPurchaseCategory;
    }
    const mergePayload = {
      supplier_party_id: supplierPartyId,
      payment_type: paymentType,
      cash_paid_account_id: cashPaidAccountId,
      po_voucher_id: null,
      notes: discountNote,
      grn_reference_voucher_no: normalizedGrnReferenceNo,
    };
    if (supportsCategoryColumn) {
      mergePayload.purchase_category = normalizedPurchaseCategory;
    }
    await trx("erp.purchase_invoice_header_ext")
      .insert(insertPayload)
      .onConflict("voucher_id")
      .merge(mergePayload);
    return;
  }

  if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.purchaseReturn) {
    const supportsCategoryColumn = await hasPurchaseHeaderCategoryColumnTx({
      trx,
      tableName: "purchase_return_header_ext",
    });
    const supportsPaymentTypeColumn = await hasPurchaseReturnPaymentTypeColumnTx(trx);
    const supportsNotesColumn = await hasPurchaseReturnNotesColumnTx(trx);
    const normalizedPaymentType = normalizePaymentType(paymentType);
    const normalizedCashAccountId =
      normalizedPaymentType === "CASH" ? (cashPaidAccountId || null) : null;
    const discountNote = finalDiscount > 0 ? String(Number(finalDiscount.toFixed(2))) : null;

    const insertPayload = {
      voucher_id: voucherId,
      supplier_party_id: supplierPartyId,
      reason: returnReason,
    };
    if (supportsCategoryColumn) {
      insertPayload.purchase_category = normalizedPurchaseCategory;
    }
    if (supportsPaymentTypeColumn) {
      insertPayload.payment_type = normalizedPaymentType;
      insertPayload.cash_paid_account_id = normalizedCashAccountId;
    }
    if (supportsNotesColumn) {
      insertPayload.notes = discountNote;
    }
    const mergePayload = {
      supplier_party_id: supplierPartyId,
      reason: returnReason,
    };
    if (supportsCategoryColumn) {
      mergePayload.purchase_category = normalizedPurchaseCategory;
    }
    if (supportsPaymentTypeColumn) {
      mergePayload.payment_type = normalizedPaymentType;
      mergePayload.cash_paid_account_id = normalizedCashAccountId;
    }
    if (supportsNotesColumn) {
      mergePayload.notes = discountNote;
    }
    await trx("erp.purchase_return_header_ext")
      .insert(insertPayload)
      .onConflict("voucher_id")
      .merge(mergePayload);
  }
};

const createApprovalRequest = async ({
  trx,
  req,
  voucherId,
  voucherTypeCode,
  summary,
  oldValue = null,
  newValue = null,
}) => {
  const approvalInsertPayload = {
    branch_id: req.branchId,
    request_type: "VOUCHER",
    entity_type: "VOUCHER",
    entity_id: String(voucherId),
    summary,
    old_value: oldValue,
    new_value: newValue,
    requested_by: req.user.id,
  };
  // De-dupe: a voucher must never accumulate more than one PENDING approval.
  // Refresh an existing pending row in place instead of stacking a duplicate.
  const existingPending = await findPendingVoucherApprovalTx(trx, voucherId);
  // requested_by/_at are deliberately left alone: refreshing a request must not
  // transfer authorship to whoever edited it (and, via the maker != checker
  // CHECK, lock an approver out of deciding it).
  const approvalUpdatePayload = {
    summary,
    old_value: oldValue,
    new_value: newValue,
  };

  if (await hasApprovalRequestVoucherTypeCodeColumnTx(trx)) {
    approvalInsertPayload.voucher_type_code = voucherTypeCode;
    approvalUpdatePayload.voucher_type_code = voucherTypeCode;
  }

  const writeApprovalRow = async () => {
    if (existingPending) {
      await trx("erp.approval_request")
        .where({ id: existingPending.id })
        .update(approvalUpdatePayload);
      return { id: existingPending.id };
    }
    const [inserted] = await trx("erp.approval_request")
      .insert(approvalInsertPayload)
      .returning(["id"]);
    return inserted;
  };

  let row;
  try {
    row = await writeApprovalRow();
  } catch (err) {
    const isMissingVoucherTypeCol =
      String(err?.code || "").trim() === "42703" &&
      String(err?.message || "")
        .toLowerCase()
        .includes("voucher_type_code");
    if (!isMissingVoucherTypeCol) throw err;

    // Schema can be older on some environments; retry without optional column.
    approvalRequestHasVoucherTypeCodeColumn = false;
    delete approvalInsertPayload.voucher_type_code;
    delete approvalUpdatePayload.voucher_type_code;
    row = await writeApprovalRow();
  }

  await logVoucherApprovalWriteTx({
    trx,
    req,
    voucherId,
    voucherTypeCode,
    summary,
    newValue,
    approvalRequestId: row?.id || null,
    existingPending,
    source: "purchase-voucher-service",
  });

  return row?.id || null;
};

const validatePurchaseVoucherPayloadTx = async ({
  trx,
  req,
  voucherTypeCode,
  payload,
  excludePurchaseVoucherId = null,
}) => {
  const voucherDate = toDateOnly(payload.voucher_date);
  if (!voucherDate) throw new HttpError(400, "Voucher date is required");

  let supplierPartyId = null;
  let referenceNo = normalizeText(payload.reference_no, 120);
  const description = normalizeText(
    payload.description || payload.remarks,
    1000,
  );

  // For PR: detect mixed lines (each line carries its own line_type field).
  // If any line has line_type='CONSUMABLE' alongside RAW_MATERIAL lines → MIXED.
  const rawPayloadLines = payload.lines || [];
  const isPrMixed =
    voucherTypeCode === PURCHASE_VOUCHER_TYPES.purchaseReturn &&
    rawPayloadLines.some((l) =>
      String(l?.line_type || "").trim().toUpperCase() === "CONSUMABLE",
    );

  const purchaseCategory = isPrMixed
    ? PURCHASE_CATEGORIES.mixed
    : normalizePurchaseCategory(payload.purchase_category);

  const lines = isPrMixed
    ? await normalizeAndValidateMixedPrLinesTx({
        trx,
        req,
        rawLines: rawPayloadLines,
      })
    : await normalizeAndValidateLinesTx({
        trx,
        req,
        voucherTypeCode,
        purchaseCategory,
        rawLines: rawPayloadLines,
      });

  let paymentType = "CREDIT";
  let cashPaidAccountId = null;
  let grnReferenceVoucherNo = null;
  let grnAllocationsPayload = null;
  let returnReason = null;
  let allocationByLineNo = new Map();

  if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase) {
    paymentType = normalizePaymentType(payload.payment_type);
    if (paymentType === "CASH") {
      cashPaidAccountId = await validateCashAccountTx({
        trx,
        req,
        cashPaidAccountId: payload.cash_paid_account_id,
      });
    }

    const rawGrnReference = String(
      payload.grn_reference_voucher_no || "",
    ).trim();
    grnReferenceVoucherNo = parseVoucherNo(rawGrnReference);
    if (rawGrnReference && !grnReferenceVoucherNo) {
      throw new HttpError(400, "GRN reference is invalid");
    }

    const rawSupplierPartyId = toPositiveInt(payload.supplier_party_id);
    const supplierRequired =
      paymentType !== "CASH" || Boolean(grnReferenceVoucherNo);
    if (supplierRequired) {
      const supplier = await validateSupplierTx({
        trx,
        req,
        supplierPartyId: rawSupplierPartyId,
      });
      supplierPartyId = supplier.id;
    } else if (rawSupplierPartyId) {
      const supplier = await validateSupplierTx({
        trx,
        req,
        supplierPartyId: rawSupplierPartyId,
      });
      supplierPartyId = supplier.id;
    }

    if (!grnReferenceVoucherNo) {
      grnAllocationsPayload = normalizeGrnAllocationsPayload(
        payload.grn_allocations,
      );
      if (grnAllocationsPayload?.allocations?.length) {
        throw new HttpError(
          400,
          "GRN allocations require a selected GRN reference",
        );
      }
    }
    if (grnReferenceVoucherNo) {
      const grnMeta = await getReferencedGrnMetaTx({
        trx,
        branchId: req.branchId,
        grnVoucherNo: grnReferenceVoucherNo,
      });
      if (!grnMeta.exists) {
        throw new HttpError(400, "Selected GRN reference is invalid");
      }
      if (grnMeta.referenceNo) {
        referenceNo = grnMeta.referenceNo;
      }

      if (!supplierPartyId) {
        throw new HttpError(
          400,
          "Supplier is required when GRN reference is selected",
        );
      }
      grnAllocationsPayload = normalizeGrnAllocationsPayload(
        payload.grn_allocations,
      );
      const payloadPlan = await buildGrnAllocationPlanFromPayloadTx({
        trx,
        branchId: req.branchId,
        supplierPartyId,
        lines,
        grnReferenceVoucherNo,
        rawGrnAllocations: grnAllocationsPayload,
        excludePurchaseVoucherId,
      });

      allocationByLineNo =
        payloadPlan ||
        (await buildGrnAllocationPlanTx({
          trx,
          branchId: req.branchId,
          supplierPartyId,
          lines,
          preferredGrnVoucherNo: grnReferenceVoucherNo,
          excludePurchaseVoucherId,
          restrictToPreferredVoucher: true,
        }));
    }
  }

  if (!referenceNo) throw new HttpError(400, "Bill number is required");

  if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.purchaseReturn) {
    if (payload.supplier_party_id) {
      const supplier = await validateSupplierTx({
        trx,
        req,
        supplierPartyId: payload.supplier_party_id,
      });
      supplierPartyId = supplier.id;
    }
    returnReason = normalizeReturnReason(payload.return_reason);
    if (!returnReason)
      throw new HttpError(400, "Purchase return reason is required");
    paymentType = normalizePaymentType(payload.payment_type);
    if (paymentType === "CASH") {
      cashPaidAccountId = await validateCashAccountTx({
        trx,
        req,
        cashPaidAccountId: payload.cash_paid_account_id,
      });
    }
  } else if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.goodsReceiptNote) {
    const supplier = await validateSupplierTx({
      trx,
      req,
      supplierPartyId: payload.supplier_party_id,
    });
    supplierPartyId = supplier.id;
  }

  let finalDiscount = 0;
  if (
    voucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase ||
    voucherTypeCode === PURCHASE_VOUCHER_TYPES.purchaseReturn
  ) {
    const rawDiscount = payload.final_discount ?? 0;
    const discount = Number(rawDiscount);
    if (
      !["string", "number"].includes(typeof rawDiscount) ||
      !Number.isFinite(discount) ||
      discount < 0
    ) {
      throw new HttpError(
        400,
        resolveTranslation(resolveLocale(req?.locale), "error_invalid_value"),
      );
    }
    finalDiscount = Number(discount.toFixed(2));
  }

  return {
    voucherDate,
    purchaseCategory,
    supplierPartyId,
    referenceNo,
    description,
    paymentType,
    cashPaidAccountId,
    returnReason,
    grnReferenceVoucherNo,
    grnAllocationsPayload,
    lines,
    allocationByLineNo,
    finalDiscount,
  };
};

const createPurchaseVoucher = async ({
  req,
  voucherTypeCode,
  scopeKey,
  payload,
}) => {
  if (!req?.user?.id) throw new HttpError(401, "Not authenticated");
  if (!req.branchId) throw new HttpError(400, "Branch context is required");

  const canCreate = canDo(req, "VOUCHER", scopeKey, "create");
  const canApprove = canApproveVoucherAction(req, scopeKey);
  const remarksFields = await prepareVoucherRemarksFields(knex, payload?.description || payload?.remarks);

  const result = await knex.transaction(async (trx) => {
    const validated = await validatePurchaseVoucherPayloadTx({
      trx,
      req,
      voucherTypeCode,
      payload,
    });
    const voucherNo = await getNextVoucherNoTx(
      trx,
      req.branchId,
      voucherTypeCode,
    );
    const policyRequiresApproval = await requiresApprovalForAction(
      trx,
      voucherTypeCode,
      "create",
    );
    const negativeStockRouting = await resolveNegativeStockRoutingTx({
      trx,
      voucherTypeCode,
      canApproveVoucherAction: canApprove,
      detectRisk: () =>
        collectPurchaseNegativeStockShortfallsTx({
          trx,
          req,
          voucherTypeCode,
          validated,
        }),
    });
    const queuedForApproval =
      !canCreate ||
      (policyRequiresApproval && !canApprove) ||
      negativeStockRouting.queueForApproval;

    const [header] = await trx("erp.voucher_header")
      .insert({
        voucher_type_code: voucherTypeCode,
        voucher_no: voucherNo,
        branch_id: req.branchId,
        voucher_date: validated.voucherDate,
        book_no: validated.referenceNo,
        status: queuedForApproval ? "PENDING" : "APPROVED",
        created_by: req.user.id,
        approved_by: queuedForApproval ? null : req.user.id,
        approved_at: queuedForApproval ? null : trx.fn.now(),
        remarks: validated.description,
        ...remarksFields,
      })
      .returning(["id", "voucher_no", "status"]);

    await upsertHeaderExtensionTx({
      trx,
      voucherId: header.id,
      voucherTypeCode,
      purchaseCategory: validated.purchaseCategory,
      supplierPartyId: validated.supplierPartyId,
      referenceNo: validated.referenceNo,
      description: validated.description,
      paymentType: validated.paymentType,
      cashPaidAccountId: validated.cashPaidAccountId,
      returnReason: validated.returnReason,
      grnReferenceVoucherNo: validated.grnReferenceVoucherNo,
      finalDiscount: validated.finalDiscount,
    });

    const insertedLines = await insertVoucherLinesTx({
      trx,
      voucherId: header.id,
      lines: validated.lines,
    });

    if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase) {
      await insertPurchaseAllocationsTx({
        trx,
        insertedLines,
        allocationByLineNo: validated.allocationByLineNo,
      });
    }

    if (!queuedForApproval) {
      await syncVoucherGlPostingTx({ trx, voucherId: header.id });
      await syncPurchaseVoucherStockTx({
        trx,
        voucherId: header.id,
        voucherTypeCode,
      });
    }

    let approvalRequestId = null;
    if (queuedForApproval) {
      approvalRequestId = await createApprovalRequest({
        trx,
        req,
        voucherId: header.id,
        voucherTypeCode,
        summary: `${voucherTypeCode} #${header.voucher_no}`,
        newValue: {
          voucher_type_code: voucherTypeCode,
          voucher_no: header.voucher_no,
          voucher_date: validated.voucherDate,
          purchase_category: validated.purchaseCategory,
          reference_no: validated.referenceNo,
          description: validated.description,
          supplier_party_id: validated.supplierPartyId,
          payment_type: validated.paymentType,
          cash_paid_account_id: validated.cashPaidAccountId,
          final_discount: validated.finalDiscount,
          return_reason: validated.returnReason,
          grn_reference_voucher_no: validated.grnReferenceVoucherNo,
          grn_allocations: validated.grnAllocationsPayload || null,
          lines: validated.lines,
          permission_reroute: !canCreate,
          negative_stock_approval_reroute:
            negativeStockRouting.negativeStockApprovalReroute,
          approval_reason: negativeStockRouting.approvalReason,
        },
      });
    }

    return {
      id: header.id,
      voucherNo: header.voucher_no,
      status: header.status,
      approvalRequestId,
      queuedForApproval,
      permissionReroute: !canCreate,
      negativeStockApprovalReroute:
        negativeStockRouting.negativeStockApprovalReroute,
      approvalReason: negativeStockRouting.approvalReason,
    };
  });

  queueAuditLog(req, {
    entityType: "VOUCHER",
    entityId: result.id,
    action: "CREATE",
    voucherTypeCode,
    context: {
      voucher_no: result.voucherNo,
      status: result.status,
      approval_request_id: result.approvalRequestId || null,
    },
  });

  return result;
};
const updatePurchaseVoucher = async ({
  req,
  voucherId,
  voucherTypeCode,
  scopeKey,
  payload,
}) => {
  if (!req?.user?.id) throw new HttpError(401, "Not authenticated");
  if (!req.branchId) throw new HttpError(400, "Branch context is required");

  const normalizedVoucherId = toPositiveInt(voucherId);
  if (!normalizedVoucherId) throw new HttpError(400, "Invalid voucher id");

  const canEdit = canDo(req, "VOUCHER", scopeKey, "edit");
  const canApprove = canApproveVoucherAction(req, scopeKey);
  const remarksFields = await prepareVoucherRemarksFields(knex, payload?.description || payload?.remarks);

  const result = await knex.transaction(async (trx) => {
    const existing = await trx("erp.voucher_header")
      .select(
        "id",
        "voucher_no",
        "status",
        "voucher_date",
        "book_no",
        "remarks",
      )
      .where({
        id: normalizedVoucherId,
        branch_id: req.branchId,
        voucher_type_code: voucherTypeCode,
      })
      .first();
    if (!existing) throw new HttpError(404, "Voucher not found");
    if (existing.status === "REJECTED")
      throw new HttpError(400, "Deleted voucher cannot be edited");

    const validated = await validatePurchaseVoucherPayloadTx({
      trx,
      req,
      voucherTypeCode,
      payload,
      excludePurchaseVoucherId: normalizedVoucherId,
    });

    const policyRequiresApproval = await requiresApprovalForAction(
      trx,
      voucherTypeCode,
      "edit",
    );
    const negativeStockRouting = await resolveNegativeStockRoutingTx({
      trx,
      voucherTypeCode,
      canApproveVoucherAction: canApprove,
      detectRisk: () =>
        collectPurchaseNegativeStockShortfallsTx({
          trx,
          req,
          voucherTypeCode,
          validated,
          existingVoucherId: existing.id,
        }),
    });
    const queuedForApproval =
      !canEdit ||
      (policyRequiresApproval && !canApprove) ||
      negativeStockRouting.queueForApproval;

    const updatePayload = {
      action: "update",
      voucher_id: existing.id,
      voucher_no: existing.voucher_no,
      voucher_type_code: voucherTypeCode,
      voucher_date: validated.voucherDate,
      purchase_category: validated.purchaseCategory,
      reference_no: validated.referenceNo,
      description: validated.description,
      ...remarksFields,
      supplier_party_id: validated.supplierPartyId,
      payment_type: validated.paymentType,
      cash_paid_account_id: validated.cashPaidAccountId,
      final_discount: validated.finalDiscount,
      return_reason: validated.returnReason,
      grn_reference_voucher_no: validated.grnReferenceVoucherNo,
      grn_allocations: validated.grnAllocationsPayload || null,
      lines: validated.lines,
      permission_reroute: !canEdit,
      negative_stock_approval_reroute:
        negativeStockRouting.negativeStockApprovalReroute,
      approval_reason: negativeStockRouting.approvalReason,
    };

    if (queuedForApproval) {
      const approvalRequestId = await createApprovalRequest({
        trx,
        req,
        voucherId: existing.id,
        voucherTypeCode,
        summary: `UPDATE ${voucherTypeCode} #${existing.voucher_no}`,
        oldValue: {
          voucher_date: existing.voucher_date,
          reference_no: existing.book_no,
          description: existing.remarks,
          status: existing.status,
        },
        newValue: updatePayload,
      });

      return {
        id: existing.id,
        voucherNo: existing.voucher_no,
        status: existing.status,
        approvalRequestId,
        queuedForApproval: true,
        permissionReroute: !canEdit,
        negativeStockApprovalReroute:
          negativeStockRouting.negativeStockApprovalReroute,
        approvalReason: negativeStockRouting.approvalReason,
        updated: false,
      };
    }

    await trx("erp.voucher_header").where({ id: existing.id }).update({
      voucher_date: validated.voucherDate,
      book_no: validated.referenceNo,
      remarks: validated.description,
      ...voucherRemarksUpdateFields(trx, validated.description, remarksFields),
      status: "APPROVED",
      approved_by: req.user.id,
      approved_at: trx.fn.now(),
    });

    // Confirmed directly on the voucher screen: resolve any lingering PENDING
    // approval so it moves to the Approved tab instead of orphaning on Pending.
    await resolvePendingVoucherApprovalsTx({
      trx,
      voucherId: existing.id,
      decidedBy: req.user.id,
      status: "APPROVED",
    });

    if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase) {
      await deletePurchaseAllocationsByVoucherTx({
        trx,
        voucherId: existing.id,
      });
    }

    await upsertHeaderExtensionTx({
      trx,
      voucherId: existing.id,
      voucherTypeCode,
      purchaseCategory: validated.purchaseCategory,
      supplierPartyId: validated.supplierPartyId,
      referenceNo: validated.referenceNo,
      description: validated.description,
      paymentType: validated.paymentType,
      cashPaidAccountId: validated.cashPaidAccountId,
      returnReason: validated.returnReason,
      grnReferenceVoucherNo: validated.grnReferenceVoucherNo,
      finalDiscount: validated.finalDiscount,
    });

    await trx("erp.voucher_line")
      .where({ voucher_header_id: existing.id })
      .del();
    const insertedLines = await insertVoucherLinesTx({
      trx,
      voucherId: existing.id,
      lines: validated.lines,
    });

    if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase) {
      await insertPurchaseAllocationsTx({
        trx,
        insertedLines,
        allocationByLineNo: validated.allocationByLineNo,
      });
    }

    await syncVoucherGlPostingTx({ trx, voucherId: existing.id });
    await syncPurchaseVoucherStockTx({
      trx,
      voucherId: existing.id,
      voucherTypeCode,
    });

    return {
      id: existing.id,
      voucherNo: existing.voucher_no,
      status: "APPROVED",
      approvalRequestId: null,
      queuedForApproval: false,
      permissionReroute: false,
      updated: true,
    };
  });

  queueAuditLog(req, {
    entityType: "VOUCHER",
    entityId: result.id,
    action: "UPDATE",
    voucherTypeCode,
    context: {
      voucher_no: result.voucherNo,
      status: result.status,
      approval_request_id: result.approvalRequestId || null,
      updated: result.updated === true,
    },
  });

  return result;
};

const applyPurchaseVoucherDeletePayloadTx = async ({
  trx,
  voucherId,
  voucherTypeCode,
  approverId,
  allowNegativeRollback = false,
}) => {
  const normalizedVoucherId = toPositiveInt(voucherId);
  if (!normalizedVoucherId) throw new HttpError(400, "Invalid voucher id");

  const existing = await trx("erp.voucher_header")
    .select("id", "status")
    .where({ id: normalizedVoucherId, voucher_type_code: voucherTypeCode })
    .first();
  if (!existing) throw new HttpError(404, "Voucher not found");
  if (String(existing.status || "").toUpperCase() === "REJECTED") return;

  await trx("erp.voucher_header").where({ id: normalizedVoucherId }).update({
    status: "REJECTED",
    approved_by: approverId,
    approved_at: trx.fn.now(),
  });

  await syncVoucherGlPostingTx({ trx, voucherId: normalizedVoucherId });
  await syncPurchaseVoucherStockTx({
    trx,
    voucherId: normalizedVoucherId,
    voucherTypeCode,
    allowNegativeRollback,
  });
};

const deletePurchaseVoucher = async ({
  req,
  voucherId,
  voucherTypeCode,
  scopeKey,
}) => {
  if (!req?.user?.id) throw new HttpError(401, "Not authenticated");
  if (!req.branchId) throw new HttpError(400, "Branch context is required");

  const normalizedVoucherId = toPositiveInt(voucherId);
  if (!normalizedVoucherId) throw new HttpError(400, "Invalid voucher id");

  const canDelete = canDo(req, "VOUCHER", scopeKey, "hard_delete");
  const canApprove = canApproveVoucherAction(req, scopeKey);

  const result = await knex.transaction(async (trx) => {
    const existing = await trx("erp.voucher_header")
      .select("id", "voucher_no", "status")
      .where({
        id: normalizedVoucherId,
        branch_id: req.branchId,
        voucher_type_code: voucherTypeCode,
      })
      .first();
    if (!existing) throw new HttpError(404, "Voucher not found");
    if (existing.status === "REJECTED")
      throw new HttpError(400, "Voucher already deleted");

    const policyRequiresApproval = await requiresApprovalForAction(
      trx,
      voucherTypeCode,
      "delete",
    );
    // A delete reverses whatever the voucher posted: for PI/GRN that pulls received
    // material back out, which goes short once it has been consumed downstream.
    const negativeStockRouting = await resolveNegativeStockRoutingTx({
      trx,
      voucherTypeCode,
      canApproveVoucherAction: canApprove,
      detectRisk: () =>
        collectPurchaseReversalShortfallsTx({
          trx,
          branchId: req.branchId,
          voucherId: existing.id,
        }),
    });
    const queuedForApproval =
      !canDelete ||
      (policyRequiresApproval && !canApprove) ||
      negativeStockRouting.queueForApproval;

    if (queuedForApproval) {
      const approvalRequestId = await createApprovalRequest({
        trx,
        req,
        voucherId: existing.id,
        voucherTypeCode,
        summary: `DELETE ${voucherTypeCode} #${existing.voucher_no}`,
        oldValue: { status: existing.status },
        newValue: {
          action: "delete",
          voucher_id: existing.id,
          voucher_no: existing.voucher_no,
          voucher_type_code: voucherTypeCode,
          permission_reroute: !canDelete,
          negative_stock_approval_reroute:
            negativeStockRouting.negativeStockApprovalReroute,
          approval_reason: negativeStockRouting.approvalReason,
        },
      });

      return {
        id: existing.id,
        voucherNo: existing.voucher_no,
        status: existing.status,
        approvalRequestId,
        queuedForApproval: true,
        permissionReroute: !canDelete,
        negativeStockApprovalReroute:
          negativeStockRouting.negativeStockApprovalReroute,
        approvalReason: negativeStockRouting.approvalReason,
        deleted: false,
      };
    }

    await applyPurchaseVoucherDeletePayloadTx({
      trx,
      voucherId: existing.id,
      voucherTypeCode,
      approverId: req.user.id,
      allowNegativeRollback: canForceStockRollback(req),
    });

    // Deleted directly: resolve any lingering PENDING approval to REJECTED so it
    // leaves the Pending Approvals page.
    await resolvePendingVoucherApprovalsTx({
      trx,
      voucherId: existing.id,
      decidedBy: req.user.id,
      status: "REJECTED",
    });

    return {
      id: existing.id,
      voucherNo: existing.voucher_no,
      status: "REJECTED",
      approvalRequestId: null,
      queuedForApproval: false,
      permissionReroute: false,
      deleted: true,
    };
  });

  queueAuditLog(req, {
    entityType: "VOUCHER",
    entityId: result.id,
    action: "DELETE",
    voucherTypeCode,
    context: {
      voucher_no: result.voucherNo,
      status: result.status,
      approval_request_id: result.approvalRequestId || null,
      deleted: result.deleted === true,
    },
  });

  return result;
};

const loadPurchaseVoucherOptions = async (req) => {
  const useUr = resolveLocale(req?.locale || req?.res?.locals?.locale) === "ur";
  const getLocalizedName = (row, fallbackId) =>
    useUr
      ? String(row?.name_ur || row?.name || fallbackId || "").trim()
      : String(row?.name || row?.name_ur || fallbackId || "").trim();

  let supplierQuery = knex("erp.parties as p")
    .select("p.id", "p.code", "p.name", "p.name_ur")
    .where({ "p.is_active": true })
    .whereRaw("upper(coalesce(p.party_type::text, '')) in ('SUPPLIER','BOTH')");
  supplierQuery = supplierQuery.where(function wherePartyScope() {
    this.where("p.branch_id", req.branchId).orWhereExists(
      function wherePartyBranchMap() {
        this.select(1)
          .from("erp.party_branch as pb")
          .whereRaw("pb.party_id = p.id")
          .andWhere("pb.branch_id", req.branchId);
      },
    );
  });

  const cashAccountQuery = knex("erp.accounts as a")
    .leftJoin(
      "erp.account_posting_classes as apc",
      "apc.id",
      "a.posting_class_id",
    )
    .select("a.id", "a.code", "a.name", "apc.code as posting_class_code")
    .where({ "a.is_active": true })
    .whereExists(function branchAccess() {
      this.select(1)
        .from("erp.account_branch as ab")
        .whereRaw("ab.account_id = a.id")
        .andWhere("ab.branch_id", req.branchId);
    })
    .whereRaw("lower(coalesce(apc.code, '')) in ('cash','bank')");

  const expenseAccountQuery = knex("erp.accounts as a")
    .leftJoin(
      "erp.account_posting_classes as apc",
      "apc.id",
      "a.posting_class_id",
    )
    .select("a.id", "a.code", "a.name")
    .where({ "a.is_active": true })
    .whereExists(function branchAccess() {
      this.select(1)
        .from("erp.account_branch as ab")
        .whereRaw("ab.account_id = a.id")
        .andWhere("ab.branch_id", req.branchId);
    })
    .whereRaw("lower(coalesce(apc.code, '')) not in ('cash','bank')");

  const [
    suppliers,
    rawMaterials,
    assets,
    colors,
    sizes,
    cashAccounts,
    expenseAccounts,
    openGrnPool,
    rmRateRows,
    departments,
    sfgVariantRows,
  ] = await Promise.all([
    supplierQuery.orderBy("p.name", "asc"),
    knex("erp.items as i")
      .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
      .select(
        "i.id",
        "i.code",
        "i.name",
        "i.name_ur",
        "i.item_type",
        "i.base_uom_id",
        "u.code as base_uom_code",
        "u.name as base_uom_name",
      )
      .where({ "i.is_active": true })
      .whereRaw("upper(coalesce(i.item_type::text, '')) IN ('RM', 'SFG')")
      .orderBy("i.name", "asc"),
    (async () => {
      const assetColumns = await getAssetColumnSupportTx(knex);
      const displayNameExpr =
        String(req?.locale || "en").toLowerCase() === "ur" &&
        assetColumns.name_ur
          ? "COALESCE(a.name_ur, a.name, a.description, a.asset_code) as asset_name"
          : assetColumns.name
            ? "COALESCE(a.name, a.description, a.asset_code) as asset_name"
            : "COALESCE(a.description, a.asset_code) as asset_name";
      return knex("erp.assets as a")
        .leftJoin(
          "erp.asset_type_registry as atr",
          "atr.code",
          "a.asset_type_code",
        )
        .select(
          "a.id",
          "a.asset_type_code",
          knex.raw(displayNameExpr),
          "atr.name as asset_type_name",
        )
        .where({ "a.is_active": true })
        .where(function whereAssetScope() {
          this.whereNull("a.home_branch_id").orWhere(
            "a.home_branch_id",
            req.branchId,
          );
        })
        .orderBy("asset_name", "asc");
    })(),
    knex("erp.colors as c")
      .select("c.id", "c.name", "c.name_ur")
      .where({ "c.is_active": true })
      .orderBy("c.name", "asc"),
    knex("erp.sizes as s")
      .select("s.id", "s.name", "s.name_ur")
      .where({ "s.is_active": true })
      .orderBy("s.name", "asc"),
    cashAccountQuery.orderBy("a.name", "asc"),
    expenseAccountQuery.orderBy("a.name", "asc"),
    knex.transaction(async (trx) =>
      loadOpenGrnPoolsTx({ trx, branchId: req.branchId }),
    ),
    knex("erp.rm_purchase_rates as r")
      .join("erp.items as i", "i.id", "r.rm_item_id")
      .leftJoin("erp.colors as c", "c.id", "r.color_id")
      .leftJoin("erp.sizes as s", "s.id", "r.size_id")
      .select(
        "r.rm_item_id",
        "r.color_id",
        "c.name as color_name",
        "c.name_ur as color_name_ur",
        "r.size_id",
        "s.name as size_name",
        "s.name_ur as size_name_ur",
        "r.purchase_rate",
      )
      .where({ "r.is_active": true, "i.is_active": true })
      .whereRaw("upper(coalesce(i.item_type::text, '')) IN ('RM', 'SFG')")
      .orderBy("r.rm_item_id", "asc"),
    knex("erp.departments")
      .select("id", "name", "name_ur")
      .where({ is_active: true })
      .orderBy("name", "asc"),
    // Active SFG variants (with an active SKU) so the form can constrain the
    // color/size selectors of an SFG line to real, defined variants only.
    knex("erp.variants as v")
      .join("erp.items as i", "i.id", "v.item_id")
      .join("erp.skus as k", "k.variant_id", "v.id")
      .leftJoin("erp.colors as c", "c.id", "v.color_id")
      .leftJoin("erp.sizes as s", "s.id", "v.size_id")
      .select(
        "v.item_id",
        "v.color_id",
        "c.name as color_name",
        "c.name_ur as color_name_ur",
        "v.size_id",
        "s.name as size_name",
        "s.name_ur as size_name_ur",
      )
      .whereRaw("upper(coalesce(i.item_type::text, '')) = 'SFG'")
      .where({ "v.is_active": true, "k.is_active": true, "i.is_active": true })
      .orderBy("v.item_id", "asc"),
  ]);

  const masterColorNameById = new Map(
    (colors || []).map((row) => [Number(row.id), getLocalizedName(row, row.id)]),
  );
  const masterSizeNameById = new Map(
    (sizes || []).map((row) => [Number(row.id), getLocalizedName(row, row.id)]),
  );
  const rawMaterialColorPolicyByItem = {};
  const rawMaterialSizePolicyByItem = {};
  const rawMaterialRatesByItem = {};
  rmRateRows.forEach((row) => {
    const itemId = Number(row.rm_item_id);
    if (!itemId) return;
    const key = String(itemId);
    if (!rawMaterialColorPolicyByItem[key]) {
      rawMaterialColorPolicyByItem[key] = {
        hasAnyRate: true,
        hasColorless: false,
        colors: [],
      };
    }
    if (!rawMaterialSizePolicyByItem[key]) {
      rawMaterialSizePolicyByItem[key] = {
        hasAnyRate: true,
        hasSizeless: false,
        sizes: [],
      };
    }
    if (!rawMaterialRatesByItem[key]) {
      rawMaterialRatesByItem[key] = [];
    }

    const colorId = toPositiveInt(row.color_id);
    if (!colorId) {
      rawMaterialColorPolicyByItem[key].hasColorless = true;
    } else {
      const existingColor = rawMaterialColorPolicyByItem[key].colors.some(
        (entry) => Number(entry.id) === Number(colorId),
      );
      if (!existingColor) {
        rawMaterialColorPolicyByItem[key].colors.push({
          id: Number(colorId),
          name:
            (useUr ? row.color_name_ur : row.color_name) ||
            row.color_name ||
            row.color_name_ur ||
            masterColorNameById.get(Number(colorId)) ||
            String(colorId),
        });
      }
    }

    const sizeId = toPositiveInt(row.size_id);
    if (!sizeId) {
      rawMaterialSizePolicyByItem[key].hasSizeless = true;
    } else {
      const existingSize = rawMaterialSizePolicyByItem[key].sizes.some(
        (entry) => Number(entry.id) === Number(sizeId),
      );
      if (!existingSize) {
        rawMaterialSizePolicyByItem[key].sizes.push({
          id: Number(sizeId),
          name:
            (useUr ? row.size_name_ur : row.size_name) ||
            row.size_name ||
            row.size_name_ur ||
            masterSizeNameById.get(Number(sizeId)) ||
            String(sizeId),
        });
      }
    }

    const purchaseRate = Number(row.purchase_rate || 0);
    if (Number.isFinite(purchaseRate) && purchaseRate > 0) {
      rawMaterialRatesByItem[key].push({
        color_id: toPositiveInt(row.color_id),
        size_id: toPositiveInt(row.size_id),
        purchase_rate: Number(purchaseRate.toFixed(4)),
      });
    }
  });
  Object.values(rawMaterialColorPolicyByItem).forEach((entry) => {
    entry.colors.sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || "")),
    );
  });
  Object.values(rawMaterialSizePolicyByItem).forEach((entry) => {
    entry.sizes.sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || "")),
    );
  });

  // { [sfgItemId]: { combos: [{color_id, size_id}], colors: [{id,name}],
  //   sizes: [{id,name}], hasColorless, hasSizeless } }
  // Drives client-side constraint of SFG color/size selectors to real variants.
  const sfgVariantsByItem = {};
  (sfgVariantRows || []).forEach((row) => {
    const itemId = Number(row.item_id);
    if (!itemId) return;
    const key = String(itemId);
    if (!sfgVariantsByItem[key]) {
      sfgVariantsByItem[key] = {
        combos: [],
        colors: [],
        sizes: [],
        hasColorless: false,
        hasSizeless: false,
      };
    }
    const entry = sfgVariantsByItem[key];
    const colorId = toPositiveInt(row.color_id);
    const sizeId = toPositiveInt(row.size_id);
    entry.combos.push({ color_id: colorId || null, size_id: sizeId || null });
    if (colorId) {
      if (!entry.colors.some((c) => Number(c.id) === colorId)) {
        entry.colors.push({
          id: colorId,
          name:
            (useUr ? row.color_name_ur : row.color_name) ||
            row.color_name ||
            row.color_name_ur ||
            masterColorNameById.get(colorId) ||
            String(colorId),
        });
      }
    } else {
      entry.hasColorless = true;
    }
    if (sizeId) {
      if (!entry.sizes.some((s) => Number(s.id) === sizeId)) {
        entry.sizes.push({
          id: sizeId,
          name:
            (useUr ? row.size_name_ur : row.size_name) ||
            row.size_name ||
            row.size_name_ur ||
            masterSizeNameById.get(sizeId) ||
            String(sizeId),
        });
      }
    } else {
      entry.hasSizeless = true;
    }
  });
  Object.values(sfgVariantsByItem).forEach((entry) => {
    entry.colors.sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || "")),
    );
    entry.sizes.sort((a, b) =>
      String(a.name || "").localeCompare(String(b.name || "")),
    );
  });

  const supplierNameById = new Map(
    (suppliers || []).map((row) => [Number(row.id), row.name || ""]),
  );
  const rawMaterialNameById = new Map(
    (rawMaterials || []).map((row) => [Number(row.id), row.name || ""]),
  );
  const rawMaterialNameUrById = new Map(
    (rawMaterials || []).map((row) => [Number(row.id), row.name_ur || ""]),
  );
  const colorLabelById = new Map(
    (colors || []).map((row) => [
      Number(row.id),
      useUr ? row.name_ur || row.name || "" : row.name || row.name_ur || "",
    ]),
  );
  const sizeLabelById = new Map(
    (sizes || []).map((row) => [
      Number(row.id),
      useUr ? row.name_ur || row.name || "" : row.name || row.name_ur || "",
    ]),
  );
  const assetLabelById = new Map(
    (assets || []).map((row) => [
      Number(row.id),
      {
        name: row.asset_name || "",
        type_name: row.asset_type_name || "",
        type_code: String(row.asset_type_code || "").toUpperCase(),
      },
    ]),
  );
  const expenseAccountNameById = new Map(
    (expenseAccounts || []).map((row) => [Number(row.id), row.name || ""]),
  );
  const departmentNameById = new Map(
    (departments || []).map((row) => [Number(row.id), row.name || ""]),
  );
  // What a GRN pool row is "called" depends on its category — used for both the
  // per-voucher summary line and the picker's primary column.
  const grnPoolRowLabel = (row) => {
    if (row.purchase_category === PURCHASE_CATEGORIES.asset)
      return (
        assetLabelById.get(Number(row.asset_id))?.name || `#${Number(row.asset_id)}`
      );
    if (row.purchase_category === PURCHASE_CATEGORIES.consumable)
      return (
        expenseAccountNameById.get(Number(row.account_id)) ||
        `#${Number(row.account_id)}`
      );
    return (
      (useUr
        ? rawMaterialNameUrById.get(Number(row.item_id))
        : rawMaterialNameById.get(Number(row.item_id))) ||
      rawMaterialNameById.get(Number(row.item_id)) ||
      rawMaterialNameUrById.get(Number(row.item_id)) ||
      `#${Number(row.item_id)}`
    );
  };
  const grnHeaderMap = new Map();
  openGrnPool.forEach((row) => {
    const key = Number(row.grn_voucher_id);
    const current = grnHeaderMap.get(key) || {
      id: Number(row.grn_voucher_id),
      voucher_no: Number(row.grn_voucher_no),
      voucher_date: row.grn_voucher_date,
      supplier_party_id: Number(row.supplier_party_id),
      grn_reference_no: row.grn_reference_no || "",
      purchase_category: row.purchase_category,
      open_qty: 0,
      open_qty_by_label: new Map(),
    };
    const openQty = Number(row.open_qty || 0);
    current.open_qty = Number((current.open_qty + openQty).toFixed(3));
    if (openQty > 0) {
      const label = grnPoolRowLabel(row);
      const prevQty = Number(current.open_qty_by_label.get(label) || 0);
      current.open_qty_by_label.set(
        label,
        Number((prevQty + openQty).toFixed(3)),
      );
    }
    grnHeaderMap.set(key, current);
  });

  const openGrnHeaders = [...grnHeaderMap.values()]
    .map((header) => {
      const itemParts = [...header.open_qty_by_label.entries()]
        .sort((a, b) =>
          String(a[0]).toLowerCase().localeCompare(String(b[0]).toLowerCase()),
        )
        .map(([label, qty]) => `${label} ${Number(qty || 0).toFixed(3)}`);
      return {
        id: header.id,
        voucher_no: header.voucher_no,
        voucher_date: header.voucher_date,
        supplier_party_id: header.supplier_party_id,
        supplier_name:
          supplierNameById.get(Number(header.supplier_party_id)) || "",
        reference_no: header.grn_reference_no || "",
        purchase_category: header.purchase_category,
        open_qty: Number(header.open_qty || 0),
        items_summary: itemParts.join(", "),
      };
    })
    .sort((a, b) => b.voucher_no - a.voucher_no);

  const openGrnLines = openGrnPool
    .map((row) => ({
      grn_voucher_id: Number(row.grn_voucher_id),
      grn_voucher_no: Number(row.grn_voucher_no),
      grn_voucher_date: row.grn_voucher_date,
      supplier_party_id: Number(row.supplier_party_id),
      supplier_name: supplierNameById.get(Number(row.supplier_party_id)) || "",
      reference_no: row.grn_reference_no || "",
      grn_line_id: Number(row.grn_line_id),
      grn_line_no: Number(row.grn_line_no),
      purchase_category: row.purchase_category,
      item_id: toPositiveInt(row.item_id),
      item_name: grnPoolRowLabel(row),
      item_name_ur:
        row.purchase_category === PURCHASE_CATEGORIES.rawMaterial
          ? rawMaterialNameUrById.get(Number(row.item_id)) || ""
          : "",
      asset_id: toPositiveInt(row.asset_id),
      asset_type_code:
        assetLabelById.get(Number(row.asset_id))?.type_code || "",
      asset_type_name:
        assetLabelById.get(Number(row.asset_id))?.type_name || "",
      account_id: toPositiveInt(row.account_id),
      department_id: toPositiveInt(row.department_id),
      department_name: toPositiveInt(row.department_id)
        ? departmentNameById.get(Number(row.department_id)) || ""
        : "",
      description: row.description || "",
      color_id: toPositiveInt(row.color_id),
      color_name: toPositiveInt(row.color_id)
        ? colorLabelById.get(Number(row.color_id)) || ""
        : "",
      size_id: toPositiveInt(row.size_id),
      size_name: toPositiveInt(row.size_id)
        ? sizeLabelById.get(Number(row.size_id)) || ""
        : "",
      open_qty: Number(row.open_qty || 0),
    }))
    .sort((a, b) => {
      if (a.grn_voucher_no !== b.grn_voucher_no)
        return b.grn_voucher_no - a.grn_voucher_no;
      return a.grn_line_no - b.grn_line_no;
    });

  return {
    suppliers,
    rawMaterials,
    assets: (assets || []).map((row) => ({
      id: Number(row.id),
      asset_type_code: String(row.asset_type_code || "").toUpperCase(),
      asset_type_name: row.asset_type_name || "",
      name: row.asset_name || "",
    })),
    colors,
    sizes,
    rawMaterialColorPolicyByItem,
    rawMaterialSizePolicyByItem,
    rawMaterialRatesByItem,
    sfgVariantsByItem,
    cashAccounts,
    expenseAccounts,
    departments,
    purchaseReturnReasons: PURCHASE_RETURN_REASONS,
    openGrnHeaders,
    openGrnLines,
  };
};

const loadRecentPurchaseVouchers = async ({ req, voucherTypeCode }) => {
  const rows = await knex("erp.voucher_header")
    .select(
      "id",
      "voucher_no",
      "voucher_date",
      "status",
      "remarks",
      "created_at",
    )
    .where({ voucher_type_code: voucherTypeCode, branch_id: req.branchId })
    .whereNot({ status: "REJECTED" })
    .orderBy("id", "desc")
    .limit(20);

  return rows.map((row) => ({
    ...row,
    voucher_date: toDateOnly(row.voucher_date),
  }));
};

const getPurchaseVoucherSeriesStats = async ({ req, voucherTypeCode }) => {
  const base = () =>
    knex("erp.voucher_header").where({
      voucher_type_code: voucherTypeCode,
      branch_id: req.branchId,
    });
  const [latestAny, latestActive] = await Promise.all([
    base().max({ value: "voucher_no" }).first(),
    base()
      .whereNot({ status: "REJECTED" })
      .max({ value: "voucher_no" })
      .first(),
  ]);
  return {
    latestVoucherNo: Number(latestAny?.value || 0),
    latestActiveVoucherNo: Number(latestActive?.value || 0),
  };
};

const getPurchaseVoucherNeighbours = async ({
  req,
  voucherTypeCode,
  cursorNo,
}) => {
  const normalized = parseVoucherNo(cursorNo);
  if (!normalized) return { prevVoucherNo: null, nextVoucherNo: null };

  const base = () =>
    knex("erp.voucher_header").where({
      voucher_type_code: voucherTypeCode,
      branch_id: req.branchId,
    });
  const [prevRow, nextRow] = await Promise.all([
    base()
      .where("voucher_no", "<", normalized)
      .max({ value: "voucher_no" })
      .first(),
    base()
      .where("voucher_no", ">", normalized)
      .min({ value: "voucher_no" })
      .first(),
  ]);
  return {
    prevVoucherNo: Number(prevRow?.value || 0) || null,
    nextVoucherNo: Number(nextRow?.value || 0) || null,
  };
};

const loadPurchaseVoucherDetails = async ({
  req,
  voucherTypeCode,
  voucherNo,
}) => {
  const useUr = resolveLocale(req?.locale || req?.res?.locals?.locale) === "ur";
  const targetNo = parseVoucherNo(voucherNo);
  if (!targetNo) return null;

  const header = await knex("erp.voucher_header")
    .select(
      "id",
      "voucher_no",
      "voucher_date",
      "status",
      "book_no",
      "remarks",
      "created_by",
      "approved_by",
    )
    .where({
      branch_id: req.branchId,
      voucher_type_code: voucherTypeCode,
      voucher_no: targetNo,
    })
    .first();
  if (!header) return null;
  const auditUserIds = [
    ...new Set(
      [toPositiveInt(header.created_by), toPositiveInt(header.approved_by)]
        .filter(Boolean)
        .map((id) => Number(id)),
    ),
  ];
  const auditUserNameById = auditUserIds.length
    ? new Map(
        (
          await knex("erp.users")
            .select("id", "name", "username")
            .whereIn("id", auditUserIds)
        ).map((row) => [
          Number(row.id),
          String(row.name || row.username || "").trim(),
        ]),
      )
    : new Map();

  const lines = await knex("erp.voucher_line as vl")
    .leftJoin("erp.items as i", "i.id", "vl.item_id")
    .leftJoin("erp.uom as u", "u.id", "vl.uom_id")
    .leftJoin("erp.accounts as a", "a.id", "vl.account_id")
    .select(
      "vl.id",
      "vl.line_no",
      "vl.line_kind",
      "vl.account_id",
      "a.name as account_name",
      "vl.item_id",
      "i.code as item_code",
      "i.name as item_name",
      "i.name_ur as item_name_ur",
      "vl.uom_id",
      "u.code as uom_code",
      "u.name as uom_name",
      "vl.qty",
      "vl.rate",
      "vl.amount",
      knex.raw(
        "CASE WHEN coalesce(vl.meta->>'asset_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'asset_id')::int ELSE NULL END as asset_id",
      ),
      knex.raw("COALESCE(vl.meta->>'asset_type_code', '') as asset_type_code"),
      knex.raw(
        "CASE WHEN coalesce(vl.meta->>'color_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'color_id')::int ELSE NULL END as color_id",
      ),
      knex.raw(
        "CASE WHEN coalesce(vl.meta->>'size_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'size_id')::int ELSE NULL END as size_id",
      ),
      knex.raw("COALESCE(vl.meta->>'description', '') as consumable_description"),
      knex.raw(
        "CASE WHEN coalesce(vl.meta->>'department_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'department_id')::int ELSE NULL END as consumable_department_id",
      ),
    )
    .where({ "vl.voucher_header_id": header.id })
    .orderBy("vl.line_no", "asc");

  const colorIds = [
    ...new Set(
      lines.map((line) => toPositiveInt(line.color_id)).filter(Boolean),
    ),
  ];
  const sizeIds = [
    ...new Set(
      lines.map((line) => toPositiveInt(line.size_id)).filter(Boolean),
    ),
  ];
  const colorMap = colorIds.length
    ? new Map(
        (
          await knex("erp.colors")
            .select("id", "name", "name_ur")
            .whereIn("id", colorIds)
        ).map((row) => [
          Number(row.id),
          useUr
            ? String(row.name_ur || row.name || "").trim()
            : String(row.name || row.name_ur || "").trim(),
        ]),
      )
    : new Map();
  const sizeMap = sizeIds.length
    ? new Map(
        (
          await knex("erp.sizes")
            .select("id", "name", "name_ur")
            .whereIn("id", sizeIds)
        ).map((row) => [
          Number(row.id),
          useUr
            ? String(row.name_ur || row.name || "").trim()
            : String(row.name || row.name_ur || "").trim(),
        ]),
      )
    : new Map();
  const assetIds = [
    ...new Set(
      lines.map((line) => toPositiveInt(line.asset_id)).filter(Boolean),
    ),
  ];
  const assetMap = assetIds.length
    ? await fetchAssetMapTx({ trx: knex, req, assetIds })
    : new Map();

  const details = {
    id: Number(header.id),
    voucher_no: Number(header.voucher_no),
    voucher_date: toDateOnly(header.voucher_date),
    status: String(header.status || "").toUpperCase(),
    reference_no: header.book_no || "",
    description: header.remarks || "",
    created_by_name:
      String(
        auditUserNameById.get(Number(header.created_by || 0)) || "",
      ).trim() || "",
    approved_by_name:
      String(
        auditUserNameById.get(Number(header.approved_by || 0)) || "",
      ).trim() || "",
    purchase_category: PURCHASE_CATEGORIES.rawMaterial,
    supplier_party_id: null,
    payment_type: "CREDIT",
    cash_paid_account_id: null,
    final_discount: 0,
    return_reason: null,
    grn_reference_voucher_no: null,
    grn_reference_no: null,
    lines: lines.map((line) => ({
      id: Number(line.id),
      line_no: Number(line.line_no),
      line_kind: String(line.line_kind || "").toUpperCase(),
      account_id: Number(line.account_id || 0) || null,
      account_name: line.account_name || "",
      description: line.consumable_description || "",
      department_id: toPositiveInt(line.consumable_department_id),
      line_type: String(line.line_kind || "ITEM").toUpperCase() === "ACCOUNT" ? "CONSUMABLE" : "RAW_MATERIAL",
      item_id: Number(line.item_id || 0) || null,
      item_name: line.item_name || "",
      item_name_ur: line.item_name_ur || "",
      item_code: line.item_code || "",
      asset_id: toPositiveInt(line.asset_id),
      asset_name: toPositiveInt(line.asset_id)
        ? assetMap.get(Number(line.asset_id))?.asset_name || ""
        : "",
      asset_type_code: toPositiveInt(line.asset_id)
        ? String(
            assetMap.get(Number(line.asset_id))?.asset_type_code ||
              line.asset_type_code ||
              "",
          ).toUpperCase()
        : String(line.asset_type_code || "").toUpperCase(),
      asset_type_name: toPositiveInt(line.asset_id)
        ? assetMap.get(Number(line.asset_id))?.asset_type_name || ""
        : "",
      uom_id: Number(line.uom_id || 0) || null,
      uom_name: line.uom_name || "",
      qty: Number(line.qty || 0),
      rate: Number(line.rate || 0),
      amount: Number(line.amount || 0),
      color_id: toPositiveInt(line.color_id),
      color_name: toPositiveInt(line.color_id)
        ? colorMap.get(Number(line.color_id)) || ""
        : "",
      size_id: toPositiveInt(line.size_id),
      size_name: toPositiveInt(line.size_id)
        ? sizeMap.get(Number(line.size_id)) || ""
        : "",
    })),
  };

  if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.goodsReceiptNote) {
    const supportsCategoryColumn = await hasPurchaseHeaderCategoryColumnTx({
      trx: knex,
      tableName: "purchase_grn_header_ext",
    });
    const ext = await safeFirstMissingRelation(
      knex("erp.purchase_grn_header_ext")
        .select(
          "supplier_party_id",
          "supplier_reference_no",
          "description",
          ...(supportsCategoryColumn
            ? ["purchase_category"]
            : [knex.raw("NULL::text as purchase_category")]),
        )
        .where({ voucher_id: header.id })
        .first(),
      "erp.purchase_grn_header_ext",
    );
    details.purchase_category = normalizePurchaseCategory(
      ext?.purchase_category,
    );
    details.supplier_party_id = Number(ext?.supplier_party_id || 0) || null;
    if (!details.reference_no && ext?.supplier_reference_no)
      details.reference_no = ext.supplier_reference_no;
    if (!details.description && ext?.description)
      details.description = ext.description;
  } else if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase) {
    const supportsCategoryColumn = await hasPurchaseHeaderCategoryColumnTx({
      trx: knex,
      tableName: "purchase_invoice_header_ext",
    });
    const ext = await safeFirstMissingRelation(
      knex("erp.purchase_invoice_header_ext")
        .select(
          "supplier_party_id",
          "payment_type",
          "cash_paid_account_id",
          "grn_reference_voucher_no",
          "notes",
          ...(supportsCategoryColumn
            ? ["purchase_category"]
            : [knex.raw("NULL::text as purchase_category")]),
        )
        .where({ voucher_id: header.id })
        .first(),
      "erp.purchase_invoice_header_ext",
    );
    details.purchase_category = normalizePurchaseCategory(
      ext?.purchase_category,
    );
    details.supplier_party_id = Number(ext?.supplier_party_id || 0) || null;
    details.payment_type = normalizePaymentType(ext?.payment_type || "CREDIT");
    details.cash_paid_account_id =
      Number(ext?.cash_paid_account_id || 0) || null;
    details.final_discount = Math.max(Number(ext?.notes || 0), 0);
    details.grn_reference_voucher_no = parseVoucherNo(
      ext?.grn_reference_voucher_no,
    );
    if (details.grn_reference_voucher_no) {
      const grnMeta = await getReferencedGrnMetaTx({
        trx: knex,
        branchId: req.branchId,
        grnVoucherNo: details.grn_reference_voucher_no,
      });
      details.grn_reference_no = grnMeta?.referenceNo || null;
    }
  } else if (voucherTypeCode === PURCHASE_VOUCHER_TYPES.purchaseReturn) {
    const supportsCategoryColumn = await hasPurchaseHeaderCategoryColumnTx({
      trx: knex,
      tableName: "purchase_return_header_ext",
    });
    const supportsPaymentTypeColumn = await hasPurchaseReturnPaymentTypeColumnTx(knex);
    const supportsNotesColumn = await hasPurchaseReturnNotesColumnTx(knex);
    const ext = await safeFirstMissingRelation(
      knex("erp.purchase_return_header_ext")
        .select(
          "supplier_party_id",
          "reason",
          ...(supportsCategoryColumn
            ? ["purchase_category"]
            : [knex.raw("NULL::text as purchase_category")]),
          ...(supportsPaymentTypeColumn
            ? ["payment_type", "cash_paid_account_id"]
            : [
                knex.raw("'CREDIT'::text as payment_type"),
                knex.raw("NULL::bigint as cash_paid_account_id"),
              ]),
          ...(supportsNotesColumn
            ? ["notes"]
            : [knex.raw("NULL::text as notes")]),
        )
        .where({ voucher_id: header.id })
        .first(),
      "erp.purchase_return_header_ext",
    );
    details.purchase_category = normalizePurchaseCategory(ext?.purchase_category);
    details.supplier_party_id = Number(ext?.supplier_party_id || 0) || null;
    details.return_reason = normalizeReturnReason(ext?.reason);
    details.payment_type = normalizePaymentType(ext?.payment_type || "CREDIT");
    details.cash_paid_account_id = Number(ext?.cash_paid_account_id || 0) || null;
    details.final_discount = Math.max(Number(ext?.notes || 0), 0);
  }

  return details;
};
const loadVoucherLinesForAllocationTx = async ({ trx, voucherId }) =>
  trx("erp.voucher_line as vl")
    .leftJoin("erp.items as i", "i.id", "vl.item_id")
    .select(
      "vl.id",
      "vl.line_no",
      "vl.item_id",
      "vl.uom_id",
      "vl.qty",
      "vl.rate",
      "vl.amount",
      "i.name as item_name",
      "vl.line_kind",
      "vl.account_id",
      knex.raw(
        "CASE WHEN coalesce(vl.meta->>'color_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'color_id')::int ELSE NULL END as color_id",
      ),
      knex.raw(
        "CASE WHEN coalesce(vl.meta->>'size_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'size_id')::int ELSE NULL END as size_id",
      ),
      knex.raw(
        "CASE WHEN coalesce(vl.meta->>'asset_id', '') ~ '^[0-9]+$' THEN (vl.meta->>'asset_id')::int ELSE NULL END as asset_id",
      ),
    )
    .where({ "vl.voucher_header_id": voucherId })
    // ITEM = raw material, ACCOUNT = asset or consumable.
    .whereIn("vl.line_kind", ["ITEM", "ACCOUNT"])
    .orderBy("vl.line_no", "asc");

const ensurePurchaseVoucherDerivedDataTx = async ({
  trx,
  voucherId,
  voucherTypeCode,
  req,
}) => {
  const normalizedVoucherTypeCode = String(voucherTypeCode || "")
    .trim()
    .toUpperCase();
  if (
    normalizedVoucherTypeCode !== PURCHASE_VOUCHER_TYPES.goodsReceiptNote &&
    normalizedVoucherTypeCode !== PURCHASE_VOUCHER_TYPES.generalPurchase &&
    normalizedVoucherTypeCode !== PURCHASE_VOUCHER_TYPES.purchaseReturn
  ) {
    return;
  }

  // PI requires GRN allocation derivation + stock sync.
  if (normalizedVoucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase) {
    const supportsCategoryColumn = await hasPurchaseHeaderCategoryColumnTx({
      trx,
      tableName: "purchase_invoice_header_ext",
    });
    const ext = await safeFirstMissingRelation(
      trx("erp.purchase_invoice_header_ext")
        .select(
          "supplier_party_id",
          "grn_reference_voucher_no",
          ...(supportsCategoryColumn
            ? ["purchase_category"]
            : [trx.raw("NULL::text as purchase_category")]),
        )
        .where({ voucher_id: voucherId })
        .first(),
      "erp.purchase_invoice_header_ext",
    );
    if (!ext) {
      throw new Error(
        `Missing purchase invoice extension for voucher ${voucherId}`,
      );
    }

    await deletePurchaseAllocationsByVoucherTx({ trx, voucherId });
    if (ext?.supplier_party_id) {
      const lines = await loadVoucherLinesForAllocationTx({ trx, voucherId });
      const preferredGrnVoucherNo = parseVoucherNo(
        ext.grn_reference_voucher_no,
      );
      if (lines.length && preferredGrnVoucherNo) {
        if (!req?.branchId) {
          throw new Error(
            `Branch context is required to derive purchase allocations for voucher ${voucherId}`,
          );
        }
        const normalizedLines = lines.map((line) => ({
          line_no: Number(line.line_no),
          line_kind: String(line.line_kind || "ITEM").toUpperCase(),
          item_id: toPositiveInt(line.item_id),
          account_id: toPositiveInt(line.account_id),
          asset_id: toPositiveInt(line.asset_id),
          qty: Number(line.qty || 0),
          rate: Number(line.rate || 0),
          amount: Number(line.amount || 0),
          uom_id: Number(line.uom_id),
          color_id: toPositiveInt(line.color_id),
          size_id: toPositiveInt(line.size_id),
          meta: {
            color_id: toPositiveInt(line.color_id) || undefined,
            size_id: toPositiveInt(line.size_id) || undefined,
            asset_id: toPositiveInt(line.asset_id) || undefined,
          },
          item_name: line.item_name || "",
        }));

        const allocationByLineNo = await buildGrnAllocationPlanTx({
          trx,
          branchId: req.branchId,
          supplierPartyId: Number(ext.supplier_party_id),
          lines: normalizedLines,
          preferredGrnVoucherNo,
          excludePurchaseVoucherId: voucherId,
          restrictToPreferredVoucher: true,
        });

        const insertedLines = lines.map((line) => ({
          id: Number(line.id),
          line_no: Number(line.line_no),
        }));

        await insertPurchaseAllocationsTx({
          trx,
          insertedLines,
          allocationByLineNo,
        });
      }
    }
  }

  // Stock sync is centralized here so approval-driven updates reuse the same path.
  if (
    normalizedVoucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase ||
    normalizedVoucherTypeCode === PURCHASE_VOUCHER_TYPES.purchaseReturn
  ) {
    await syncPurchaseVoucherStockTx({
      trx,
      voucherId,
      voucherTypeCode: normalizedVoucherTypeCode,
    });
  }
};

const applyPurchaseVoucherUpdatePayloadTx = async ({
  trx,
  voucherId,
  voucherTypeCode,
  payload,
  req,
}) => {
  if (
    voucherTypeCode !== PURCHASE_VOUCHER_TYPES.goodsReceiptNote &&
    voucherTypeCode !== PURCHASE_VOUCHER_TYPES.generalPurchase &&
    voucherTypeCode !== PURCHASE_VOUCHER_TYPES.purchaseReturn
  ) {
    return;
  }

  const validated = await validatePurchaseVoucherPayloadTx({
    trx,
    req,
    voucherTypeCode,
    payload,
    excludePurchaseVoucherId: voucherId,
  });

  await upsertHeaderExtensionTx({
    trx,
    voucherId,
    voucherTypeCode,
    purchaseCategory: validated.purchaseCategory,
    supplierPartyId: validated.supplierPartyId,
    referenceNo: validated.referenceNo,
    description: validated.description,
    paymentType: validated.paymentType,
    cashPaidAccountId: validated.cashPaidAccountId,
    returnReason: validated.returnReason,
    grnReferenceVoucherNo: validated.grnReferenceVoucherNo,
    finalDiscount: validated.finalDiscount,
  });

  await ensurePurchaseVoucherDerivedDataTx({
    trx,
    voucherId,
    voucherTypeCode,
    req,
  });
};

module.exports = {
  PURCHASE_VOUCHER_TYPES,
  PURCHASE_CATEGORIES,
  PURCHASE_RETURN_REASONS,
  normalizePaymentType,
  normalizePurchaseCategory,
  parseVoucherNo,
  createPurchaseVoucher,
  updatePurchaseVoucher,
  deletePurchaseVoucher,
  loadPurchaseVoucherOptions,
  loadRecentPurchaseVouchers,
  getPurchaseVoucherSeriesStats,
  getPurchaseVoucherNeighbours,
  loadPurchaseVoucherDetails,
  applyPurchaseVoucherUpdatePayloadTx,
  applyPurchaseVoucherDeletePayloadTx,
  ensurePurchaseVoucherDerivedDataTx,
};
