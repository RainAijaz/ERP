const knex = require("../../db/knex");
const { createHash } = require("node:crypto");
const { HttpError } = require("../../middleware/errors/http-error");
const { queueAuditLog } = require("../../utils/audit-log");
const {
  logVoucherApprovalWriteTx,
} = require("../../utils/approval-activity-log");
const { toLocalDateOnly } = require("../../utils/date-only");
const { normalizeConversionFactor } = require("../../utils/uom-conversion");
const { translateUrduWithFallback } = require("../../utils/translate");
const { prepareVoucherRemarksFields, voucherRemarksUpdateFields } = require("../../utils/voucher-urdu-text");
const {
  resolveVoucherApprovalRequiredTx,
} = require("../../utils/voucher-approval-policy");
const {
  findPendingVoucherApprovalTx,
  resolvePendingVoucherApprovalsTx,
} = require("../../utils/voucher-approval-sync");
const { syncVoucherGlPostingTx } = require("../financial/gl-posting-service");
const {
  resolveNegativeStockRoutingTx,
} = require("../inventory/negative-stock-approval");
const {
  evaluateSalesDiscountPolicy,
  loadActiveSalesDiscountPolicyMapTx,
} = require("./sales-discount-policy-service");
const {
  maybeRepackSaleLineTx,
  rollbackRepackMaterialsTx,
  canCoverRepackShortfallTx,
} = require("./packaging-repack-service");
const {
  prepareSalesVoucherData,
  computeLedgerEntriesForBranch,
  writeCommissionLedgerTx,
  buildAutoSalesCommissionLineRow,
  SALES_VOUCHER_CODE,
} = require("./commission-service");

const SALES_VOUCHER_TYPES = {
  salesOrder: "SALES_ORDER",
  salesVoucher: "SALES_VOUCHER",
};

const SALES_PAYMENT_TYPES = ["CASH", "CREDIT"];
const SALES_MODES = ["DIRECT", "FROM_SO"];
const SALES_DELIVERY_METHODS = ["CUSTOMER_PICKUP", "OUR_DELIVERY"];
const ROW_STATUS_VALUES = ["PACKED", "LOOSE"];
const PAIRS_PER_PACKED_UNIT = 12;
const SALES_COMMISSION_LINE_DESCRIPTION = "Auto sales commission accrual";
const SALES_SKU_CATEGORIES = new Set(["FG", "SFG"]);
const SUBMISSION_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let approvalRequestHasVoucherTypeCodeColumn;
let stockBalanceSkuTableSupport;
let stockLedgerTableSupport;

const toDateOnly = toLocalDateOnly;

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

const toNonNegativeNumber = (value, decimals = 2) => {
  if (value === null || value === undefined || value === "") return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Number(n.toFixed(decimals));
};

const toSignedNumber = (value, decimals = 2) => {
  if (value === null || value === undefined || value === "") return 0;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Number(n.toFixed(decimals));
};

const toPositiveNumber = (value, decimals = 2) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Number(n.toFixed(decimals));
};

const roundCost2 = (value) => Number(Number(value || 0).toFixed(2));
const roundUnitCost6 = (value) => Number(Number(value || 0).toFixed(6));
// wac is a per-unit rate and must never be negative even when qty/value are
// individually allowed to go negative for controlled negative-inventory sales
// (see erp.stock_balance_sku CHECK (wac >= 0)) — mirrors computeNonNegativeWac
// in inventory-voucher-service.js / stock-transfer-voucher-service.js.
const computeNonNegativeWac = (qty, value) => {
  const numericQty = Number(qty || 0);
  const numericValue = Number(value || 0);
  if (!Number.isFinite(numericQty) || Math.abs(numericQty) <= 0.0005) return 0;
  if (!Number.isFinite(numericValue)) return 0;
  const ratio = Math.abs(numericValue) / Math.abs(numericQty);
  return Number.isFinite(ratio) ? roundUnitCost6(ratio) : 0;
};
const roundQty3 = (value) => Number(Number(value || 0).toFixed(3));

const tableExistsTx = async (trx, tableName) => {
  try {
    const row = await trx.raw("SELECT to_regclass(?) AS reg", [tableName]);
    const value = row?.rows?.[0]?.reg || row?.[0]?.reg || null;
    return Boolean(value);
  } catch (err) {
    return false;
  }
};

const hasStockBalanceSkuTableTx = async (trx) => {
  if (typeof stockBalanceSkuTableSupport === "boolean")
    return stockBalanceSkuTableSupport;
  stockBalanceSkuTableSupport = await tableExistsTx(
    trx,
    "erp.stock_balance_sku",
  );
  return stockBalanceSkuTableSupport;
};

const hasStockLedgerTableTx = async (trx) => {
  if (typeof stockLedgerTableSupport === "boolean")
    return stockLedgerTableSupport;
  stockLedgerTableSupport = await tableExistsTx(trx, "erp.stock_ledger");
  return stockLedgerTableSupport;
};

const ensureSalesStockInfraTx = async (trx) => {
  const [hasSkuBalance, hasLedger] = await Promise.all([
    hasStockBalanceSkuTableTx(trx),
    hasStockLedgerTableTx(trx),
  ]);
  if (!hasSkuBalance) {
    throw new HttpError(
      400,
      "SKU stock balance infrastructure is unavailable for sales stock posting",
    );
  }
  if (!hasLedger) {
    throw new HttpError(
      400,
      "Stock ledger infrastructure is unavailable for sales stock posting",
    );
  }
};

const parseVoucherNo = (value) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
};

const normalizePaymentType = (value) => {
  const text = String(value || "CASH")
    .trim()
    .toUpperCase();
  return SALES_PAYMENT_TYPES.includes(text) ? text : "CASH";
};

const normalizeSaleMode = (value) => {
  const text = String(value || "DIRECT")
    .trim()
    .toUpperCase();
  return SALES_MODES.includes(text) ? text : "DIRECT";
};

const normalizeDeliveryMethod = (value) => {
  const text = String(value || "CUSTOMER_PICKUP")
    .trim()
    .toUpperCase();
  return SALES_DELIVERY_METHODS.includes(text) ? text : "CUSTOMER_PICKUP";
};

const normalizeRowStatus = (value) => {
  const text = String(value || "LOOSE")
    .trim()
    .toUpperCase();
  return ROW_STATUS_VALUES.includes(text) ? text : "LOOSE";
};
const normalizeRowUnit = (value) => {
  const text = String(value || "")
    .trim()
    .toUpperCase();
  if (text === "PAIR" || text === "LOOSE") return "PAIR";
  if (text === "DZN" || text === "DOZEN" || text === "PACKED") return "DZN";
  return null;
};
const resolveRowStatusFromInput = (line = {}) => {
  const normalizedUnit = normalizeRowUnit(
    line?.row_unit || line?.rowUnit || line?.unit,
  );
  if (normalizedUnit === "PAIR") return "LOOSE";
  if (normalizedUnit === "DZN") return "PACKED";
  return normalizeRowStatus(line?.row_status || line?.status);
};

const normalizeSkuCategory = (value) => {
  const category = String(value || "")
    .trim()
    .toUpperCase();
  return SALES_SKU_CATEGORIES.has(category) ? category : null;
};

const qtyToBasePairs = ({ lineNo, qty, factorToBase }) => {
  const numericQty = Number(qty || 0);
  const numericFactor = Number(factorToBase || 0);
  if (!Number.isFinite(numericQty) || numericQty <= 0) {
    throw new HttpError(
      400,
      `Line ${lineNo}: quantity must be greater than zero`,
    );
  }
  if (!Number.isFinite(numericFactor) || numericFactor <= 0) {
    throw new HttpError(
      400,
      `Line ${lineNo}: selected unit conversion is invalid`,
    );
  }
  const rawPairs = Number(numericQty) * Number(numericFactor);
  const roundedPairs = Number(rawPairs.toFixed(6));
  const roundedInt = Math.round(roundedPairs);
  if (Math.abs(roundedPairs - roundedInt) > 0.0001) {
    throw new HttpError(
      400,
      `Line ${lineNo}: quantity must convert to whole base units`,
    );
  }
  if (roundedInt <= 0) {
    throw new HttpError(
      400,
      `Line ${lineNo}: quantity must be greater than zero`,
    );
  }
  return Number(roundedInt);
};

const toBool = (value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  const text = String(value || "")
    .trim()
    .toLowerCase();
  return text === "1" || text === "true" || text === "yes" || text === "on";
};

const toLineKind = (value, fallback = "SKU") => {
  const text = String(value || fallback)
    .trim()
    .toUpperCase();
  if (
    text === "SKU" ||
    text === "ITEM" ||
    text === "ACCOUNT" ||
    text === "PARTY" ||
    text === "LABOUR" ||
    text === "EMPLOYEE"
  ) {
    return text;
  }
  return fallback;
};

const approxEq = (a, b, epsilon = 0.0001) =>
  Math.abs(Number(a || 0) - Number(b || 0)) <= epsilon;

const isValidPhoneNumber = (value) => {
  const text = String(value || "").trim();
  if (!text) return false;
  return /^\+?[0-9()\-\s]{7,15}$/.test(text);
};

const buildUomGraph = (conversionRows = []) => {
  const graph = new Map();
  const addEdge = (fromId, toId, factor) => {
    if (!fromId || !toId || !(factor > 0)) return;
    if (!graph.has(fromId)) graph.set(fromId, []);
    graph.get(fromId).push({ toId, factor });
  };

  (conversionRows || []).forEach((row) => {
    const fromUomId = toPositiveInt(row?.from_uom_id);
    const toUomId = toPositiveInt(row?.to_uom_id);
    const factor = normalizeConversionFactor(Number(row?.factor || 0));
    if (!fromUomId || !toUomId || !(factor > 0)) return;
    addEdge(Number(fromUomId), Number(toUomId), factor);
    addEdge(
      Number(toUomId),
      Number(fromUomId),
      normalizeConversionFactor(1 / factor),
    );
  });

  return graph;
};

const collectReachableUomIds = ({ graph, sourceUomId }) => {
  const source = toPositiveInt(sourceUomId);
  if (!source) return [];
  const queue = [Number(source)];
  const visited = new Set([Number(source)]);
  while (queue.length) {
    const current = queue.shift();
    const edges = graph.get(Number(current)) || [];
    for (const edge of edges) {
      const nextId = Number(edge.toId);
      if (!nextId || visited.has(nextId)) continue;
      visited.add(nextId);
      queue.push(nextId);
    }
  }
  return [...visited];
};

const getConversionFactor = ({ graph, fromUomId, toUomId }) => {
  const source = toPositiveInt(fromUomId);
  const target = toPositiveInt(toUomId);
  if (!source || !target) return null;
  if (source === target) return 1;
  const queue = [{ id: Number(source), factor: 1 }];
  const visited = new Set([Number(source)]);
  while (queue.length) {
    const current = queue.shift();
    const edges = graph.get(Number(current.id)) || [];
    for (const edge of edges) {
      const nextId = Number(edge.toId);
      if (!nextId || visited.has(nextId)) continue;
      const nextFactor = Number(current.factor) * Number(edge.factor || 0);
      if (!(nextFactor > 0)) continue;
      if (nextId === Number(target)) return nextFactor;
      visited.add(nextId);
      queue.push({ id: nextId, factor: nextFactor });
    }
  }
  return null;
};

const normalizeFactorToBase = (value) => {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const nearestInteger = Math.round(numeric);
  // Guard against reciprocal precision drift (e.g., 12.000048 from 1 / 0.083333).
  if (Math.abs(numeric - nearestInteger) <= 0.001) {
    return Number(nearestInteger);
  }
  return Number(numeric.toFixed(6));
};

const loadSkuUnitOptionsByBaseUomIdTx = async ({ trx, baseUomIds = [] }) => {
  const normalizedBaseIds = [
    ...new Set(
      (baseUomIds || []).map((id) => toPositiveInt(id)).filter(Boolean),
    ),
  ];
  if (!normalizedBaseIds.length) return new Map();

  const [uomRows, conversionRows] = await Promise.all([
    trx("erp.uom").select("id", "code", "name").where({ is_active: true }),
    trx("erp.uom_conversions")
      .select("from_uom_id", "to_uom_id", "factor")
      .where({ is_active: true }),
  ]);
  const graph = buildUomGraph(conversionRows);
  const uomById = new Map(
    (uomRows || []).map((row) => [
      Number(row.id),
      {
        id: Number(row.id),
        code: String(row.code || "").trim(),
        name: String(row.name || "").trim(),
      },
    ]),
  );

  const optionsByBase = new Map();
  normalizedBaseIds.forEach((baseUomId) => {
    const reachableIds = collectReachableUomIds({
      graph,
      sourceUomId: Number(baseUomId),
    });
    const options = reachableIds
      .map((uomId) => {
        const uom = uomById.get(Number(uomId));
        if (!uom) return null;
        const factorToBase = getConversionFactor({
          graph,
          fromUomId: Number(uomId),
          toUomId: Number(baseUomId),
        });
        const normalizedFactorToBase = normalizeFactorToBase(factorToBase);
        if (!(Number(normalizedFactorToBase || 0) > 0)) return null;
        return {
          id: Number(uom.id),
          code: String(uom.code || "").trim(),
          name: String(uom.name || "").trim(),
          factor_to_base: Number(normalizedFactorToBase),
          is_base: Number(uom.id) === Number(baseUomId),
        };
      })
      .filter(Boolean)
      .sort((a, b) => {
        if (a.is_base) return -1;
        if (b.is_base) return 1;
        return String(a.name || a.code).localeCompare(String(b.name || b.code));
      });
    optionsByBase.set(Number(baseUomId), options);
  });

  return optionsByBase;
};

const resolvePreferredPackedUnit = (unitOptions = []) => {
  const packedByDozen = (unitOptions || []).find(
    (option) =>
      option &&
      option.is_base !== true &&
      Math.abs(
        Number(option.factor_to_base || 0) - Number(PAIRS_PER_PACKED_UNIT),
      ) < 0.000001,
  );
  if (packedByDozen) return packedByDozen;
  const anyNonBase = (unitOptions || []).find(
    (option) => option && option.is_base !== true,
  );
  if (anyNonBase) return anyNonBase;
  return (
    (unitOptions || []).find((option) => option && option.is_base === true) ||
    null
  );
};

const resolveSkuUnitSelection = ({
  line = {},
  sku = {},
  unitOptions = [],
  lineNo,
}) => {
  const baseUomId = toPositiveInt(sku?.base_uom_id);
  const optionById = new Map(
    (unitOptions || [])
      .filter((option) => option && toPositiveInt(option.id))
      .map((option) => [Number(option.id), option]),
  );
  if (!baseUomId || !optionById.has(Number(baseUomId))) {
    throw new HttpError(
      400,
      `Line ${lineNo}: unit configuration is missing for selected SKU`,
    );
  }

  const explicitUomId = toPositiveInt(
    line?.uom_id || line?.uomId || line?.selected_uom_id || line?.selectedUomId,
  );
  let selectedOption = explicitUomId
    ? optionById.get(Number(explicitUomId))
    : null;

  if (!selectedOption) {
    const legacyStatus = resolveRowStatusFromInput(line);
    if (legacyStatus === "PACKED") {
      selectedOption = resolvePreferredPackedUnit(unitOptions);
    } else {
      selectedOption = optionById.get(Number(baseUomId));
    }
  }
  if (!selectedOption) {
    throw new HttpError(400, `Line ${lineNo}: selected unit is invalid`);
  }

  const isPacked = Number(selectedOption.id) !== Number(baseUomId);
  return {
    uomId: Number(selectedOption.id),
    factorToBase: Number(selectedOption.factor_to_base || 0),
    isPacked,
    rowStatus: isPacked ? "PACKED" : "LOOSE",
    unitCode: String(selectedOption.code || "").trim(),
    unitName: String(selectedOption.name || "").trim(),
  };
};

const canDo = (req, scopeType, scopeKey, action) => {
  const check = req?.res?.locals?.can;
  if (typeof check !== "function") return false;
  return check(scopeType, scopeKey, action);
};

const canApproveVoucherAction = (req, scopeKey) =>
  req?.user?.isAdmin === true || canDo(req, "VOUCHER", scopeKey, "approve");

const canForceStockRollback = (req) => req?.user?.isAdmin === true;

// Detect if any sale lines in the validated payload would take stock below zero.
// For EDIT mode, pass currentVoucherId so its existing committed pairs are added back
// before comparing against the new quantities.
// Returns one entry per SKU the branch is short of, so the approver reads which article
// drives stock negative and by how much. An empty array means no risk.
const collectSalesNegativeStockShortfallsTx = async ({
  trx,
  branchId,
  validated,
  currentVoucherId = null,
  allowRepack = false,
}) => {
  const toPositiveIntLocal = (v) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
  };

  // Accumulate pairs to deduct per SKU (sale lines only, not returns)
  const deductions = new Map();
  (Array.isArray(validated?.lines) ? validated.lines : []).forEach((line) => {
    const movementKind = String(line?.meta?.movement_kind || "SALE").toUpperCase();
    if (movementKind === "RETURN") return;
    const skuId = toPositiveIntLocal(line?.sku_id);
    const pairs = Number(line?.meta?.total_pairs || 0);
    if (!skuId || !(pairs > 0)) return;
    const bucket = `${skuId}:${toBool(line?.meta?.is_packed) ? 1 : 0}`;
    deductions.set(bucket, (deductions.get(bucket) || 0) + pairs);
  });
  if (!deductions.size) return [];

  const skuIds = [...new Set([...deductions.keys()].map((key) => Number(key.split(":")[0])))];

  // Current stock balances
  const stockRows = await trx("erp.stock_balance_sku")
    .select("sku_id", "is_packed", trx.raw("sum(coalesce(qty_pairs, 0)) as total_qty"))
    .where({ branch_id: Number(branchId), stock_state: "ON_HAND" })
    .whereIn("sku_id", skuIds)
    .groupBy("sku_id", "is_packed");
  const stockMap = new Map(
    stockRows.map((r) => [`${Number(r.sku_id)}:${r.is_packed ? 1 : 0}`, Number(r.total_qty || 0)]),
  );

  // For edit: add back the current voucher's committed pairs so we compare fairly
  if (currentVoucherId) {
    const existingLines = await trx("erp.voucher_line")
      .select("sku_id", "meta")
      .where({ voucher_header_id: currentVoucherId, line_kind: "SKU" })
      .whereIn("sku_id", skuIds);
    existingLines.forEach((line) => {
      const meta = line?.meta && typeof line.meta === "object" ? line.meta : {};
      if (String(meta?.movement_kind || "SALE").toUpperCase() === "RETURN") return;
      const skuId = toPositiveIntLocal(line?.sku_id);
      const pairs = Number(meta?.total_pairs || 0);
      if (!skuId || !(pairs > 0)) return;
      const bucket = `${skuId}:${toBool(meta?.is_packed) ? 1 : 0}`;
      stockMap.set(bucket, (stockMap.get(bucket) || 0) + pairs);
    });
  }

  const skuCodeRows = await trx("erp.skus")
    .select("id", "sku_code")
    .whereIn("id", skuIds);
  const skuCodeMap = new Map(
    skuCodeRows.map((row) => [Number(row.id), row.sku_code]),
  );

  const shortfalls = [];
  const repackReservations = new Map();
  const repackMaterialReservations = new Map();
  for (const [bucket, deductPairs] of deductions) {
    const [skuIdText, packedText] = bucket.split(":");
    const skuId = Number(skuIdText);
    const isPacked = packedText === "1";
    const available = stockMap.get(bucket) || 0;
    if (available - deductPairs < -0.0005) {
      if (allowRepack && await canCoverRepackShortfallTx({
        trx, branchId: Number(branchId), targetSkuId: skuId,
        shortage: deductPairs - available, isPacked,
        currentVoucherId, plannedSourceDeductions: deductions,
        repackReservations, repackMaterialReservations,
      })) continue;
      shortfalls.push({
        line_no: null,
        item_name: skuCodeMap.get(Number(skuId)) || `SKU ${skuId}`,
        short_qty: deductPairs - available,
        available_qty: available,
      });
    }
  }
  return shortfalls;
};

// Deleting a sale gives stock back, so it is never short. Deleting a voucher that
// carried RETURN lines takes that returned stock away again, and if it has already been
// sold on the reversal drives the bucket negative.
const collectSalesDeleteShortfallsTx = async ({ trx, branchId, voucherId }) => {
  const lines = await trx("erp.voucher_line")
    .select("sku_id", "meta")
    .where({ voucher_header_id: Number(voucherId), line_kind: "SKU" });

  const removals = new Map();
  lines.forEach((line) => {
    const meta = line?.meta && typeof line.meta === "object" ? line.meta : {};
    if (String(meta?.movement_kind || "SALE").toUpperCase() !== "RETURN") return;
    const skuId = Number(line?.sku_id);
    const pairs = Number(meta?.total_pairs || 0);
    if (!(skuId > 0) || !(pairs > 0)) return;
    removals.set(skuId, (removals.get(skuId) || 0) + pairs);
  });
  if (!removals.size) return [];

  const skuIds = [...removals.keys()];
  const [stockRows, skuCodeRows] = await Promise.all([
    trx("erp.stock_balance_sku")
      .select("sku_id", trx.raw("sum(coalesce(qty_pairs, 0)) as total_qty"))
      .where({ branch_id: Number(branchId), stock_state: "ON_HAND" })
      .whereIn("sku_id", skuIds)
      .groupBy("sku_id"),
    trx("erp.skus").select("id", "sku_code").whereIn("id", skuIds),
  ]);
  const stockMap = new Map(
    stockRows.map((r) => [Number(r.sku_id), Number(r.total_qty || 0)]),
  );
  const skuCodeMap = new Map(
    skuCodeRows.map((row) => [Number(row.id), row.sku_code]),
  );

  const shortfalls = [];
  for (const [skuId, removePairs] of removals) {
    const available = stockMap.get(skuId) || 0;
    if (available - removePairs < -0.0005) {
      shortfalls.push({
        line_no: null,
        item_name: skuCodeMap.get(Number(skuId)) || `SKU ${skuId}`,
        short_qty: removePairs - available,
        available_qty: available,
      });
    }
  }
  return shortfalls;
};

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
    console.error("Error in SalesVoucherService:", err);
    approvalRequestHasVoucherTypeCodeColumn = false;
    return false;
  }
};

const validateCustomerTx = async ({ trx, req, customerPartyId }) => {
  const normalizedCustomerId = toPositiveInt(customerPartyId);
  if (!normalizedCustomerId) throw new HttpError(400, "Customer is required");

  let query = trx("erp.parties as p")
    .select("p.id", "p.name", "p.phone1")
    .where({ "p.id": normalizedCustomerId, "p.is_active": true })
    .whereRaw("upper(coalesce(p.party_type::text, '')) in ('CUSTOMER','BOTH')");
  query = query.where(function wherePartyScope() {
    this.where("p.branch_id", req.branchId).orWhereExists(
      function wherePartyBranchMap() {
        this.select(1)
          .from("erp.party_branch as pb")
          .whereRaw("pb.party_id = p.id")
          .andWhere("pb.branch_id", req.branchId);
      },
    );
  });
  const customer = await query.first();
  if (!customer)
    throw new HttpError(400, "Customer is invalid for current branch");
  return {
    id: Number(customer.id),
    name: String(customer.name || "").trim(),
    phone1: normalizeText(customer.phone1, 30),
    buyerType: "PARTY",
  };
};

// Validates any buyer type: PARTY (customer), EMPLOYEE, or LABOUR.
// Returns { id, name, phone1, buyerType, customerPartyId, buyerEmployeeId, buyerLabourId }
const validateBuyerTx = async ({ trx, req, buyerType, buyerId }) => {
  const normalizedId = toPositiveInt(buyerId);
  if (!normalizedId) throw new HttpError(400, "Buyer is required");

  const type = String(buyerType || "PARTY").toUpperCase();

  if (type === "EMPLOYEE") {
    const emp = await trx("erp.employees as e")
      .select("e.id", "e.name", "e.phone")
      .where({ "e.id": normalizedId })
      .whereRaw("lower(coalesce(e.status, '')) = 'active'")
      .whereExists(function branchAccess() {
        this.select(1)
          .from("erp.employee_branch as eb")
          .whereRaw("eb.employee_id = e.id")
          .andWhere("eb.branch_id", req.branchId);
      })
      .first();
    if (!emp) throw new HttpError(400, "Employee buyer is invalid for current branch");
    return {
      id: Number(emp.id),
      name: String(emp.name || "").trim(),
      phone1: normalizeText(emp.phone, 30),
      buyerType: "EMPLOYEE",
      customerPartyId: null,
      buyerEmployeeId: Number(emp.id),
      buyerLabourId: null,
    };
  }

  if (type === "LABOUR") {
    const lab = await trx("erp.labours as l")
      .select("l.id", "l.name", "l.phone")
      .where({ "l.id": normalizedId })
      .whereRaw("lower(coalesce(l.status, '')) = 'active'")
      .whereExists(function branchAccess() {
        this.select(1)
          .from("erp.labour_branch as lb")
          .whereRaw("lb.labour_id = l.id")
          .andWhere("lb.branch_id", req.branchId);
      })
      .first();
    if (!lab) throw new HttpError(400, "Labour buyer is invalid for current branch");
    return {
      id: Number(lab.id),
      name: String(lab.name || "").trim(),
      phone1: normalizeText(lab.phone, 30),
      buyerType: "LABOUR",
      customerPartyId: null,
      buyerEmployeeId: null,
      buyerLabourId: Number(lab.id),
    };
  }

  // Default: PARTY
  const customer = await validateCustomerTx({ trx, req, customerPartyId: normalizedId });
  return {
    ...customer,
    customerPartyId: Number(customer.id),
    buyerEmployeeId: null,
    buyerLabourId: null,
  };
};

const validateSalesmanTx = async ({ trx, req, salesmanEmployeeId }) => {
  const normalizedSalesmanId = toPositiveInt(salesmanEmployeeId);
  if (!normalizedSalesmanId) throw new HttpError(400, "Salesman is required");
  const employee = await trx("erp.employees as e")
    .select("e.id", "e.name")
    .where({ "e.id": normalizedSalesmanId })
    .whereRaw("lower(coalesce(e.status, '')) = 'active'")
    .whereExists(function branchAccess() {
      this.select(1)
        .from("erp.employee_branch as eb")
        .whereRaw("eb.employee_id = e.id")
        .andWhere("eb.branch_id", req.branchId);
    })
    .first();
  if (!employee)
    throw new HttpError(400, "Salesman is invalid for current branch");
  return {
    id: Number(employee.id),
    name: String(employee.name || "").trim(),
  };
};

const validateReceiveAccountTx = async ({ trx, req, receiveIntoAccountId }) => {
  const normalizedAccountId = toPositiveInt(receiveIntoAccountId);
  if (!normalizedAccountId)
    throw new HttpError(400, "Receive account is required");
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
    throw new HttpError(400, "Receive account is invalid for current branch");
  const postingClassCode = String(account.posting_class_code || "")
    .trim()
    .toLowerCase();
  if (postingClassCode !== "cash") {
    throw new HttpError(400, "Receive account must be a cash account");
  }
  return Number(account.id);
};

const fetchSkuMapTx = async ({ trx, skuIds = [] }) => {
  const normalized = [
    ...new Set((skuIds || []).map((id) => toPositiveInt(id)).filter(Boolean)),
  ];
  if (!normalized.length) return new Map();
  const rows = await trx("erp.skus as s")
    .join("erp.variants as v", "v.id", "s.variant_id")
    .join("erp.items as i", "i.id", "v.item_id")
    .leftJoin("erp.product_groups as pg", "pg.id", "i.group_id")
    .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
    .select(
      "s.id",
      "s.sku_code",
      "v.sale_rate",
      "v.rate_editable",
      "i.name as item_name",
      "i.item_type",
      "i.group_id",
      "pg.name as product_group_name",
      "i.base_uom_id",
      "u.code as base_uom_code",
      "u.name as base_uom_name",
    )
    .whereIn("s.id", normalized)
    .where({ "s.is_active": true, "i.is_active": true });
  return new Map(rows.map((row) => [Number(row.id), row]));
};

const fetchReturnReasonMapTx = async ({ trx, reasonIds = [] }) => {
  const normalized = [
    ...new Set(
      (reasonIds || []).map((id) => toPositiveInt(id)).filter(Boolean),
    ),
  ];
  if (!normalized.length) return new Map();
  const rows = await trx("erp.return_reasons")
    .select("id", "code", "description")
    .whereIn("id", normalized)
    .where({ is_active: true });
  return new Map(rows.map((row) => [Number(row.id), row]));
};

const evaluateVoucherDiscountPolicyTx = async ({
  trx,
  lines = [],
  extraDiscount = 0,
}) => {
  const policyGroupIds = [
    ...new Set(
      (lines || [])
        .map((line) => toPositiveInt(line?.discount_policy?.product_group_id))
        .filter(Boolean),
    ),
  ];

  if (!policyGroupIds.length) {
    return {
      lines: [],
      hasViolation: false,
      violationCount: 0,
      totalExtraDiscount: Number(Number(extraDiscount || 0).toFixed(2)),
      totalEligibleGross: 0,
      totalExcessDiscount: 0,
      maxEffectivePairDiscount: 0,
      maxAllowedPairDiscount: 0,
      violatedGroups: [],
    };
  }

  const policyByGroupId = await loadActiveSalesDiscountPolicyMapTx({
    trx,
    productGroupIds: policyGroupIds,
  });

  return evaluateSalesDiscountPolicy({
    saleLines: (lines || []).map((line) => ({
      lineNo: Number(line.line_no || 0),
      productGroupId:
        Number(line?.discount_policy?.product_group_id || 0) || null,
      productGroupName: String(
        line?.discount_policy?.product_group_name || "",
      ).trim(),
      qtyPairs: Number(line?.discount_policy?.qty_pairs || 0),
      grossAmount: Number(line?.discount_policy?.gross_amount || 0),
      pairDiscount: Number(line?.discount_policy?.pair_discount || 0),
    })),
    extraDiscount,
    policyByGroupId,
  });
};

const getNextVoucherNoTx = async (trx, branchId, voucherTypeCode) => {
  const latest = await trx("erp.voucher_header")
    .where({ branch_id: branchId, voucher_type_code: voucherTypeCode })
    .max({ value: "voucher_no" })
    .first();
  return Number(latest?.value || 0) + 1;
};

const fetchLinkedSalesOrderHeaderTx = async ({
  trx,
  req,
  linkedSalesOrderId,
}) => {
  const normalizedOrderId = toPositiveInt(linkedSalesOrderId);
  if (!normalizedOrderId) throw new HttpError(400, "Sales order is required");

  const row = await trx("erp.voucher_header as vh")
    .join("erp.sales_order_header as soh", "soh.voucher_id", "vh.id")
    .select(
      "vh.id",
      "soh.customer_party_id",
      "soh.salesman_employee_id",
      "soh.receive_into_account_id",
    )
    .where({
      "vh.id": normalizedOrderId,
      "vh.branch_id": req.branchId,
      "vh.voucher_type_code": SALES_VOUCHER_TYPES.salesOrder,
      "vh.status": "APPROVED",
    })
    .first();
  if (!row) throw new HttpError(400, "Linked sales order is invalid");
  return {
    id: Number(row.id),
    customerPartyId: Number(row.customer_party_id),
    salesmanEmployeeId: Number(row.salesman_employee_id),
    receiveIntoAccountId: Number(row.receive_into_account_id || 0) || null,
  };
};

let hasVoucherHeaderLinkedSoIdColumnPromise = null;
const hasVoucherHeaderLinkedSoIdColumn = async () => {
  if (!hasVoucherHeaderLinkedSoIdColumnPromise) {
    hasVoucherHeaderLinkedSoIdColumnPromise = knex.schema
      .withSchema("erp")
      .hasColumn("voucher_header", "linked_sales_order_id")
      .catch(() => false);
  }
  return hasVoucherHeaderLinkedSoIdColumnPromise;
};

const loadSalesOrderReceivableSummaryMapTx = async ({
  trx,
  req,
  salesOrderIds = [],
  excludeSalesVoucherId = null,
}) => {
  const normalizedIds = [
    ...new Set(
      (salesOrderIds || []).map((id) => toPositiveInt(id)).filter(Boolean),
    ),
  ];
  if (!normalizedIds.length) return new Map();

  const excludedVoucherId = toPositiveInt(excludeSalesVoucherId);

  let linkedReceivedQuery = trx("erp.sales_header as sh")
    .join("erp.voucher_header as svh", "svh.id", "sh.voucher_id")
    .select(
      "sh.linked_sales_order_id as sales_order_id",
      trx.raw(
        "sum(coalesce(sh.payment_received_amount, 0)) as linked_received_amount",
      ),
    )
    .whereIn("sh.linked_sales_order_id", normalizedIds)
    .where({
      "svh.branch_id": req.branchId,
      "svh.voucher_type_code": SALES_VOUCHER_TYPES.salesVoucher,
    })
    .whereNot("svh.status", "REJECTED")
    .groupBy("sh.linked_sales_order_id");

  if (excludedVoucherId) {
    linkedReceivedQuery = linkedReceivedQuery.whereNot(
      "svh.id",
      excludedVoucherId,
    );
  }

  const hasLinkedSoIdColumn = await hasVoucherHeaderLinkedSoIdColumn();
  const cashLinkedQuery = hasLinkedSoIdColumn
    ? trx("erp.voucher_header as cvh")
        .join("erp.voucher_line as vl", "vl.voucher_header_id", "cvh.id")
        .select(
          "cvh.linked_sales_order_id as sales_order_id",
          trx.raw(
            "SUM(CASE WHEN COALESCE((vl.meta->>'credit')::numeric, 0) > 0 THEN vl.amount ELSE 0 END) as cash_received_amount",
          ),
        )
        .whereIn("cvh.linked_sales_order_id", normalizedIds)
        .where({
          "cvh.branch_id": req.branchId,
          "cvh.voucher_type_code": "CASH_VOUCHER",
        })
        .whereNot("cvh.status", "REJECTED")
        .where("vl.line_kind", "PARTY")
        .groupBy("cvh.linked_sales_order_id")
    : Promise.resolve([]);

  const [orderRows, totalRows, linkedReceivedRows, cashLinkedRows] =
    await Promise.all([
      trx("erp.voucher_header as vh")
        .join("erp.sales_order_header as soh", "soh.voucher_id", "vh.id")
        .select(
          "vh.id as sales_order_id",
          "soh.payment_received_amount as sales_order_advance_amount",
          "soh.extra_discount as extra_discount",
        )
        .whereIn("vh.id", normalizedIds)
        .where({
          "vh.branch_id": req.branchId,
          "vh.voucher_type_code": SALES_VOUCHER_TYPES.salesOrder,
        }),
      trx("erp.voucher_line as vl")
        .select("vl.voucher_header_id as sales_order_id")
        .sum({ total_order_amount: "vl.amount" })
        .whereIn("vl.voucher_header_id", normalizedIds)
        .where({ "vl.line_kind": "SKU" })
        .groupBy("vl.voucher_header_id"),
      linkedReceivedQuery,
      cashLinkedQuery,
    ]);

  const totalByOrderId = new Map(
    (totalRows || []).map((row) => [
      Number(row.sales_order_id),
      Number(row.total_order_amount || 0),
    ]),
  );

  const linkedReceivedByOrderId = new Map(
    (linkedReceivedRows || []).map((row) => [
      Number(row.sales_order_id),
      Number(row.linked_received_amount || 0),
    ]),
  );

  const cashReceivedByOrderId = new Map(
    (cashLinkedRows || []).map((row) => [
      Number(row.sales_order_id),
      Number(row.cash_received_amount || 0),
    ]),
  );

  const summaryMap = new Map();
  (orderRows || []).forEach((row) => {
    const orderId = Number(row.sales_order_id || 0);
    const advanceAmount = Number(row.sales_order_advance_amount || 0);
    const totalOrderAmount = Number(totalByOrderId.get(orderId) || 0);
    const soExtraDiscount = Number(row.extra_discount || 0);
    const linkedReceivedAmount = Number(
      linkedReceivedByOrderId.get(orderId) || 0,
    );
    const cashReceivedAmount = Number(cashReceivedByOrderId.get(orderId) || 0);
    const previousPaymentsReceived = Number(
      (
        Math.max(0, advanceAmount) +
        Math.max(0, linkedReceivedAmount) +
        Math.max(0, cashReceivedAmount)
      ).toFixed(2),
    );
    summaryMap.set(orderId, {
      salesOrderAdvanceAmount: Number(Math.max(0, advanceAmount).toFixed(2)),
      linkedVouchersReceivedAmount: Number(
        Math.max(0, linkedReceivedAmount).toFixed(2),
      ),
      cashVoucherReceivedAmount: Number(
        Math.max(0, cashReceivedAmount).toFixed(2),
      ),
      totalOrderAmount: Number(Math.max(0, totalOrderAmount).toFixed(2)),
      soExtraDiscount: Number(Math.max(0, soExtraDiscount).toFixed(2)),
      previousPaymentsReceived,
    });
  });

  return summaryMap;
};

const fetchSalesOrderReceivableSummaryTx = async ({
  trx,
  req,
  linkedSalesOrderId,
  excludeSalesVoucherId = null,
}) => {
  const normalizedOrderId = toPositiveInt(linkedSalesOrderId);
  if (!normalizedOrderId) {
    return {
      salesOrderAdvanceAmount: 0,
      linkedVouchersReceivedAmount: 0,
      totalOrderAmount: 0,
      previousPaymentsReceived: 0,
    };
  }
  const summaryMap = await loadSalesOrderReceivableSummaryMapTx({
    trx,
    req,
    salesOrderIds: [normalizedOrderId],
    excludeSalesVoucherId,
  });
  return (
    summaryMap.get(normalizedOrderId) || {
      salesOrderAdvanceAmount: 0,
      linkedVouchersReceivedAmount: 0,
      totalOrderAmount: 0,
      previousPaymentsReceived: 0,
    }
  );
};

const loadOpenSalesOrderLinesTx = async ({
  trx,
  req,
  linkedSalesOrderId = null,
  excludeSalesVoucherId = null,
}) => {
  const linkedOrderId = toPositiveInt(linkedSalesOrderId);
  const excludedVoucherId = toPositiveInt(excludeSalesVoucherId);

  let orderLinesQuery = trx("erp.voucher_header as vh")
    .join("erp.sales_order_header as soh", "soh.voucher_id", "vh.id")
    .join("erp.voucher_line as vl", "vl.voucher_header_id", "vh.id")
    .join("erp.skus as s", "s.id", "vl.sku_id")
    .join("erp.variants as v", "v.id", "s.variant_id")
    .join("erp.items as i", "i.id", "v.item_id")
    .leftJoin("erp.uom as lu", "lu.id", "vl.uom_id")
    .select(
      "vh.id as sales_order_id",
      "vh.voucher_no as sales_order_voucher_no",
      "vh.book_no as sales_order_book_no",
      "vh.voucher_date as sales_order_voucher_date",
      "soh.customer_party_id",
      "soh.salesman_employee_id",
      "soh.payment_received_amount as sales_order_payment_received_amount",
      "soh.receive_into_account_id as sales_order_receive_into_account_id",
      "vl.id as sales_order_line_id",
      "vl.line_no as sales_order_line_no",
      "vl.sku_id",
      "vl.uom_id",
      "vl.qty as ordered_pairs",
      "vl.meta as sales_order_line_meta",
      "s.sku_code",
      "i.name as item_name",
      "i.base_uom_id",
      "lu.code as line_uom_code",
      "lu.name as line_uom_name",
      "v.sale_rate",
    )
    .where({
      "vh.branch_id": req.branchId,
      "vh.voucher_type_code": SALES_VOUCHER_TYPES.salesOrder,
      "vh.status": "APPROVED",
      "vl.line_kind": "SKU",
    });
  if (linkedOrderId) {
    orderLinesQuery = orderLinesQuery.where("vh.id", linkedOrderId);
  }

  // Join directly to the SO voucher_line via meta.sales_order_line_id so delivery
  // tracking works even when sales_header.linked_sales_order_id was not set (e.g.
  // old records or edge-case saves where the header field was missing).
  let deliveredPairsQuery = trx("erp.voucher_header as svh")
    .join("erp.voucher_line as svl", "svl.voucher_header_id", "svh.id")
    .joinRaw(
      `join erp.voucher_line as sol on sol.id = (case when coalesce(svl.meta->>'sales_order_line_id', '') ~ '^[0-9]+$' then cast(svl.meta->>'sales_order_line_id' as bigint) else null end)`,
    )
    .select(
      trx.raw("sol.voucher_header_id as sales_order_id"),
      trx.raw("sol.id as sales_order_line_id"),
      trx.raw("sum(svl.qty) as delivered_pairs"),
    )
    .where({
      "svh.branch_id": req.branchId,
      "svh.voucher_type_code": SALES_VOUCHER_TYPES.salesVoucher,
      "svl.line_kind": "SKU",
    })
    .whereNot("svh.status", "REJECTED")
    .whereRaw("coalesce(svl.meta->>'movement_kind', '') = 'SALE'")
    .whereRaw("coalesce(svl.meta->>'sales_order_line_id', '') ~ '^[0-9]+$'");
  if (linkedOrderId) {
    deliveredPairsQuery = deliveredPairsQuery.whereRaw(
      "sol.voucher_header_id = ?",
      [linkedOrderId],
    );
  }
  if (excludedVoucherId) {
    deliveredPairsQuery = deliveredPairsQuery.whereNot(
      "svh.id",
      excludedVoucherId,
    );
  }
  deliveredPairsQuery = deliveredPairsQuery.groupByRaw(
    "sol.voucher_header_id, sol.id",
  );

  const [orderLines, deliveredRows] = await Promise.all([
    orderLinesQuery
      .orderBy("vh.voucher_no", "desc")
      .orderBy("vl.line_no", "asc"),
    deliveredPairsQuery,
  ]);

  const deliveredPairsByLineKey = new Map(
    (deliveredRows || []).map((row) => [
      `${Number(row.sales_order_id)}:${Number(row.sales_order_line_id)}`,
      Number(row.delivered_pairs || 0),
    ]),
  );

  return (orderLines || [])
    .map((row) => {
      const meta =
        row.sales_order_line_meta &&
        typeof row.sales_order_line_meta === "object"
          ? row.sales_order_line_meta
          : {};
      const baseUomId = toPositiveInt(row.base_uom_id);
      const selectedUomId =
        toPositiveInt(meta.uom_id) ||
        toPositiveInt(row.uom_id) ||
        baseUomId ||
        null;
      const explicitFactor = Number(meta.uom_factor_to_base || 0);
      const fallbackStatus = normalizeRowStatus(meta.row_status);
      const legacyFactor =
        fallbackStatus === "PACKED" ? PAIRS_PER_PACKED_UNIT : 1;
      const unitFactorToBase =
        Number.isFinite(explicitFactor) && explicitFactor > 0
          ? Number(explicitFactor)
          : legacyFactor;
      const isPacked =
        Number(selectedUomId || 0) > 0 && Number(baseUomId || 0) > 0
          ? Number(selectedUomId) !== Number(baseUomId)
          : toBool(meta.is_packed) || fallbackStatus === "PACKED";
      const rowStatus = isPacked ? "PACKED" : "LOOSE";
      const orderedPairs = Number(row.ordered_pairs || 0);
      const deliveredPairs = Number(
        deliveredPairsByLineKey.get(
          `${Number(row.sales_order_id)}:${Number(row.sales_order_line_id)}`,
        ) || 0,
      );
      const safeDeliveredPairs = Math.max(
        0,
        Math.min(orderedPairs, deliveredPairs),
      );
      const openPairs = Number((orderedPairs - safeDeliveredPairs).toFixed(3));
      if (openPairs <= 0) return null;

      const orderedQty = Number((orderedPairs / unitFactorToBase).toFixed(3));
      const deliveredQty = Number(
        (safeDeliveredPairs / unitFactorToBase).toFixed(3),
      );
      const openQty = Number((orderedQty - deliveredQty).toFixed(3));

      return {
        sales_order_id: Number(row.sales_order_id),
        sales_order_voucher_no: Number(row.sales_order_voucher_no),
        sales_order_book_no: String(row.sales_order_book_no || "").trim(),
        sales_order_voucher_date: toDateOnly(row.sales_order_voucher_date),
        customer_party_id: Number(row.customer_party_id),
        salesman_employee_id: Number(row.salesman_employee_id),
        sales_order_payment_received_amount: Number(
          row.sales_order_payment_received_amount || 0,
        ),
        sales_order_receive_into_account_id:
          Number(row.sales_order_receive_into_account_id || 0) || null,
        sales_order_line_id: Number(row.sales_order_line_id),
        sales_order_line_no: Number(row.sales_order_line_no),
        sku_id: Number(row.sku_id),
        sku_code: String(row.sku_code || "").trim(),
        item_name: String(row.item_name || "").trim(),
        uom_id: selectedUomId,
        uom_code:
          String(meta.uom_code || row.line_uom_code || "")
            .trim()
            .toUpperCase() || null,
        uom_name:
          String(meta.uom_name || row.line_uom_name || "").trim() || null,
        uom_factor_to_base: Number(unitFactorToBase.toFixed(6)),
        row_status: rowStatus,
        is_packed: isPacked,
        ordered_pairs: Number(orderedPairs.toFixed(3)),
        delivered_pairs: Number(safeDeliveredPairs.toFixed(3)),
        open_pairs: Number(openPairs.toFixed(3)),
        ordered_qty: Number(orderedQty.toFixed(3)),
        delivered_qty: Number(deliveredQty.toFixed(3)),
        open_qty: Number(openQty.toFixed(3)),
        pair_rate:
          toPositiveNumber(meta.pair_rate, 2) ||
          toPositiveNumber(row.sale_rate, 2) ||
          0,
        pair_discount: toSignedNumber(meta.pair_discount, 2) ?? 0,
      };
    })
    .filter(Boolean);
};

const normalizeSalesOrderLinesTx = async ({
  trx,
  rawLines = [],
  allowRateDiscountOverride = false,
}) => {
  const lines = Array.isArray(rawLines) ? rawLines : [];
  if (!lines.length) throw new HttpError(400, "Voucher lines are required");

  const skuIds = lines
    .map((line) => toPositiveInt(line?.sku_id || line?.skuId))
    .filter(Boolean);
  const uniqueSkuIds = [...new Set(skuIds)];
  const skuMap = await fetchSkuMapTx({ trx, skuIds: uniqueSkuIds });
  if (skuMap.size !== uniqueSkuIds.length)
    throw new HttpError(400, "One or more selected SKUs are invalid");
  const unitOptionsByBaseUomId = await loadSkuUnitOptionsByBaseUomIdTx({
    trx,
    baseUomIds: [
      ...new Set(
        [...skuMap.values()]
          .map((row) => toPositiveInt(row?.base_uom_id))
          .filter(Boolean),
      ),
    ],
  });

  return lines.map((line, index) => {
    const lineNo = index + 1;
    const skuId = toPositiveInt(line?.sku_id || line?.skuId);
    const sku = skuMap.get(Number(skuId));
    if (!sku) throw new HttpError(400, `Line ${lineNo}: SKU is invalid`);

    const unitSelection = resolveSkuUnitSelection({
      line,
      sku,
      unitOptions: unitOptionsByBaseUomId.get(Number(sku.base_uom_id)) || [],
      lineNo,
    });
    const rowStatus = unitSelection.rowStatus;
    const isPacked = unitSelection.isPacked;
    const saleQty = toPositiveNumber(
      line?.sale_qty || line?.saleQty || line?.qty,
      3,
    );
    if (!saleQty)
      throw new HttpError(400, `Line ${lineNo}: sale quantity is required`);
    const totalPairs = qtyToBasePairs({
      lineNo,
      qty: saleQty,
      factorToBase: unitSelection.factorToBase,
    });

    const autoPairRate = toPositiveNumber(sku.sale_rate, 2);
    const pairRateInput = toPositiveNumber(
      line?.pair_rate || line?.pairRate || line?.rate,
      2,
    );
    const pairRate = pairRateInput || autoPairRate;
    if (!pairRate)
      throw new HttpError(400, `Line ${lineNo}: pair rate is required`);
    if (
      !sku.rate_editable &&
      !allowRateDiscountOverride &&
      autoPairRate &&
      !approxEq(pairRate, autoPairRate)
    ) {
      throw new HttpError(400, `Line ${lineNo}: rate override is not allowed`);
    }

    const pairDiscount = toSignedNumber(
      line?.pair_discount ?? line?.pairDiscount ?? 0,
      2,
    );
    if (pairDiscount === null)
      throw new HttpError(400, `Line ${lineNo}: pair discount is invalid`);
    if (pairDiscount >= pairRate)
      throw new HttpError(
        400,
        `Line ${lineNo}: pair discount must be less than pair rate`,
      );

    const totalDiscount = Number((totalPairs * pairDiscount).toFixed(2));
    const lineTotal = Number(
      (totalPairs * (pairRate - pairDiscount)).toFixed(2),
    );
    return {
      line_no: lineNo,
      line_kind: "SKU",
      sku_id: Number(skuId),
      uom_id: Number(unitSelection.uomId),
      qty: Number(totalPairs.toFixed(3)),
      rate: Number(pairRate.toFixed(2)),
      amount: lineTotal,
      reference_no: normalizeText(line?.reference_no || line?.referenceNo, 120),
      meta: {
        uom_id: Number(unitSelection.uomId),
        uom_factor_to_base: Number(unitSelection.factorToBase.toFixed(6)),
        uom_code: unitSelection.unitCode || undefined,
        uom_name: unitSelection.unitName || undefined,
        row_status: rowStatus,
        status: rowStatus,
        is_packed: isPacked,
        sale_qty: Number(saleQty.toFixed(3)),
        return_qty: 0,
        pair_rate: Number(pairRate.toFixed(2)),
        pair_discount: Number(pairDiscount.toFixed(2)),
        total_discount: Number(totalDiscount.toFixed(2)),
        total_amount: Number(lineTotal.toFixed(2)),
        total_pairs: Number(totalPairs.toFixed(3)),
      },
      discount_policy: {
        product_group_id: Number(sku.group_id || 0) || null,
        product_group_name: String(sku.product_group_name || "").trim(),
        qty_pairs: Number(totalPairs.toFixed(3)),
        gross_amount: Number((totalPairs * pairRate).toFixed(2)),
        pair_discount: Number(pairDiscount.toFixed(2)),
      },
      sales_line: null,
      summary: {
        line_total: Number(lineTotal.toFixed(2)),
      },
    };
  });
};

const loadSalesOrderLineEditStateTx = async ({
  trx,
  req,
  salesOrderId,
  excludeSalesVoucherId = null,
}) => {
  const linkedOrderId = toPositiveInt(salesOrderId);
  if (!linkedOrderId) return [];
  const excludedVoucherId = toPositiveInt(excludeSalesVoucherId);

  const orderLinesQuery = trx("erp.voucher_header as vh")
    .join("erp.voucher_line as vl", "vl.voucher_header_id", "vh.id")
    .select(
      "vh.id as sales_order_id",
      "vl.id as sales_order_line_id",
      "vl.line_no",
      "vl.sku_id",
      "vl.uom_id",
      "vl.qty as ordered_pairs",
      "vl.rate",
      "vl.meta",
    )
    .where({
      "vh.id": linkedOrderId,
      "vh.branch_id": req.branchId,
      "vh.voucher_type_code": SALES_VOUCHER_TYPES.salesOrder,
      "vl.line_kind": "SKU",
    })
    .orderBy("vl.line_no", "asc");

  let deliveredPairsQuery = trx("erp.voucher_header as svh")
    .join("erp.voucher_line as svl", "svl.voucher_header_id", "svh.id")
    .joinRaw(
      `join erp.voucher_line as sol on sol.id = (case when coalesce(svl.meta->>'sales_order_line_id', '') ~ '^[0-9]+$' then cast(svl.meta->>'sales_order_line_id' as bigint) else null end) and sol.voucher_header_id = ?`,
      [linkedOrderId],
    )
    .select(
      trx.raw("sol.id as sales_order_line_id"),
      trx.raw("sum(svl.qty) as delivered_pairs"),
    )
    .where({
      "svh.branch_id": req.branchId,
      "svh.voucher_type_code": SALES_VOUCHER_TYPES.salesVoucher,
      "svl.line_kind": "SKU",
    })
    .whereNot("svh.status", "REJECTED")
    .whereRaw("coalesce(svl.meta->>'movement_kind', '') = 'SALE'")
    .whereRaw("coalesce(svl.meta->>'sales_order_line_id', '') ~ '^[0-9]+$'");

  if (excludedVoucherId) {
    deliveredPairsQuery = deliveredPairsQuery.whereNot(
      "svh.id",
      excludedVoucherId,
    );
  }

  deliveredPairsQuery = deliveredPairsQuery.groupBy(trx.raw("sol.id"));

  const [orderLines, deliveredRows] = await Promise.all([
    orderLinesQuery,
    deliveredPairsQuery,
  ]);

  const deliveredByLineId = new Map(
    (deliveredRows || []).map((row) => [
      Number(row.sales_order_line_id || 0),
      Number(row.delivered_pairs || 0),
    ]),
  );

  return (orderLines || []).map((row) => {
    const meta = row.meta && typeof row.meta === "object" ? row.meta : {};
    const orderedPairs = Number(row.ordered_pairs || 0);
    const deliveredPairs = Number(
      Math.max(
        0,
        Math.min(
          orderedPairs,
          Number(
            deliveredByLineId.get(Number(row.sales_order_line_id || 0)) || 0,
          ),
        ),
      ).toFixed(3),
    );
    const rowStatus = normalizeRowStatus(meta.row_status);
    const uomId = toPositiveInt(meta.uom_id) || toPositiveInt(row.uom_id);
    const uomFactorToBase = Number(meta.uom_factor_to_base || 0) || null;
    const pairDiscount = toSignedNumber(meta.pair_discount, 2) ?? 0;
    return {
      sales_order_line_id: Number(row.sales_order_line_id || 0),
      line_no: Number(row.line_no || 0),
      sku_id: Number(row.sku_id || 0) || null,
      uom_id: uomId || null,
      uom_factor_to_base: uomFactorToBase ? Number(uomFactorToBase) : null,
      row_status: rowStatus,
      ordered_pairs: Number(orderedPairs.toFixed(3)),
      delivered_pairs: deliveredPairs,
      rate: Number(
        toPositiveNumber(meta.pair_rate, 2) ||
          toPositiveNumber(row.rate, 2) ||
          0,
      ),
      pair_discount: Number(pairDiscount.toFixed(2)),
    };
  });
};

const validateSalesOrderEditableLines = ({
  existingLines = [],
  nextLines = [],
}) => {
  const nextLineByNo = new Map(
    (nextLines || []).map((line) => [Number(line.line_no || 0), line]),
  );

  (existingLines || []).forEach((existingLine) => {
    const lineNo = Number(existingLine.line_no || 0);
    const deliveredPairs = Number(existingLine.delivered_pairs || 0);
    if (deliveredPairs <= 0) return;

    const nextLine = nextLineByNo.get(lineNo);
    if (!nextLine) {
      throw new HttpError(
        400,
        `Line ${lineNo}: delivered sales order row cannot be removed`,
      );
    }

    if (Number(nextLine.sku_id || 0) !== Number(existingLine.sku_id || 0)) {
      throw new HttpError(
        400,
        `Line ${lineNo}: article cannot be changed after delivery`,
      );
    }

    const nextUomId = toPositiveInt(nextLine.uom_id || nextLine.meta?.uom_id);
    const existingUomId = toPositiveInt(existingLine.uom_id);
    if (
      nextUomId &&
      existingUomId &&
      Number(nextUomId) !== Number(existingUomId)
    ) {
      throw new HttpError(
        400,
        `Line ${lineNo}: unit cannot be changed after delivery`,
      );
    }
    if (!nextUomId || !existingUomId) {
      if (
        String(nextLine.meta?.row_status || "")
          .trim()
          .toUpperCase() !==
        String(existingLine.row_status || "")
          .trim()
          .toUpperCase()
      ) {
        throw new HttpError(
          400,
          `Line ${lineNo}: unit cannot be changed after delivery`,
        );
      }
    }

    if (
      !approxEq(
        Number(nextLine.rate || 0),
        Number(existingLine.rate || 0),
        0.01,
      )
    ) {
      throw new HttpError(
        400,
        `Line ${lineNo}: rate cannot be changed after delivery`,
      );
    }

    if (
      !approxEq(
        Number(nextLine.meta?.pair_discount || 0),
        Number(existingLine.pair_discount || 0),
        0.01,
      )
    ) {
      throw new HttpError(
        400,
        `Line ${lineNo}: discount cannot be changed after delivery`,
      );
    }

    if (Number(nextLine.qty || 0) + 0.0001 < deliveredPairs) {
      throw new HttpError(
        400,
        `Line ${lineNo}: quantity cannot be less than already delivered quantity`,
      );
    }

    if (
      deliveredPairs >= Number(existingLine.ordered_pairs || 0) - 0.0001 &&
      !approxEq(
        Number(nextLine.qty || 0),
        Number(existingLine.ordered_pairs || 0),
        0.001,
      )
    ) {
      throw new HttpError(
        400,
        `Line ${lineNo}: fully delivered row cannot be changed`,
      );
    }
  });
};

const normalizeSalesVoucherLinesTx = async ({
  trx,
  req,
  rawLines = [],
  saleMode,
  linkedSalesOrderId = null,
  excludeSalesVoucherId = null,
  allowRateDiscountOverride = false,
}) => {
  const lines = Array.isArray(rawLines) ? rawLines : [];
  if (!lines.length) throw new HttpError(400, "Voucher lines are required");

  const reasonIds = lines
    .map((line) =>
      toPositiveInt(line?.return_reason_id || line?.returnReasonId),
    )
    .filter(Boolean);
  const reasonMap = await fetchReturnReasonMapTx({ trx, reasonIds });
  if (reasonMap.size !== [...new Set(reasonIds)].length)
    throw new HttpError(400, "One or more return reasons are invalid");

  let linkedOrder = null;
  let pendingSoLineMap = new Map();
  // When editing, SO lines already committed by this voucher may no longer appear
  // as "open" if other deliveries have since consumed all remaining pairs. This map
  // provides a fallback so users can re-save (or reduce) those lines without errors.
  let committedSoLineFallbackMap = new Map();
  if (saleMode === "FROM_SO") {
    linkedOrder = await fetchLinkedSalesOrderHeaderTx({
      trx,
      req,
      linkedSalesOrderId,
    });
    const pendingSoLines = await loadOpenSalesOrderLinesTx({
      trx,
      req,
      linkedSalesOrderId,
      excludeSalesVoucherId,
    });
    pendingSoLineMap = new Map(
      pendingSoLines.map((line) => [Number(line.sales_order_line_id), line]),
    );

    if (excludeSalesVoucherId) {
      // In edit mode, build a fallback from the existing voucher's committed lines.
      // This covers SO lines that have zero open pairs (fully consumed by other
      // deliveries) but were valid when this voucher was originally saved.
      const existingLines = await trx("erp.voucher_line")
        .select("sku_id", "uom_id", "qty", "meta")
        .where({ voucher_header_id: excludeSalesVoucherId, line_kind: "SKU" })
        .whereRaw("coalesce(meta->>'movement_kind', '') = 'SALE'")
        .whereRaw("coalesce(meta->>'sales_order_line_id', '') ~ '^[0-9]+$'");

      for (const el of existingLines) {
        const elMeta =
          el.meta && typeof el.meta === "object" ? el.meta : {};
        const soLineId = toPositiveInt(elMeta.sales_order_line_id);
        if (!soLineId || pendingSoLineMap.has(soLineId)) continue;

        const baseUomId =
          toPositiveInt(elMeta.base_uom_id) || toPositiveInt(el.uom_id);
        const selectedUomId =
          toPositiveInt(elMeta.uom_id) || toPositiveInt(el.uom_id) || null;
        const explicitFactor = Number(elMeta.uom_factor_to_base || 0);
        const fallbackStatus = normalizeRowStatus(elMeta.row_status);
        const legacyFactor =
          fallbackStatus === "PACKED" ? PAIRS_PER_PACKED_UNIT : 1;
        const unitFactorToBase =
          Number.isFinite(explicitFactor) && explicitFactor > 0
            ? explicitFactor
            : legacyFactor;
        const isPacked = toBool(elMeta.is_packed) || fallbackStatus === "PACKED";
        const rowStatus = isPacked ? "PACKED" : "LOOSE";
        const committedPairs = Number(el.qty || 0);

        const existing = committedSoLineFallbackMap.get(soLineId);
        committedSoLineFallbackMap.set(soLineId, {
          sales_order_id: linkedSalesOrderId,
          sales_order_voucher_no: linkedOrder?.voucherNo || null,
          sales_order_line_id: soLineId,
          sales_order_line_no: toPositiveInt(elMeta.sales_order_line_no) || null,
          sku_id: Number(el.sku_id),
          sku_code: String(elMeta.sku_code || "").trim(),
          item_name: String(elMeta.item_name || "").trim(),
          uom_id: selectedUomId,
          uom_code:
            String(elMeta.uom_code || "")
              .trim()
              .toUpperCase() || null,
          uom_name: String(elMeta.uom_name || "").trim() || null,
          uom_factor_to_base: Number(unitFactorToBase.toFixed(6)),
          row_status: rowStatus,
          is_packed: isPacked,
          // open_pairs = committed pairs so re-saving the same qty always passes;
          // accumulated across multiple voucher lines for this SO line.
          open_pairs: Number(
            ((existing?.open_pairs || 0) + committedPairs).toFixed(3),
          ),
          ordered_pairs: committedPairs,
          delivered_pairs: 0,
          ordered_qty: 0,
          delivered_qty: 0,
          open_qty: 0,
          pair_rate:
            toPositiveNumber(elMeta.pair_rate, 2) || 0,
          pair_discount: toSignedNumber(elMeta.pair_discount, 2) ?? 0,
        });
      }
    }

    if (!pendingSoLineMap.size && !committedSoLineFallbackMap.size) {
      throw new HttpError(400, "Selected sales order has no pending lines");
    }
  }

  const skuIds = lines
    .map((line) => {
      const sourceLineId = toPositiveInt(
        line?.sales_order_line_id || line?.salesOrderLineId,
      );
      if (saleMode === "FROM_SO" && sourceLineId) {
        const source =
          pendingSoLineMap.get(Number(sourceLineId)) ||
          committedSoLineFallbackMap.get(Number(sourceLineId));
        if (source) return Number(source.sku_id);
      }
      return toPositiveInt(line?.sku_id || line?.skuId);
    })
    .filter(Boolean);
  const uniqueSkuIds = [...new Set(skuIds)];
  const skuMap = await fetchSkuMapTx({ trx, skuIds: uniqueSkuIds });
  if (skuMap.size !== uniqueSkuIds.length)
    throw new HttpError(400, "One or more selected SKUs are invalid");
  const unitOptionsByBaseUomId = await loadSkuUnitOptionsByBaseUomIdTx({
    trx,
    baseUomIds: [
      ...new Set(
        [...skuMap.values()]
          .map((row) => toPositiveInt(row?.base_uom_id))
          .filter(Boolean),
      ),
    ],
  });

  const consumedPairsBySourceLine = new Map();
  let salesTotal = 0;
  let returnsTotal = 0;
  return {
    linkedOrder,
    lines: lines.map((line, index) => {
      const lineNo = index + 1;
      const sourceLineId = toPositiveInt(
        line?.sales_order_line_id || line?.salesOrderLineId,
      );
      const soSourceLine =
        saleMode === "FROM_SO"
          ? (pendingSoLineMap.get(Number(sourceLineId || 0)) ||
              committedSoLineFallbackMap.get(Number(sourceLineId || 0)))
          : null;
      if (saleMode === "FROM_SO" && !soSourceLine) {
        throw new HttpError(
          400,
          `Line ${lineNo}: select a pending sales order line`,
        );
      }

      const skuId = soSourceLine
        ? Number(soSourceLine.sku_id)
        : toPositiveInt(line?.sku_id || line?.skuId);
      const sku = skuMap.get(Number(skuId));
      if (!sku) throw new HttpError(400, `Line ${lineNo}: SKU is invalid`);
      if (
        soSourceLine &&
        toPositiveInt(line?.sku_id || line?.skuId) &&
        Number(line.sku_id || line.skuId) !== Number(soSourceLine.sku_id)
      ) {
        throw new HttpError(
          400,
          `Line ${lineNo}: selected SKU does not match sales order line`,
        );
      }

      const unitSelection = soSourceLine
        ? resolveSkuUnitSelection({
            line: {
              ...line,
              uom_id: soSourceLine.uom_id,
              row_status: soSourceLine.row_status,
              is_packed: soSourceLine.is_packed,
            },
            sku,
            unitOptions:
              unitOptionsByBaseUomId.get(Number(sku.base_uom_id)) || [],
            lineNo,
          })
        : resolveSkuUnitSelection({
            line,
            sku,
            unitOptions:
              unitOptionsByBaseUomId.get(Number(sku.base_uom_id)) || [],
            lineNo,
          });
      const rowStatus = unitSelection.rowStatus;
      const isPacked = unitSelection.isPacked;
      const saleQty = toNonNegativeNumber(
        line?.sale_qty || line?.saleQty || 0,
        3,
      );
      const returnQty = toNonNegativeNumber(
        line?.return_qty || line?.returnQty || 0,
        3,
      );
      if (saleQty === null || returnQty === null)
        throw new HttpError(400, `Line ${lineNo}: quantities are invalid`);
      if ((saleQty > 0 && returnQty > 0) || (saleQty <= 0 && returnQty <= 0)) {
        throw new HttpError(
          400,
          `Line ${lineNo}: enter either sale quantity or return quantity`,
        );
      }
      if (saleMode === "FROM_SO" && returnQty > 0) {
        throw new HttpError(
          400,
          `Line ${lineNo}: returns cannot be posted in From Sales Order mode`,
        );
      }

      const usedQty = saleQty > 0 ? saleQty : returnQty;
      const totalPairs = qtyToBasePairs({
        lineNo,
        qty: usedQty,
        factorToBase: unitSelection.factorToBase,
      });
      if (soSourceLine) {
        const consumedPairs = Number(
          consumedPairsBySourceLine.get(
            Number(soSourceLine.sales_order_line_id),
          ) || 0,
        );
        const nextConsumedPairs = Number(
          (consumedPairs + totalPairs).toFixed(3),
        );
        if (nextConsumedPairs > Number(soSourceLine.open_pairs || 0) + 0.0001) {
          throw new HttpError(
            400,
            `Line ${lineNo}: quantity exceeds pending sales order balance`,
          );
        }
        consumedPairsBySourceLine.set(
          Number(soSourceLine.sales_order_line_id),
          nextConsumedPairs,
        );
      }

      const returnReasonId = toPositiveInt(
        line?.return_reason_id || line?.returnReasonId,
      );
      if (returnQty > 0 && !returnReasonId)
        throw new HttpError(400, `Line ${lineNo}: return reason is required`);
      if (returnQty === 0 && returnReasonId)
        throw new HttpError(
          400,
          `Line ${lineNo}: return reason is only valid for return qty`,
        );

      const autoPairRate = soSourceLine
        ? toPositiveNumber(soSourceLine.pair_rate, 2) ||
          toPositiveNumber(sku.sale_rate, 2)
        : toPositiveNumber(sku.sale_rate, 2);
      const pairRateInput = toPositiveNumber(
        line?.pair_rate || line?.pairRate || line?.rate,
        2,
      );
      const pairRate = pairRateInput || autoPairRate;
      if (!pairRate)
        throw new HttpError(400, `Line ${lineNo}: pair rate is required`);
      if (
        !sku.rate_editable &&
        !allowRateDiscountOverride &&
        autoPairRate &&
        !approxEq(pairRate, autoPairRate)
      ) {
        throw new HttpError(
          400,
          `Line ${lineNo}: rate override is not allowed`,
        );
      }

      const autoPairDiscount = soSourceLine
        ? toSignedNumber(soSourceLine.pair_discount ?? 0, 2) ?? 0
        : 0;
      const pairDiscountInput = soSourceLine
        ? autoPairDiscount
        : toSignedNumber(
            line?.pair_discount ?? line?.pairDiscount ?? autoPairDiscount,
            2,
          );
      const pairDiscount =
        pairDiscountInput === null
          ? null
          : Number(pairDiscountInput.toFixed(2));
      if (pairDiscount === null)
        throw new HttpError(400, `Line ${lineNo}: pair discount is invalid`);
      if (pairDiscount >= pairRate)
        throw new HttpError(
          400,
          `Line ${lineNo}: pair discount must be less than pair rate`,
        );

      const totalDiscount = Number((totalPairs * pairDiscount).toFixed(2));
      const lineTotal = Number(
        (totalPairs * (pairRate - pairDiscount)).toFixed(2),
      );
      const movementKind = saleQty > 0 ? "SALE" : "RETURN";
      if (saleQty > 0) salesTotal = Number((salesTotal + lineTotal).toFixed(2));
      if (returnQty > 0)
        returnsTotal = Number((returnsTotal + lineTotal).toFixed(2));

      return {
        line_no: lineNo,
        line_kind: "SKU",
        sku_id: Number(skuId),
        uom_id: Number(unitSelection.uomId),
        qty: Number(totalPairs.toFixed(3)),
        rate: Number(pairRate.toFixed(2)),
        amount:
          movementKind === "RETURN"
            ? Number((-1 * lineTotal).toFixed(2))
            : Number(lineTotal.toFixed(2)),
        reference_no: normalizeText(
          line?.reference_no || line?.referenceNo,
          120,
        ),
        meta: {
          uom_id: Number(unitSelection.uomId),
          uom_factor_to_base: Number(unitSelection.factorToBase.toFixed(6)),
          uom_code: unitSelection.unitCode || undefined,
          uom_name: unitSelection.unitName || undefined,
          row_status: rowStatus,
          status: rowStatus,
          is_packed: isPacked,
          sale_qty: Number(saleQty.toFixed(3)),
          return_qty: Number(returnQty.toFixed(3)),
          return_reason_id: returnReasonId || undefined,
          pair_rate: Number(pairRate.toFixed(2)),
          pair_discount: Number(pairDiscount.toFixed(2)),
          total_discount: Number(totalDiscount.toFixed(2)),
          total_amount: Number(lineTotal.toFixed(2)),
          total_pairs: Number(totalPairs.toFixed(3)),
          movement_kind: movementKind,
          sales_order_line_id: soSourceLine
            ? Number(soSourceLine.sales_order_line_id)
            : toPositiveInt(
                line?.sales_order_line_id || line?.salesOrderLineId,
              ) || undefined,
        },
        discount_policy: {
          product_group_id: Number(sku.group_id || 0) || null,
          product_group_name: String(sku.product_group_name || "").trim(),
          qty_pairs:
            movementKind === "SALE" ? Number(totalPairs.toFixed(3)) : 0,
          gross_amount:
            movementKind === "SALE"
              ? Number((totalPairs * pairRate).toFixed(2))
              : 0,
          pair_discount: Number(pairDiscount.toFixed(2)),
        },
        sales_line: {
          is_packed: isPacked,
          sale_qty: Number(saleQty.toFixed(3)),
          return_qty: Number(returnQty.toFixed(3)),
          return_reason_id: returnReasonId || null,
          pair_rate: Number(pairRate.toFixed(2)),
          pair_discount: Number(pairDiscount.toFixed(2)),
          total_discount: Number(totalDiscount.toFixed(2)),
          total_amount: Number(lineTotal.toFixed(2)),
        },
        summary: {
          line_total: Number(lineTotal.toFixed(2)),
        },
      };
    }),
    totals: {
      totalSalesAmount: Number(salesTotal.toFixed(2)),
      totalReturnsAmount: Number(returnsTotal.toFixed(2)),
    },
  };
};

const validateSalesPayloadTx = async ({
  trx,
  req,
  voucherTypeCode,
  payload,
  currentVoucherId = null,
  excludeSalesVoucherId = null,
  allowRateDiscountOverride = false,
  allowCashPaymentOverride = false,
}) => {
  const voucherDate = toDateOnly(payload?.voucher_date);
  if (!voucherDate) throw new HttpError(400, "Voucher date is required");

  if (voucherTypeCode === SALES_VOUCHER_TYPES.salesOrder) {
    const customer = await validateCustomerTx({
      trx,
      req,
      customerPartyId: payload?.customer_party_id,
    });
    const salesman = await validateSalesmanTx({
      trx,
      req,
      salesmanEmployeeId: payload?.salesman_employee_id,
    });
    const advanceReceive = toBool(payload?.advance_receive);
    let paymentReceivedAmount = toNonNegativeNumber(
      payload?.payment_received_amount || 0,
      2,
    );
    if (paymentReceivedAmount === null)
      throw new HttpError(400, "Payment received amount is invalid");
    const lines = await normalizeSalesOrderLinesTx({
      trx,
      rawLines: payload?.lines || [],
      allowRateDiscountOverride,
    });
    const currentSalesOrderId = toPositiveInt(currentVoucherId);
    if (currentSalesOrderId) {
      const existingLineStates = await loadSalesOrderLineEditStateTx({
        trx,
        req,
        salesOrderId: currentSalesOrderId,
      });
      validateSalesOrderEditableLines({
        existingLines: existingLineStates,
        nextLines: lines,
      });
    }
    const totalSalesAmount = Number(
      lines
        .reduce((sum, line) => sum + Number(line.summary.line_total || 0), 0)
        .toFixed(2),
    );
    const extraDiscount = toSignedNumber(payload?.extra_discount ?? 0, 2);
    if (extraDiscount === null)
      throw new HttpError(400, "Extra discount is invalid");
    const finalAmount = Number((totalSalesAmount - extraDiscount).toFixed(2));
    if (finalAmount < 0)
      throw new HttpError(400, "Final amount cannot be negative");
    const discountPolicy = await evaluateVoucherDiscountPolicyTx({
      trx,
      lines,
      extraDiscount,
    });
    if (!advanceReceive) {
      paymentReceivedAmount = 0;
    }
    if (Number(paymentReceivedAmount) > Number(finalAmount) + 0.0001) {
      throw new HttpError(
        400,
        "Advance received amount cannot exceed voucher total amount",
      );
    }
    if (advanceReceive && Number(paymentReceivedAmount) <= 0) {
      throw new HttpError(
        400,
        "Advance receive is enabled but no advanced payment amount was entered",
      );
    }
    const receiveIntoAccountId = advanceReceive
      ? await validateReceiveAccountTx({
          trx,
          req,
          receiveIntoAccountId: payload?.receive_into_account_id,
        })
      : null;
    const bookNo = normalizeText(
      payload?.reference_no || payload?.book_no,
      120,
    );
    if (!bookNo) throw new HttpError(400, "Bill number is required");
    return {
      voucherDate,
      bookNo,
      referenceNo: bookNo,
      remarks: normalizeText(payload?.description || payload?.remarks, 1000),
      customerPartyId: customer.id,
      customerName: customer.name,
      customerPhoneNumber: normalizeText(
        payload?.customer_phone_number || customer.phone1,
        30,
      ),
      salesmanEmployeeId: salesman.id,
      advanceReceive,
      receiveIntoAccountId,
      paymentReceivedAmount: Number(paymentReceivedAmount.toFixed(2)),
      deliveryMethod: normalizeDeliveryMethod(payload?.delivery_method),
      saleMode: "DIRECT",
      paymentType: "CASH",
      linkedSalesOrderId: null,
      paymentDueDate: null,
      extraDiscount: Number(extraDiscount.toFixed(2)),
      discountPolicyExceeded: discountPolicy.hasViolation,
      discountPolicy,
      lines,
      totals: {
        totalSalesAmount,
        totalReturnsAmount: 0,
        extraDiscount: Number(extraDiscount.toFixed(2)),
        finalAmount,
      },
    };
  }

  if (voucherTypeCode !== SALES_VOUCHER_TYPES.salesVoucher) {
    throw new HttpError(400, "Invalid sales voucher type");
  }

  const bookNo = normalizeText(payload?.reference_no || payload?.book_no, 120);
  if (!bookNo) throw new HttpError(400, "Bill number is required");

  const saleMode = normalizeSaleMode(payload?.sale_mode);
  const paymentType = normalizePaymentType(payload?.payment_type);
  if (saleMode === "FROM_SO" && paymentType !== "CREDIT") {
    throw new HttpError(400, "Sales order reference requires credit sale");
  }
  const linkedSalesOrderId =
    saleMode === "FROM_SO"
      ? toPositiveInt(payload?.linked_sales_order_id)
      : null;
  const normalizedLines = await normalizeSalesVoucherLinesTx({
    trx,
    req,
    rawLines: payload?.lines || [],
    saleMode,
    linkedSalesOrderId,
    excludeSalesVoucherId,
    allowRateDiscountOverride,
  });

  let salesmanEmployeeId = toPositiveInt(payload?.salesman_employee_id);
  if (normalizedLines.linkedOrder) {
    salesmanEmployeeId = normalizedLines.linkedOrder.salesmanEmployeeId;
  }

  // Resolve buyer: FROM_SO locks to the party on the linked order.
  let buyer = null;
  if (normalizedLines.linkedOrder) {
    buyer = await validateBuyerTx({
      trx,
      req,
      buyerType: "PARTY",
      buyerId: normalizedLines.linkedOrder.customerPartyId,
    });
  } else {
    const rawBuyerType = String(payload?.buyer_type || "PARTY").toUpperCase();
    const rawBuyerId =
      rawBuyerType === "EMPLOYEE"
        ? toPositiveInt(payload?.buyer_employee_id)
        : rawBuyerType === "LABOUR"
          ? toPositiveInt(payload?.buyer_labour_id)
          : toPositiveInt(payload?.customer_party_id);
    if (rawBuyerId) {
      buyer = await validateBuyerTx({ trx, req, buyerType: rawBuyerType, buyerId: rawBuyerId });
    }
  }
  if (paymentType === "CREDIT" && !buyer)
    throw new HttpError(400, "Customer is required for credit sale");
  if (!salesmanEmployeeId) throw new HttpError(400, "Salesman is required");
  const salesman = await validateSalesmanTx({ trx, req, salesmanEmployeeId });
  const isStaffBuyer = buyer && (buyer.buyerType === "EMPLOYEE" || buyer.buyerType === "LABOUR");
  let paymentDueDate =
    paymentType === "CREDIT" && !isStaffBuyer ? toDateOnly(payload?.payment_due_date) : null;

  const extraDiscount = toSignedNumber(payload?.extra_discount ?? 0, 2);
  if (extraDiscount === null)
    throw new HttpError(400, "Extra discount is invalid");
  if (saleMode === "FROM_SO" && extraDiscount > 0) {
    throw new HttpError(
      400,
      "Extra discount is not allowed for sales order reference",
    );
  }
  const finalAmount = Number(
    (
      normalizedLines.totals.totalSalesAmount -
      normalizedLines.totals.totalReturnsAmount -
      extraDiscount
    ).toFixed(2),
  );
  if (finalAmount < 0 && (saleMode === "FROM_SO" || (paymentType !== "CASH" && paymentType !== "CREDIT"))) {
    throw new HttpError(
      400,
      "Negative final amount is only allowed for direct cash or credit refund settlement",
    );
  }
  const discountPolicy =
    saleMode === "FROM_SO"
      ? {
          lines: [],
          hasViolation: false,
          violationCount: 0,
          totalExtraDiscount: Number(extraDiscount.toFixed(2)),
          totalEligibleGross: 0,
          totalExcessDiscount: 0,
          maxEffectivePairDiscount: 0,
          maxAllowedPairDiscount: 0,
          violatedGroups: [],
        }
      : await evaluateVoucherDiscountPolicyTx({
          trx,
          lines: normalizedLines.lines,
          extraDiscount,
        });

  let paymentReceivedAmount = toNonNegativeNumber(
    payload?.payment_received_amount,
    2,
  );
  if (paymentReceivedAmount === null)
    throw new HttpError(400, "Payment received amount is invalid");
  let linkedOrderReceivableSummary = null;
  if (paymentType === "CASH") {
    const cashSettlementAmount = Number(Math.abs(finalAmount || 0).toFixed(2));
    if (cashSettlementAmount > 0 && Number(paymentReceivedAmount) <= 0) {
      throw new HttpError(400, "Cash sale requires settlement amount");
    }
    if (!approxEq(paymentReceivedAmount, cashSettlementAmount)) {
      throw new HttpError(
        400,
        "Cash sale settlement amount must match voucher total",
      );
    }
  }
  if (paymentType === "CREDIT") {
    let maxAllowedReceivedAmount = Math.max(0, Number(finalAmount || 0));
    if (saleMode === "FROM_SO" && normalizedLines.linkedOrder?.id) {
      linkedOrderReceivableSummary = await fetchSalesOrderReceivableSummaryTx({
        trx,
        req,
        linkedSalesOrderId: normalizedLines.linkedOrder.id,
        excludeSalesVoucherId,
      });
      if (Number(linkedOrderReceivableSummary.totalOrderAmount || 0) > 0) {
        maxAllowedReceivedAmount = Number(
          Math.max(
            0,
            Number(linkedOrderReceivableSummary.totalOrderAmount || 0) -
              Number(linkedOrderReceivableSummary.soExtraDiscount || 0) -
              Number(
                linkedOrderReceivableSummary.previousPaymentsReceived || 0,
              ),
          ).toFixed(2),
        );
      }
    }

    if (paymentReceivedAmount > maxAllowedReceivedAmount + 0.0001) {
      throw new HttpError(
        400,
        saleMode === "FROM_SO"
          ? "Current payment exceeds remaining receivable for this sales order"
          : "Advanced received amount cannot exceed final amount",
      );
    }

    const remainingAfterCurrent = Number(
      Math.max(
        0,
        Number(maxAllowedReceivedAmount || 0) -
          Number(paymentReceivedAmount || 0),
      ).toFixed(2),
    );
    if (remainingAfterCurrent > 0 && !paymentDueDate && !isStaffBuyer) {
      throw new HttpError(400, "Payment due date is required for credit sale");
    }
    if (paymentDueDate && paymentDueDate <= voucherDate) {
      throw new HttpError(400, "Payment due date must be after voucher date");
    }
    if (remainingAfterCurrent <= 0) {
      paymentDueDate = null;
    }
  }
  const receiveIntoAccountId =
    paymentReceivedAmount > 0
      ? await validateReceiveAccountTx({
          trx,
          req,
          receiveIntoAccountId: payload?.receive_into_account_id,
        })
      : null;

  if (
    saleMode === "FROM_SO" &&
    paymentReceivedAmount > 0 &&
    Number(normalizedLines.linkedOrder?.receiveIntoAccountId || 0) > 0 &&
    Number(linkedOrderReceivableSummary?.previousPaymentsReceived || 0) > 0 &&
    Number(receiveIntoAccountId || 0) !==
      Number(normalizedLines.linkedOrder.receiveIntoAccountId || 0)
  ) {
    throw new HttpError(
      400,
      "Receive account must match linked sales order payment account",
    );
  }

  const customerPhoneNumber = normalizeText(
    payload?.customer_phone_number || buyer?.phone1,
    30,
  );
  if (!isStaffBuyer) {
    if (!customerPhoneNumber)
      throw new HttpError(400, "Phone number is required");
    if (!isValidPhoneNumber(customerPhoneNumber)) {
      throw new HttpError(400, "Phone number format is invalid");
    }
    if (!buyer && !normalizeText(payload?.customer_name, 160))
      throw new HttpError(400, "Customer name is required for walk-in sale");
  }

  return {
    voucherDate,
    bookNo,
    referenceNo: normalizeText(payload?.reference_no, 120),
    remarks: normalizeText(payload?.description || payload?.remarks, 1000),
    customerPartyId: buyer?.customerPartyId ?? (buyer?.buyerType === "PARTY" ? buyer?.id : null) ?? null,
    buyerEmployeeId: buyer?.buyerEmployeeId || null,
    buyerLabourId: buyer?.buyerLabourId || null,
    customerName: buyer?.name || normalizeText(payload?.customer_name, 160),
    customerPhoneNumber: customerPhoneNumber || null,
    salesmanEmployeeId: salesman.id,
    receiveIntoAccountId,
    paymentReceivedAmount: Number(paymentReceivedAmount.toFixed(2)),
    deliveryMethod: normalizeDeliveryMethod(payload?.delivery_method),
    saleMode,
    paymentType,
    linkedSalesOrderId,
    paymentDueDate,
    extraDiscount: Number(extraDiscount.toFixed(2)),
    discountPolicyExceeded: discountPolicy.hasViolation,
    discountPolicy,
    lines: normalizedLines.lines,
    totals: {
      totalSalesAmount: normalizedLines.totals.totalSalesAmount,
      totalReturnsAmount: normalizedLines.totals.totalReturnsAmount,
      extraDiscount: Number(extraDiscount.toFixed(2)),
      finalAmount: Number(finalAmount.toFixed(2)),
    },
  };
};

const buildVoucherLineRows = ({ voucherId, lines }) =>
  (lines || []).map((line, index) => {
    const lineKind = toLineKind(line?.line_kind, "SKU");
    const lineNo = Number(line?.line_no || index + 1);
    return {
      voucher_header_id: voucherId,
      line_no: Number.isInteger(lineNo) && lineNo > 0 ? lineNo : index + 1,
      line_kind: lineKind,
      item_id: lineKind === "ITEM" ? toPositiveInt(line?.item_id) : null,
      sku_id: lineKind === "SKU" ? toPositiveInt(line?.sku_id) : null,
      account_id:
        lineKind === "ACCOUNT" ? toPositiveInt(line?.account_id) : null,
      party_id: lineKind === "PARTY" ? toPositiveInt(line?.party_id) : null,
      labour_id: lineKind === "LABOUR" ? toPositiveInt(line?.labour_id) : null,
      employee_id:
        lineKind === "EMPLOYEE" ? toPositiveInt(line?.employee_id) : null,
      uom_id: toPositiveInt(line?.uom_id),
      qty: Number(line?.qty || 0),
      rate: Number(line?.rate || 0),
      amount: Number(line?.amount || 0),
      reference_no: line?.reference_no || null,
      meta: line?.meta && typeof line.meta === "object" ? { ...line.meta } : {},
    };
  });

const insertVoucherLinesTx = async ({ trx, voucherId, lines }) => {
  const rows = buildVoucherLineRows({ voucherId, lines });
  if (!rows.length) return [];
  return trx("erp.voucher_line").insert(rows).returning(["id", "line_no"]);
};

// voucher_line has UNIQUE (voucher_header_id, line_no) and CHECK (line_no > 0),
// so rows that keep their id must vacate their old line_no before the final
// numbers are handed out. Negatives are rejected, hence a high park offset.
const LINE_NO_PARK_OFFSET = 1000000;

// Sales vouchers record which order line they fulfil by storing voucher_line.id
// in meta.sales_order_line_id. Editing a sales order used to delete and reinsert
// its lines, re-minting those ids and silently orphaning every existing delivery
// -- the order then reads as fully open again on the dashboard, the pending
// delivery list and the order report, inviting a double shipment. Reuse the
// existing row (and therefore its id) whenever old and new agree on SKU
// unambiguously. Returns the same [{id, line_no}] shape as insertVoucherLinesTx.
const reconcileSalesOrderLinesTx = async ({ trx, voucherId, lines }) => {
  const rows = buildVoucherLineRows({ voucherId, lines });
  const existingRows = await trx("erp.voucher_line")
    .select("id", "sku_id")
    .where({ voucher_header_id: voucherId })
    .orderBy("id");

  const existingIdsBySku = new Map();
  existingRows.forEach((row) => {
    const sku = toPositiveInt(row.sku_id);
    if (!sku) return;
    if (!existingIdsBySku.has(sku)) existingIdsBySku.set(sku, []);
    existingIdsBySku.get(sku).push(Number(row.id));
  });

  const newCountsBySku = new Map();
  rows.forEach((row) => {
    const sku = toPositiveInt(row.sku_id);
    if (!sku) return;
    newCountsBySku.set(sku, (newCountsBySku.get(sku) || 0) + 1);
  });

  // Reuse an id only when exactly one old line and exactly one new line carry
  // the SKU. Anything ambiguous falls back to insert-new: that can still orphan
  // a delivery, but it never re-attaches one to the wrong article.
  const updates = [];
  const inserts = [];
  rows.forEach((row) => {
    const sku = toPositiveInt(row.sku_id);
    const candidates = sku ? existingIdsBySku.get(sku) || [] : [];
    if (candidates.length === 1 && newCountsBySku.get(sku) === 1) {
      updates.push({ id: candidates[0], row });
      existingIdsBySku.delete(sku);
    } else {
      inserts.push(row);
    }
  });

  const reusedIds = updates.map((entry) => entry.id);
  const reusedIdSet = new Set(reusedIds);
  const staleIds = existingRows
    .map((row) => Number(row.id))
    .filter((id) => !reusedIdSet.has(id));
  if (staleIds.length) {
    await trx("erp.voucher_line").whereIn("id", staleIds).del();
  }
  if (reusedIds.length) {
    await trx("erp.voucher_line")
      .whereIn("id", reusedIds)
      .update({ line_no: trx.raw("line_no + ?", [LINE_NO_PARK_OFFSET]) });
  }
  for (const { id, row } of updates) {
    await trx("erp.voucher_line")
      .where({ id })
      .update({ ...row, meta: JSON.stringify(row.meta) });
  }
  const insertedRows = inserts.length
    ? await trx("erp.voucher_line").insert(inserts).returning(["id", "line_no"])
    : [];
  return [
    ...updates.map(({ id, row }) => ({ id, line_no: row.line_no })),
    ...insertedRows,
  ];
};

const prepareSalesVoucherPostingLinesTx = async ({
  trx,
  voucherTypeCode,
  validated,
  branchId = null,
  t,
}) => {
  const normalizedVoucherType = String(voucherTypeCode || "")
    .trim()
    .toUpperCase();
  let postingLines = Array.isArray(validated?.lines)
    ? validated.lines.map((line, index) => ({
        ...line,
        line_no: Number(line?.line_no || index + 1),
      }))
    : [];
  let totalCommission = 0;

  if (normalizedVoucherType === SALES_VOUCHER_CODE) {
    const prepared = await prepareSalesVoucherData({
      trx,
      voucherTypeCode: normalizedVoucherType,
      body: {
        sales_header: {
          salesman_employee_id: validated?.salesmanEmployeeId || null,
        },
        salesman_employee_id: validated?.salesmanEmployeeId || null,
      },
      lines: postingLines,
      branchId,
      voucherDate: validated?.voucherDate || null,
      t,
    });

    postingLines = Array.isArray(prepared?.lines)
      ? prepared.lines.map((line, index) => ({
          ...line,
          line_no: Number(line?.line_no || index + 1),
        }))
      : postingLines;
    totalCommission = Number(prepared?.totalCommission || 0);
  }

  if (
    normalizedVoucherType === SALES_VOUCHER_TYPES.salesVoucher &&
    Number(validated?.salesmanEmployeeId || 0) > 0 &&
    Math.abs(Number(totalCommission || 0)) > 0.0001
  ) {
    // Shared with the retroactive recompute in commission-service so the storage
    // convention (absolute amount/rate, direction in meta.debit/meta.credit) has
    // exactly one definition.
    postingLines.push(
      buildAutoSalesCommissionLineRow({
        salesmanEmployeeId: Number(validated.salesmanEmployeeId),
        totalCommission,
        lineNo: postingLines.length + 1,
        description: SALES_COMMISSION_LINE_DESCRIPTION,
      }),
    );
  }

  return {
    lines: postingLines,
    totalCommission: Number(Number(totalCommission || 0).toFixed(2)),
  };
};

const upsertSalesHeaderExtensionsTx = async ({
  trx,
  voucherTypeCode,
  voucherId,
  validated,
}) => {
  if (voucherTypeCode === SALES_VOUCHER_TYPES.salesOrder) {
    await trx("erp.sales_order_header")
      .insert({
        voucher_id: voucherId,
        customer_party_id: validated.customerPartyId,
        salesman_employee_id: validated.salesmanEmployeeId,
        payment_received_amount: validated.paymentReceivedAmount,
        receive_into_account_id: validated.receiveIntoAccountId,
        extra_discount: validated.extraDiscount || 0,
      })
      .onConflict("voucher_id")
      .merge({
        customer_party_id: validated.customerPartyId,
        salesman_employee_id: validated.salesmanEmployeeId,
        payment_received_amount: validated.paymentReceivedAmount,
        receive_into_account_id: validated.receiveIntoAccountId,
        extra_discount: validated.extraDiscount || 0,
      });
    return;
  }

  const previousExtension = await trx("erp.sales_header")
    .select("linked_sales_order_id")
    .where({ voucher_id: voucherId })
    .first();

  const cashCustomerName = validated.customerPartyId ? null : (validated.customerName || null);
  let cashCustomerNameUr = null;
  if (cashCustomerName) {
    try {
      const result = await translateUrduWithFallback({ text: cashCustomerName, mode: "translate" });
      cashCustomerNameUr = result?.translated || null;
    } catch (err) {
      // Translation failure is non-fatal — save without Urdu name
    }
  }

  await trx("erp.sales_header")
    .insert({
      voucher_id: voucherId,
      sale_mode: validated.saleMode,
      payment_type: validated.paymentType,
      customer_party_id: validated.customerPartyId,
      buyer_employee_id: validated.buyerEmployeeId || null,
      buyer_labour_id: validated.buyerLabourId || null,
      customer_name: cashCustomerName,
      customer_name_ur: cashCustomerNameUr,
      customer_phone_number: validated.customerPhoneNumber,
      salesman_employee_id: validated.salesmanEmployeeId,
      linked_sales_order_id: validated.linkedSalesOrderId,
      payment_due_date: validated.paymentDueDate,
      receive_into_account_id: validated.receiveIntoAccountId,
      payment_received_amount: validated.paymentReceivedAmount,
      delivery_method: validated.deliveryMethod,
      extra_discount: validated.extraDiscount,
    })
    .onConflict("voucher_id")
    .merge({
      sale_mode: validated.saleMode,
      payment_type: validated.paymentType,
      customer_party_id: validated.customerPartyId,
      buyer_employee_id: validated.buyerEmployeeId || null,
      buyer_labour_id: validated.buyerLabourId || null,
      customer_name: cashCustomerName,
      customer_name_ur: cashCustomerNameUr,
      customer_phone_number: validated.customerPhoneNumber,
      salesman_employee_id: validated.salesmanEmployeeId,
      linked_sales_order_id: validated.linkedSalesOrderId,
      payment_due_date: validated.paymentDueDate,
      receive_into_account_id: validated.receiveIntoAccountId,
      payment_received_amount: validated.paymentReceivedAmount,
      delivery_method: validated.deliveryMethod,
      extra_discount: validated.extraDiscount,
    });
  // An approved edit can move a delivery to another order or to a direct sale.
  // Its former order must assign the discount to its next approved delivery.
  const previousOrderId = Number(previousExtension?.linked_sales_order_id || 0);
  if (previousOrderId && previousOrderId !== Number(validated.linkedSalesOrderId || 0)) {
    await syncVoucherGlPostingTx({ trx, voucherId: previousOrderId });
  }
};

const syncSalesLineExtensionsTx = async ({
  trx,
  insertedLines = [],
  validatedLines = [],
}) => {
  const lineIdByNo = new Map(
    (insertedLines || []).map((line) => [
      Number(line.line_no),
      Number(line.id),
    ]),
  );
  const rows = (validatedLines || [])
    .map((line) => {
      if (!line.sales_line) return null;
      const voucherLineId = lineIdByNo.get(Number(line.line_no));
      if (!voucherLineId) return null;
      return { voucher_line_id: voucherLineId, ...line.sales_line };
    })
    .filter(Boolean);
  if (!rows.length) return;
  await trx("erp.sales_line").insert(rows);
};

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

const insertSalesStockLedgerTx = async ({
  trx,
  branchId,
  skuId,
  category,
  voucherId,
  voucherLineId = null,
  txnDate,
  direction,
  qtyPairs,
  unitCost,
  value,
  isPacked = null,
}) => {
  await trx("erp.stock_ledger").insert({
    branch_id: Number(branchId),
    category: String(category || "")
      .trim()
      .toUpperCase(),
    stock_state: "ON_HAND",
    item_id: null,
    sku_id: Number(skuId),
    voucher_header_id: Number(voucherId),
    voucher_line_id: toPositiveInt(voucherLineId),
    txn_date: txnDate,
    direction: Number(direction),
    qty: 0,
    qty_pairs: Number(qtyPairs),
    unit_cost: roundUnitCost6(unitCost),
    value: roundCost2(value),
    is_packed: isPacked === null || isPacked === undefined ? null : Boolean(isPacked),
  });
};

const ensureSkuBalanceSeedTx = async ({
  trx,
  branchId,
  skuId,
  category,
  isPacked = false,
  stockState = "ON_HAND",
}) => {
  await trx("erp.stock_balance_sku")
    .insert({
      branch_id: Number(branchId),
      stock_state: stockState,
      category: String(category || "")
        .trim()
        .toUpperCase(),
      is_packed: Boolean(isPacked),
      sku_id: Number(skuId),
      qty_pairs: 0,
      value: 0,
      wac: 0,
      last_txn_at: trx.fn.now(),
    })
    .onConflict(["branch_id", "stock_state", "category", "is_packed", "sku_id"])
    .ignore();
};

const resolveSkuCurrentUnitCostTx = async ({
  trx,
  branchId,
  skuId,
  category,
}) => {
  const summary = await trx("erp.stock_balance_sku")
    .select(
      trx.raw("sum(coalesce(qty_pairs, 0)) as qty_pairs"),
      trx.raw("sum(coalesce(value, 0)) as value"),
    )
    .where({
      branch_id: Number(branchId),
      stock_state: "ON_HAND",
      category: String(category || "")
        .trim()
        .toUpperCase(),
      sku_id: Number(skuId),
    })
    .first();

  const qtyPairs = Number(summary?.qty_pairs || 0);
  const value = Number(summary?.value || 0);
  if (qtyPairs > 0 && value > 0) {
    return roundUnitCost6(value / qtyPairs);
  }

  const latest = await trx("erp.stock_ledger")
    .select("unit_cost")
    .where({
      branch_id: Number(branchId),
      stock_state: "ON_HAND",
      category: String(category || "")
        .trim()
        .toUpperCase(),
      sku_id: Number(skuId),
    })
    .orderBy("txn_date", "desc")
    .orderBy("id", "desc")
    .first();
  return roundUnitCost6(Number(latest?.unit_cost || 0));
};

const applySalesSkuStockOutTx = async ({
  trx,
  branchId,
  skuId,
  category,
  qtyPairsOut,
  voucherId,
  voucherLineId = null,
  voucherDate,
  isPacked = null,
}) => {
  const normalizedQtyPairsOut = Number(qtyPairsOut || 0);
  if (!Number.isInteger(normalizedQtyPairsOut) || normalizedQtyPairsOut <= 0) {
    return;
  }
  // Packed and loose are distinct physical stock, not interchangeable buckets
  // of the same count: a sale entered as Dozen/packed must draw only from the
  // packed bucket (going negative if it runs short), and a Pair/loose sale
  // only from loose. Never spill a shortfall into the other bucket — that
  // would silently substitute stock the sale was never actually entered
  // against.
  const targetIsPacked = isPacked === true;
  await ensureSkuBalanceSeedTx({ trx, branchId, skuId, category, isPacked: targetIsPacked });

  const row = await trx("erp.stock_balance_sku")
    .select("qty_pairs", "value", "wac")
    .where({
      branch_id: Number(branchId),
      stock_state: "ON_HAND",
      category: String(category || "")
        .trim()
        .toUpperCase(),
      is_packed: targetIsPacked,
      sku_id: Number(skuId),
    })
    .forUpdate()
    .first();

  const rowQtyPairs = Number(row?.qty_pairs || 0);
  const rowValue = Number(row?.value || 0);
  let consumedPairs = 0;
  let consumedValue = 0;
  if (rowQtyPairs > 0) {
    consumedPairs = Math.min(rowQtyPairs, normalizedQtyPairsOut);
    const unitCost = resolveUnitCost({
      qty: rowQtyPairs,
      value: rowValue,
      wac: Number(row?.wac || 0),
    });
    consumedValue = roundCost2(consumedPairs * unitCost);
  }

  const remainingPairs = normalizedQtyPairsOut - consumedPairs;
  let shortageValue = 0;
  if (remainingPairs > 0) {
    const fallbackUnitCost = await resolveSkuCurrentUnitCostTx({
      trx,
      branchId: Number(branchId),
      skuId: Number(skuId),
      category,
    });
    shortageValue = roundCost2(remainingPairs * Number(fallbackUnitCost || 0));
  }

  const nextQtyPairs = rowQtyPairs - normalizedQtyPairsOut;
  const nextValueRaw = rowValue - consumedValue - shortageValue;
  const nextValue = nextQtyPairs > 0 ? Math.max(roundCost2(nextValueRaw), 0) : roundCost2(nextValueRaw);
  const nextWac = computeNonNegativeWac(nextQtyPairs, nextValue);

  await trx("erp.stock_balance_sku")
    .where({
      branch_id: Number(branchId),
      stock_state: "ON_HAND",
      category: String(category || "")
        .trim()
        .toUpperCase(),
      is_packed: targetIsPacked,
      sku_id: Number(skuId),
    })
    .update({
      qty_pairs: nextQtyPairs,
      value: nextValue,
      wac: nextWac,
      last_txn_at: trx.fn.now(),
    });

  const totalConsumedValue = roundCost2(consumedValue + shortageValue);
  await insertSalesStockLedgerTx({
    trx,
    branchId,
    skuId,
    category,
    voucherId,
    voucherLineId,
    txnDate: voucherDate,
    direction: -1,
    qtyPairs: normalizedQtyPairsOut,
    unitCost:
      normalizedQtyPairsOut > 0 ? roundUnitCost6(totalConsumedValue / normalizedQtyPairsOut) : 0,
    value: -totalConsumedValue,
    isPacked: targetIsPacked,
  });
  return totalConsumedValue;
};

const applySalesSkuStockInTx = async ({
  trx,
  branchId,
  skuId,
  category,
  qtyPairsIn,
  valueIn = 0,
  voucherId,
  voucherLineId = null,
  voucherDate,
  isPacked = null,
}) => {
  const normalizedQtyPairsIn = Number(qtyPairsIn || 0);
  if (!Number.isInteger(normalizedQtyPairsIn) || normalizedQtyPairsIn <= 0) {
    return;
  }
  const effectiveIsPacked = isPacked === true;
  await ensureSkuBalanceSeedTx({
    trx,
    branchId,
    skuId,
    category,
    isPacked: effectiveIsPacked,
  });
  const target = await trx("erp.stock_balance_sku")
    .select("qty_pairs", "value")
    .where({
      branch_id: Number(branchId),
      stock_state: "ON_HAND",
      category: String(category || "")
        .trim()
        .toUpperCase(),
      is_packed: effectiveIsPacked,
      sku_id: Number(skuId),
    })
    .first()
    .forUpdate();

  const nextQtyPairs = Number(target?.qty_pairs || 0) + normalizedQtyPairsIn;
  const nextValue = roundCost2(
    Number(target?.value || 0) + Number(valueIn || 0),
  );
  const nextWac = computeNonNegativeWac(nextQtyPairs, nextValue);

  await trx("erp.stock_balance_sku")
    .where({
      branch_id: Number(branchId),
      stock_state: "ON_HAND",
      category: String(category || "")
        .trim()
        .toUpperCase(),
      is_packed: effectiveIsPacked,
      sku_id: Number(skuId),
    })
    .update({
      qty_pairs: nextQtyPairs,
      value: nextValue,
      wac: nextWac,
      last_txn_at: trx.fn.now(),
    });

  const unitCost =
    normalizedQtyPairsIn > 0
      ? roundUnitCost6(Number(valueIn || 0) / normalizedQtyPairsIn)
      : 0;
  await insertSalesStockLedgerTx({
    trx,
    branchId,
    skuId,
    category,
    voucherId,
    voucherLineId,
    txnDate: voucherDate,
    direction: 1,
    qtyPairs: normalizedQtyPairsIn,
    unitCost,
    value: roundCost2(valueIn),
    isPacked: effectiveIsPacked,
  });
};

const addBackSalesSkuFromLedgerTx = async ({ trx, row }) => {
  const branchId = toPositiveInt(row?.branch_id);
  const skuId = toPositiveInt(row?.sku_id);
  const category = normalizeSkuCategory(row?.category);
  const stockState =
    String(row?.stock_state || "ON_HAND")
      .trim()
      .toUpperCase() || "ON_HAND";
  const qtyPairs = Number(row?.qty_pairs || 0);
  const value = roundCost2(Math.abs(Number(row?.value || 0)));
  if (!branchId || !skuId || !category) return;
  if (!Number.isInteger(qtyPairs) || qtyPairs <= 0) return;

  await ensureSkuBalanceSeedTx({ trx, branchId, skuId, category });
  // Prefer the bucket the ledger row actually recorded (post is_packed
  // column); older rows fall back to whichever bucket sorts first, since
  // we have no per-row record of which one was originally drawn from.
  const targetIsPacked =
    row?.is_packed === null || row?.is_packed === undefined
      ? null
      : row.is_packed === true;
  const targetQuery = trx("erp.stock_balance_sku")
    .select("is_packed", "qty_pairs", "value")
    .where({
      branch_id: Number(branchId),
      stock_state: stockState,
      category,
      sku_id: Number(skuId),
    });
  if (targetIsPacked !== null) {
    targetQuery.andWhere({ is_packed: targetIsPacked });
  } else {
    targetQuery.orderBy("is_packed", "asc");
  }
  const target = await targetQuery.first().forUpdate();
  if (!target) return;

  const nextQtyPairs = Number(target.qty_pairs || 0) + Number(qtyPairs || 0);
  const nextValue = roundCost2(Number(target.value || 0) + value);
  const nextWac = computeNonNegativeWac(nextQtyPairs, nextValue);

  await trx("erp.stock_balance_sku")
    .where({
      branch_id: Number(branchId),
      stock_state: stockState,
      category,
      is_packed: target.is_packed === true,
      sku_id: Number(skuId),
    })
    .update({
      qty_pairs: nextQtyPairs,
      value: nextValue,
      wac: nextWac,
      last_txn_at: trx.fn.now(),
    });
};

const removeSalesSkuFromLedgerTx = async ({ trx, row }) => {
  const branchId = toPositiveInt(row?.branch_id);
  const skuId = toPositiveInt(row?.sku_id);
  const category = normalizeSkuCategory(row?.category);
  const stockState =
    String(row?.stock_state || "ON_HAND")
      .trim()
      .toUpperCase() || "ON_HAND";
  const qtyPairs = Number(row?.qty_pairs || 0);
  const value = roundCost2(Math.abs(Number(row?.value || 0)));
  if (!branchId || !skuId || !category) return;
  if (!Number.isInteger(qtyPairs) || qtyPairs <= 0) return;

  // Debit back from the same bucket the ledger row actually recorded (post
  // is_packed column); older rows fall back to whichever bucket sorts first,
  // mirroring addBackSalesSkuFromLedgerTx above.
  const targetIsPacked =
    row?.is_packed === null || row?.is_packed === undefined
      ? null
      : row.is_packed === true;
  const targetQuery = trx("erp.stock_balance_sku")
    .select("is_packed", "qty_pairs", "value")
    .where({
      branch_id: Number(branchId),
      stock_state: stockState,
      category,
      sku_id: Number(skuId),
    });
  if (targetIsPacked !== null) {
    targetQuery.andWhere({ is_packed: targetIsPacked });
  } else {
    targetQuery.orderBy("is_packed", "asc");
  }
  const target = await targetQuery.first().forUpdate();

  // A rollback is not a stock consumption, so it carries no sufficiency check:
  // it un-applies a credit this voucher provably posted (the ledger row is the
  // proof) and must always be able to restore the balance to exactly what it
  // was beforehand — including a negative balance. Packed and loose buckets
  // legitimately run negative when goods move before a physical count catches
  // up, which is why erp.stock_balance_sku carries no qty/value CHECK; its only
  // constraint is wac >= 0, which computeNonNegativeWac always satisfies.
  // Never clamp the result at zero: that would invent stock that was never
  // received. Mirrors addBackSalesSkuFromLedgerTx, which reverses sale lines
  // unclamped.
  if (!target) {
    await ensureSkuBalanceSeedTx({
      trx,
      branchId,
      skuId,
      category,
      stockState,
      isPacked: targetIsPacked === true,
    });
  }
  const bucketIsPacked = target
    ? target.is_packed === true
    : targetIsPacked === true;
  const availableQtyPairs = Number(target?.qty_pairs || 0);
  const availableValue = Number(target?.value || 0);

  const nextQtyPairs = availableQtyPairs - qtyPairs;
  const nextValue = roundCost2(availableValue - value);
  const nextWac = computeNonNegativeWac(nextQtyPairs, nextValue);

  await trx("erp.stock_balance_sku")
    .where({
      branch_id: Number(branchId),
      stock_state: stockState,
      category,
      is_packed: bucketIsPacked,
      sku_id: Number(skuId),
    })
    .update({
      qty_pairs: nextQtyPairs,
      value: nextValue,
      wac: nextWac,
      last_txn_at: trx.fn.now(),
    });
};

const rollbackSalesStockLedgerByVoucherTx = async ({
  trx,
  voucherId,
  allowNegative = false,
}) => {
  const normalizedVoucherId = toPositiveInt(voucherId);
  if (!normalizedVoucherId) return;
  if (!(await hasStockLedgerTableTx(trx))) return;
  const rows = await trx("erp.stock_ledger")
    .select(
      "id",
      "branch_id",
      "category",
      "stock_state",
      "sku_id",
      "direction",
      "qty_pairs",
      "value",
      "is_packed",
    )
    .where({ voucher_header_id: normalizedVoucherId })
    .whereIn("category", ["FG", "SFG"])
    .orderBy("id", "desc");

  for (const row of rows) {
    const direction = Number(row?.direction || 0);
    if (direction === -1) {
      await addBackSalesSkuFromLedgerTx({ trx, row });
      continue;
    }
    if (direction === 1) {
      await removeSalesSkuFromLedgerTx({ trx, row, allowNegative });
      continue;
    }
    throw new HttpError(
      400,
      `Unexpected stock ledger direction (${direction}) while rolling back sales voucher ${normalizedVoucherId}`,
    );
  }
  if (rows.length) {
    await trx("erp.stock_ledger")
      .where({ voucher_header_id: normalizedVoucherId })
      .whereIn("category", ["FG", "SFG"])
      .del();
  }
};

const syncSalesVoucherStockTx = async ({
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
  if (normalizedVoucherTypeCode !== SALES_VOUCHER_TYPES.salesVoucher) return;

  const header = await trx("erp.voucher_header")
    .select("id", "branch_id", "voucher_date", "status")
    .where({ id: normalizedVoucherId })
    .first();
  if (!header) return;

  await ensureSalesStockInfraTx(trx);
  await rollbackRepackMaterialsTx({ trx, voucherId: normalizedVoucherId });
  await rollbackSalesStockLedgerByVoucherTx({
    trx,
    voucherId: normalizedVoucherId,
    allowNegative: allowNegativeRollback === true,
  });
  if (String(header.status || "").toUpperCase() !== "APPROVED") return;

  const voucherLines = await trx("erp.voucher_line as vl")
    .join("erp.skus as s", "s.id", "vl.sku_id")
    .join("erp.variants as v", "v.id", "s.variant_id")
    .join("erp.items as i", "i.id", "v.item_id")
    .select(
      "vl.id",
      "vl.sku_id",
      "vl.qty",
      "vl.amount",
      "vl.meta",
      "i.item_type",
    )
    .where({
      "vl.voucher_header_id": normalizedVoucherId,
      "vl.line_kind": "SKU",
    })
    .orderBy("vl.line_no", "asc");

  for (const line of voucherLines || []) {
    const meta = line?.meta && typeof line.meta === "object" ? line.meta : {};
    const category = normalizeSkuCategory(line?.item_type);
    const skuId = toPositiveInt(line?.sku_id);
    const qtyPairsRaw = Number(line?.qty || meta?.total_pairs || 0);
    const qtyPairs = Math.round(Number(qtyPairsRaw || 0));
    if (!category || !skuId || qtyPairs <= 0) continue;
    // How this line was actually entered (DZN/packed vs pairs/loose) —
    // stock must be drawn from/credited to the matching bucket, not
    // whichever bucket happens to sort first / have stock.
    const isPackedLine = toBool(meta?.is_packed);

    const movementKind = String(meta?.movement_kind || "")
      .trim()
      .toUpperCase();
    const effectiveMovementKind =
      movementKind === "RETURN" || Number(line?.amount || 0) < 0
        ? "RETURN"
        : "SALE";
    if (effectiveMovementKind === "SALE") {
      if (category === "FG") {
        await ensureSkuBalanceSeedTx({
          trx,
          branchId: Number(header.branch_id),
          skuId: Number(skuId),
          category,
          isPacked: isPackedLine,
        });
        await maybeRepackSaleLineTx({
          trx,
          branchId: Number(header.branch_id),
          voucherId: normalizedVoucherId,
          voucherLineId: Number(line.id),
          voucherDate: toDateOnly(header.voucher_date),
          targetSkuId: Number(skuId),
          qtyPairs,
          isPacked: isPackedLine,
          stockOut: applySalesSkuStockOutTx,
          stockIn: applySalesSkuStockInTx,
        });
      }
      await applySalesSkuStockOutTx({
        trx,
        branchId: Number(header.branch_id),
        skuId: Number(skuId),
        category,
        qtyPairsOut: qtyPairs,
        voucherId: normalizedVoucherId,
        voucherLineId: Number(line.id),
        voucherDate: toDateOnly(header.voucher_date),
        isPacked: isPackedLine,
      });
      continue;
    }

    const unitCost = await resolveSkuCurrentUnitCostTx({
      trx,
      branchId: Number(header.branch_id),
      skuId: Number(skuId),
      category,
    });
    const valueIn = roundCost2(Number(qtyPairs) * Number(unitCost || 0));
    await applySalesSkuStockInTx({
      trx,
      branchId: Number(header.branch_id),
      skuId: Number(skuId),
      category,
      qtyPairsIn: qtyPairs,
      valueIn,
      voucherId: normalizedVoucherId,
      voucherLineId: Number(line.id),
      voucherDate: toDateOnly(header.voucher_date),
      isPacked: isPackedLine,
    });
  }
};

const ensureSalesVoucherDerivedDataTx = async ({
  trx,
  voucherId,
  voucherTypeCode,
  allowNegativeRollback = false,
}) => {
  const normalizedVoucherTypeCode = String(voucherTypeCode || "")
    .trim()
    .toUpperCase();
  if (normalizedVoucherTypeCode !== SALES_VOUCHER_TYPES.salesVoucher) {
    return;
  }
  await syncSalesVoucherStockTx({
    trx,
    voucherId,
    voucherTypeCode: normalizedVoucherTypeCode,
    allowNegativeRollback,
  });
  await writeBranchSaleCommissionTx({ trx, voucherId });
};

// Branch Sale commission: employees at this sale's branch with BRANCH_SALE rules earn
// on every sale (mirrors Transfer commission wiring in stock-transfer-voucher-service.js).
// Self-contained (re-loads branch + SKU lines from what was just persisted) so it can be
// called from every place ensureSalesVoucherDerivedDataTx already runs — creation,
// edit, and approval-apply — without changing any of those call sites. writeCommissionLedgerTx
// upserts on (voucher_id, employee_id, commission_type), so re-running this on edit/approval
// replay is safe. Wrapped in try/catch so a commission failure never blocks the sale itself.
const writeBranchSaleCommissionTx = async ({ trx, voucherId }) => {
  try {
    const header = await trx("erp.voucher_header")
      .select(
        "branch_id",
        trx.raw("to_char(voucher_date, 'YYYY-MM-DD') as voucher_date"),
      )
      .where({ id: voucherId })
      .first();
    if (!header?.branch_id) return;

    const skuLines = await trx("erp.voucher_line")
      .select("id", "line_kind", "sku_id", "qty", "uom_id", "meta", "line_no")
      .where({ voucher_header_id: voucherId, line_kind: "SKU" });
    if (!skuLines.length) return;

    const contexts=await require('../hr-payroll/commission-configuration-service').captureCommissionContexts(trx,voucherId);
    const branchEntries = await computeLedgerEntriesForBranch({
      trx,
      lines: skuLines.map(line=>({...line,meta:{...line.meta,commission_context:contexts.get(Number(line.line_no))}})),
      branchId: Number(header.branch_id),
      commissionType: "BRANCH_SALE",
      voucherDate: header.voucher_date || null,
      t: (key) => key,
    });
    if (branchEntries.length) {
      await writeCommissionLedgerTx(trx, voucherId, branchEntries);
    }
  } catch (commissionErr) {
    console.error(
      "[branch-sale-commission] Failed to write branch sale commission:",
      commissionErr?.message,
    );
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
    source: "sales-voucher-service",
  });

  return row?.id || null;
};

const toApprovalPayload = ({
  action,
  voucherTypeCode,
  voucherId,
  voucherNo,
  validated,
  permissionReroute = false,
  negativeStockApprovalReroute = false,
  approvalReason = null,
}) => ({
  action,
  voucher_id: voucherId,
  voucher_no: voucherNo,
  voucher_type_code: voucherTypeCode,
  voucher_date: validated.voucherDate,
  reference_no: validated.bookNo,
  description: validated.remarks,
  customer_party_id: validated.customerPartyId || null,
  customer_name: validated.customerName || null,
  customer_phone_number: validated.customerPhoneNumber || null,
  salesman_employee_id: validated.salesmanEmployeeId || null,
  sale_mode: validated.saleMode || null,
  payment_type: validated.paymentType || null,
  linked_sales_order_id: validated.linkedSalesOrderId || null,
  payment_due_date: validated.paymentDueDate || null,
  receive_into_account_id: validated.receiveIntoAccountId || null,
  advance_receive: Boolean(validated.advanceReceive),
  payment_received_amount: validated.paymentReceivedAmount || 0,
  delivery_method: validated.deliveryMethod || null,
  extra_discount: validated.extraDiscount || 0,
  totals: validated.totals || null,
  discount_policy: validated.discountPolicy || null,
  lines: validated.lines || [],
  permission_reroute: permissionReroute === true,
  negative_stock_approval_reroute: negativeStockApprovalReroute === true,
  approval_reason: approvalReason || null,
});

const saveSalesVoucherTx = async ({
  trx,
  req,
  voucherTypeCode,
  scopeKey,
  payload,
  remarksFields,
  mode,
  voucherId = null,
}) => {
  const canCreate = canDo(req, "VOUCHER", scopeKey, "create");
  const canEdit = canDo(req, "VOUCHER", scopeKey, "edit");
  const canApprove = canApproveVoucherAction(req, scopeKey);
  const allowRateDiscountOverride = canApprove;
  const allowCashPaymentOverride = canApprove;

  const isCreate = mode === "create";
  const action = isCreate ? "create" : "edit";
  let submissionKey = null;
  let submissionHash = null;
  if (isCreate) {
    submissionKey = String(payload?.submission_key || "").trim().toLowerCase();
    if (!SUBMISSION_KEY_PATTERN.test(submissionKey)) {
      throw new HttpError(409, req?.res?.locals?.t?.("error_voucher_form_expired") || "error_voucher_form_expired");
    }
    submissionHash = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
    // The lock serializes retries across app workers. The second request reads
    // the first committed voucher and never repeats stock, GL, or approval work.
    await trx.raw("SELECT pg_advisory_xact_lock(hashtext(?::text), hashtext(?::text))", [
      "sales-voucher-submission", submissionKey,
    ]);
    const previous = await trx("erp.voucher_header")
      .select("id", "voucher_no", "status", "branch_id", "voucher_type_code", "created_by", "submission_hash")
      .where({ submission_key: submissionKey })
      .first();
    if (previous) {
      if (
        Number(previous.branch_id) !== Number(req.branchId) ||
        Number(previous.created_by) !== Number(req.user?.id) ||
        previous.voucher_type_code !== voucherTypeCode ||
        String(previous.submission_hash || "").trim() !== submissionHash
      ) {
        throw new HttpError(409, req?.res?.locals?.t?.("error_voucher_submission_conflict") || "error_voucher_submission_conflict");
      }
      return {
        id: Number(previous.id),
        voucherNo: Number(previous.voucher_no),
        status: String(previous.status),
        queuedForApproval: String(previous.status) === "PENDING",
        approvalRequestId: null,
        replayed: true,
      };
    }
  }
  const policyRequiresApproval = await requiresApprovalForAction(
    trx,
    voucherTypeCode,
    action,
  );
  let headerId = toPositiveInt(voucherId);

  const validated = await validateSalesPayloadTx({
    trx,
    req,
    voucherTypeCode,
    payload,
    currentVoucherId: isCreate ? null : headerId,
    excludeSalesVoucherId: isCreate ? null : headerId,
    allowRateDiscountOverride,
    allowCashPaymentOverride,
  });
  const postingPrepared = await prepareSalesVoucherPostingLinesTx({
    trx,
    voucherTypeCode,
    validated,
    branchId: req?.branchId || null,
    t: req?.res?.locals?.t,
  });

  const salesNegativeStockRouting = await resolveNegativeStockRoutingTx({
    trx,
    voucherTypeCode,
    canApproveVoucherAction: canApprove,
    detectRisk: () =>
      collectSalesNegativeStockShortfallsTx({
        trx,
        branchId: req.branchId,
        validated,
        currentVoucherId: isCreate ? null : headerId,
        allowRepack: voucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher,
      }),
  });

  const queuedForApproval = isCreate
    ? !canCreate || (policyRequiresApproval && !canApprove) || salesNegativeStockRouting.queueForApproval
    : !canEdit || (policyRequiresApproval && !canApprove) || salesNegativeStockRouting.queueForApproval;

  let voucherNo = null;
  let status = "APPROVED";

  if (isCreate) {
    voucherNo = await getNextVoucherNoTx(trx, req.branchId, voucherTypeCode);
    const [header] = await trx("erp.voucher_header")
      .insert({
        voucher_type_code: voucherTypeCode,
        voucher_no: voucherNo,
        branch_id: req.branchId,
        voucher_date: validated.voucherDate,
        book_no: validated.bookNo,
        status: queuedForApproval ? "PENDING" : "APPROVED",
        created_by: req.user.id,
        submission_key: submissionKey,
        submission_hash: submissionHash,
        approved_by: queuedForApproval ? null : req.user.id,
        approved_at: queuedForApproval ? null : trx.fn.now(),
        remarks: validated.remarks,
        ...remarksFields,
      })
      .returning(["id", "voucher_no", "status"]);
    headerId = Number(header.id);
    voucherNo = Number(header.voucher_no);
    status = String(header.status || "APPROVED");
  } else {
    const existing = await trx("erp.voucher_header")
      .select("id", "voucher_no", "status")
      .where({
        id: headerId,
        branch_id: req.branchId,
        voucher_type_code: voucherTypeCode,
      })
      .first();
    if (!existing) throw new HttpError(404, "Voucher not found");
    if (existing.status === "REJECTED")
      throw new HttpError(400, "Deleted voucher cannot be edited");
    voucherNo = Number(existing.voucher_no);
    status = queuedForApproval
      ? String(existing.status || "PENDING")
      : "APPROVED";
  }

  if (!queuedForApproval) {
    if (!isCreate) {
      await trx("erp.voucher_header").where({ id: headerId }).update({
        voucher_date: validated.voucherDate,
        book_no: validated.bookNo,
        remarks: validated.remarks,
        ...voucherRemarksUpdateFields(trx, validated.remarks, remarksFields),
        status: "APPROVED",
        approved_by: req.user.id,
        approved_at: trx.fn.now(),
      });
      // Confirmed directly on the voucher screen: resolve any lingering PENDING
      // approval so it moves to the Approved tab instead of orphaning on Pending.
      await resolvePendingVoucherApprovalsTx({
        trx,
        voucherId: headerId,
        decidedBy: req.user.id,
        status: "APPROVED",
      });
      if (voucherTypeCode !== SALES_VOUCHER_TYPES.salesOrder) {
        await trx("erp.voucher_line")
          .where({ voucher_header_id: headerId })
          .del();
      }
    }
    // Sales orders reconcile instead of delete+reinsert so that deliveries
    // referencing voucher_line.id stay linked across an edit.
    const insertedLines =
      !isCreate && voucherTypeCode === SALES_VOUCHER_TYPES.salesOrder
        ? await reconcileSalesOrderLinesTx({
            trx,
            voucherId: headerId,
            lines: postingPrepared.lines,
          })
        : await insertVoucherLinesTx({
            trx,
            voucherId: headerId,
            lines: postingPrepared.lines,
          });
    await upsertSalesHeaderExtensionsTx({
      trx,
      voucherTypeCode,
      voucherId: headerId,
      validated,
    });
    if (voucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher) {
      await syncSalesLineExtensionsTx({
        trx,
        insertedLines,
        validatedLines: validated.lines,
      });
    }
    await syncVoucherGlPostingTx({ trx, voucherId: headerId });
    await ensureSalesVoucherDerivedDataTx({
      trx,
      voucherId: headerId,
      voucherTypeCode,
    });
    const repackQty = voucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher
      ? Number((await trx("erp.sales_packaging_conversion")
          .sum("qty_pairs as qty")
          .where({ voucher_header_id: headerId })
          .first())?.qty || 0)
      : 0;
    return {
      id: headerId,
      voucherNo,
      status,
      totals: validated.totals,
      totalCommission: postingPrepared.totalCommission,
      queuedForApproval,
      approvalRequestId: null,
      repackQty,
    };
  }

  if (!isCreate) {
    return {
      id: headerId,
      voucherNo,
      status,
      totals: validated.totals,
      queuedForApproval: true,
      approvalRequestId: await createApprovalRequest({
        trx,
        req,
        voucherId: headerId,
        voucherTypeCode,
        summary: `UPDATE ${voucherTypeCode} #${voucherNo}`,
        newValue: {
          ...toApprovalPayload({
            action: "update",
            voucherTypeCode,
            voucherId: headerId,
            voucherNo,
            validated,
            permissionReroute: !canEdit,
            negativeStockApprovalReroute: salesNegativeStockRouting.negativeStockApprovalReroute,
            approvalReason: salesNegativeStockRouting.approvalReason,
          }),
          ...remarksFields,
        },
      }),
    };
  }

  const insertedLines = await insertVoucherLinesTx({
    trx,
    voucherId: headerId,
    lines: postingPrepared.lines,
  });
  await upsertSalesHeaderExtensionsTx({
    trx,
    voucherTypeCode,
    voucherId: headerId,
    validated,
  });
  if (voucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher) {
    await syncSalesLineExtensionsTx({
      trx,
      insertedLines,
      validatedLines: validated.lines,
    });
  }
  return {
    id: headerId,
    voucherNo,
    status: "PENDING",
    totals: validated.totals,
    totalCommission: postingPrepared.totalCommission,
    queuedForApproval: true,
    approvalRequestId: await createApprovalRequest({
      trx,
      req,
      voucherId: headerId,
      voucherTypeCode,
      summary: `${voucherTypeCode} #${voucherNo}`,
      newValue: toApprovalPayload({
        action: "create",
        voucherTypeCode,
        voucherId: headerId,
        voucherNo,
        validated,
        permissionReroute: !canCreate,
        negativeStockApprovalReroute: salesNegativeStockRouting.negativeStockApprovalReroute,
        approvalReason: salesNegativeStockRouting.approvalReason,
      }),
    }),
  };
};

const createSalesVoucher = async ({
  req,
  voucherTypeCode,
  scopeKey,
  payload,
}) => {
  const remarksFields = await prepareVoucherRemarksFields(knex, payload?.description || payload?.remarks);
  const result = await knex.transaction((trx) =>
    saveSalesVoucherTx({
      trx,
      req,
      voucherTypeCode,
      scopeKey,
      payload,
      remarksFields,
      mode: "create",
    }),
  );
  if (result.replayed) return result;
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
  return {
    ...result,
    permissionReroute: !canDo(req, "VOUCHER", scopeKey, "create"),
  };
};

const updateSalesVoucher = async ({
  req,
  voucherId,
  voucherTypeCode,
  scopeKey,
  payload,
}) => {
  const remarksFields = await prepareVoucherRemarksFields(knex, payload?.description || payload?.remarks);
  const result = await knex.transaction((trx) =>
    saveSalesVoucherTx({
      trx,
      req,
      voucherTypeCode,
      scopeKey,
      payload,
      remarksFields,
      mode: "update",
      voucherId,
    }),
  );
  queueAuditLog(req, {
    entityType: "VOUCHER",
    entityId: result.id,
    action: "UPDATE",
    voucherTypeCode,
    context: {
      voucher_no: result.voucherNo,
      status: result.status,
      approval_request_id: result.approvalRequestId || null,
    },
  });
  return {
    ...result,
    permissionReroute: !canDo(req, "VOUCHER", scopeKey, "edit"),
    updated: !result.queuedForApproval,
  };
};

const deleteSalesVoucher = async ({
  req,
  voucherId,
  voucherTypeCode,
  scopeKey,
}) => {
  const canDelete = canDo(req, "VOUCHER", scopeKey, "hard_delete");
  const canApprove = canApproveVoucherAction(req, scopeKey);
  const normalizedVoucherId = toPositiveInt(voucherId);
  if (!normalizedVoucherId) throw new HttpError(400, "Invalid voucher id");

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
    const negativeStockRouting = await resolveNegativeStockRoutingTx({
      trx,
      voucherTypeCode,
      canApproveVoucherAction: canApprove,
      detectRisk: () =>
        collectSalesDeleteShortfallsTx({
          trx,
          branchId: req.branchId,
          voucherId: existing.id,
        }),
    });
    const queuedForApproval =
      !canDelete ||
      (policyRequiresApproval && !canApprove) ||
      negativeStockRouting.queueForApproval;
    if (!queuedForApproval) {
      await trx("erp.voucher_header").where({ id: existing.id }).update({
        status: "REJECTED",
        approved_by: req.user.id,
        approved_at: trx.fn.now(),
      });
      await syncVoucherGlPostingTx({ trx, voucherId: existing.id });
      await ensureSalesVoucherDerivedDataTx({
        trx,
        voucherId: existing.id,
        voucherTypeCode,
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
        queuedForApproval: false,
        approvalRequestId: null,
      };
    }
    const approvalRequestId = await createApprovalRequest({
      trx,
      req,
      voucherId: existing.id,
      voucherTypeCode,
      summary: `DELETE ${voucherTypeCode} #${existing.voucher_no}`,
      newValue: {
        action: "delete",
        voucher_id: existing.id,
        voucher_no: existing.voucher_no,
        voucher_type_code: voucherTypeCode,
        negative_stock_approval_reroute:
          negativeStockRouting.negativeStockApprovalReroute,
        approval_reason: negativeStockRouting.approvalReason,
      },
    });
    return {
      id: existing.id,
      voucherNo: existing.voucher_no,
      status: existing.status,
      queuedForApproval: true,
      approvalRequestId,
      negativeStockApprovalReroute:
        negativeStockRouting.negativeStockApprovalReroute,
      approvalReason: negativeStockRouting.approvalReason,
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
    },
  });
  return {
    ...result,
    permissionReroute: !canDelete,
    deleted: !result.queuedForApproval,
  };
};

const applySalesVoucherDeletePayloadTx = async ({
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
  await ensureSalesVoucherDerivedDataTx({
    trx,
    voucherId: normalizedVoucherId,
    voucherTypeCode,
    allowNegativeRollback,
  });
};

const loadSalesVoucherOptions = async (req, context = {}) => {
  const selectedVoucher =
    context && typeof context === "object"
      ? context.selectedVoucher || null
      : null;
  const voucherTypeCode = String(context?.voucherTypeCode || "")
    .trim()
    .toUpperCase();
  const isSalesOrder = voucherTypeCode === SALES_VOUCHER_TYPES.salesOrder;
  let partyQuery = knex("erp.parties as p")
    .select(
      "p.id",
      "p.code",
      "p.name",
      "p.name_ur",
      "p.phone1",
      knex.raw("'PARTY' as buyer_type"),
    )
    .where({ "p.is_active": true })
    .whereRaw("upper(coalesce(p.party_type::text, '')) in ('CUSTOMER','BOTH')")
    .where(function wherePartyScope() {
      this.where("p.branch_id", req.branchId).orWhereExists(
        function wherePartyBranchMap() {
          this.select(1)
            .from("erp.party_branch as pb")
            .whereRaw("pb.party_id = p.id")
            .andWhere("pb.branch_id", req.branchId);
        },
      );
    });

  const employeeBuyerQuery = knex("erp.employees as e")
    .select(
      "e.id",
      "e.code",
      "e.name",
      knex.raw("null as name_ur"),
      "e.phone as phone1",
      knex.raw("'EMPLOYEE' as buyer_type"),
    )
    .whereRaw("lower(coalesce(e.status, '')) = 'active'")
    .whereExists(function branchAccess() {
      this.select(1)
        .from("erp.employee_branch as eb")
        .whereRaw("eb.employee_id = e.id")
        .andWhere("eb.branch_id", req.branchId);
    });

  const labourBuyerQuery = knex("erp.labours as l")
    .select(
      "l.id",
      "l.code",
      "l.name",
      knex.raw("null as name_ur"),
      "l.phone as phone1",
      knex.raw("'LABOUR' as buyer_type"),
    )
    .whereRaw("lower(coalesce(l.status, '')) = 'active'")
    .whereExists(function branchAccess() {
      this.select(1)
        .from("erp.labour_branch as lb")
        .whereRaw("lb.labour_id = l.id")
        .andWhere("lb.branch_id", req.branchId);
    });

  const customerQuery = isSalesOrder
    ? partyQuery
    : partyQuery.union(employeeBuyerQuery).union(labourBuyerQuery);

  const salesmenQuery = knex("erp.employees as e")
    .select("e.id", "e.code", "e.name")
    .whereRaw("lower(coalesce(e.status, '')) = 'active'")
    .whereExists(function branchAccess() {
      this.select(1)
        .from("erp.employee_branch as eb")
        .whereRaw("eb.employee_id = e.id")
        .andWhere("eb.branch_id", req.branchId);
    });

  const receiveAccountsQuery = knex("erp.accounts as a")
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
    .whereRaw("lower(coalesce(apc.code, '')) = 'cash'");

  const [
    customers,
    salesmen,
    receiveAccounts,
    skus,
    returnReasons,
    openSalesOrderLinesRaw,
  ] = await Promise.all([
    customerQuery.orderBy("name", "asc"),
    salesmenQuery.orderBy("e.name", "asc"),
    receiveAccountsQuery.orderBy("a.name", "asc"),
    knex("erp.skus as s")
      .join("erp.variants as v", "v.id", "s.variant_id")
      .join("erp.items as i", "i.id", "v.item_id")
      .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
      .select(
        "s.id",
        "s.sku_code",
        "i.name as item_name",
        "i.name_ur as item_name_ur",
        "i.group_id",
        "i.base_uom_id",
        "u.code as base_uom_code",
        "u.name as base_uom_name",
        "v.sale_rate",
        "v.rate_editable",
        knex.raw(
          `(select max(sdp.max_pair_discount)
              from erp.sales_discount_policy as sdp
             where sdp.product_group_id = i.group_id
               and sdp.is_active = true) as max_pair_discount`,
        ),
      )
      .where({ "s.is_active": true, "i.is_active": true })
      .whereRaw("upper(coalesce(i.item_type::text, 'FG')) = 'FG'")
      .orderBy("i.name", "asc")
      .orderBy("s.sku_code", "asc"),
    isSalesOrder
      ? Promise.resolve([])
      : knex("erp.return_reasons")
          .select("id", "code", "description")
          .where({ is_active: true })
          .orderBy("description", "asc"),
    isSalesOrder
      ? Promise.resolve([])
      : loadOpenSalesOrderLinesTx({ trx: knex, req }),
  ]);
  const skuUnitOptionsByBase = await loadSkuUnitOptionsByBaseUomIdTx({
    trx: knex,
    baseUomIds: [
      ...new Set(
        (skus || [])
          .map((row) => toPositiveInt(row?.base_uom_id))
          .filter(Boolean),
      ),
    ],
  });
  const enrichedSkus = (skus || []).map((row) => ({
    ...row,
    unit_options: skuUnitOptionsByBase.get(Number(row.base_uom_id || 0)) || [],
  }));

  // Only Sales Vouchers consume the delivery/receivable picker. Loading it for
  // a Sales Order scans the branch's order and delivery history on every visit.
  if (isSalesOrder) {
    return {
      customers,
      salesmen,
      receiveAccounts,
      skus: enrichedSkus,
      returnReasons,
      openSalesOrders: [],
      openSalesOrderLines: [],
    };
  }

  let linkedOrderScopedLines = [];
  if (
    voucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher &&
    Number(selectedVoucher?.id || 0) > 0 &&
    Number(selectedVoucher?.linked_sales_order_id || 0) > 0
  ) {
    linkedOrderScopedLines = await loadOpenSalesOrderLinesTx({
      trx: knex,
      req,
      linkedSalesOrderId: Number(selectedVoucher.linked_sales_order_id),
      excludeSalesVoucherId: Number(selectedVoucher.id),
    });
  }

  const openLinesById = new Map();
  (openSalesOrderLinesRaw || []).forEach((row) => {
    const lineId = Number(row?.sales_order_line_id || 0);
    if (lineId > 0) openLinesById.set(lineId, row);
  });
  (linkedOrderScopedLines || []).forEach((row) => {
    const lineId = Number(row?.sales_order_line_id || 0);
    if (lineId > 0) openLinesById.set(lineId, row);
  });

  const openSalesOrderLines = [...openLinesById.values()];

  const orderMap = new Map();
  openSalesOrderLines.forEach((row) => {
    if (!orderMap.has(Number(row.sales_order_id))) {
      orderMap.set(Number(row.sales_order_id), {
        id: Number(row.sales_order_id),
        voucher_no: Number(row.sales_order_voucher_no),
        book_no: String(row.sales_order_book_no || "").trim(),
        voucher_date: toDateOnly(row.sales_order_voucher_date),
        customer_party_id: Number(row.customer_party_id),
        salesman_employee_id: Number(row.salesman_employee_id),
        payment_received_amount: Number(
          row.sales_order_payment_received_amount || 0,
        ),
        receive_into_account_id:
          Number(row.sales_order_receive_into_account_id || 0) || null,
      });
    }
  });

  const selectedLinkedOrderId = Number(
    selectedVoucher?.linked_sales_order_id || 0,
  );
  const allOrderIdsForSummary = [...orderMap.keys()];
  if (
    selectedLinkedOrderId > 0 &&
    !allOrderIdsForSummary.includes(selectedLinkedOrderId)
  ) {
    allOrderIdsForSummary.push(selectedLinkedOrderId);
  }
  const excludeSalesVoucherId =
    voucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher
      ? Number(selectedVoucher?.id || 0) || null
      : null;
  const receivableSummaryMap = await loadSalesOrderReceivableSummaryMapTx({
    trx: knex,
    req,
    salesOrderIds: allOrderIdsForSummary,
    excludeSalesVoucherId,
  });

  orderMap.forEach((order, orderId) => {
    const summary = receivableSummaryMap.get(Number(orderId));
    if (!summary) return;
    order.sales_order_advance_amount = Number(
      summary.salesOrderAdvanceAmount || 0,
    );
    order.linked_vouchers_received_amount = Number(
      summary.linkedVouchersReceivedAmount || 0,
    );
    order.total_order_amount = Number(summary.totalOrderAmount || 0);
    order.so_extra_discount = Number(summary.soExtraDiscount || 0);
    order.previous_payments_received = Number(
      summary.previousPaymentsReceived || 0,
    );
    order.payment_received_amount = Number(
      summary.previousPaymentsReceived || 0,
    );
  });

  if (selectedLinkedOrderId > 0 && !orderMap.has(selectedLinkedOrderId)) {
    const selectedSummary = receivableSummaryMap.get(selectedLinkedOrderId);
    orderMap.set(selectedLinkedOrderId, {
      id: selectedLinkedOrderId,
      voucher_no: Number(selectedVoucher?.linked_sales_order_voucher_no || 0),
      book_no: String(selectedVoucher?.linked_sales_order_book_no || "").trim(),
      voucher_date: toDateOnly(
        selectedVoucher?.linked_sales_order_voucher_date,
      ),
      customer_party_id:
        Number(selectedVoucher?.customer_party_id || 0) || null,
      salesman_employee_id:
        Number(selectedVoucher?.salesman_employee_id || 0) || null,
      receive_into_account_id:
        Number(
          selectedVoucher?.linked_sales_order_receive_into_account_id || 0,
        ) || null,
      sales_order_advance_amount: Number(
        selectedSummary?.salesOrderAdvanceAmount ||
          selectedVoucher?.linked_sales_order_advance_amount ||
          selectedVoucher?.linked_sales_order_payment_received_amount ||
          0,
      ),
      linked_vouchers_received_amount: Number(
        selectedSummary?.linkedVouchersReceivedAmount || 0,
      ),
      total_order_amount: Number(
        selectedSummary?.totalOrderAmount ||
          selectedVoucher?.linked_sales_order_total_amount ||
          0,
      ),
      so_extra_discount: Number(
        selectedSummary?.soExtraDiscount ||
          selectedVoucher?.linked_sales_order_extra_discount ||
          0,
      ),
      previous_payments_received: Number(
        selectedSummary?.previousPaymentsReceived ||
          selectedVoucher?.linked_sales_order_previous_payments_received ||
          selectedVoucher?.linked_sales_order_payment_received_amount ||
          0,
      ),
      payment_received_amount: Number(
        selectedSummary?.previousPaymentsReceived ||
          selectedVoucher?.linked_sales_order_previous_payments_received ||
          selectedVoucher?.linked_sales_order_payment_received_amount ||
          0,
      ),
    });
  }

  const openSalesOrders = [...orderMap.values()].sort(
    (a, b) => Number(b.voucher_no) - Number(a.voucher_no),
  );

  return {
    customers,
    salesmen,
    receiveAccounts,
    skus: enrichedSkus,
    returnReasons,
    openSalesOrders,
    openSalesOrderLines,
  };
};

const loadRecentSalesVouchers = async ({ req, voucherTypeCode }) => {
  const rows = await knex("erp.voucher_header")
    .select(
      "id",
      "voucher_no",
      "voucher_date",
      "status",
      "book_no",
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

const getSalesVoucherSeriesStats = async ({ req, voucherTypeCode }) => {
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

const getSalesVoucherNeighbours = async ({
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

// Older order deliveries can store the association only on their line items.
const loadLegacySalesOrderLinksTx = async ({ trx, voucherIds }) => {
  if (!voucherIds.length) return new Map();
  const rows = await trx("erp.voucher_line as delivery_line")
    .join("erp.voucher_header as delivery", "delivery.id", "delivery_line.voucher_header_id")
    .joinRaw(`join erp.voucher_line as order_line on order_line.id = case
      when delivery_line.meta->>'sales_order_line_id' ~ '^[0-9]{1,18}$'
      then (delivery_line.meta->>'sales_order_line_id')::bigint end`)
    .join("erp.voucher_header as sales_order", function () {
      this.on("sales_order.id", "=", "order_line.voucher_header_id")
        .andOn("sales_order.branch_id", "=", "delivery.branch_id");
    })
    .distinctOn("delivery.id")
    .select("delivery.id as voucher_id", "sales_order.id as order_id", "sales_order.voucher_no as order_no")
    .whereIn("delivery.id", voucherIds)
    .where("delivery_line.line_kind", "SKU")
    .whereRaw("delivery_line.meta->>'movement_kind' = 'SALE'")
    .where("sales_order.voucher_type_code", SALES_VOUCHER_TYPES.salesOrder)
    .orderBy("delivery.id")
    .orderBy("delivery_line.line_no")
    .orderBy("delivery_line.id");
  return new Map(rows.map((row) => [Number(row.voucher_id), {
    id: Number(row.order_id),
    voucherNo: Number(row.order_no),
  }]));
};

const loadSalesVoucherDetails = async ({ req, voucherTypeCode, voucherNo }) => {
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
    .join("erp.skus as s", "s.id", "vl.sku_id")
    .leftJoin("erp.variants as v", "v.id", "s.variant_id")
    .leftJoin("erp.items as i", "i.id", "v.item_id")
    .leftJoin("erp.uom as lu", "lu.id", "vl.uom_id")
    .select(
      "vl.id",
      "vl.line_no",
      "vl.sku_id",
      "vl.uom_id",
      "s.sku_code",
      "i.name as item_name",
      "i.name_ur as item_name_ur",
      "vl.qty",
      "vl.rate",
      "vl.amount",
      "vl.meta",
      "lu.code as line_uom_code",
      "lu.name as line_uom_name",
    )
    .where({ "vl.voucher_header_id": header.id, "vl.line_kind": "SKU" })
    .orderBy("vl.line_no", "asc");

  const details = {
    id: Number(header.id),
    voucher_no: Number(header.voucher_no),
    voucher_date: toDateOnly(header.voucher_date),
    status: String(header.status || "").toUpperCase(),
    book_no: header.book_no || "",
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
    lines: lines.map((line) => {
      const meta = line.meta && typeof line.meta === "object" ? line.meta : {};
      return {
        id: Number(line.id),
        line_no: Number(line.line_no),
        sku_id: Number(line.sku_id),
        uom_id: toPositiveInt(meta.uom_id) || toPositiveInt(line.uom_id),
        uom_code:
          String(meta.uom_code || line.line_uom_code || "").trim() || null,
        uom_name:
          String(meta.uom_name || line.line_uom_name || "").trim() || null,
        uom_factor_to_base: Number(meta.uom_factor_to_base || 0) || null,
        sku_code: String(line.sku_code || ""),
        item_name: String(line.item_name || ""),
        item_name_ur: String(line.item_name_ur || ""),
        qty: Number(line.qty || 0),
        rate: Number(line.rate || 0),
        amount: Number(line.amount || 0),
        row_status: normalizeRowStatus(meta.row_status),
        sale_qty: Number(meta.sale_qty || 0),
        return_qty: Number(meta.return_qty || 0),
        return_reason_id: toPositiveInt(meta.return_reason_id),
        pair_rate: Number(meta.pair_rate || line.rate || 0),
        pair_discount: Number(meta.pair_discount || 0),
        total_discount: Number(meta.total_discount || 0),
        total_amount: Number(
          meta.total_amount || Math.abs(Number(line.amount || 0)),
        ),
        total_pairs: Number(meta.total_pairs || line.qty || 0),
        sales_order_line_id: toPositiveInt(meta.sales_order_line_id),
      };
    }),
  };

  if (voucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher) {
    details.auto_repacks = await knex("erp.sales_packaging_conversion as pc")
      .join("erp.skus as source", "source.id", "pc.source_sku_id")
      .join("erp.skus as target", "target.id", "pc.target_sku_id")
      .select("pc.qty_pairs", "source.sku_code as source_sku_code",
        "target.sku_code as target_sku_code")
      .where({ "pc.voucher_header_id": header.id })
      .orderBy("pc.id", "asc");
  }

  if (voucherTypeCode === SALES_VOUCHER_TYPES.salesOrder) {
    const ext = await knex("erp.sales_order_header")
      .where({ voucher_id: header.id })
      .first();
    const party = ext?.customer_party_id
      ? await knex("erp.parties")
          .select("name", "name_ur", "phone1")
          .where({ id: ext.customer_party_id })
          .first()
      : null;
    details.customer_party_id = Number(ext?.customer_party_id || 0) || null;
    details.customer_name = String(party?.name || "").trim();
    details.customer_name_ur = String(party?.name_ur || "").trim();
    details.customer_phone_number = String(party?.phone1 || "").trim();
    details.salesman_employee_id =
      Number(ext?.salesman_employee_id || 0) || null;
    details.payment_received_amount = Number(ext?.payment_received_amount || 0);
    details.advance_receive =
      Number(ext?.payment_received_amount || 0) > 0 ? "yes" : "no";
    details.receive_into_account_id =
      Number(ext?.receive_into_account_id || 0) || null;
    details.extra_discount = Number(ext?.extra_discount || 0);
    details.delivery_method = "CUSTOMER_PICKUP";
    details.sale_mode = "DIRECT";
    details.payment_type = "CASH";
  } else {
    const ext = await knex("erp.sales_header")
      .where({ voucher_id: header.id })
      .first();
    details.customer_party_id = Number(ext?.customer_party_id || 0) || null;
    details.buyer_employee_id = Number(ext?.buyer_employee_id || 0) || null;
    details.buyer_labour_id   = Number(ext?.buyer_labour_id   || 0) || null;
    details.customer_name = ext?.customer_name || "";
    details.customer_name_ur = ext?.customer_name_ur || "";
    details.customer_phone_number = ext?.customer_phone_number || "";
    if (details.customer_party_id) {
      const party = await knex("erp.parties")
        .select("name", "name_ur", "phone1")
        .where({ id: details.customer_party_id })
        .first();
      if (!String(details.customer_name || "").trim()) {
        details.customer_name = String(party?.name || "").trim();
      }
      if (!String(details.customer_name_ur || "").trim()) {
        details.customer_name_ur = String(party?.name_ur || "").trim();
      }
      if (!String(details.customer_phone_number || "").trim()) {
        details.customer_phone_number = String(party?.phone1 || "").trim();
      }
    } else if (details.buyer_employee_id) {
      const emp = await knex("erp.employees")
        .select("name", "phone")
        .where({ id: details.buyer_employee_id })
        .first();
      if (!String(details.customer_name || "").trim())
        details.customer_name = String(emp?.name || "").trim();
      if (!String(details.customer_phone_number || "").trim())
        details.customer_phone_number = String(emp?.phone || "").trim();
    } else if (details.buyer_labour_id) {
      const lab = await knex("erp.labours")
        .select("name", "phone")
        .where({ id: details.buyer_labour_id })
        .first();
      if (!String(details.customer_name || "").trim())
        details.customer_name = String(lab?.name || "").trim();
      if (!String(details.customer_phone_number || "").trim())
        details.customer_phone_number = String(lab?.phone || "").trim();
    }
    details.salesman_employee_id =
      Number(ext?.salesman_employee_id || 0) || null;
    details.sale_mode = normalizeSaleMode(ext?.sale_mode);
    details.payment_type = normalizePaymentType(ext?.payment_type);
    let linkedSalesOrderId = Number(ext?.linked_sales_order_id || 0) || null;
    if (
      !linkedSalesOrderId &&
      normalizeSaleMode(ext?.sale_mode) === "FROM_SO"
    ) {
      const inferredOrders = await loadLegacySalesOrderLinksTx({ trx: knex, voucherIds: [header.id] });
      linkedSalesOrderId = inferredOrders.get(Number(header.id))?.id || null;
    }

    details.linked_sales_order_id = linkedSalesOrderId;
    details.payment_due_date = toDateOnly(ext?.payment_due_date);
    details.receive_into_account_id =
      Number(ext?.receive_into_account_id || 0) || null;
    details.payment_received_amount = Number(ext?.payment_received_amount || 0);
    details.delivery_method = normalizeDeliveryMethod(ext?.delivery_method);
    details.extra_discount = Number(ext?.extra_discount || 0);

    if (linkedSalesOrderId) {
      const linkedOrder = await knex("erp.voucher_header as vh")
        .join("erp.sales_order_header as soh", "soh.voucher_id", "vh.id")
        .select(
          "vh.id",
          "vh.voucher_no",
          "vh.book_no",
          "vh.voucher_date",
          "soh.payment_received_amount",
          "soh.customer_party_id",
          "soh.salesman_employee_id",
          "soh.receive_into_account_id",
        )
        .where({
          "vh.id": linkedSalesOrderId,
          "vh.branch_id": req.branchId,
          "vh.voucher_type_code": SALES_VOUCHER_TYPES.salesOrder,
        })
        .first();

      const receivableSummary = await fetchSalesOrderReceivableSummaryTx({
        trx: knex,
        req,
        linkedSalesOrderId,
        excludeSalesVoucherId: Number(header.id),
      });

      if (linkedOrder) {
        details.linked_sales_order_voucher_no = Number(
          linkedOrder.voucher_no || 0,
        );
        details.linked_sales_order_book_no = String(
          linkedOrder.book_no || "",
        ).trim();
        details.linked_sales_order_voucher_date = toDateOnly(
          linkedOrder.voucher_date,
        );
        details.linked_sales_order_payment_received_amount = Number(
          linkedOrder.payment_received_amount || 0,
        );
        details.linked_sales_order_advance_amount = Number(
          receivableSummary.salesOrderAdvanceAmount || 0,
        );
        details.linked_sales_order_previous_payments_received = Number(
          receivableSummary.previousPaymentsReceived || 0,
        );
        details.linked_sales_order_total_amount = Number(
          receivableSummary.totalOrderAmount || 0,
        );
        details.linked_sales_order_extra_discount = Number(
          receivableSummary.soExtraDiscount || 0,
        );
        details.linked_sales_order_receive_into_account_id =
          Number(linkedOrder.receive_into_account_id || 0) || null;
        if (!details.customer_party_id) {
          details.customer_party_id =
            Number(linkedOrder.customer_party_id || 0) || null;
        }
        if (!details.salesman_employee_id) {
          details.salesman_employee_id =
            Number(linkedOrder.salesman_employee_id || 0) || null;
        }
      }
    }
  }

  return details;
};

const loadSalesGatePassDetails = async ({
  req,
  voucherTypeCode,
  voucherNo,
}) => {
  const details = await loadSalesVoucherDetails({
    req,
    voucherTypeCode,
    voucherNo,
  });
  if (!details) return null;
  const lines = (details.lines || []).filter(
    (line) => Number(line.sale_qty || 0) > 0,
  );
  return {
    voucher_no: details.voucher_no,
    voucher_date: details.voucher_date,
    status: details.status || "",
    customer_name: details.customer_name || "",
    customer_name_ur: details.customer_name_ur || "",
    customer_phone_number: details.customer_phone_number || "",
    remarks: details.description || "",
    delivery_method: details.delivery_method || "CUSTOMER_PICKUP",
    created_by_name: details.created_by_name || "",
    approved_by_name: details.approved_by_name || "",
    lines,
  };
};

const applySalesVoucherUpdatePayloadTx = async ({
  trx,
  voucherId,
  voucherTypeCode,
  payload,
  req,
  allowNegativeRollback = false,
}) => {
  const validated = await validateSalesPayloadTx({
    trx,
    req,
    voucherTypeCode,
    payload,
    excludeSalesVoucherId: voucherId,
    allowRateDiscountOverride: true,
    allowCashPaymentOverride: true,
  });
  await trx("erp.voucher_header").where({ id: voucherId }).update({
    voucher_date: validated.voucherDate,
    book_no: validated.bookNo,
    remarks: validated.remarks,
  });
  const isSalesOrder = voucherTypeCode === SALES_VOUCHER_TYPES.salesOrder;
  if (!isSalesOrder) {
    await trx("erp.voucher_line").where({ voucher_header_id: voucherId }).del();
  }
  const postingPrepared = await prepareSalesVoucherPostingLinesTx({
    trx,
    voucherTypeCode,
    validated,
    branchId: req?.branchId || null,
    t: req?.res?.locals?.t,
  });
  // Sales orders reconcile instead of delete+reinsert so that deliveries
  // referencing voucher_line.id stay linked across an approved edit.
  const insertedLines = isSalesOrder
    ? await reconcileSalesOrderLinesTx({
        trx,
        voucherId,
        lines: postingPrepared.lines,
      })
    : await insertVoucherLinesTx({
        trx,
        voucherId,
        lines: postingPrepared.lines,
      });
  await upsertSalesHeaderExtensionsTx({
    trx,
    voucherTypeCode,
    voucherId,
    validated,
  });
  if (voucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher) {
    await syncSalesLineExtensionsTx({
      trx,
      insertedLines,
      validatedLines: validated.lines,
    });
  }
  await ensureSalesVoucherDerivedDataTx({
    trx,
    voucherId,
    voucherTypeCode,
    allowNegativeRollback,
  });
};

module.exports = {
  SALES_VOUCHER_TYPES,
  parseVoucherNo,
  createSalesVoucher,
  updateSalesVoucher,
  deleteSalesVoucher,
  loadSalesVoucherOptions,
  loadRecentSalesVouchers,
  getSalesVoucherSeriesStats,
  getSalesVoucherNeighbours,
  loadSalesVoucherDetails,
  loadLegacySalesOrderLinksTx,
  loadSalesOrderReceivableSummaryMapTx,
  loadSalesGatePassDetails,
  applySalesVoucherUpdatePayloadTx,
  applySalesVoucherDeletePayloadTx,
  ensureSalesVoucherDerivedDataTx,
};
