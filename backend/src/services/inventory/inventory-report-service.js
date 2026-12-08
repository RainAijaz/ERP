"use strict";

const knex = require("../../db/knex");
const { normalizeReportArticleFilters, loadReportArticleOptions, applyReportArticleFilters } = require("./report-article-filter-service");
const { withLatestPhysicalCounts } = require("./physical-count-report-service");
const { toLocalDateOnly } = require("../../utils/date-only");
const { localizedNarrativeSql } = require("../../utils/localized-name");
const { localizePurchaseNote, localizeReportUnit } = require("../../utils/report-localization");
const { normalizeConversionFactor } = require("../../utils/uom-conversion");
const { toBoolean } = require("../../utils/report-filter-types");
const {
  getReportAllowedBranchIds,
  normalizeReportBranchIds,
  reportCanFilterAllBranches,
} = require("../../utils/report-branch-scope");

// A non-admin may filter a report across every branch (ignoring their own
// branch assignment) only when granted the report's `filter_all_branches`
// permission. Admins always can. Callers pass the REPORT scope key that governs
// the report being rendered (e.g. "stock_amount", "stock_quantity").
const userCanFilterAllBranches = (req, scopeKey) => {
  return reportCanFilterAllBranches(req, scopeKey);
};

// NULLIF matters: name_ur is frequently an empty string rather than NULL, and a
// bare COALESCE would then render a blank cell instead of the English name.
const localizedNameSelect = (alias, as, locale) =>
  locale === "ur"
    ? knex.raw(
        `COALESCE(NULLIF(${alias}.name_ur, ''), ${alias}.name) as ${as}`,
      )
    : `${alias}.name as ${as}`;

const localizedNameSql = (alias, locale) =>
  locale === "ur"
    ? `COALESCE(NULLIF(${alias}.name_ur, ''), ${alias}.name)`
    : `${alias}.name`;

// Same idea as localizedNameSelect for tables whose text lives in a column
// other than "name" (e.g. return_reasons.description / description_ur).
const localizedTextSelect = (alias, column, as, locale) =>
  locale === "ur"
    ? knex.raw(
        `COALESCE(NULLIF(${alias}.${column}_ur, ''), ${alias}.${column}) as ${as}`,
      )
    : `${alias}.${column} as ${as}`;

const ALL_MULTI_FILTER_VALUE = "__ALL__";
const STOCK_TYPES = Object.freeze({
  finished: "FG",
  semiFinished: "SFG",
  rawMaterial: "RM",
});
const RATE_TYPES = Object.freeze({
  cost: "COST",
  sale: "SALE",
  rmFixed: "FIXED",
  rmWeightedAverage: "WAVG",
});
const STOCK_STATUS_TYPES = Object.freeze({
  packed: "PACKED",
  loose: "LOOSE",
});
const VIEW_TYPES = Object.freeze({
  details: "details",
  summary: "summary",
});
const ORDER_BY_TYPES = Object.freeze({
  sku: "SKU",
  article: "ARTICLE",
});
const TRANSFER_REPORT_MODES = Object.freeze({
  out: "OUT",
  in: "IN",
  // Dispatched and not yet received: the stock has left the source but has not landed at the
  // destination, so it sits in the destination's IN_TRANSIT bucket and shows on no balance
  // report. This mode is the only place it is visible.
  inTransit: "IN_TRANSIT",
});
const TRANSFER_REPORT_ORDER_BY_TYPES = Object.freeze({
  branch: "BRANCH",
  voucher: "VOUCHER",
  sku: "SKU",
});
const TRANSFER_REPORT_STATUSES = Object.freeze({
  pending: "PENDING",
  partiallyApproved: "PARTIALLY_APPROVED",
  approved: "APPROVED",
});
const TRANSFER_STOCK_STATUS_FILTERS = Object.freeze({
  all: "ALL",
  packed: STOCK_STATUS_TYPES.packed,
  loose: STOCK_STATUS_TYPES.loose,
});
const DEFAULT_TRANSFER_REASONS = Object.freeze([
  "REBALANCING",
  "DEMAND",
  "RETURN",
  "OTHER",
]);
const MOVEMENT_VOUCHER_CODES = Object.freeze({
  production: ["DCV", "CONSUMP", "PROD_FG", "PROD_SFG", "LABOUR_PROD"],
  purchase: ["PI", "PR", "PO"],
  sale: ["SALES_VOUCHER", "SALES_ORDER"],
  transfer: ["STN_OUT", "GRN_IN"],
});
const DEAD_STOCK_TYPE_FILTERS = Object.freeze({
  finished: STOCK_TYPES.finished,
  semiFinished: STOCK_TYPES.semiFinished,
});
const DEAD_STOCK_SORT_TYPES = Object.freeze({
  closingQtyDesc: "CLOSING_QTY_DESC",
  turnoverAsc: "TURNOVER_ASC",
  stockValueDesc: "STOCK_VALUE_DESC",
});

const FG_PACKED_FLAG_SQL = `
CASE
  WHEN sl.is_packed IS NOT NULL THEN sl.is_packed
  WHEN sln.is_packed IS NOT NULL THEN sln.is_packed
  WHEN pl.is_packed IS NOT NULL THEN pl.is_packed
  WHEN upper(trim(coalesce(vl.meta->>'status', vl.meta->>'row_status', ''))) = 'PACKED' THEN true
  WHEN upper(trim(coalesce(vl.meta->>'status', vl.meta->>'row_status', ''))) = 'LOOSE' THEN false
  WHEN lower(trim(coalesce(vl.meta->>'is_packed', ''))) IN ('true','t','1','yes') THEN true
  WHEN lower(trim(coalesce(vl.meta->>'is_packed', ''))) IN ('false','f','0','no') THEN false
  ELSE false
END`;

const toPositiveInt = (value) => {
  const parsed = Number(value || 0);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const toAmount = (value, precision = 2) => {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) return 0;
  return Number(numeric.toFixed(precision));
};

const toQuantity = (value, precision = 3) => {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) return 0;
  return Number(numeric.toFixed(precision));
};

const hasNonZeroQuantity = (value, epsilon = 0.0005) =>
  Math.abs(Number(value || 0)) >= Number(epsilon);

const parseYmdStrict = (value) => {
  const text = String(value || "").trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const yyyy = Number(match[1]);
  const mm = Number(match[2]);
  const dd = Number(match[3]);
  if (!Number.isInteger(yyyy) || !Number.isInteger(mm) || !Number.isInteger(dd))
    return null;
  const dt = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (
    dt.getUTCFullYear() !== yyyy ||
    dt.getUTCMonth() !== mm - 1 ||
    dt.getUTCDate() !== dd
  ) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
};

const parseDateFilter = (value, fallback) => {
  const text = String(value == null ? "" : value).trim();
  if (!text) return { value: fallback, provided: false, valid: true };
  const parsed = parseYmdStrict(text);
  if (!parsed) return { value: fallback, provided: true, valid: false };
  return { value: parsed, provided: true, valid: true };
};

// Whole days between a stored date and today. Both ends are normalised to a local date-only
// string first and then compared in UTC, so a timestamp's clock component cannot make an
// in-transit dispatch look a day older or younger than it is.
const daysSinceDate = (value) => {
  const from = parseYmdStrict(toLocalDateOnly(value));
  const today = parseYmdStrict(toLocalDateOnly(new Date()));
  if (!from || !today) return 0;
  const elapsedMs = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  if (!Number.isFinite(elapsedMs)) return 0;
  return Math.max(0, Math.round(elapsedMs / 86400000));
};

const toIdListWithAll = (value) => {
  const raw = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? Object.values(value)
      : [value];
  const tokens = raw
    .flatMap((entry) => String(entry == null ? "" : entry).split(","))
    .map((entry) => entry.trim())
    .filter(Boolean);
  const hasAll = tokens.some((entry) => {
    const normalized = entry.toUpperCase();
    return (
      normalized === String(ALL_MULTI_FILTER_VALUE).toUpperCase() ||
      normalized === "ALL"
    );
  });
  if (hasAll) return [];
  return [
    ...new Set(
      tokens
        .map((entry) => Number(entry))
        .filter((entry) => Number.isInteger(entry) && entry > 0),
    ),
  ];
};

const getAllowedBranchIds = (req, canAllBranches = false) => {
  if (req?.user?.isAdmin || canAllBranches) return [];
  return getReportAllowedBranchIds(req);
};

const normalizeBranchFilter = ({
  req,
  input = {},
  canAllBranches = false,
  scopeKey = null,
}) =>
  normalizeReportBranchIds({
    req,
    input,
    canAllBranches: canAllBranches || userCanFilterAllBranches(req, scopeKey),
  });

const normalizeStockType = (value) => {
  const normalized = String(value || STOCK_TYPES.finished)
    .trim()
    .toUpperCase();
  if (normalized === STOCK_TYPES.finished) return STOCK_TYPES.finished;
  if (normalized === STOCK_TYPES.semiFinished) return STOCK_TYPES.semiFinished;
  if (normalized === STOCK_TYPES.rawMaterial) return STOCK_TYPES.rawMaterial;
  return STOCK_TYPES.finished;
};

const normalizeViewType = (value) => {
  const normalized = String(value || VIEW_TYPES.details)
    .trim()
    .toLowerCase();
  return normalized === VIEW_TYPES.summary
    ? VIEW_TYPES.summary
    : VIEW_TYPES.details;
};

const normalizeOrderBy = (value) => {
  const normalized = String(value || ORDER_BY_TYPES.sku)
    .trim()
    .toUpperCase();
  return normalized === ORDER_BY_TYPES.article
    ? ORDER_BY_TYPES.article
    : ORDER_BY_TYPES.sku;
};

const normalizeRateType = ({ value, stockType }) => {
  const normalized = String(value || "")
    .trim()
    .toUpperCase();

  if (stockType === STOCK_TYPES.rawMaterial) {
    if (normalized === RATE_TYPES.rmFixed) return RATE_TYPES.rmFixed;
    return RATE_TYPES.rmWeightedAverage;
  }

  if (stockType === STOCK_TYPES.finished) {
    return normalized === RATE_TYPES.cost ? RATE_TYPES.cost : RATE_TYPES.sale;
  }

  return RATE_TYPES.cost;
};

const normalizeStockStatus = (value) => {
  const normalized = String(value || STOCK_STATUS_TYPES.packed)
    .trim()
    .toUpperCase();
  if (normalized === STOCK_STATUS_TYPES.packed)
    return STOCK_STATUS_TYPES.packed;
  if (normalized === STOCK_STATUS_TYPES.loose) return STOCK_STATUS_TYPES.loose;
  return STOCK_STATUS_TYPES.packed;
};

const getItemTypesFromStockType = (stockType) => {
  if (stockType === STOCK_TYPES.finished) return ["FG"];
  if (stockType === STOCK_TYPES.semiFinished) return ["SFG"];
  if (stockType === STOCK_TYPES.rawMaterial) return ["RM"];
  return ["FG"];
};

const getSkuCategoriesFromStockType = (stockType) => {
  if (stockType === STOCK_TYPES.finished) return ["FG"];
  if (stockType === STOCK_TYPES.semiFinished) return ["SFG"];
  if (stockType === STOCK_TYPES.rawMaterial) return [];
  return ["FG"];
};

const normalizeDeadStockTypeFilter = (value) => {
  const normalized = String(value || DEAD_STOCK_TYPE_FILTERS.finished)
    .trim()
    .toUpperCase();
  if (normalized === DEAD_STOCK_TYPE_FILTERS.semiFinished)
    return DEAD_STOCK_TYPE_FILTERS.semiFinished;
  return DEAD_STOCK_TYPE_FILTERS.finished;
};

const getDeadStockSkuCategories = (stockTypeFilter) =>
  stockTypeFilter === DEAD_STOCK_TYPE_FILTERS.semiFinished
    ? ["SFG"]
    : ["FG"];

const normalizeDeadStockSortBy = (value) => {
  const normalized = String(value || DEAD_STOCK_SORT_TYPES.closingQtyDesc)
    .trim()
    .toUpperCase();
  if (normalized === DEAD_STOCK_SORT_TYPES.turnoverAsc)
    return DEAD_STOCK_SORT_TYPES.turnoverAsc;
  if (normalized === DEAD_STOCK_SORT_TYPES.stockValueDesc)
    return DEAD_STOCK_SORT_TYPES.stockValueDesc;
  return DEAD_STOCK_SORT_TYPES.closingQtyDesc;
};

const getDefaultDeadStockDateRange = () => {
  const now = new Date();
  const fromDate = new Date(now);
  fromDate.setMonth(fromDate.getMonth() - 6);
  return {
    today: toLocalDateOnly(now),
    defaultFrom: toLocalDateOnly(fromDate),
  };
};

const daysBetweenYmd = (fromYmd, toYmd) => {
  const from = parseYmdStrict(fromYmd);
  const to = parseYmdStrict(toYmd);
  if (!from || !to) return 0;
  const [fy, fm, fd] = from.split("-").map(Number);
  const [ty, tm, td] = to.split("-").map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / (24 * 60 * 60 * 1000));
};

const parseFilters = ({
  req,
  input = {},
  includeRateTypeFilter = true,
  canAllBranches = false,
}) => {
  const today = toLocalDateOnly(new Date());
  const parsedAsOfDate = parseDateFilter(
    input.as_of_date || input.asOfDate,
    today,
  );
  const stockType = normalizeStockType(input.stock_type || input.stockType);
  const viewType = normalizeViewType(input.view_filter || input.viewType);
  const orderBy = normalizeOrderBy(input.order_by || input.orderBy);
  const rateType = includeRateTypeFilter
    ? normalizeRateType({
        value: input.rate_type || input.rateType,
        stockType,
      })
    : RATE_TYPES.cost;
  const stockStatus =
    stockType === STOCK_TYPES.finished
      ? normalizeStockStatus(input.stock_status || input.stockStatus)
      : null;

  return {
    ...normalizeReportArticleFilters(input),
    reportLoaded: toBoolean(input.load_report || input.loadReport, false),
    locale: String(req?.locale || "en").toLowerCase(),
    asOfDate: parsedAsOfDate.value,
    stockType,
    rateType,
    stockStatus,
    viewType,
    orderBy,
    unitId: toPositiveInt(input.unit_id || input.unitId),
    branchIds: normalizeBranchFilter({ req, input, canAllBranches }),
    canFilterAllBranches: canAllBranches,
    productGroupIds: toIdListWithAll(
      input.product_group_ids || input.productGroupIds,
    ),
    productSubgroupIds: toIdListWithAll(
      input.product_subgroup_ids || input.productSubgroupIds,
    ),
    invalidAsOfDate: Boolean(parsedAsOfDate.provided && !parsedAsOfDate.valid),
    invalidFilterInput: Boolean(
      parsedAsOfDate.provided && !parsedAsOfDate.valid,
    ),
  };
};

const parseDeadStockFilters = ({ req, input = {} }) => {
  const canAllBranches = userCanFilterAllBranches(req, "dead_stock_report");
  const { today, defaultFrom } = getDefaultDeadStockDateRange();
  const parsedFrom = parseDateFilter(
    input.from_date || input.fromDate,
    defaultFrom,
  );
  const parsedTo = parseDateFilter(input.to_date || input.toDate, today);

  let from = parsedFrom.value;
  let to = parsedTo.value;
  let invalidDateRange = false;
  if (from > to) {
    from = defaultFrom;
    to = today;
    invalidDateRange = true;
  }

  const stockTypeFilter = normalizeDeadStockTypeFilter(
    input.stock_type_filter || input.stockTypeFilter,
  );
  const stockStatus =
    stockTypeFilter === DEAD_STOCK_TYPE_FILTERS.finished
      ? normalizeStockStatus(input.stock_status || input.stockStatus)
      : null;
  const rateType = normalizeRateType({
    value: input.rate_type || input.rateType || RATE_TYPES.sale,
    stockType: STOCK_TYPES.finished,
  });
  const viewType = normalizeViewType(
    input.view_filter || input.viewType || VIEW_TYPES.summary,
  );
  const minClosingQty = Math.max(0, Number(input.min_closing_qty || 0) || 0);
  const deadStockOnly = toBoolean(
    input.dead_stock_only || input.deadStockOnly,
    false,
  );
  const sortBy = normalizeDeadStockSortBy(input.sort_by || input.sortBy);

  return {
    ...normalizeReportArticleFilters(input),
    reportLoaded: toBoolean(input.load_report || input.loadReport, false),
    from,
    to,
    stockTypeFilter,
    stockStatus,
    rateType,
    viewType,
    unitId: toPositiveInt(input.unit_id || input.unitId),
    minClosingQty,
    deadStockOnly,
    sortBy,
    branchIds: normalizeBranchFilter({ req, input, canAllBranches }),
    canFilterAllBranches: canAllBranches,
    productGroupIds: toIdListWithAll(
      input.product_group_ids || input.productGroupIds,
    ),
    productSubgroupIds: toIdListWithAll(
      input.product_subgroup_ids || input.productSubgroupIds,
    ),
    invalidFromDate: Boolean(parsedFrom.provided && !parsedFrom.valid),
    invalidToDate: Boolean(parsedTo.provided && !parsedTo.valid),
    invalidDateRange,
    invalidFilterInput: Boolean(
      (parsedFrom.provided && !parsedFrom.valid) ||
        (parsedTo.provided && !parsedTo.valid) ||
        invalidDateRange,
    ),
  };
};

const resolveDefaultSemifinishedUnit = ({ unitOptions = [] }) => {
  const normalizedOptions = Array.isArray(unitOptions) ? unitOptions : [];
  if (!normalizedOptions.length) return null;

  const byCode = normalizedOptions.find((unit) => {
    const code = String(unit?.code || "")
      .trim()
      .toUpperCase();
    return code === "DZN" || code === "DOZEN";
  });
  if (byCode) return byCode;

  const byName = normalizedOptions.find((unit) => {
    const name = String(unit?.name || "")
      .trim()
      .toUpperCase();
    return name === "DOZEN" || name === "DZN";
  });
  if (byName) return byName;

  return normalizedOptions[0] || null;
};

const resolveSemifinishedUnitSelection = ({ filters, unitOptions = [] }) => {
  if (
    String(filters?.stockType || "").toUpperCase() !== STOCK_TYPES.semiFinished
  ) {
    return { unitId: null, unitLabel: "" };
  }

  const requestedUnitId = toPositiveInt(filters?.unitId);
  if (!requestedUnitId) {
    const defaultUnit = resolveDefaultSemifinishedUnit({ unitOptions });
    if (!defaultUnit) {
      return { unitId: null, unitLabel: "" };
    }
    return {
      unitId: Number(defaultUnit.id),
      unitLabel: String(defaultUnit.code || defaultUnit.name || "").trim(),
    };
  }

  const selected = (unitOptions || []).find(
    (unit) => Number(unit?.id || 0) === Number(requestedUnitId),
  );
  if (!selected) {
    return { unitId: null, unitLabel: "" };
  }

  return {
    unitId: Number(selected.id),
    unitLabel: String(selected.code || selected.name || "").trim(),
  };
};

const loadBranchOptions = async (req, canAllBranches = false) => {
  const locale = String(req?.locale || "en").toLowerCase();
  if (req?.user?.isAdmin || canAllBranches) {
    return knex("erp.branches")
      .select("id", localizedNameSelect("branches", "name", locale))
      .where({ is_active: true })
      .orderByRaw(`${localizedNameSql("branches", locale)} asc`);
  }

  if (Array.isArray(req?.branchOptions) && req.branchOptions.length) {
    return req.branchOptions
      .map((row) => ({
        id: Number(row.id),
        name: String(row.name || ""),
      }))
      .filter((row) => row.id > 0)
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  }

  const allowed = getAllowedBranchIds(req);
  if (!allowed.length) return [];
  return knex("erp.branches")
    .select("id", localizedNameSelect("branches", "name", locale))
    .whereIn("id", allowed)
    .orderByRaw(`${localizedNameSql("branches", locale)} asc`);
};

const loadProductGroupOptions = async (stockType) => {
  const itemTypes = getItemTypesFromStockType(stockType);
  return knex("erp.product_groups as pg")
    .select("pg.id", "pg.name")
    .where({ "pg.is_active": true })
    .whereExists(function whereMatchingItems() {
      this.select(1)
        .from("erp.items as i")
        .whereRaw("i.group_id = pg.id")
        .andWhere("i.is_active", true)
        .whereIn("i.item_type", itemTypes);
    })
    .orderBy("pg.name", "asc");
};

const loadProductSubgroupOptions = async (stockType) => {
  const itemTypes = getItemTypesFromStockType(stockType);
  return knex("erp.product_subgroups as sg")
    .select("sg.id", "sg.name", "sg.group_id")
    .where({ "sg.is_active": true })
    .whereExists(function whereMatchingItems() {
      this.select(1)
        .from("erp.items as i")
        .whereRaw("i.subgroup_id = sg.id")
        .andWhere("i.is_active", true)
        .whereIn("i.item_type", itemTypes);
    })
    .orderBy("sg.name", "asc");
};

const buildUomGraph = (conversionRows) => {
  const graph = new Map();

  const addEdge = (fromId, toId, factor) => {
    if (!fromId || !toId || !(factor > 0)) return;
    if (!graph.has(fromId)) graph.set(fromId, []);
    graph.get(fromId).push({ toId, factor });
  };

  (conversionRows || []).forEach((row) => {
    const fromId = toPositiveInt(row?.from_uom_id);
    const toId = toPositiveInt(row?.to_uom_id);
    const factor = normalizeConversionFactor(Number(row?.factor || 0));
    if (!fromId || !toId || !(factor > 0)) return;
    addEdge(Number(fromId), Number(toId), factor);
    addEdge(
      Number(toId),
      Number(fromId),
      normalizeConversionFactor(1 / factor),
    );
  });

  return graph;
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
      if (visited.has(nextId)) continue;
      const nextFactor = Number(current.factor) * Number(edge.factor || 0);
      if (!(nextFactor > 0)) continue;
      if (nextId === Number(target)) return nextFactor;
      visited.add(nextId);
      queue.push({ id: nextId, factor: nextFactor });
    }
  }

  return null;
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

const loadUnitOptions = async (stockType) => {
  if (stockType === STOCK_TYPES.rawMaterial) return [];

  const skuCategories = getSkuCategoriesFromStockType(stockType);
  if (!skuCategories.length) return [];

  const [baseRows, uomRows, conversionRows] = await Promise.all([
    knex("erp.items as i")
      .distinct("i.base_uom_id")
      .where({ "i.is_active": true })
      .whereIn("i.item_type", skuCategories)
      .whereNotNull("i.base_uom_id"),
    knex("erp.uom")
      .select("id", "code", "name")
      .where({ is_active: true })
      .orderBy("name", "asc"),
    knex("erp.uom_conversions")
      .select("from_uom_id", "to_uom_id", "factor")
      .where({ is_active: true }),
  ]);

  const graph = buildUomGraph(conversionRows);
  const optionIds = new Set();

  (baseRows || []).forEach((row) => {
    const baseUomId = toPositiveInt(row?.base_uom_id);
    if (!baseUomId) return;
    optionIds.add(Number(baseUomId));
    collectReachableUomIds({ graph, sourceUomId: baseUomId }).forEach(
      (uomId) => {
        optionIds.add(Number(uomId));
      },
    );
  });

  return (uomRows || [])
    .filter((row) => optionIds.has(Number(row.id)))
    .map((row) => ({
      id: Number(row.id),
      code: String(row.code || "").trim(),
      name: String(row.name || "").trim(),
    }));
};

const loadUomContext = async () => {
  const [uomRows, conversionRows] = await Promise.all([
    knex("erp.uom")
      .select("id", "code", "name")
      .where({ is_active: true })
      .orderBy("name", "asc"),
    knex("erp.uom_conversions")
      .select("from_uom_id", "to_uom_id", "factor")
      .where({ is_active: true }),
  ]);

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

  return {
    uomById,
    graph: buildUomGraph(conversionRows),
  };
};

const getUnitLabel = ({ uomById, unitId, fallbackCode, fallbackName }) => {
  if (unitId && uomById.has(Number(unitId))) {
    const uom = uomById.get(Number(unitId));
    return String(uom?.code || uom?.name || "").trim() || "-";
  }
  return String(fallbackCode || fallbackName || "").trim() || "-";
};

const isPairUomOption = (unit) => {
  const code = String(unit?.code || "")
    .trim()
    .toUpperCase();
  const name = String(unit?.name || "")
    .trim()
    .toUpperCase();
  return code === "PAIR" || name === "PAIR" || name === "PAIRS";
};

const resolvePackedConversionUnits = ({ filters, unitOptions = [] }) => {
  if (
    String(filters?.stockType || "").toUpperCase() !== STOCK_TYPES.finished ||
    String(filters?.stockStatus || "").toUpperCase() !==
      STOCK_STATUS_TYPES.packed
  ) {
    return [];
  }
  return (unitOptions || []).filter((unit) => !isPairUomOption(unit));
};

const sumConvertedQuantities = (rows, conversionUnits) => {
  const totals = {};
  (conversionUnits || []).forEach((unit) => {
    const unitId = Number(unit?.id || 0);
    if (!unitId) return;
    totals[unitId] = 0;
  });

  (rows || []).forEach((row) => {
    const converted = row?.convertedQuantities || {};
    Object.keys(totals).forEach((unitId) => {
      totals[unitId] = toQuantity(
        Number(totals[unitId] || 0) + Number(converted[unitId] || 0),
        3,
      );
    });
  });

  return totals;
};

const loadFgSfgDetailRows = async ({
  filters,
  selectedUnitId,
  uomContext,
  conversionUnits = [],
  includeAmounts = true,
}) => {
  const skuCategories = getSkuCategoriesFromStockType(filters.stockType);
  if (!skuCategories.length) return [];

  const netQtyPairsSql =
    "SUM(CASE WHEN sl.direction = 1 THEN COALESCE(sl.qty_pairs, 0) ELSE -COALESCE(sl.qty_pairs, 0) END)";
  const packedFlagSql = FG_PACKED_FLAG_SQL;

  let query = knex("erp.stock_ledger as sl")
    .join("erp.skus as s", "s.id", "sl.sku_id")
    .join("erp.variants as v", "v.id", "s.variant_id")
    .join("erp.items as i", "i.id", "v.item_id")
    .leftJoin("erp.voucher_line as vl", "vl.id", "sl.voucher_line_id")
    .leftJoin("erp.sales_line as sln", "sln.voucher_line_id", "vl.id")
    .leftJoin("erp.production_line as pl", "pl.voucher_line_id", "vl.id")
    .leftJoin("erp.product_groups as pg", "pg.id", "i.group_id")
    .leftJoin("erp.product_subgroups as sg", "sg.id", "i.subgroup_id")
    .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
    .leftJoin("erp.branches as b", "b.id", "sl.branch_id")
    .select(
      "sl.branch_id",
      localizedNameSelect("b", "branch_name", filters.locale),
      "sl.category",
      "s.id as sku_id",
      "s.sku_code",
      "i.id as article_id",
      localizedNameSelect("i", "article_name", filters.locale),
      "i.group_id",
      localizedNameSelect("pg", "group_name", filters.locale),
      "i.subgroup_id",
      localizedNameSelect("sg", "subgroup_name", filters.locale),
      knex.raw(`${packedFlagSql} as is_packed`),
      "i.base_uom_id",
      "v.sale_rate",
      "u.code as base_uom_code",
      localizedNameSelect("u", "base_uom_name", filters.locale),
    )
    .select(knex.raw(`${netQtyPairsSql} as qty_pairs`))
    .select(knex.raw("SUM(COALESCE(sl.value, 0)) as total_amount"))
    .where({ "sl.stock_state": "ON_HAND" })
    .whereIn("sl.category", skuCategories)
    .where("sl.txn_date", "<=", filters.asOfDate)
    .groupBy(
      "sl.branch_id",
      "b.name",
      "b.name_ur",
      "sl.category",
      "s.id",
      "s.sku_code",
      "i.id",
      "i.name",
      "i.name_ur",
      "i.group_id",
      "pg.name",
      "pg.name_ur",
      "i.subgroup_id",
      "sg.name",
      "sg.name_ur",
      knex.raw(packedFlagSql),
      "i.base_uom_id",
      "v.sale_rate",
      "u.code",
      "u.name",
      "u.name_ur",
    );

  if (filters.branchIds.length)
    query = query.whereIn("sl.branch_id", filters.branchIds);
  if (filters.productGroupIds.length) {
    query = query.whereIn("i.group_id", filters.productGroupIds);
  }
  if (filters.productSubgroupIds.length) {
    query = query.whereIn("i.subgroup_id", filters.productSubgroupIds);
  }
  if (filters.stockType === STOCK_TYPES.finished) {
    const targetStatus = normalizeStockStatus(filters.stockStatus);
    query =
      targetStatus === STOCK_STATUS_TYPES.loose
        ? query.whereRaw(`${packedFlagSql} = false`)
        : query.whereRaw(`${packedFlagSql} = true`);
  }

  if (filters.orderBy === ORDER_BY_TYPES.article) {
    query = query.orderBy("i.name", "asc").orderBy("s.sku_code", "asc");
  } else {
    query = query.orderBy("s.sku_code", "asc").orderBy("i.name", "asc");
  }

  applyReportArticleFilters(query, filters);

  const rows = await query;

  return rows
    .map((row) => {
      const qtyPairs = Number(row?.qty_pairs || 0);
      if (!hasNonZeroQuantity(qtyPairs)) return null;

      const baseUomId = toPositiveInt(row?.base_uom_id);
      let conversionFactor = 1;
      if (selectedUnitId) {
        conversionFactor =
          getConversionFactor({
            graph: uomContext.graph,
            fromUomId: baseUomId,
            toUomId: selectedUnitId,
          }) || 0;
      }
      if (!(conversionFactor > 0)) return null;

      const quantity = toQuantity(qtyPairs * conversionFactor, 3);
      if (!hasNonZeroQuantity(quantity)) return null;

      const pairQuantity = toQuantity(qtyPairs, 3);
      const convertedQuantities = {};
      (conversionUnits || []).forEach((unit) => {
        const targetUomId = toPositiveInt(unit?.id);
        if (!targetUomId) return;
        const factor =
          getConversionFactor({
            graph: uomContext.graph,
            fromUomId: baseUomId,
            toUomId: targetUomId,
          }) || 0;
        if (!(factor > 0)) {
          convertedQuantities[targetUomId] = 0;
          return;
        }
        convertedQuantities[targetUomId] = toQuantity(qtyPairs * factor, 3);
      });

      const stockType = String(row?.category || "")
        .trim()
        .toUpperCase();
      const costAmount = toAmount(row?.total_amount, 2);
      const costRate = hasNonZeroQuantity(quantity)
        ? toAmount(costAmount / quantity, 4)
        : 0;
      const saleRate =
        stockType === STOCK_TYPES.finished ? toAmount(row?.sale_rate, 4) : 0;
      const isFgWithSaleBasis =
        stockType === STOCK_TYPES.finished &&
        filters.rateType === RATE_TYPES.sale;
      const rate = isFgWithSaleBasis ? saleRate : costRate;
      const amount = isFgWithSaleBasis
        ? toAmount(quantity * rate, 2)
        : costAmount;

      const detailRow = {
        branch_id: Number(row?.branch_id || 0) || null,
        branch_name: String(row?.branch_name || "").trim(),
        stock_type: stockType,
        is_packed: Boolean(row?.is_packed),
        stock_status: Boolean(row?.is_packed)
          ? STOCK_STATUS_TYPES.packed
          : STOCK_STATUS_TYPES.loose,
        sku_id: Number(row?.sku_id || 0) || null,
        sku_code: String(row?.sku_code || "").trim(),
        article_id: Number(row?.article_id || 0) || null,
        article_name: String(row?.article_name || "").trim(),
        group_id: Number(row?.group_id || 0) || null,
        subgroup_id: Number(row?.subgroup_id || 0) || null,
        unit_label: getUnitLabel({
          uomById: uomContext.uomById,
          unitId: selectedUnitId,
          fallbackCode: row?.base_uom_code,
          fallbackName: row?.base_uom_name,
        }),
        quantity,
        pairQuantity,
        convertedQuantities,
      };
      if (includeAmounts) {
        detailRow.rate = rate;
        detailRow.amount = amount;
      }
      return detailRow;
    })
    .filter(Boolean);
};

const loadRmDetailRows = async ({
  filters,
  includeAmounts = true,
  rmRateType = RATE_TYPES.rmWeightedAverage,
}) => {
  if (filters.stockType !== STOCK_TYPES.rawMaterial) {
    return [];
  }

  const netQtySql =
    "SUM(CASE WHEN sl.direction = 1 THEN COALESCE(sl.qty, 0) ELSE -COALESCE(sl.qty, 0) END)";

  let query = knex("erp.stock_ledger as sl")
    .join("erp.items as i", "i.id", "sl.item_id")
    .leftJoin("erp.product_groups as pg", "pg.id", "i.group_id")
    .leftJoin("erp.product_subgroups as sg", "sg.id", "i.subgroup_id")
    .leftJoin("erp.colors as c", "c.id", "sl.color_id")
    .leftJoin("erp.sizes as sz", "sz.id", "sl.size_id")
    .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
    .leftJoin("erp.branches as b", "b.id", "sl.branch_id")
    .select(
      "sl.branch_id",
      localizedNameSelect("b", "branch_name", filters.locale),
      "sl.item_id",
      localizedNameSelect("i", "item_name", filters.locale),
      "i.group_id",
      localizedNameSelect("pg", "group_name", filters.locale),
      "i.subgroup_id",
      localizedNameSelect("sg", "subgroup_name", filters.locale),
      "sl.color_id",
      localizedNameSelect("c", "color_name", filters.locale),
      "sl.size_id",
      localizedNameSelect("sz", "size_name", filters.locale),
      "i.base_uom_id",
      "u.code as base_uom_code",
      localizedNameSelect("u", "base_uom_name", filters.locale),
    )
    .select(knex.raw(`${netQtySql} as qty`))
    .select(knex.raw("SUM(COALESCE(sl.value, 0)) as total_amount"))
    .where({ "sl.stock_state": "ON_HAND", "sl.category": "RM" })
    .where("sl.txn_date", "<=", filters.asOfDate)
    .groupBy(
      "sl.branch_id",
      "b.name",
      "b.name_ur",
      "sl.item_id",
      "i.name",
      "i.name_ur",
      "i.group_id",
      "pg.name",
      "pg.name_ur",
      "i.subgroup_id",
      "sg.name",
      "sg.name_ur",
      "sl.color_id",
      "c.name",
      "c.name_ur",
      "sl.size_id",
      "sz.name",
      "sz.name_ur",
      "i.base_uom_id",
      "u.code",
      "u.name",
      "u.name_ur",
    );

  if (filters.branchIds.length)
    query = query.whereIn("sl.branch_id", filters.branchIds);
  if (filters.productGroupIds.length) {
    query = query.whereIn("i.group_id", filters.productGroupIds);
  }
  if (filters.productSubgroupIds.length) {
    query = query.whereIn("i.subgroup_id", filters.productSubgroupIds);
  }

  applyReportArticleFilters(query, filters, { skuColumn: null });

  const rows = await query
    .orderBy("i.name", "asc")
    .orderBy("c.name", "asc")
    .orderBy("sz.name", "asc");

  let rmRateByIdentity = new Map();
  let rmRatesByItem = new Map();
  if (includeAmounts) {
    const rmItemIds = [
      ...new Set(
        (rows || []).map((row) => toPositiveInt(row?.item_id)).filter(Boolean),
      ),
    ];
    if (rmItemIds.length) {
      const rateRows = await knex("erp.rm_purchase_rates as r")
        .select(
          "r.id",
          "r.rm_item_id",
          "r.color_id",
          "r.size_id",
          "r.avg_purchase_rate",
          "r.purchase_rate",
        )
        .whereIn("r.rm_item_id", rmItemIds)
        .andWhere("r.is_active", true)
        .orderBy("r.id", "desc");

      (rateRows || []).forEach((row) => {
        const itemId = toPositiveInt(row?.rm_item_id);
        if (!itemId) return;
        const colorId = toPositiveInt(row?.color_id) || 0;
        const sizeId = toPositiveInt(row?.size_id) || 0;
        const avgRate = Number(row?.avg_purchase_rate || 0);
        const purchaseRate = Number(row?.purchase_rate || 0);
        const resolvedAvgRate =
          Number.isFinite(avgRate) && avgRate > 0 ? avgRate : 0;
        const resolvedPurchaseRate =
          Number.isFinite(purchaseRate) && purchaseRate > 0 ? purchaseRate : 0;
        if (!(resolvedAvgRate > 0) && !(resolvedPurchaseRate > 0)) return;

        const ratePayload = {
          avgRate: Number(resolvedAvgRate.toFixed(4)),
          purchaseRate: Number(resolvedPurchaseRate.toFixed(4)),
        };

        const identityKey = `${Number(itemId)}:${Number(colorId)}:${Number(sizeId)}`;
        if (!rmRateByIdentity.has(identityKey)) {
          rmRateByIdentity.set(identityKey, ratePayload);
        }

        const itemKey = Number(itemId);
        if (!rmRatesByItem.has(itemKey)) rmRatesByItem.set(itemKey, []);
        rmRatesByItem.get(itemKey).push(ratePayload);
      });
    }
  }

  const resolveRateByTypePreference = ({ candidates = [], rateType }) => {
    for (const candidate of candidates) {
      const avgRate = Number(candidate?.avgRate || 0);
      const purchaseRate = Number(candidate?.purchaseRate || 0);

      if (rateType === RATE_TYPES.rmFixed) {
        if (purchaseRate > 0) return Number(purchaseRate.toFixed(4));
        if (avgRate > 0) return Number(avgRate.toFixed(4));
      } else {
        if (avgRate > 0) return Number(avgRate.toFixed(4));
        if (purchaseRate > 0) return Number(purchaseRate.toFixed(4));
      }
    }
    return 0;
  };

  const resolveRmSelectedRate = ({
    itemId,
    colorId = null,
    sizeId = null,
    rateType = RATE_TYPES.rmWeightedAverage,
  }) => {
    const normalizedItemId = toPositiveInt(itemId);
    if (!normalizedItemId) return 0;
    const normalizedColorId = toPositiveInt(colorId) || 0;
    const normalizedSizeId = toPositiveInt(sizeId) || 0;
    const keys = [
      `${normalizedItemId}:${normalizedColorId}:${normalizedSizeId}`,
      `${normalizedItemId}:${normalizedColorId}:0`,
      `${normalizedItemId}:0:${normalizedSizeId}`,
      `${normalizedItemId}:0:0`,
    ];
    const identityCandidates = [];
    for (const key of keys) {
      const value = rmRateByIdentity.get(key);
      if (!value || typeof value !== "object") continue;
      identityCandidates.push(value);
    }

    const directMatchRate = resolveRateByTypePreference({
      candidates: identityCandidates,
      rateType,
    });
    if (directMatchRate > 0) return directMatchRate;

    return resolveRateByTypePreference({
      candidates: rmRatesByItem.get(Number(normalizedItemId)) || [],
      rateType,
    });
  };

  return rows
    .map((row) => {
      const quantity = toQuantity(row?.qty, 3);
      if (!hasNonZeroQuantity(quantity)) return null;

      const detailRow = {
        branch_id: Number(row?.branch_id || 0) || null,
        branch_name: String(row?.branch_name || "").trim(),
        item_id: Number(row?.item_id || 0) || null,
        item_name: String(row?.item_name || "").trim(),
        color_id: toPositiveInt(row?.color_id),
        color_name: String(row?.color_name || "").trim(),
        size_id: toPositiveInt(row?.size_id),
        size_name: String(row?.size_name || "").trim(),
        unit_label: getUnitLabel({
          uomById: new Map(),
          unitId: null,
          fallbackCode: row?.base_uom_code,
          fallbackName: row?.base_uom_name,
        }),
        quantity,
      };
      if (includeAmounts) {
        let amount = toAmount(row?.total_amount, 2);
        let rate = hasNonZeroQuantity(quantity)
          ? toAmount(amount / quantity, 4)
          : 0;

        const selectedRate = resolveRmSelectedRate({
          itemId: row?.item_id,
          colorId: row?.color_id,
          sizeId: row?.size_id,
          rateType: rmRateType,
        });
        if (selectedRate > 0) {
          rate = Number(selectedRate.toFixed(4));
          amount = toAmount(quantity * rate, 2);
        }

        detailRow.rate = rate;
        detailRow.amount = amount;
      }

      return detailRow;
    })
    .filter(Boolean);
};

const buildFgSfgSummaryRows = (
  detailRows,
  { includeAmounts = true, orderBy = ORDER_BY_TYPES.sku } = {},
) => {
  const groupByArticle = orderBy === ORDER_BY_TYPES.article;
  const grouped = new Map();

  (detailRows || []).forEach((row) => {
    const articleId = Number(row.article_id || 0) || 0;
    const skuId = Number(row.sku_id || 0) || 0;
    const stockType = String(row.stock_type || "").trim();
    const key = groupByArticle
      ? `article:${articleId || String(row.article_name || "").trim()}:${stockType}`
      : `sku:${skuId || String(row.sku_code || "").trim()}:${stockType}`;
    const rowUnitLabel = String(row.unit_label || "").trim() || "-";
    const existing = grouped.get(key) || {
      sku_id: groupByArticle ? null : Number(row.sku_id || 0) || null,
      sku_code: groupByArticle ? "" : String(row.sku_code || "").trim(),
      article_id: Number(row.article_id || 0) || null,
      article_name: String(row.article_name || "").trim(),
      stock_type: stockType,
      unit_label: rowUnitLabel,
      quantity: 0,
      pairQuantity: 0,
      convertedQuantities: {},
      amount: includeAmounts ? 0 : undefined,
    };
    if (!groupByArticle) {
      existing.sku_id = Number(row.sku_id || 0) || existing.sku_id || null;
      existing.sku_code =
        String(row.sku_code || "").trim() || existing.sku_code || "";
    }
    if (existing.unit_label !== rowUnitLabel) {
      existing.unit_label = "-";
    }
    existing.quantity = toQuantity(
      existing.quantity + Number(row.quantity || 0),
      3,
    );
    existing.pairQuantity = toQuantity(
      Number(existing.pairQuantity || 0) +
        Number(row.pairQuantity || row.quantity || 0),
      3,
    );
    const rowConverted = row?.convertedQuantities || {};
    Object.keys(rowConverted).forEach((unitId) => {
      existing.convertedQuantities[unitId] = toQuantity(
        Number(existing.convertedQuantities[unitId] || 0) +
          Number(rowConverted[unitId] || 0),
        3,
      );
    });
    if (includeAmounts) {
      existing.amount = toAmount(
        Number(existing.amount || 0) + Number(row.amount || 0),
        2,
      );
    }
    grouped.set(key, existing);
  });

  return [...grouped.values()]
    .map((row) => {
      if (!includeAmounts) {
        return {
          sku_id: row.sku_id,
          sku_code: row.sku_code,
          article_id: row.article_id,
          article_name: row.article_name,
          stock_type: row.stock_type,
          unit_label: row.unit_label,
          quantity: row.quantity,
          pairQuantity: row.pairQuantity,
          convertedQuantities: row.convertedQuantities,
        };
      }
      return {
        ...row,
        rate: hasNonZeroQuantity(row.quantity)
          ? toAmount(row.amount / row.quantity, 4)
          : 0,
      };
    })
    .sort((a, b) => {
      if (orderBy === ORDER_BY_TYPES.article) {
        const articleCompare = String(a.article_name || "").localeCompare(
          String(b.article_name || ""),
        );
        if (articleCompare !== 0) return articleCompare;
      }
      const skuCompare = String(a.sku_code || "").localeCompare(
        String(b.sku_code || ""),
      );
      if (skuCompare !== 0) return skuCompare;
      return String(a.article_name || "").localeCompare(
        String(b.article_name || ""),
      );
    });
};

const buildRmSummaryRows = (detailRows) => {
  const grouped = new Map();

  (detailRows || []).forEach((row) => {
    const key = `${Number(row.item_id || 0)}:${String(row.unit_label || "")}`;
    const existing = grouped.get(key) || {
      item_id: Number(row.item_id || 0) || null,
      item_name: String(row.item_name || "").trim(),
      unit_label: String(row.unit_label || "").trim() || "-",
      quantity: 0,
    };
    existing.quantity = toQuantity(
      existing.quantity + Number(row.quantity || 0),
      3,
    );
    grouped.set(key, existing);
  });

  return [...grouped.values()].sort((a, b) =>
    String(a.item_name || "").localeCompare(String(b.item_name || "")),
  );
};

const buildDefaultReportData = ({ includeAmounts = true } = {}) => ({
  fgSfgDetailRows: [],
  rmDetailRows: [],
  fgSfgSummaryRows: [],
  rmSummaryRows: [],
  totals: {
    fgSfgQuantity: 0,
    fgSfgAmount: includeAmounts ? 0 : null,
    rmQuantity: 0,
    rmAmount: includeAmounts ? 0 : null,
  },
});

const getInventoryStockReportPageData = async ({
  req,
  input = {},
  includeAmounts = true,
  scopeKey = null,
}) => {
  const canAllBranches = userCanFilterAllBranches(req, scopeKey);
  const filters = parseFilters({
    req,
    input,
    includeRateTypeFilter: includeAmounts,
    canAllBranches,
  });
  // Surfaced to the view so it renders the multi-branch picker (and branch
  // column) for permitted non-admins, mirroring the admin experience.
  filters.canFilterAllBranches = canAllBranches;

  const [branches, productGroups, productSubgroups, unitOptions, articleFilterOptions] =
    await Promise.all([
      loadBranchOptions(req, canAllBranches),
      loadProductGroupOptions(filters.stockType),
      loadProductSubgroupOptions(filters.stockType),
      loadUnitOptions(filters.stockType),
      loadReportArticleOptions({ locale: filters.locale }),
    ]);
  const conversionUnits = resolvePackedConversionUnits({
    filters,
    unitOptions,
  });
  const selectedUnit = resolveSemifinishedUnitSelection({
    filters,
    unitOptions,
  });
  if (
    filters.stockType === STOCK_TYPES.semiFinished &&
    filters.unitId &&
    !selectedUnit.unitId
  ) {
    filters.invalidFilterInput = true;
  }
  const selectedUnitId = selectedUnit.unitId;
  filters.unitId = selectedUnit.unitId;
  filters.unitLabel = selectedUnit.unitLabel;

  const rateTypesByStockType = includeAmounts
    ? {
        [STOCK_TYPES.finished]: [
          { value: RATE_TYPES.sale, labelKey: "sale_rate_basis" },
          { value: RATE_TYPES.cost, labelKey: "cost_rate_basis" },
        ],
        [STOCK_TYPES.rawMaterial]: [
          { value: RATE_TYPES.rmFixed, labelKey: "purchase_rate" },
          {
            value: RATE_TYPES.rmWeightedAverage,
            labelKey: "avg_purchase_rate",
          },
        ],
        [STOCK_TYPES.semiFinished]: [],
      }
    : {
        [STOCK_TYPES.finished]: [],
        [STOCK_TYPES.rawMaterial]: [],
        [STOCK_TYPES.semiFinished]: [],
      };

  const options = {
    articleFilterOptions,
    branches,
    productGroups,
    productSubgroups,
    stockTypes: [
      { value: STOCK_TYPES.finished, labelKey: "finished" },
      { value: STOCK_TYPES.semiFinished, labelKey: "semi_finished" },
      { value: STOCK_TYPES.rawMaterial, labelKey: "raw_materials" },
    ],
    orderByOptions: [
      { value: ORDER_BY_TYPES.sku, labelKey: "sku" },
      { value: ORDER_BY_TYPES.article, labelKey: "article" },
    ],
    viewFilters: [
      { value: VIEW_TYPES.details, labelKey: "details" },
      { value: VIEW_TYPES.summary, labelKey: "summary" },
    ],
    stockStatuses: [
      { value: STOCK_STATUS_TYPES.packed, labelKey: "packed" },
      { value: STOCK_STATUS_TYPES.loose, labelKey: "loose" },
    ],
    unitOptions,
    conversionUnits,
    rateTypesByStockType,
    rateTypes: Array.isArray(rateTypesByStockType[filters.stockType])
      ? rateTypesByStockType[filters.stockType]
      : [],
  };

  if (!filters.reportLoaded) {
    return {
      filters,
      options,
      reportData: buildDefaultReportData({ includeAmounts }),
    };
  }

  const uomContext = await loadUomContext();

  const [fgSfgDetailRows, rmDetailRows] = await Promise.all([
    loadFgSfgDetailRows({
      filters,
      selectedUnitId,
      uomContext,
      conversionUnits,
      includeAmounts,
    }),
    loadRmDetailRows({
      filters,
      includeAmounts,
      rmRateType: filters.rateType,
    }),
  ]);

  const fgSfgSummaryRows = buildFgSfgSummaryRows(fgSfgDetailRows, {
    includeAmounts,
    orderBy: filters.orderBy,
  });
  const rmSummaryRows = buildRmSummaryRows(rmDetailRows, { includeAmounts });

  const totals = {
    fgSfgQuantity: toQuantity(
      fgSfgDetailRows.reduce((sum, row) => sum + Number(row.quantity || 0), 0),
      3,
    ),
    fgSfgPairQuantity: toQuantity(
      fgSfgDetailRows.reduce(
        (sum, row) => sum + Number(row.pairQuantity || row.quantity || 0),
        0,
      ),
      3,
    ),
    fgSfgConvertedQuantities: sumConvertedQuantities(
      fgSfgDetailRows,
      conversionUnits,
    ),
    rmQuantity: toQuantity(
      rmDetailRows.reduce((sum, row) => sum + Number(row.quantity || 0), 0),
      3,
    ),
    rmAmount: includeAmounts
      ? toAmount(
          rmDetailRows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
          2,
        )
      : null,
    fgSfgAmount: includeAmounts
      ? toAmount(
          fgSfgDetailRows.reduce(
            (sum, row) => sum + Number(row.amount || 0),
            0,
          ),
          2,
        )
      : null,
  };
  if (!includeAmounts) {
    delete totals.fgSfgAmount;
    delete totals.rmAmount;
  }

  return {
    filters,
    options,
    reportData: {
      fgSfgDetailRows,
      rmDetailRows,
      fgSfgSummaryRows,
      rmSummaryRows,
      totals,
    },
  };
};

const getDefaultLedgerDateRange = () => {
  const now = new Date();
  const fromDate = new Date(now);
  fromDate.setDate(fromDate.getDate() - 30);
  return {
    today: toLocalDateOnly(now),
    defaultFrom: toLocalDateOnly(fromDate),
  };
};

const getMovementVoucherCodeBuckets = () => {
  const toNormalizedList = (codes) =>
    [...new Set((codes || []).map((code) => String(code || "").trim()))]
      .filter(Boolean)
      .map((code) => code.toUpperCase());

  const production = toNormalizedList(MOVEMENT_VOUCHER_CODES.production);
  const purchase = toNormalizedList(MOVEMENT_VOUCHER_CODES.purchase);
  const sale = toNormalizedList(MOVEMENT_VOUCHER_CODES.sale);
  const transfer = toNormalizedList(MOVEMENT_VOUCHER_CODES.transfer);
  const allClassified = [
    ...new Set([...production, ...purchase, ...sale, ...transfer]),
  ];

  return {
    production,
    purchase,
    sale,
    transfer,
    allClassified,
  };
};

const parseStockMovementFilters = ({ req, input = {} }) => {
  const canAllBranches = userCanFilterAllBranches(req, "stock_item_activity");
  const { today, defaultFrom } = getDefaultLedgerDateRange();
  const parsedFrom = parseDateFilter(
    input.from_date || input.fromDate,
    defaultFrom,
  );
  const parsedTo = parseDateFilter(input.to_date || input.toDate, today);

  let from = parsedFrom.value;
  let to = parsedTo.value;
  let invalidDateRange = false;
  if (from > to) {
    from = defaultFrom;
    to = today;
    invalidDateRange = true;
  }

  const stockType = normalizeStockType(
    input.stock_type || input.stockType || STOCK_TYPES.finished,
  );
  const stockStatus =
    stockType === STOCK_TYPES.finished
      ? normalizeStockStatus(input.stock_status || input.stockStatus)
      : null;
  const viewType = normalizeViewType(
    input.view_filter ||
      input.viewType ||
      input.report_type ||
      input.reportType,
  );
  const orderBy = normalizeOrderBy(input.order_by || input.orderBy);
  const reportLoaded = toBoolean(input.load_report || input.loadReport, false);

  return {
    reportLoaded,
    locale: String(req?.locale || "en").toLowerCase(),
    from,
    to,
    stockType,
    stockStatus,
    unitId: toPositiveInt(input.unit_id || input.unitId),
    viewType,
    orderBy,
    branchIds: normalizeBranchFilter({ req, input, canAllBranches }),
    canFilterAllBranches: canAllBranches,
    productGroupIds: toIdListWithAll(
      input.product_group_ids || input.productGroupIds,
    ),
    productSubgroupIds: toIdListWithAll(
      input.product_subgroup_ids || input.productSubgroupIds,
    ),
    articleIds:
      stockType === STOCK_TYPES.rawMaterial
        ? []
        : toIdListWithAll(input.article_ids || input.articleIds),
    stockItemIds: toIdListWithAll(
      input.stock_item_ids ||
        input.stockItemIds ||
        input.sku_ids ||
        input.skuIds ||
        input.raw_material_ids ||
        input.rawMaterialIds ||
        input.item_ids ||
        input.itemIds,
    ),
    invalidFromDate: Boolean(parsedFrom.provided && !parsedFrom.valid),
    invalidToDate: Boolean(parsedTo.provided && !parsedTo.valid),
    invalidDateRange,
    invalidFilterInput: Boolean(
      (parsedFrom.provided && !parsedFrom.valid) ||
      (parsedTo.provided && !parsedTo.valid) ||
      invalidDateRange,
    ),
  };
};

const loadProductGroupOptionsByType = async () => {
  const [finished, semiFinished, rawMaterial] = await Promise.all([
    loadProductGroupOptions(STOCK_TYPES.finished),
    loadProductGroupOptions(STOCK_TYPES.semiFinished),
    loadProductGroupOptions(STOCK_TYPES.rawMaterial),
  ]);

  return {
    [STOCK_TYPES.finished]: finished,
    [STOCK_TYPES.semiFinished]: semiFinished,
    [STOCK_TYPES.rawMaterial]: rawMaterial,
  };
};

const loadProductSubgroupOptionsByType = async () => {
  const [finished, semiFinished, rawMaterial] = await Promise.all([
    loadProductSubgroupOptions(STOCK_TYPES.finished),
    loadProductSubgroupOptions(STOCK_TYPES.semiFinished),
    loadProductSubgroupOptions(STOCK_TYPES.rawMaterial),
  ]);

  return {
    [STOCK_TYPES.finished]: finished,
    [STOCK_TYPES.semiFinished]: semiFinished,
    [STOCK_TYPES.rawMaterial]: rawMaterial,
  };
};

const loadStockMovementArticleOptionsForType = async (stockType) => {
  if (
    stockType !== STOCK_TYPES.finished &&
    stockType !== STOCK_TYPES.semiFinished
  ) {
    return [];
  }

  const itemTypes = getItemTypesFromStockType(stockType);
  const rows = await knex("erp.items as i")
    .select("i.id", "i.name")
    .where({ "i.is_active": true })
    .whereIn("i.item_type", itemTypes)
    .orderBy("i.name", "asc");

  return (rows || []).map((row) => ({
    id: Number(row.id),
    name: String(row.name || "").trim(),
  }));
};

const loadStockMovementArticleOptionsByType = async () => {
  const [finished, semiFinished] = await Promise.all([
    loadStockMovementArticleOptionsForType(STOCK_TYPES.finished),
    loadStockMovementArticleOptionsForType(STOCK_TYPES.semiFinished),
  ]);

  return {
    [STOCK_TYPES.finished]: finished,
    [STOCK_TYPES.semiFinished]: semiFinished,
    [STOCK_TYPES.rawMaterial]: [],
  };
};

const loadStockMovementItemsForType = async (stockType, locale = "en") => {
  if (stockType === STOCK_TYPES.rawMaterial) {
    const rows = await knex("erp.items as i")
      .select("i.id", localizedNameSelect("i", "name", locale))
      .where({ "i.is_active": true, "i.item_type": "RM" })
      .orderBy("i.name", "asc");

    return (rows || []).map((row) => ({
      id: Number(row.id),
      label: String(row.name || "").trim(),
      item_id: Number(row.id),
    }));
  }

  const skuCategories = getSkuCategoriesFromStockType(stockType);
  if (!skuCategories.length) return [];

  const rows = await knex("erp.skus as s")
    .join("erp.variants as v", "v.id", "s.variant_id")
    .join("erp.items as i", "i.id", "v.item_id")
    .select(
      "s.id",
      "s.sku_code",
      "i.id as item_id",
      localizedNameSelect("i", "item_name", locale),
    )
    .where({ "s.is_active": true, "i.is_active": true })
    .whereIn("i.item_type", skuCategories)
    .orderBy("i.name", "asc")
    .orderBy("s.sku_code", "asc");

  return (rows || []).map((row) => {
    const skuCode = String(row.sku_code || "").trim();
    const itemName = String(row.item_name || "").trim();
    return {
      id: Number(row.id),
      label:
        skuCode && itemName
          ? `${skuCode} - ${itemName}`
          : skuCode || itemName || "-",
      item_id: Number(row.item_id || 0) || null,
    };
  });
};

const loadStockMovementItemsByType = async (locale = "en") => {
  const [finished, semiFinished, rawMaterial] = await Promise.all([
    loadStockMovementItemsForType(STOCK_TYPES.finished, locale),
    loadStockMovementItemsForType(STOCK_TYPES.semiFinished, locale),
    loadStockMovementItemsForType(STOCK_TYPES.rawMaterial, locale),
  ]);

  return {
    [STOCK_TYPES.finished]: finished,
    [STOCK_TYPES.semiFinished]: semiFinished,
    [STOCK_TYPES.rawMaterial]: rawMaterial,
  };
};

const buildDefaultStockMovementReportData = ({
  includeBranchColumn = false,
  showSkuGroupedDetail = false,
  conversionUnits = [],
} = {}) => ({
  rows: [],
  summaryRows: [],
  includeBranchColumn: Boolean(includeBranchColumn),
  showSkuGroupedDetail: Boolean(showSkuGroupedDetail),
  totals: {
    openingQty: 0,
    productionQty: 0,
    purchaseQty: 0,
    saleQty: 0,
    transferQty: 0,
    transferInQty: 0,
    transferOutQty: 0,
    adjustmentQty: 0,
    closingQty: 0,
    openingQtyConverted: (conversionUnits || []).reduce((acc, unit) => {
      const unitId = toPositiveInt(unit?.id);
      if (unitId) acc[unitId] = 0;
      return acc;
    }, {}),
    productionQtyConverted: (conversionUnits || []).reduce((acc, unit) => {
      const unitId = toPositiveInt(unit?.id);
      if (unitId) acc[unitId] = 0;
      return acc;
    }, {}),
    purchaseQtyConverted: (conversionUnits || []).reduce((acc, unit) => {
      const unitId = toPositiveInt(unit?.id);
      if (unitId) acc[unitId] = 0;
      return acc;
    }, {}),
    saleQtyConverted: (conversionUnits || []).reduce((acc, unit) => {
      const unitId = toPositiveInt(unit?.id);
      if (unitId) acc[unitId] = 0;
      return acc;
    }, {}),
    transferQtyConverted: (conversionUnits || []).reduce((acc, unit) => {
      const unitId = toPositiveInt(unit?.id);
      if (unitId) acc[unitId] = 0;
      return acc;
    }, {}),
    transferInQtyConverted: (conversionUnits || []).reduce((acc, unit) => {
      const unitId = toPositiveInt(unit?.id);
      if (unitId) acc[unitId] = 0;
      return acc;
    }, {}),
    transferOutQtyConverted: (conversionUnits || []).reduce((acc, unit) => {
      const unitId = toPositiveInt(unit?.id);
      if (unitId) acc[unitId] = 0;
      return acc;
    }, {}),
    adjustmentQtyConverted: (conversionUnits || []).reduce((acc, unit) => {
      const unitId = toPositiveInt(unit?.id);
      if (unitId) acc[unitId] = 0;
      return acc;
    }, {}),
    closingQtyConverted: (conversionUnits || []).reduce((acc, unit) => {
      const unitId = toPositiveInt(unit?.id);
      if (unitId) acc[unitId] = 0;
      return acc;
    }, {}),
  },
});

const sumMovementConvertedQuantities = (rows, conversionUnits, metricKey) => {
  const totals = {};
  (conversionUnits || []).forEach((unit) => {
    const unitId = Number(unit?.id || 0);
    if (!unitId) return;
    totals[unitId] = 0;
  });

  (rows || []).forEach((row) => {
    const converted = row?.convertedQuantities?.[metricKey] || {};
    Object.keys(totals).forEach((unitId) => {
      totals[unitId] = toQuantity(
        Number(totals[unitId] || 0) + Number(converted[unitId] || 0),
        3,
      );
    });
  });

  return totals;
};

const buildStockMovementSummaryRows = ({
  rows = [],
  stockType,
  orderBy = ORDER_BY_TYPES.sku,
}) => {
  const grouped = new Map();

  (rows || []).forEach((row) => {
    const stockItemId = Number(row?.stockItemId || 0) || 0;
    const stockItemLabel = String(row?.stockItemLabel || "").trim();
    const key =
      stockItemId > 0 ? `item:${stockItemId}` : `label:${stockItemLabel}`;

    const existing = grouped.get(key) || {
      stockItemId: stockItemId || null,
      stockItemLabel,
      skuCode: String(row?.skuCode || "").trim(),
      articleId: Number(row?.articleId || 0) || null,
      articleName: String(row?.articleName || "").trim(),
      groupId: Number(row?.groupId || 0) || null,
      groupName: String(row?.groupName || "").trim(),
      subgroupId: Number(row?.subgroupId || 0) || null,
      subgroupName: String(row?.subgroupName || "").trim(),
      openingQty: 0,
      productionQty: 0,
      purchaseQty: 0,
      saleQty: 0,
      transferQty: 0,
      transferInQty: 0,
      transferOutQty: 0,
      adjustmentQty: 0,
      closingQty: 0,
      convertedQuantities: {
        openingQty: {},
        productionQty: {},
        purchaseQty: {},
        saleQty: {},
        transferQty: {},
        transferInQty: {},
        transferOutQty: {},
        adjustmentQty: {},
        closingQty: {},
      },
    };

    existing.openingQty = toQuantity(
      Number(existing.openingQty || 0) + Number(row?.openingQty || 0),
      3,
    );
    existing.productionQty = toQuantity(
      Number(existing.productionQty || 0) + Number(row?.productionQty || 0),
      3,
    );
    existing.purchaseQty = toQuantity(
      Number(existing.purchaseQty || 0) + Number(row?.purchaseQty || 0),
      3,
    );
    existing.saleQty = toQuantity(
      Number(existing.saleQty || 0) + Number(row?.saleQty || 0),
      3,
    );
    existing.transferQty = toQuantity(
      Number(existing.transferQty || 0) + Number(row?.transferQty || 0),
      3,
    );
    existing.transferInQty = toQuantity(
      Number(existing.transferInQty || 0) + Number(row?.transferInQty || 0),
      3,
    );
    existing.transferOutQty = toQuantity(
      Number(existing.transferOutQty || 0) + Number(row?.transferOutQty || 0),
      3,
    );
    existing.adjustmentQty = toQuantity(
      Number(existing.adjustmentQty || 0) + Number(row?.adjustmentQty || 0),
      3,
    );
    existing.closingQty = toQuantity(
      Number(existing.closingQty || 0) + Number(row?.closingQty || 0),
      3,
    );

    [
      "openingQty",
      "productionQty",
      "purchaseQty",
      "saleQty",
      "transferQty",
      "transferInQty",
      "transferOutQty",
      "adjustmentQty",
      "closingQty",
    ].forEach((metricKey) => {
      const metricConverted = row?.convertedQuantities?.[metricKey] || {};
      Object.keys(metricConverted).forEach((unitId) => {
        existing.convertedQuantities[metricKey][unitId] = toQuantity(
          Number(existing.convertedQuantities[metricKey][unitId] || 0) +
            Number(metricConverted[unitId] || 0),
          3,
        );
      });
    });

    grouped.set(key, existing);
  });

  return [...grouped.values()].sort((a, b) => {
    if (stockType === STOCK_TYPES.rawMaterial) {
      return String(a.stockItemLabel || "").localeCompare(
        String(b.stockItemLabel || ""),
      );
    }

    if (orderBy === ORDER_BY_TYPES.article) {
      const byArticle = String(a.articleName || "").localeCompare(
        String(b.articleName || ""),
      );
      if (byArticle !== 0) return byArticle;
      return String(a.skuCode || a.stockItemLabel || "").localeCompare(
        String(b.skuCode || b.stockItemLabel || ""),
      );
    }

    const bySku = String(a.skuCode || a.stockItemLabel || "").localeCompare(
      String(b.skuCode || b.stockItemLabel || ""),
    );
    if (bySku !== 0) return bySku;
    return String(a.articleName || "").localeCompare(
      String(b.articleName || ""),
    );
  });
};

const loadStockMovementRows = async ({
  filters,
  selectedUnitId = null,
  conversionUnits = [],
  uomContext = null,
}) => {
  const qtyColumnSql =
    filters.stockType === STOCK_TYPES.rawMaterial
      ? "COALESCE(sl.qty, 0)"
      : "COALESCE(sl.qty_pairs, 0)";
  const signedQtySql = `CASE WHEN sl.direction = 1 THEN ${qtyColumnSql} ELSE -${qtyColumnSql} END`;
  const packedFlagSql = FG_PACKED_FLAG_SQL;
  const includeColorSizeColumns = filters.orderBy === ORDER_BY_TYPES.sku;

  const movementBuckets = getMovementVoucherCodeBuckets();
  const buildVoucherTypeClause = (codes, negate = false) => {
    const normalizedCodes = [...new Set((codes || []).filter(Boolean))];
    if (!normalizedCodes.length) {
      return {
        sql: negate ? "1 = 1" : "1 = 0",
        bindings: [],
      };
    }
    const placeholders = normalizedCodes.map(() => "?").join(", ");
    return {
      sql: `COALESCE(vh.voucher_type_code, '') ${negate ? "NOT IN" : "IN"} (${placeholders})`,
      bindings: normalizedCodes,
    };
  };

  const productionClause = buildVoucherTypeClause(movementBuckets.production);
  const purchaseClause = buildVoucherTypeClause(movementBuckets.purchase);
  const saleClause = buildVoucherTypeClause(movementBuckets.sale);
  const transferClause = buildVoucherTypeClause(movementBuckets.transfer);
  const adjustmentClause = buildVoucherTypeClause(
    movementBuckets.allClassified,
    true,
  );

  let query = knex("erp.stock_ledger as sl")
    .leftJoin("erp.voucher_header as vh", "vh.id", "sl.voucher_header_id")
    .leftJoin("erp.branches as b", "b.id", "sl.branch_id")
    .where({ "sl.stock_state": "ON_HAND", "sl.category": filters.stockType })
    .where("sl.txn_date", "<=", filters.to);

  if (filters.stockType === STOCK_TYPES.finished) {
    query = query
      .leftJoin("erp.voucher_line as vl", "vl.id", "sl.voucher_line_id")
      .leftJoin("erp.sales_line as sln", "sln.voucher_line_id", "vl.id")
      .leftJoin("erp.production_line as pl", "pl.voucher_line_id", "vl.id");
  }

  if (filters.stockType === STOCK_TYPES.rawMaterial) {
    query = query
      .join("erp.items as i", "i.id", "sl.item_id")
      .leftJoin("erp.product_groups as pg", "pg.id", "i.group_id")
      .leftJoin("erp.product_subgroups as sg", "sg.id", "i.subgroup_id")
      .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
      .select(
        "sl.branch_id",
        localizedNameSelect("b", "branch_name", filters.locale),
        knex.raw("i.id as stock_item_id"),
        localizedNameSelect("i", "stock_item_label", filters.locale),
        knex.raw("NULL::text as sku_code"),
        knex.raw("NULL::bigint as article_id"),
        knex.raw("NULL::text as article_name"),
        "i.group_id",
        localizedNameSelect("pg", "group_name", filters.locale),
        "i.subgroup_id",
        localizedNameSelect("sg", "subgroup_name", filters.locale),
        "i.base_uom_id",
        "u.code as base_uom_code",
        localizedNameSelect("u", "base_uom_name", filters.locale),
      )
      .groupBy(
        "sl.branch_id",
        "b.name",
        "b.name_ur",
        "i.id",
        "i.name",
        "i.name_ur",
        "i.group_id",
        "pg.name",
        "pg.name_ur",
        "i.subgroup_id",
        "sg.name",
        "sg.name_ur",
        "i.base_uom_id",
        "u.code",
        "u.name",
        "u.name_ur",
      )
      .orderBy("i.name", "asc")
      .orderBy("b.name", "asc");

    if (includeColorSizeColumns) {
      query = query
        .leftJoin("erp.colors as c", "c.id", "sl.color_id")
        .leftJoin("erp.sizes as sz", "sz.id", "sl.size_id")
        .select(
          "sl.color_id",
          localizedNameSelect("c", "color_name", filters.locale),
          "sl.size_id",
          localizedNameSelect("sz", "size_name", filters.locale),
        )
        .groupBy(
          "sl.color_id",
          "c.name",
          "c.name_ur",
          "sl.size_id",
          "sz.name",
          "sz.name_ur",
        )
        .orderBy("c.name", "asc")
        .orderBy("sz.name", "asc");
    } else {
      query = query.select(
        knex.raw("NULL::bigint as color_id"),
        knex.raw("NULL::text as color_name"),
        knex.raw("NULL::bigint as size_id"),
        knex.raw("NULL::text as size_name"),
      );
    }

    if (filters.stockItemIds.length) {
      query = query.whereIn("sl.item_id", filters.stockItemIds);
    }
  } else {
    query = query
      .join("erp.skus as s", "s.id", "sl.sku_id")
      .join("erp.variants as v", "v.id", "s.variant_id")
      .join("erp.items as i", "i.id", "v.item_id")
      .leftJoin("erp.product_groups as pg", "pg.id", "i.group_id")
      .leftJoin("erp.product_subgroups as sg", "sg.id", "i.subgroup_id")
      .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
      .whereIn("i.item_type", getItemTypesFromStockType(filters.stockType))
      .select(
        "sl.branch_id",
        localizedNameSelect("b", "branch_name", filters.locale),
        knex.raw("s.id as stock_item_id"),
        knex.raw("s.sku_code as stock_item_label"),
        "s.sku_code",
        "i.id as article_id",
        localizedNameSelect("i", "article_name", filters.locale),
        "i.group_id",
        localizedNameSelect("pg", "group_name", filters.locale),
        "i.subgroup_id",
        localizedNameSelect("sg", "subgroup_name", filters.locale),
        "i.base_uom_id",
        "u.code as base_uom_code",
        localizedNameSelect("u", "base_uom_name", filters.locale),
      )
      .groupBy(
        "sl.branch_id",
        "b.name",
        "b.name_ur",
        "s.id",
        "s.sku_code",
        "i.id",
        "i.name",
        "i.name_ur",
        "i.group_id",
        "pg.name",
        "pg.name_ur",
        "i.subgroup_id",
        "sg.name",
        "sg.name_ur",
        "i.base_uom_id",
        "u.code",
        "u.name",
        "u.name_ur",
      )
      .orderBy(
        filters.orderBy === ORDER_BY_TYPES.article ? "i.name" : "s.sku_code",
        "asc",
      )
      .orderBy(
        filters.orderBy === ORDER_BY_TYPES.article ? "s.sku_code" : "i.name",
        "asc",
      )
      .orderBy("b.name", "asc");

    if (includeColorSizeColumns) {
      query = query
        .leftJoin("erp.colors as c", "c.id", "v.color_id")
        .leftJoin("erp.sizes as sz", "sz.id", "v.size_id")
        .select(
          "v.color_id",
          localizedNameSelect("c", "color_name", filters.locale),
          "v.size_id",
          localizedNameSelect("sz", "size_name", filters.locale),
        )
        .groupBy(
          "v.color_id",
          "c.name",
          "c.name_ur",
          "v.size_id",
          "sz.name",
          "sz.name_ur",
        )
        .orderBy("c.name", "asc")
        .orderBy("sz.name", "asc");
    } else {
      query = query.select(
        knex.raw("NULL::bigint as color_id"),
        knex.raw("NULL::text as color_name"),
        knex.raw("NULL::bigint as size_id"),
        knex.raw("NULL::text as size_name"),
      );
    }

    if (filters.articleIds.length) {
      query = query.whereIn("i.id", filters.articleIds);
    }
    if (filters.stockItemIds.length) {
      query = query.whereIn("s.id", filters.stockItemIds);
    }
  }

  if (filters.branchIds.length) {
    query = query.whereIn("sl.branch_id", filters.branchIds);
  }
  if (filters.productGroupIds.length) {
    query = query.whereIn("i.group_id", filters.productGroupIds);
  }
  if (filters.productSubgroupIds.length) {
    query = query.whereIn("i.subgroup_id", filters.productSubgroupIds);
  }
  if (filters.stockType === STOCK_TYPES.finished) {
    query =
      filters.stockStatus === STOCK_STATUS_TYPES.loose
        ? query.whereRaw(`${packedFlagSql} = false`)
        : query.whereRaw(`${packedFlagSql} = true`);
  }

  query = query
    .select(
      knex.raw(
        `COALESCE(SUM(CASE WHEN sl.txn_date < ? THEN ${signedQtySql} ELSE 0 END), 0) as opening_qty`,
        [filters.from],
      ),
    )
    .select(
      knex.raw(
        `COALESCE(SUM(CASE WHEN sl.txn_date >= ? AND sl.txn_date <= ? AND ${productionClause.sql} THEN ${signedQtySql} ELSE 0 END), 0) as production_qty`,
        [filters.from, filters.to, ...productionClause.bindings],
      ),
    )
    .select(
      knex.raw(
        `COALESCE(SUM(CASE WHEN sl.txn_date >= ? AND sl.txn_date <= ? AND ${purchaseClause.sql} THEN ${signedQtySql} ELSE 0 END), 0) as purchase_qty`,
        [filters.from, filters.to, ...purchaseClause.bindings],
      ),
    )
    .select(
      knex.raw(
        `COALESCE(SUM(CASE WHEN sl.txn_date >= ? AND sl.txn_date <= ? AND ${saleClause.sql} THEN ${signedQtySql} ELSE 0 END), 0) as sale_qty`,
        [filters.from, filters.to, ...saleClause.bindings],
      ),
    )
    .select(
      knex.raw(
        `COALESCE(SUM(CASE WHEN sl.txn_date >= ? AND sl.txn_date <= ? AND ${transferClause.sql} THEN ${signedQtySql} ELSE 0 END), 0) as transfer_qty`,
        [filters.from, filters.to, ...transferClause.bindings],
      ),
    )
    .select(
      knex.raw(
        `COALESCE(SUM(CASE WHEN sl.txn_date >= ? AND sl.txn_date <= ? AND ${transferClause.sql} AND sl.direction = 1 THEN ${signedQtySql} ELSE 0 END), 0) as transfer_in_qty`,
        [filters.from, filters.to, ...transferClause.bindings],
      ),
    )
    .select(
      knex.raw(
        `COALESCE(SUM(CASE WHEN sl.txn_date >= ? AND sl.txn_date <= ? AND ${transferClause.sql} AND sl.direction = -1 THEN ${signedQtySql} ELSE 0 END), 0) as transfer_out_qty`,
        [filters.from, filters.to, ...transferClause.bindings],
      ),
    )
    .select(
      knex.raw(
        `COALESCE(SUM(CASE WHEN sl.txn_date >= ? AND sl.txn_date <= ? AND ${adjustmentClause.sql} THEN ${signedQtySql} ELSE 0 END), 0) as adjustment_qty`,
        [filters.from, filters.to, ...adjustmentClause.bindings],
      ),
    )
    .select(knex.raw(`COALESCE(SUM(${signedQtySql}), 0) as closing_qty`));

  const rows = await query;
  return (rows || [])
    .map((row) => {
      const baseUomId = toPositiveInt(row?.base_uom_id);
      const selectedUnitFactor = selectedUnitId
        ? getConversionFactor({
            graph: uomContext?.graph,
            fromUomId: baseUomId,
            toUomId: selectedUnitId,
          }) || 0
        : 1;
      if (!(selectedUnitFactor > 0)) return null;

      const openingQty = toQuantity(
        Number(row?.opening_qty || 0) * Number(selectedUnitFactor),
        3,
      );
      const productionQty = toQuantity(
        Number(row?.production_qty || 0) * Number(selectedUnitFactor),
        3,
      );
      const purchaseQty = toQuantity(
        Number(row?.purchase_qty || 0) * Number(selectedUnitFactor),
        3,
      );
      const saleQty = toQuantity(
        Number(row?.sale_qty || 0) * Number(selectedUnitFactor),
        3,
      );
      const transferQty = toQuantity(
        Number(row?.transfer_qty || 0) * Number(selectedUnitFactor),
        3,
      );
      const transferInQty = toQuantity(
        Number(row?.transfer_in_qty || 0) * Number(selectedUnitFactor),
        3,
      );
      const transferOutQty = toQuantity(
        Number(row?.transfer_out_qty || 0) * Number(selectedUnitFactor),
        3,
      );
      const adjustmentQty = toQuantity(
        Number(row?.adjustment_qty || 0) * Number(selectedUnitFactor),
        3,
      );
      const closingQty = toQuantity(
        Number(row?.closing_qty || 0) * Number(selectedUnitFactor),
        3,
      );

      const includeRow = [
        openingQty,
        productionQty,
        purchaseQty,
        saleQty,
        transferQty,
        transferInQty,
        transferOutQty,
        adjustmentQty,
        closingQty,
      ].some((value) => hasNonZeroQuantity(value));
      if (!includeRow) return null;

      const convertedQuantities = {
        openingQty: {},
        productionQty: {},
        purchaseQty: {},
        saleQty: {},
        transferQty: {},
        transferInQty: {},
        transferOutQty: {},
        adjustmentQty: {},
        closingQty: {},
      };

      (conversionUnits || []).forEach((unit) => {
        const targetUomId = toPositiveInt(unit?.id);
        if (!targetUomId || !uomContext?.graph) return;
        const factor =
          getConversionFactor({
            graph: uomContext.graph,
            fromUomId: toPositiveInt(row?.base_uom_id),
            toUomId: targetUomId,
          }) || 0;

        if (!(factor > 0)) {
          convertedQuantities.openingQty[targetUomId] = 0;
          convertedQuantities.productionQty[targetUomId] = 0;
          convertedQuantities.purchaseQty[targetUomId] = 0;
          convertedQuantities.saleQty[targetUomId] = 0;
          convertedQuantities.transferQty[targetUomId] = 0;
          convertedQuantities.transferInQty[targetUomId] = 0;
          convertedQuantities.transferOutQty[targetUomId] = 0;
          convertedQuantities.adjustmentQty[targetUomId] = 0;
          convertedQuantities.closingQty[targetUomId] = 0;
          return;
        }

        convertedQuantities.openingQty[targetUomId] = toQuantity(
          openingQty * factor,
          3,
        );
        convertedQuantities.productionQty[targetUomId] = toQuantity(
          productionQty * factor,
          3,
        );
        convertedQuantities.purchaseQty[targetUomId] = toQuantity(
          purchaseQty * factor,
          3,
        );
        convertedQuantities.saleQty[targetUomId] = toQuantity(
          saleQty * factor,
          3,
        );
        convertedQuantities.transferQty[targetUomId] = toQuantity(
          transferQty * factor,
          3,
        );
        convertedQuantities.transferInQty[targetUomId] = toQuantity(
          transferInQty * factor,
          3,
        );
        convertedQuantities.transferOutQty[targetUomId] = toQuantity(
          transferOutQty * factor,
          3,
        );
        convertedQuantities.adjustmentQty[targetUomId] = toQuantity(
          adjustmentQty * factor,
          3,
        );
        convertedQuantities.closingQty[targetUomId] = toQuantity(
          closingQty * factor,
          3,
        );
      });

      return {
        branchId: Number(row?.branch_id || 0) || null,
        branchName: String(row?.branch_name || "").trim(),
        stockItemId: Number(row?.stock_item_id || 0) || null,
        stockItemLabel: String(row?.stock_item_label || "").trim(),
        skuCode: String(row?.sku_code || "").trim(),
        articleId: Number(row?.article_id || 0) || null,
        articleName: String(row?.article_name || "").trim(),
        groupId: Number(row?.group_id || 0) || null,
        groupName: String(row?.group_name || "").trim(),
        subgroupId: Number(row?.subgroup_id || 0) || null,
        subgroupName: String(row?.subgroup_name || "").trim(),
        colorId: toPositiveInt(row?.color_id),
        colorName: String(row?.color_name || "").trim(),
        sizeId: toPositiveInt(row?.size_id),
        sizeName: String(row?.size_name || "").trim(),
        unitLabel:
          String(row?.base_uom_code || row?.base_uom_name || "").trim() || "-",
        baseUomId,
        openingQty,
        productionQty,
        purchaseQty,
        saleQty,
        transferQty,
        transferInQty,
        transferOutQty,
        adjustmentQty,
        closingQty,
        convertedQuantities,
      };
    })
    .filter(Boolean);
};

const loadDeadStockClosingRows = async ({
  filters,
  selectedUnitId,
  uomContext,
}) => {
  const categories = getDeadStockSkuCategories(filters.stockTypeFilter);
  if (!categories.length) return [];

  const isFinished =
    filters.stockTypeFilter === DEAD_STOCK_TYPE_FILTERS.finished;
  const netQtyPairsSql =
    "SUM(CASE WHEN sl.direction = 1 THEN COALESCE(sl.qty_pairs, 0) ELSE -COALESCE(sl.qty_pairs, 0) END)";
  const packedFlagSql = FG_PACKED_FLAG_SQL;

  let query = knex("erp.stock_ledger as sl")
    .join("erp.skus as s", "s.id", "sl.sku_id")
    .join("erp.variants as v", "v.id", "s.variant_id")
    .join("erp.items as i", "i.id", "v.item_id")
    .leftJoin("erp.product_groups as pg", "pg.id", "i.group_id")
    .leftJoin("erp.product_subgroups as sg", "sg.id", "i.subgroup_id")
    .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
    .leftJoin("erp.branches as b", "b.id", "sl.branch_id");

  if (isFinished) {
    query = query
      .leftJoin("erp.voucher_line as vl", "vl.id", "sl.voucher_line_id")
      .leftJoin("erp.sales_line as sln", "sln.voucher_line_id", "vl.id")
      .leftJoin("erp.production_line as pl", "pl.voucher_line_id", "vl.id");
  }

  query = query
    .select(
      "sl.branch_id",
      localizedNameSelect("b", "branch_name", filters.locale),
      "sl.category",
      "s.id as sku_id",
      "s.sku_code",
      "i.id as article_id",
      localizedNameSelect("i", "article_name", filters.locale),
      "i.group_id",
      localizedNameSelect("pg", "group_name", filters.locale),
      "i.subgroup_id",
      localizedNameSelect("sg", "subgroup_name", filters.locale),
      "i.base_uom_id",
      "v.sale_rate",
      "u.code as base_uom_code",
      localizedNameSelect("u", "base_uom_name", filters.locale),
    )
    .select(knex.raw(`${netQtyPairsSql} as qty_pairs`))
    .select(knex.raw("SUM(COALESCE(sl.value, 0)) as total_amount"))
    .where({ "sl.stock_state": "ON_HAND" })
    .whereIn("sl.category", categories)
    .where("sl.txn_date", "<=", filters.to)
    .groupBy(
      "sl.branch_id",
      "b.name",
      "b.name_ur",
      "sl.category",
      "s.id",
      "s.sku_code",
      "i.id",
      "i.name",
      "i.name_ur",
      "i.group_id",
      "pg.name",
      "pg.name_ur",
      "i.subgroup_id",
      "sg.name",
      "sg.name_ur",
      "i.base_uom_id",
      "v.sale_rate",
      "u.code",
      "u.name",
      "u.name_ur",
    );

  if (filters.branchIds.length)
    query = query.whereIn("sl.branch_id", filters.branchIds);
  if (filters.productGroupIds.length)
    query = query.whereIn("i.group_id", filters.productGroupIds);
  if (filters.productSubgroupIds.length)
    query = query.whereIn("i.subgroup_id", filters.productSubgroupIds);
  if (isFinished && filters.stockStatus) {
    query =
      filters.stockStatus === STOCK_STATUS_TYPES.loose
        ? query.whereRaw(`${packedFlagSql} = false`)
        : query.whereRaw(`${packedFlagSql} = true`);
  }

  applyReportArticleFilters(query, filters);

  const rows = await query;

  return rows
    .map((row) => {
      const rawQtyPairs = toQuantity(row?.qty_pairs, 3);
      if (!hasNonZeroQuantity(rawQtyPairs)) return null;

      const baseUomId = toPositiveInt(row?.base_uom_id);
      const conversionFactor = selectedUnitId
        ? getConversionFactor({
            graph: uomContext?.graph,
            fromUomId: baseUomId,
            toUomId: selectedUnitId,
          }) || 0
        : 1;
      if (!(conversionFactor > 0)) return null;
      const closingQty = toQuantity(rawQtyPairs * conversionFactor, 3);

      const stockType = String(row?.category || "")
        .trim()
        .toUpperCase();
      const costAmount = toAmount(row?.total_amount, 2);
      const costRate = hasNonZeroQuantity(rawQtyPairs)
        ? toAmount(costAmount / rawQtyPairs, 4)
        : 0;
      const saleRate =
        stockType === STOCK_TYPES.finished ? toAmount(row?.sale_rate, 4) : 0;
      const useSaleRate =
        stockType === STOCK_TYPES.finished &&
        filters.rateType === RATE_TYPES.sale;
      const rate = useSaleRate ? saleRate : costRate;
      const closingValue = useSaleRate
        ? toAmount(rawQtyPairs * rate, 2)
        : costAmount;

      return {
        branch_id: Number(row?.branch_id || 0) || null,
        branch_name: String(row?.branch_name || "").trim(),
        sku_id: Number(row?.sku_id || 0) || null,
        sku_code: String(row?.sku_code || "").trim(),
        article_id: Number(row?.article_id || 0) || null,
        article_name: String(row?.article_name || "").trim(),
        group_id: Number(row?.group_id || 0) || null,
        group_name: String(row?.group_name || "").trim(),
        subgroup_id: Number(row?.subgroup_id || 0) || null,
        subgroup_name: String(row?.subgroup_name || "").trim(),
        stock_type: stockType,
        unit_label: getUnitLabel({
          uomById: uomContext?.uomById,
          unitId: selectedUnitId,
          fallbackCode: row?.base_uom_code,
          fallbackName: row?.base_uom_name,
        }),
        rate,
        closingQty,
        closingValue,
      };
    })
    .filter(Boolean);
};

const buildDeadStockClosingSummaryRows = (detailRows) => {
  const grouped = new Map();

  (detailRows || []).forEach((row) => {
    const key = String(row.sku_id);
    const existing = grouped.get(key) || {
      ...row,
      branch_id: null,
      branch_name: "",
      closingQty: 0,
      closingValue: 0,
    };
    existing.closingQty = toQuantity(
      existing.closingQty + Number(row.closingQty || 0),
      3,
    );
    existing.closingValue = toAmount(
      existing.closingValue + Number(row.closingValue || 0),
      2,
    );
    grouped.set(key, existing);
  });

  return [...grouped.values()].map((row) => ({
    ...row,
    rate: hasNonZeroQuantity(row.closingQty)
      ? toAmount(row.closingValue / row.closingQty, 4)
      : 0,
  }));
};

const loadDeadStockSalesQtyRows = async ({
  filters,
  selectedUnitId,
  uomContext,
}) => {
  const categories = getDeadStockSkuCategories(filters.stockTypeFilter);
  if (!categories.length) return new Map();

  const saleCodes = getMovementVoucherCodeBuckets().sale;
  if (!saleCodes.length) return new Map();

  const isFinished =
    filters.stockTypeFilter === DEAD_STOCK_TYPE_FILTERS.finished;
  const packedFlagSql = FG_PACKED_FLAG_SQL;

  let query = knex("erp.stock_ledger as sl")
    .join("erp.voucher_header as vh", "vh.id", "sl.voucher_header_id")
    .join("erp.skus as s", "s.id", "sl.sku_id")
    .join("erp.variants as v", "v.id", "s.variant_id")
    .join("erp.items as i", "i.id", "v.item_id");

  if (isFinished) {
    query = query
      .leftJoin("erp.voucher_line as vl", "vl.id", "sl.voucher_line_id")
      .leftJoin("erp.sales_line as sln", "sln.voucher_line_id", "vl.id")
      .leftJoin("erp.production_line as pl", "pl.voucher_line_id", "vl.id");
  }

  query = query
    .where({ "sl.stock_state": "ON_HAND" })
    .whereIn("sl.category", categories)
    .whereIn("vh.voucher_type_code", saleCodes)
    .where("sl.txn_date", ">=", filters.from)
    .where("sl.txn_date", "<=", filters.to)
    .select("sl.sku_id", "sl.branch_id", "i.base_uom_id")
    .select(
      knex.raw(
        "SUM(CASE WHEN sl.direction = 1 THEN COALESCE(sl.qty_pairs, 0) ELSE -COALESCE(sl.qty_pairs, 0) END) as signed_qty",
      ),
    )
    .groupBy("sl.sku_id", "sl.branch_id", "i.base_uom_id");

  if (filters.branchIds.length)
    query = query.whereIn("sl.branch_id", filters.branchIds);
  if (filters.productGroupIds.length)
    query = query.whereIn("i.group_id", filters.productGroupIds);
  if (filters.productSubgroupIds.length)
    query = query.whereIn("i.subgroup_id", filters.productSubgroupIds);
  if (isFinished && filters.stockStatus) {
    query =
      filters.stockStatus === STOCK_STATUS_TYPES.loose
        ? query.whereRaw(`${packedFlagSql} = false`)
        : query.whereRaw(`${packedFlagSql} = true`);
  }

  applyReportArticleFilters(query, filters);

  const rows = await query;
  const salesQtyByKey = new Map();
  rows.forEach((row) => {
    const skuId = Number(row?.sku_id || 0) || 0;
    if (!skuId) return;
    const branchId = Number(row?.branch_id || 0) || 0;
    const baseUomId = toPositiveInt(row?.base_uom_id);
    const conversionFactor = selectedUnitId
      ? getConversionFactor({
          graph: uomContext?.graph,
          fromUomId: baseUomId,
          toUomId: selectedUnitId,
        }) || 0
      : 1;
    const rawQty = Math.abs(toQuantity(row?.signed_qty, 3));
    const qty = conversionFactor > 0 ? toQuantity(rawQty * conversionFactor, 3) : 0;
    salesQtyByKey.set(`${skuId}:${branchId}`, qty);
  });
  return salesQtyByKey;
};

const aggregateDeadStockSalesQtyMapBySku = (detailMap) => {
  const bySku = new Map();
  (detailMap || new Map()).forEach((qty, key) => {
    const skuId = String(key).split(":")[0];
    bySku.set(skuId, toQuantity((bySku.get(skuId) || 0) + Number(qty || 0), 3));
  });
  return bySku;
};

const buildDeadStockRows = ({ closingRows, salesQtyMap, filters }) => {
  const periodDays = Math.max(1, daysBetweenYmd(filters.from, filters.to) + 1);
  const isDetails = filters.viewType === VIEW_TYPES.details;

  let rows = (closingRows || []).map((row) => {
    const lookupKey = isDetails
      ? `${row.sku_id}:${row.branch_id || 0}`
      : String(row.sku_id);
    const qtySold = toQuantity(salesQtyMap.get(lookupKey) || 0, 3);
    const avgDailySales = qtySold / periodDays;
    const turnoverRatio = hasNonZeroQuantity(row.closingQty)
      ? toAmount(qtySold / row.closingQty, 4)
      : null;
    const daysOfStockCover =
      avgDailySales > 0 ? toQuantity(row.closingQty / avgDailySales, 1) : null;
    const isDeadStock = !hasNonZeroQuantity(qtySold);

    return {
      ...row,
      qtySold,
      turnoverRatio,
      daysOfStockCover,
      isDeadStock,
    };
  });

  if (filters.minClosingQty > 0) {
    rows = rows.filter((row) => row.closingQty >= filters.minClosingQty);
  }
  if (filters.deadStockOnly) {
    rows = rows.filter((row) => row.isDeadStock);
  }

  const sorters = {
    [DEAD_STOCK_SORT_TYPES.closingQtyDesc]: (a, b) =>
      b.closingQty - a.closingQty,
    [DEAD_STOCK_SORT_TYPES.turnoverAsc]: (a, b) => {
      const aValue = a.turnoverRatio === null ? -1 : a.turnoverRatio;
      const bValue = b.turnoverRatio === null ? -1 : b.turnoverRatio;
      return aValue - bValue;
    },
    [DEAD_STOCK_SORT_TYPES.stockValueDesc]: (a, b) =>
      Number(b.closingValue || 0) - Number(a.closingValue || 0),
  };
  const sorter =
    sorters[filters.sortBy] || sorters[DEAD_STOCK_SORT_TYPES.closingQtyDesc];

  return rows.sort(sorter);
};

const loadDeadStockProductGroupOptions = async () => {
  const [finished, semiFinished] = await Promise.all([
    loadProductGroupOptions(STOCK_TYPES.finished),
    loadProductGroupOptions(STOCK_TYPES.semiFinished),
  ]);
  const byId = new Map();
  [...finished, ...semiFinished].forEach((row) => {
    byId.set(Number(row.id), row);
  });
  return [...byId.values()].sort((a, b) =>
    String(a.name || "").localeCompare(String(b.name || "")),
  );
};

const loadDeadStockProductSubgroupOptions = async () => {
  const [finished, semiFinished] = await Promise.all([
    loadProductSubgroupOptions(STOCK_TYPES.finished),
    loadProductSubgroupOptions(STOCK_TYPES.semiFinished),
  ]);
  const byId = new Map();
  [...finished, ...semiFinished].forEach((row) => {
    byId.set(Number(row.id), row);
  });
  return [...byId.values()].sort((a, b) =>
    String(a.name || "").localeCompare(String(b.name || "")),
  );
};

const getInventoryDeadStockReportPageData = async ({ req, input = {} }) => {
  const canAllBranches = userCanFilterAllBranches(req, "dead_stock_report");
  const filters = parseDeadStockFilters({ req, input });

  const [branches, productGroups, productSubgroups, articleFilterOptions] = await Promise.all([
    loadBranchOptions(req, canAllBranches),
    loadDeadStockProductGroupOptions(),
    loadDeadStockProductSubgroupOptions(),
    loadReportArticleOptions({ locale: req.locale, itemTypes: ["FG", "SFG"] }),
  ]);

  const sanitizeSelectedIds = (selectedIds, allowedRows) => {
    if (!Array.isArray(selectedIds) || !selectedIds.length) return [];
    const allowed = new Set(
      (allowedRows || [])
        .map((row) => Number(row?.id || 0))
        .filter((id) => Number.isInteger(id) && id > 0),
    );
    return selectedIds.filter((id) => allowed.has(Number(id)));
  };

  const safeProductGroupIds = sanitizeSelectedIds(
    filters.productGroupIds,
    productGroups,
  );
  if (safeProductGroupIds.length !== filters.productGroupIds.length) {
    filters.invalidFilterInput = true;
  }
  filters.productGroupIds = safeProductGroupIds;

  const safeProductSubgroupIds = sanitizeSelectedIds(
    filters.productSubgroupIds,
    productSubgroups,
  );
  if (safeProductSubgroupIds.length !== filters.productSubgroupIds.length) {
    filters.invalidFilterInput = true;
  }
  filters.productSubgroupIds = safeProductSubgroupIds;

  const unitOptions = await loadUnitOptions(filters.stockTypeFilter);
  const isFinished =
    filters.stockTypeFilter === DEAD_STOCK_TYPE_FILTERS.finished;

  let selectedUnitId = null;
  let selectedUnitLabel = "";
  if (isFinished) {
    if (filters.stockStatus === STOCK_STATUS_TYPES.packed) {
      const dozenUnit = resolveDefaultSemifinishedUnit({ unitOptions });
      selectedUnitId = dozenUnit ? Number(dozenUnit.id) : null;
      selectedUnitLabel = dozenUnit
        ? String(dozenUnit.code || dozenUnit.name || "").trim()
        : "";
    } else {
      const pairUnit = (unitOptions || []).find((unit) => isPairUomOption(unit));
      selectedUnitLabel = pairUnit
        ? String(pairUnit.code || pairUnit.name || "").trim()
        : "PAIR";
    }
  } else {
    const selectedUnit = resolveSemifinishedUnitSelection({
      filters: { stockType: STOCK_TYPES.semiFinished, unitId: filters.unitId },
      unitOptions,
    });
    selectedUnitId = selectedUnit.unitId;
    selectedUnitLabel = selectedUnit.unitLabel;
  }
  filters.unitId = selectedUnitId;
  filters.unitLabel = selectedUnitLabel;

  const options = {
    articleFilterOptions,
    branches,
    productGroups,
    productSubgroups,
    unitOptions,
    stockTypeFilters: [
      { value: DEAD_STOCK_TYPE_FILTERS.finished, labelKey: "finished" },
      {
        value: DEAD_STOCK_TYPE_FILTERS.semiFinished,
        labelKey: "semi_finished",
      },
    ],
    stockStatuses: [
      { value: STOCK_STATUS_TYPES.packed, labelKey: "packed" },
      { value: STOCK_STATUS_TYPES.loose, labelKey: "loose" },
    ],
    viewFilters: [
      { value: VIEW_TYPES.summary, labelKey: "summary" },
      { value: VIEW_TYPES.details, labelKey: "details" },
    ],
    rateTypes: [
      { value: RATE_TYPES.sale, labelKey: "sale_rate_basis" },
      { value: RATE_TYPES.cost, labelKey: "cost_rate_basis" },
    ],
    sortByOptions: [
      {
        value: DEAD_STOCK_SORT_TYPES.closingQtyDesc,
        labelKey: "sort_closing_qty_desc",
      },
      {
        value: DEAD_STOCK_SORT_TYPES.turnoverAsc,
        labelKey: "sort_turnover_ratio_asc",
      },
      {
        value: DEAD_STOCK_SORT_TYPES.stockValueDesc,
        labelKey: "sort_stock_value_desc",
      },
    ],
  };

  if (!filters.reportLoaded) {
    return {
      filters,
      options,
      reportData: {
        rows: [],
        totals: {
          totalSkus: 0,
          totalClosingQty: 0,
          totalClosingValue: 0,
          totalQtySold: 0,
          deadStockSkuCount: 0,
          deadStockValue: 0,
        },
      },
    };
  }

  const uomContext = await loadUomContext();

  const [closingDetailRows, salesQtyDetailMap] = await Promise.all([
    loadDeadStockClosingRows({ filters, selectedUnitId, uomContext }),
    loadDeadStockSalesQtyRows({ filters, selectedUnitId, uomContext }),
  ]);

  const isDetails = filters.viewType === VIEW_TYPES.details;
  const closingRows = isDetails
    ? closingDetailRows
    : buildDeadStockClosingSummaryRows(closingDetailRows);
  const salesQtyMap = isDetails
    ? salesQtyDetailMap
    : aggregateDeadStockSalesQtyMapBySku(salesQtyDetailMap);

  const rows = buildDeadStockRows({ closingRows, salesQtyMap, filters });

  const totals = rows.reduce(
    (acc, row) => {
      acc.totalClosingQty = toQuantity(
        acc.totalClosingQty + Number(row.closingQty || 0),
        3,
      );
      acc.totalClosingValue = toAmount(
        acc.totalClosingValue + Number(row.closingValue || 0),
        2,
      );
      acc.totalQtySold = toQuantity(
        acc.totalQtySold + Number(row.qtySold || 0),
        3,
      );
      if (row.isDeadStock) {
        acc.deadStockSkuCount += 1;
        acc.deadStockValue = toAmount(
          acc.deadStockValue + Number(row.closingValue || 0),
          2,
        );
      }
      return acc;
    },
    {
      totalSkus: rows.length,
      totalClosingQty: 0,
      totalClosingValue: 0,
      totalQtySold: 0,
      deadStockSkuCount: 0,
      deadStockValue: 0,
    },
  );

  return {
    filters,
    options,
    reportData: { rows, totals },
  };
};

const getInventoryStockMovementReportPageData = async ({ req, input = {} }) => {
  const canAllBranches = userCanFilterAllBranches(req, "stock_item_activity");
  const filters = parseStockMovementFilters({ req, input });
  // Keep detail grid structure stable regardless of branch filter cardinality.
  // Selecting a single branch should not downgrade detail rendering semantics.
  const includeBranchColumn = Boolean(req?.user?.isAdmin || canAllBranches);
  const showSkuGroupedDetail = filters.viewType === VIEW_TYPES.details;

  const [
    branches,
    productGroupsByType,
    productSubgroupsByType,
    articlesByType,
    stockItemsByType,
    unitOptions,
  ] = await Promise.all([
    loadBranchOptions(req, canAllBranches),
    loadProductGroupOptionsByType(),
    loadProductSubgroupOptionsByType(),
    loadStockMovementArticleOptionsByType(),
    loadStockMovementItemsByType(filters.locale),
    loadUnitOptions(filters.stockType),
  ]);
  const conversionUnits = resolvePackedConversionUnits({
    filters,
    unitOptions,
  });
  const selectedUnit = resolveSemifinishedUnitSelection({
    filters,
    unitOptions,
  });
  if (
    filters.stockType === STOCK_TYPES.semiFinished &&
    filters.unitId &&
    !selectedUnit.unitId
  ) {
    filters.invalidFilterInput = true;
  }
  filters.unitId = selectedUnit.unitId;
  filters.unitLabel = selectedUnit.unitLabel;

  const productGroups = Array.isArray(productGroupsByType[filters.stockType])
    ? productGroupsByType[filters.stockType]
    : [];
  const productSubgroups = Array.isArray(
    productSubgroupsByType[filters.stockType],
  )
    ? productSubgroupsByType[filters.stockType]
    : [];
  const articles =
    filters.stockType === STOCK_TYPES.rawMaterial
      ? []
      : Array.isArray(articlesByType[filters.stockType])
        ? articlesByType[filters.stockType]
        : [];

  const allStockItems = Array.isArray(stockItemsByType[filters.stockType])
    ? stockItemsByType[filters.stockType]
    : [];
  const stockItems =
    filters.stockType === STOCK_TYPES.rawMaterial || !filters.articleIds.length
      ? allStockItems
      : allStockItems.filter((item) =>
          filters.articleIds.includes(Number(item.item_id || 0)),
        );

  const sanitizeSelectedIds = (selectedIds, allowedRows) => {
    if (!Array.isArray(selectedIds) || !selectedIds.length) return [];
    const allowed = new Set(
      (allowedRows || [])
        .map((row) => Number(row?.id || 0))
        .filter((id) => Number.isInteger(id) && id > 0),
    );
    return selectedIds.filter((id) => allowed.has(Number(id)));
  };

  const safeProductGroupIds = sanitizeSelectedIds(
    filters.productGroupIds,
    productGroups,
  );
  if (safeProductGroupIds.length !== filters.productGroupIds.length) {
    filters.invalidFilterInput = true;
  }
  filters.productGroupIds = safeProductGroupIds;

  const safeProductSubgroupIds = sanitizeSelectedIds(
    filters.productSubgroupIds,
    productSubgroups,
  );
  if (safeProductSubgroupIds.length !== filters.productSubgroupIds.length) {
    filters.invalidFilterInput = true;
  }
  filters.productSubgroupIds = safeProductSubgroupIds;

  if (filters.stockType === STOCK_TYPES.rawMaterial) {
    filters.articleIds = [];
  } else {
    const safeArticleIds = sanitizeSelectedIds(filters.articleIds, articles);
    if (safeArticleIds.length !== filters.articleIds.length) {
      filters.invalidFilterInput = true;
    }
    filters.articleIds = safeArticleIds;
  }

  const safeStockItemIds = sanitizeSelectedIds(
    filters.stockItemIds,
    stockItems,
  );
  if (safeStockItemIds.length !== filters.stockItemIds.length) {
    filters.invalidFilterInput = true;
  }
  filters.stockItemIds = safeStockItemIds;

  const options = {
    branches,
    productGroups,
    productSubgroups,
    articles,
    stockItems,
    productGroupsByType,
    productSubgroupsByType,
    articlesByType,
    stockItemsByType,
    stockTypes: [
      { value: STOCK_TYPES.finished, labelKey: "finished" },
      { value: STOCK_TYPES.semiFinished, labelKey: "semi_finished" },
      { value: STOCK_TYPES.rawMaterial, labelKey: "raw_materials" },
    ],
    stockStatuses: [
      { value: STOCK_STATUS_TYPES.packed, labelKey: "packed" },
      { value: STOCK_STATUS_TYPES.loose, labelKey: "loose" },
    ],
    viewFilters: [
      { value: VIEW_TYPES.details, labelKey: "details" },
      { value: VIEW_TYPES.summary, labelKey: "summary" },
    ],
    orderByOptions: [
      { value: ORDER_BY_TYPES.sku, labelKey: "sku" },
      { value: ORDER_BY_TYPES.article, labelKey: "article" },
    ],
    unitOptions,
    conversionUnits,
  };

  if (!filters.reportLoaded) {
    return {
      filters,
      options,
      reportData: buildDefaultStockMovementReportData({
        includeBranchColumn,
        showSkuGroupedDetail,
        conversionUnits,
      }),
    };
  }

  const uomContext =
    conversionUnits.length || selectedUnit.unitId
      ? await loadUomContext()
      : null;
  const rows = await loadStockMovementRows({
    filters,
    selectedUnitId: selectedUnit.unitId,
    conversionUnits,
    uomContext,
  });
  const summaryRows = buildStockMovementSummaryRows({
    rows,
    stockType: filters.stockType,
    orderBy: filters.orderBy,
  });
  const totalSourceRows =
    filters.viewType === VIEW_TYPES.summary ? summaryRows : rows;
  const totals = {
    openingQty: toQuantity(
      totalSourceRows.reduce(
        (sum, row) => sum + Number(row.openingQty || 0),
        0,
      ),
      3,
    ),
    productionQty: toQuantity(
      totalSourceRows.reduce(
        (sum, row) => sum + Number(row.productionQty || 0),
        0,
      ),
      3,
    ),
    purchaseQty: toQuantity(
      totalSourceRows.reduce(
        (sum, row) => sum + Number(row.purchaseQty || 0),
        0,
      ),
      3,
    ),
    saleQty: toQuantity(
      totalSourceRows.reduce((sum, row) => sum + Number(row.saleQty || 0), 0),
      3,
    ),
    transferQty: toQuantity(
      totalSourceRows.reduce(
        (sum, row) => sum + Number(row.transferQty || 0),
        0,
      ),
      3,
    ),
    transferInQty: toQuantity(
      totalSourceRows.reduce(
        (sum, row) => sum + Number(row.transferInQty || 0),
        0,
      ),
      3,
    ),
    transferOutQty: toQuantity(
      totalSourceRows.reduce(
        (sum, row) => sum + Number(row.transferOutQty || 0),
        0,
      ),
      3,
    ),
    adjustmentQty: toQuantity(
      totalSourceRows.reduce(
        (sum, row) => sum + Number(row.adjustmentQty || 0),
        0,
      ),
      3,
    ),
    closingQty: toQuantity(
      totalSourceRows.reduce(
        (sum, row) => sum + Number(row.closingQty || 0),
        0,
      ),
      3,
    ),
    openingQtyConverted: sumMovementConvertedQuantities(
      totalSourceRows,
      conversionUnits,
      "openingQty",
    ),
    productionQtyConverted: sumMovementConvertedQuantities(
      totalSourceRows,
      conversionUnits,
      "productionQty",
    ),
    purchaseQtyConverted: sumMovementConvertedQuantities(
      totalSourceRows,
      conversionUnits,
      "purchaseQty",
    ),
    saleQtyConverted: sumMovementConvertedQuantities(
      totalSourceRows,
      conversionUnits,
      "saleQty",
    ),
    transferQtyConverted: sumMovementConvertedQuantities(
      totalSourceRows,
      conversionUnits,
      "transferQty",
    ),
    transferInQtyConverted: sumMovementConvertedQuantities(
      totalSourceRows,
      conversionUnits,
      "transferInQty",
    ),
    transferOutQtyConverted: sumMovementConvertedQuantities(
      totalSourceRows,
      conversionUnits,
      "transferOutQty",
    ),
    adjustmentQtyConverted: sumMovementConvertedQuantities(
      totalSourceRows,
      conversionUnits,
      "adjustmentQty",
    ),
    closingQtyConverted: sumMovementConvertedQuantities(
      totalSourceRows,
      conversionUnits,
      "closingQty",
    ),
  };

  return {
    filters,
    options,
    reportData: {
      rows,
      summaryRows,
      includeBranchColumn:
        filters.viewType === VIEW_TYPES.details ? includeBranchColumn : false,
      showSkuGroupedDetail:
        filters.viewType === VIEW_TYPES.details ? showSkuGroupedDetail : false,
      totals,
    },
  };
};

const hasInventoryColumn = async (tableName, columnName) =>
  knex.schema.withSchema("erp").hasColumn(tableName, columnName);

const normalizeTransferMode = (value) => {
  const normalized = String(value || TRANSFER_REPORT_MODES.out)
    .trim()
    .toUpperCase();
  if (normalized === TRANSFER_REPORT_MODES.in) return TRANSFER_REPORT_MODES.in;
  if (normalized === TRANSFER_REPORT_MODES.inTransit) {
    return TRANSFER_REPORT_MODES.inTransit;
  }
  return TRANSFER_REPORT_MODES.out;
};

const normalizeTransferStatus = (value) => {
  const normalized = String(value || "")
    .trim()
    .toUpperCase();
  if (normalized === TRANSFER_REPORT_STATUSES.pending) {
    return TRANSFER_REPORT_STATUSES.pending;
  }
  if (normalized === TRANSFER_REPORT_STATUSES.partiallyApproved) {
    return TRANSFER_REPORT_STATUSES.partiallyApproved;
  }
  if (normalized === TRANSFER_REPORT_STATUSES.approved) {
    return TRANSFER_REPORT_STATUSES.approved;
  }
  return null;
};

const normalizeTransferStockStatus = (value) => {
  const normalized = String(value || TRANSFER_STOCK_STATUS_FILTERS.all)
    .trim()
    .toUpperCase();
  if (normalized === TRANSFER_STOCK_STATUS_FILTERS.packed) {
    return TRANSFER_STOCK_STATUS_FILTERS.packed;
  }
  if (normalized === TRANSFER_STOCK_STATUS_FILTERS.loose) {
    return TRANSFER_STOCK_STATUS_FILTERS.loose;
  }
  return TRANSFER_STOCK_STATUS_FILTERS.all;
};

const normalizeTransferOrderBy = (value) => {
  const normalized = String(value || TRANSFER_REPORT_ORDER_BY_TYPES.sku)
    .trim()
    .toUpperCase();
  if (normalized === TRANSFER_REPORT_ORDER_BY_TYPES.branch) {
    return TRANSFER_REPORT_ORDER_BY_TYPES.branch;
  }
  if (normalized === TRANSFER_REPORT_ORDER_BY_TYPES.voucher) {
    return TRANSFER_REPORT_ORDER_BY_TYPES.voucher;
  }
  return TRANSFER_REPORT_ORDER_BY_TYPES.sku;
};

const normalizeTransferReportType = (value) =>
  normalizeViewType(value) === VIEW_TYPES.summary
    ? VIEW_TYPES.summary
    : VIEW_TYPES.details;

const normalizeScopedBranchFilter = ({ req, value, canAllBranches = false }) => {
  return normalizeReportBranchIds({
    req,
    value,
    canAllBranches,
  });
};

const toTokenListWithAll = (value) => {
  const raw = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? Object.values(value)
      : [value];
  const tokens = raw
    .flatMap((entry) => String(entry == null ? "" : entry).split(","))
    .map((entry) => String(entry || "").trim())
    .filter(Boolean)
    .map((entry) => entry.toUpperCase());

  const hasAll = tokens.some((entry) => {
    const normalized = String(entry || "").toUpperCase();
    return (
      normalized === String(ALL_MULTI_FILTER_VALUE).toUpperCase() ||
      normalized === "ALL"
    );
  });

  if (hasAll) return [];
  return [...new Set(tokens)];
};

const parseStockTransferReportFilters = ({ req, input = {} }) => {
  const { today, defaultFrom } = getDefaultLedgerDateRange();
  const canAllBranches = userCanFilterAllBranches(
    req,
    "stock_transfer_report",
  );
  const parsedFrom = parseDateFilter(
    input.from_date || input.fromDate,
    defaultFrom,
  );
  const parsedTo = parseDateFilter(input.to_date || input.toDate, today);
  const stockType = normalizeStockType(input.stock_type || input.stockType);

  let from = parsedFrom.value;
  let to = parsedTo.value;
  let invalidDateRange = false;
  if (from > to) {
    from = defaultFrom;
    to = today;
    invalidDateRange = true;
  }

  return {
    reportLoaded: toBoolean(input.load_report || input.loadReport, false),
    locale: String(req?.locale || "en").toLowerCase(),
    from,
    to,
    sourceBranchIds: normalizeScopedBranchFilter({
      req,
      value:
        input.source_branch_ids ||
        input.sourceBranchIds ||
        input.source_branch_id,
      canAllBranches,
    }),
    destinationBranchIds: normalizeScopedBranchFilter({
      req,
      value:
        input.destination_branch_ids ||
        input.destinationBranchIds ||
        input.destination_branch_id,
      canAllBranches,
    }),
    canFilterAllBranches: canAllBranches,
    stockType,
    stockStatus:
      stockType === STOCK_TYPES.finished
        ? normalizeTransferStockStatus(input.stock_status || input.stockStatus)
        : TRANSFER_STOCK_STATUS_FILTERS.all,
    transferStatus: normalizeTransferStatus(
      input.transfer_status || input.transferStatus,
    ),
    productGroupIds: toIdListWithAll(
      input.product_group_ids || input.productGroupIds,
    ),
    productSubgroupIds: toIdListWithAll(
      input.product_subgroup_ids || input.productSubgroupIds,
    ),
    articleIds: toIdListWithAll(input.article_ids || input.articleIds),
    stockItemIds: toIdListWithAll(
      input.stock_item_ids ||
        input.stockItemIds ||
        input.sku_ids ||
        input.skuIds ||
        input.item_ids ||
        input.itemIds,
    ),
    transferReasons: toTokenListWithAll(
      input.transfer_reason || input.transferReason || input.transfer_reasons,
    ),
    mode: normalizeTransferMode(input.mode),
    orderBy: normalizeTransferOrderBy(input.order_by || input.orderBy),
    reportType: normalizeTransferReportType(
      input.report_type ||
        input.reportType ||
        input.view_filter ||
        input.viewType,
    ),
    invalidFromDate: Boolean(parsedFrom.provided && !parsedFrom.valid),
    invalidToDate: Boolean(parsedTo.provided && !parsedTo.valid),
    invalidDateRange,
    invalidFilterInput: Boolean(
      (parsedFrom.provided && !parsedFrom.valid) ||
      (parsedTo.provided && !parsedTo.valid) ||
      invalidDateRange,
    ),
  };
};

const toMetaNumber = (meta, key) => {
  if (!meta || typeof meta !== "object") return null;
  const raw = meta[key];
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
};

const pickFirstFiniteNumber = (...values) => {
  for (const value of values) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const resolveTransferLineStockType = (row, meta = {}) => {
  const metaStockType = String(meta?.stock_type || "")
    .trim()
    .toUpperCase();
  if (
    metaStockType === STOCK_TYPES.finished ||
    metaStockType === STOCK_TYPES.semiFinished ||
    metaStockType === STOCK_TYPES.rawMaterial
  ) {
    return metaStockType;
  }
  const lineKind = String(row?.line_kind || "")
    .trim()
    .toUpperCase();
  if (lineKind === "ITEM") return STOCK_TYPES.rawMaterial;
  const skuType = normalizeStockType(row?.sku_item_type);
  return skuType || STOCK_TYPES.finished;
};

const resolveTransferLineLabel = (row) => {
  const lineKind = String(row?.line_kind || "")
    .trim()
    .toUpperCase();
  const groupName = String(row?.group_name || "").trim();
  const withGroup = (base) => (groupName ? `${base} (${groupName})` : base);
  if (lineKind === "ITEM") {
    const name = String(row?.item_name || "").trim() || "-";
    const dimensions = [row?.rm_color_name, row?.rm_size_name]
      .map((value) => String(value || "").trim())
      .filter(Boolean);
    return withGroup([name, ...dimensions].join(" / "));
  }
  const sku = String(row?.sku_code || "").trim();
  const item = String(row?.sku_item_name || row?.item_name || "").trim();
  if (sku && item) return withGroup(`${sku} - ${item}`);
  return withGroup(sku || item || "-");
};

const resolveTransferDisplayRate = ({ row, meta, stockType }) => {
  const rawRate = Number(row?.rate || 0);
  if (stockType === STOCK_TYPES.rawMaterial) return toAmount(rawRate, 4);

  const factorToBase = Number(toMetaNumber(meta, "uom_factor_to_base") || 0);
  const unitCode = String(
    meta?.uom_code || row?.uom_code || row?.uom_name || "",
  )
    .trim()
    .toUpperCase();
  const isDozenUnit =
    unitCode === "DZN" ||
    unitCode === "DOZEN" ||
    Math.abs(Number(factorToBase || 0) - 12) <= 0.0005;

  const pairRate = pickFirstFiniteNumber(
    toMetaNumber(meta, "unit_cost_base"),
    factorToBase > 0 ? Number(rawRate || 0) / Number(factorToBase) : 0,
    rawRate,
  );

  const normalizedRate = isDozenUnit
    ? Number(pairRate || 0) * 12
    : Number(pairRate || 0);
  return toAmount(normalizedRate, 4);
};

const resolveTransferLineFgStatus = ({ row, meta }) => {
  const lineUomId = toPositiveInt(row?.uom_id);
  const baseUomId = toPositiveInt(
    row?.sku_base_uom_id || row?.item_base_uom_id,
  );
  if (lineUomId && baseUomId) {
    return lineUomId === baseUomId
      ? TRANSFER_STOCK_STATUS_FILTERS.loose
      : TRANSFER_STOCK_STATUS_FILTERS.packed;
  }

  const metaStatus = String(meta?.status || meta?.row_status || "")
    .trim()
    .toUpperCase();
  if (metaStatus === TRANSFER_STOCK_STATUS_FILTERS.packed) {
    return TRANSFER_STOCK_STATUS_FILTERS.packed;
  }
  if (metaStatus === TRANSFER_STOCK_STATUS_FILTERS.loose) {
    return TRANSFER_STOCK_STATUS_FILTERS.loose;
  }
  return null;
};

const shouldIncludeTransferLineByStockStatus = ({
  filters,
  stockType,
  lineStockStatus,
}) => {
  if (stockType !== STOCK_TYPES.finished) return true;

  const selectedStatus = normalizeTransferStockStatus(filters?.stockStatus);
  if (selectedStatus === TRANSFER_STOCK_STATUS_FILTERS.all) return true;
  return String(lineStockStatus || "").toUpperCase() === selectedStatus;
};

const resolveTransferOutQty = ({ row, meta, stockType }) => {
  if (stockType === STOCK_TYPES.rawMaterial) {
    return toQuantity(
      pickFirstFiniteNumber(
        toMetaNumber(meta, "transfer_qty_base"),
        toMetaNumber(meta, "transfer_qty"),
        row?.qty,
      ),
      3,
    );
  }
  // row.qty = voucher_line.qty = user-facing unit qty (e.g. 2 dozen)
  // transfer_qty_pairs = base pairs (e.g. 24) — wrong for display
  return toQuantity(
    pickFirstFiniteNumber(
      row?.qty,
      toMetaNumber(meta, "transfer_qty"),
      toMetaNumber(meta, "transfer_qty_pairs"),
    ),
    3,
  );
};

const resolveTransferInQuantities = ({ row, meta, stockType }) => {
  if (stockType === STOCK_TYPES.rawMaterial) {
    const expectedQty = toQuantity(
      pickFirstFiniteNumber(
        toMetaNumber(meta, "expected_qty_base"),
        toMetaNumber(meta, "expected_qty"),
        row?.qty,
      ),
      3,
    );
    const receivedQty = toQuantity(
      pickFirstFiniteNumber(
        toMetaNumber(meta, "received_qty_base"),
        toMetaNumber(meta, "received_qty"),
        row?.qty,
      ),
      3,
    );
    const rejectedQty = toQuantity(
      pickFirstFiniteNumber(
        toMetaNumber(meta, "rejected_qty_base"),
        toMetaNumber(meta, "rejected_qty"),
        0,
      ),
      3,
    );
    const varianceQty = toQuantity(
      pickFirstFiniteNumber(
        toMetaNumber(meta, "variance_qty_base"),
        toMetaNumber(meta, "variance_qty"),
        expectedQty - (receivedQty + rejectedQty),
      ),
      3,
    );
    return {
      expectedQty,
      receivedQty,
      rejectedQty,
      varianceQty,
    };
  }

  // For FG/SFG: user-facing quantities come first (e.g. dozens).
  // The _pairs variants are base units and should not be used for display.
  const expectedQty = toQuantity(
    pickFirstFiniteNumber(
      toMetaNumber(meta, "expected_qty"),
      row?.qty,
      toMetaNumber(meta, "expected_qty_pairs"),
    ),
    3,
  );
  const receivedQty = toQuantity(
    pickFirstFiniteNumber(
      toMetaNumber(meta, "received_qty"),
      row?.qty,
      toMetaNumber(meta, "received_qty_pairs"),
    ),
    3,
  );
  const rejectedQty = toQuantity(
    pickFirstFiniteNumber(
      toMetaNumber(meta, "rejected_qty"),
      toMetaNumber(meta, "rejected_qty_pairs"),
      0,
    ),
    3,
  );
  const varianceQty = toQuantity(
    pickFirstFiniteNumber(
      toMetaNumber(meta, "variance_qty"),
      expectedQty - (receivedQty + rejectedQty),
      toMetaNumber(meta, "variance_qty_pairs"),
    ),
    3,
  );

  return {
    expectedQty,
    receivedQty,
    rejectedQty,
    varianceQty,
  };
};

const deriveTransferOutStatus = ({
  receivedVoucherId,
  workflowStatus,
  rejectedQtyTotal,
  varianceQtyTotal,
}) => {
  const normalizedWorkflowStatus = String(workflowStatus || "")
    .trim()
    .toUpperCase();
  const hasReceived = Boolean(toPositiveInt(receivedVoucherId));
  if (!hasReceived && normalizedWorkflowStatus !== "RECEIVED") {
    return TRANSFER_REPORT_STATUSES.pending;
  }

  const hasPartialVariance =
    Math.abs(Number(rejectedQtyTotal || 0)) > 0.0005 ||
    Math.abs(Number(varianceQtyTotal || 0)) > 0.0005;
  if (hasPartialVariance) return TRANSFER_REPORT_STATUSES.partiallyApproved;
  return TRANSFER_REPORT_STATUSES.approved;
};

const deriveTransferInStatus = ({ rejectedQty, varianceQty }) => {
  if (
    Math.abs(Number(rejectedQty || 0)) > 0.0005 ||
    Math.abs(Number(varianceQty || 0)) > 0.0005
  ) {
    return TRANSFER_REPORT_STATUSES.partiallyApproved;
  }
  return TRANSFER_REPORT_STATUSES.approved;
};

const compareText = (left, right) =>
  String(left || "").localeCompare(String(right || ""));

const sortStockTransferRows = ({ rows = [], filters }) => {
  const normalizedRows = Array.isArray(rows) ? rows.slice() : [];
  return normalizedRows.sort((a, b) => {
    if (filters.orderBy === TRANSFER_REPORT_ORDER_BY_TYPES.branch) {
      const sourceCompare = compareText(a.sourceBranchName, b.sourceBranchName);
      if (sourceCompare !== 0) return sourceCompare;
      const destinationCompare = compareText(
        a.destinationBranchName,
        b.destinationBranchName,
      );
      if (destinationCompare !== 0) return destinationCompare;
    } else if (filters.orderBy === TRANSFER_REPORT_ORDER_BY_TYPES.voucher) {
      const voucherCompare =
        Number(a.voucherNo || 0) - Number(b.voucherNo || 0);
      if (voucherCompare !== 0) return voucherCompare;
    } else {
      const itemCompare = compareText(a.itemLabel, b.itemLabel);
      if (itemCompare !== 0) return itemCompare;
    }

    const dateCompare = compareText(a.movementDate, b.movementDate);
    if (dateCompare !== 0) return dateCompare;
    const voucherCompare = Number(a.voucherNo || 0) - Number(b.voucherNo || 0);
    if (voucherCompare !== 0) return voucherCompare;
    return compareText(a.itemLabel, b.itemLabel);
  });
};

const applyWhereInRaw = (query, sqlExpression, values) => {
  if (!Array.isArray(values) || !values.length) return;
  const placeholders = values.map(() => "?").join(", ");
  query.whereRaw(`${sqlExpression} IN (${placeholders})`, values);
};

const buildStockTransferSummaryRows = ({ rows = [], filters }) => {
  const grouped = new Map();

  const buildGroupKey = (row) => {
    if (filters.orderBy === TRANSFER_REPORT_ORDER_BY_TYPES.branch) {
      return `BRANCH:${row.sourceBranchName}=>${row.destinationBranchName}`;
    }
    if (filters.orderBy === TRANSFER_REPORT_ORDER_BY_TYPES.voucher) {
      return `VOUCHER:${row.voucherNo}`;
    }
    return `SKU:${row.itemLabel}`;
  };

  const buildGroupLabel = (row) => {
    if (filters.orderBy === TRANSFER_REPORT_ORDER_BY_TYPES.branch) {
      const source = String(row.sourceBranchName || "-").trim() || "-";
      const destination =
        String(row.destinationBranchName || "-").trim() || "-";
      return `${source} -> ${destination}`;
    }
    if (filters.orderBy === TRANSFER_REPORT_ORDER_BY_TYPES.voucher) {
      return String(row.voucherNo || "-");
    }
    return String(row.itemLabel || "-");
  };

  (rows || []).forEach((row) => {
    const unitLabel = String(row.unitLabel || "-").trim() || "-";
    const key = `${buildGroupKey(row)}:UNIT:${unitLabel}`;
    const existing = grouped.get(key) || {
      key,
      groupLabel: buildGroupLabel(row),
      sourceBranchName: String(row.sourceBranchName || "").trim(),
      destinationBranchName: String(row.destinationBranchName || "").trim(),
      voucherNo: row.voucherNo,
      itemLabel: String(row.itemLabel || "").trim(),
      unitLabel,
      voucherCount: new Set(),
      statusSet: new Set(),
      qtyOut: 0,
      expectedQty: 0,
      receivedQty: 0,
      rejectedQty: 0,
      varianceQty: 0,
      amount: 0,
    };

    existing.voucherCount.add(Number(row.voucherId || row.voucherNo || 0));
    existing.statusSet.add(
      String(row.transferStatus || "")
        .trim()
        .toUpperCase(),
    );
    existing.amount = toAmount(
      Number(existing.amount || 0) + Number(row.amount || 0),
      2,
    );

    // IN TRANSIT rows are OUT-shaped -- one dispatched quantity, nothing received yet -- so
    // they accumulate through the same branch as OUT rather than the received/rejected set.
    if (filters.mode !== TRANSFER_REPORT_MODES.in) {
      existing.qtyOut = toQuantity(
        Number(existing.qtyOut || 0) + Number(row.qtyOut || 0),
        3,
      );
    } else {
      existing.expectedQty = toQuantity(
        Number(existing.expectedQty || 0) + Number(row.expectedQty || 0),
        3,
      );
      existing.receivedQty = toQuantity(
        Number(existing.receivedQty || 0) + Number(row.receivedQty || 0),
        3,
      );
      existing.rejectedQty = toQuantity(
        Number(existing.rejectedQty || 0) + Number(row.rejectedQty || 0),
        3,
      );
      existing.varianceQty = toQuantity(
        Number(existing.varianceQty || 0) + Number(row.varianceQty || 0),
        3,
      );
    }

    grouped.set(key, existing);
  });

  return [...grouped.values()]
    .map((entry) => ({
      ...entry,
      voucherCount: entry.voucherCount.size,
      transferStatus:
        entry.statusSet.size === 1 ? [...entry.statusSet][0] : "MIXED",
    }))
    .sort((a, b) => {
      const groupCompare = compareText(a.groupLabel, b.groupLabel);
      if (groupCompare !== 0) return groupCompare;
      return compareText(a.unitLabel, b.unitLabel);
    });
};

const buildStockTransferTotals = ({ rows = [], filters }) => {
  const totals = {
    rowCount: Number((rows || []).length || 0),
    amount: toAmount(
      (rows || []).reduce((sum, row) => sum + Number(row.amount || 0), 0),
      2,
    ),
    pendingCount: 0,
    partiallyApprovedCount: 0,
    approvedCount: 0,
    qtyOut: 0,
    expectedQty: 0,
    receivedQty: 0,
    rejectedQty: 0,
    varianceQty: 0,
  };

  (rows || []).forEach((row) => {
    const status = String(row.transferStatus || "")
      .trim()
      .toUpperCase();
    if (status === TRANSFER_REPORT_STATUSES.pending) totals.pendingCount += 1;
    if (status === TRANSFER_REPORT_STATUSES.partiallyApproved) {
      totals.partiallyApprovedCount += 1;
    }
    if (status === TRANSFER_REPORT_STATUSES.approved) totals.approvedCount += 1;

    if (filters.mode !== TRANSFER_REPORT_MODES.in) {
      totals.qtyOut = toQuantity(
        Number(totals.qtyOut || 0) + Number(row.qtyOut || 0),
        3,
      );
    } else {
      totals.expectedQty = toQuantity(
        Number(totals.expectedQty || 0) + Number(row.expectedQty || 0),
        3,
      );
      totals.receivedQty = toQuantity(
        Number(totals.receivedQty || 0) + Number(row.receivedQty || 0),
        3,
      );
      totals.rejectedQty = toQuantity(
        Number(totals.rejectedQty || 0) + Number(row.rejectedQty || 0),
        3,
      );
      totals.varianceQty = toQuantity(
        Number(totals.varianceQty || 0) + Number(row.varianceQty || 0),
        3,
      );
    }
  });

  return totals;
};

const loadTransferReasonOptions = async ({ hasTransferReasonColumn }) => {
  if (!hasTransferReasonColumn) {
    return DEFAULT_TRANSFER_REASONS.map((value) => ({
      value,
      labelKey: `transfer_reason_${String(value || "").toLowerCase()}`,
      label: value,
    }));
  }

  const rows = await knex("erp.stock_transfer_out_header as sth")
    .select(knex.raw("upper(trim(sth.transfer_reason::text)) as value"))
    .whereNotNull("sth.transfer_reason");

  const knownSet = new Set(DEFAULT_TRANSFER_REASONS);
  const values = [
    ...new Set(
      [
        ...DEFAULT_TRANSFER_REASONS,
        ...(rows || []).map((row) =>
          String(row?.value || "")
            .trim()
            .toUpperCase(),
        ),
      ].filter(Boolean),
    ),
  ];

  return values.map((value) => ({
    value,
    labelKey: knownSet.has(value)
      ? `transfer_reason_${String(value || "").toLowerCase()}`
      : null,
    label: value,
  }));
};

const loadStockTransferOutRows = async ({
  filters,
  hasTransferRefColumn,
  hasTransferReasonColumn,
  hasBillBookNoColumn,
  hasWipColumns = false,
}) => {
  const transferRefExpr = hasTransferRefColumn
    ? "coalesce(sth.transfer_ref_no, vh.book_no)"
    : "coalesce(vh.book_no, '')";
  const transferReasonExpr = hasTransferReasonColumn
    ? "upper(coalesce(sth.transfer_reason::text, ''))"
    : "''";
  const billBookExpr = hasBillBookNoColumn
    ? "nullif(trim(sth.bill_book_no), '')"
    : "coalesce(vh.book_no, '')";
  const stockTypeExpr =
    "case when upper(vl.line_kind::text) = 'ITEM' then 'RM' else upper(coalesce(si.item_type::text, '')) end";
  const groupExpr = "coalesce(si.group_id, i.group_id)";
  const subgroupExpr = "coalesce(si.subgroup_id, i.subgroup_id)";
  const articleExpr = "coalesce(si.id, i.id)";

  const grnAgg = knex("erp.grn_in_header as gih")
    .join("erp.voucher_header as gvh", "gvh.id", "gih.voucher_id")
    .leftJoin("erp.voucher_line as gvl", "gvl.voucher_header_id", "gvh.id")
    .where("gvh.status", "APPROVED")
    .groupBy("gih.against_stn_out_id")
    .select("gih.against_stn_out_id")
    .select(knex.raw("max(gih.voucher_id) as received_voucher_id"))
    .select(
      knex.raw(
        "coalesce(sum(coalesce(nullif(trim(gvl.meta->>'rejected_qty'), '')::numeric, 0) + coalesce(nullif(trim(gvl.meta->>'rejected_qty_base'), '')::numeric, 0) + coalesce(nullif(trim(gvl.meta->>'rejected_qty_pairs'), '')::numeric, 0)), 0) as rejected_qty_total",
      ),
    )
    .select(
      knex.raw(
        "coalesce(sum(coalesce(nullif(trim(gvl.meta->>'variance_qty'), '')::numeric, 0) + coalesce(nullif(trim(gvl.meta->>'variance_qty_base'), '')::numeric, 0) + coalesce(nullif(trim(gvl.meta->>'variance_qty_pairs'), '')::numeric, 0)), 0) as variance_qty_total",
      ),
    );

  let query = knex("erp.voucher_header as vh")
    .join("erp.stock_transfer_out_header as sth", "sth.voucher_id", "vh.id")
    .join("erp.voucher_line as vl", "vl.voucher_header_id", "vh.id")
    .leftJoin(grnAgg.as("ga"), "ga.against_stn_out_id", "vh.id")
    .leftJoin("erp.branches as sb", "sb.id", "vh.branch_id")
    .leftJoin("erp.branches as db", "db.id", "sth.dest_branch_id")
    .leftJoin("erp.skus as s", "s.id", "vl.sku_id")
    .leftJoin("erp.variants as v", "v.id", "s.variant_id")
    .leftJoin("erp.items as si", "si.id", "v.item_id")
    .leftJoin("erp.items as i", "i.id", "vl.item_id")
    .leftJoin("erp.colors as rm_c", "rm_c.id", knex.raw("(vl.meta->>'color_id')::bigint"))
    .leftJoin("erp.sizes as rm_sz", "rm_sz.id", knex.raw("(vl.meta->>'size_id')::bigint"))
    .leftJoin("erp.uom as u", "u.id", "vl.uom_id")
    .leftJoin("erp.product_groups as pg_si", "pg_si.id", "si.group_id")
    .leftJoin("erp.product_groups as pg_i", "pg_i.id", "i.group_id")
    .select(
      "vh.id as voucher_id",
      "vh.voucher_no",
      knex.raw("vh.voucher_date as movement_date"),
      "vh.branch_id as source_branch_id",
      localizedNameSelect("sb", "source_branch_name", filters.locale),
      "sth.dest_branch_id as destination_branch_id",
      hasWipColumns
        ? "sth.is_wip_transfer"
        : knex.raw("false as is_wip_transfer"),
      hasWipColumns
        ? knex.raw(
            "(select ps.name from erp.production_stages ps where ps.id = sth.stage_id) as wip_stage_name",
          )
        : knex.raw("null::text as wip_stage_name"),
      localizedNameSelect("db", "destination_branch_name", filters.locale),
      "vh.book_no",
      "vh.voucher_date",
      "vl.id as voucher_line_id",
      "vl.line_no",
      "vl.line_kind",
      "vl.item_id",
      "vl.sku_id",
      "vl.uom_id",
      "vl.qty",
      "vl.rate",
      "vl.amount",
      "vl.meta as line_meta",
      "s.sku_code",
      localizedNameSelect("si", "sku_item_name", filters.locale),
      "si.item_type as sku_item_type",
      "si.base_uom_id as sku_base_uom_id",
      localizedNameSelect("i", "item_name", filters.locale),
      localizedNameSelect("rm_c", "rm_color_name", filters.locale),
      localizedNameSelect("rm_sz", "rm_size_name", filters.locale),
      "i.base_uom_id as item_base_uom_id",
      "u.code as uom_code",
      localizedNameSelect("u", "uom_name", filters.locale),
      knex.raw(
        filters.locale === "ur"
          ? "coalesce(pg_si.name_ur, pg_si.name, pg_i.name_ur, pg_i.name) as group_name"
          : "coalesce(pg_si.name, pg_i.name) as group_name",
      ),
      "sth.status as transfer_workflow_status",
      knex.raw(
        "coalesce(ga.received_voucher_id, sth.received_voucher_id) as received_voucher_id",
      ),
      knex.raw("coalesce(ga.rejected_qty_total, 0) as rejected_qty_total"),
      knex.raw("coalesce(ga.variance_qty_total, 0) as variance_qty_total"),
      knex.raw(`${transferRefExpr} as transfer_ref_no`),
      knex.raw(`${transferReasonExpr} as transfer_reason`),
      knex.raw(`${billBookExpr} as bill_book_no`),
      knex.raw(`${groupExpr} as group_id`),
      knex.raw(`${subgroupExpr} as subgroup_id`),
      knex.raw(`${articleExpr} as article_id`),
      knex.raw(`${stockTypeExpr} as stock_type_resolved`),
    )
    .where({
      "vh.voucher_type_code": "STN_OUT",
      "vh.status": "APPROVED",
    })
    .whereRaw("vh.voucher_date between ? and ?", [filters.from, filters.to]);

  if (filters.sourceBranchIds.length) {
    query = query.whereIn("vh.branch_id", filters.sourceBranchIds);
  }
  if (filters.destinationBranchIds.length) {
    query = query.whereIn("sth.dest_branch_id", filters.destinationBranchIds);
  }

  query = query.whereRaw(`${stockTypeExpr} = ?`, [filters.stockType]);

  applyWhereInRaw(query, groupExpr, filters.productGroupIds);
  applyWhereInRaw(query, subgroupExpr, filters.productSubgroupIds);
  if (filters.stockType !== STOCK_TYPES.rawMaterial) {
    applyWhereInRaw(query, articleExpr, filters.articleIds);
  }

  if (filters.stockItemIds.length) {
    if (filters.stockType === STOCK_TYPES.rawMaterial) {
      query = query.whereIn("vl.item_id", filters.stockItemIds);
    } else {
      query = query.whereIn("vl.sku_id", filters.stockItemIds);
    }
  }

  if (hasTransferReasonColumn && filters.transferReasons.length) {
    applyWhereInRaw(query, transferReasonExpr, filters.transferReasons);
  }

  const rows = await query
    .orderBy("vh.voucher_no", "asc")
    .orderBy("vl.line_no", "asc");

  const mapped = (rows || [])
    .map((row) => {
      const meta =
        row?.line_meta && typeof row.line_meta === "object"
          ? row.line_meta
          : {};
      const stockType = resolveTransferLineStockType(row, meta);
      if (stockType !== filters.stockType) return null;
      const lineStockStatus = resolveTransferLineFgStatus({ row, meta });
      if (
        !shouldIncludeTransferLineByStockStatus({
          filters,
          stockType,
          lineStockStatus,
        })
      ) {
        return null;
      }

      const transferStatus = deriveTransferOutStatus({
        receivedVoucherId: row?.received_voucher_id,
        workflowStatus: row?.transfer_workflow_status,
        rejectedQtyTotal: row?.rejected_qty_total,
        varianceQtyTotal: row?.variance_qty_total,
      });
      if (filters.transferStatus && transferStatus !== filters.transferStatus) {
        return null;
      }

      const itemLabel = resolveTransferLineLabel(row);
      const qtyOut = resolveTransferOutQty({ row, meta, stockType });
      const rate = resolveTransferDisplayRate({ row, meta, stockType });
      const amount = toAmount(row?.amount, 2);
      return {
        mode: TRANSFER_REPORT_MODES.out,
        voucherId: Number(row?.voucher_id || 0) || null,
        voucherNo: Number(row?.voucher_no || 0) || null,
        movementDate: String(row?.movement_date || row?.voucher_date || ""),
        refBillNo:
          String(row?.bill_book_no || row?.transfer_ref_no || "").trim() || "-",
        billNo: String(row?.bill_book_no || "").trim() || "-",
        sourceBranchId: Number(row?.source_branch_id || 0) || null,
        sourceBranchName: String(row?.source_branch_name || "").trim() || "-",
        destinationBranchId: Number(row?.destination_branch_id || 0) || null,
        destinationBranchName:
          String(row?.destination_branch_name || "").trim() || "-",
        transferReason: String(row?.transfer_reason || "")
          .trim()
          .toUpperCase(),
        itemLabel,
        unitLabel:
          String(
            meta?.uom_code || row?.uom_code || row?.uom_name || "",
          ).trim() || "-",
        qtyOut,
        rate,
        amount,
        // A work-in-process dispatch is an SFG/FG line like any other, so without this the
        // report shows half-made pairs as ordinary finished stock.
        isWipTransfer: row?.is_wip_transfer === true,
        wipStageName: String(row?.wip_stage_name || "").trim(),
        stockStatus: lineStockStatus,
        transferStatus,
      };
    })
    .filter(Boolean);

  return sortStockTransferRows({ rows: mapped, filters });
};

// Fetch STN_OUT vouchers destined for the selected branches that have not yet
// been received (no matching GRN_IN). These are shown as "Pending" in IN mode.
const loadStockTransferPendingForInRows = async ({
  filters,
  hasTransferReasonColumn,
  hasBillBookNoColumn,
  hasWipColumns = false,
  // IN mode folds these rows in beside real receipts; IN TRANSIT mode shows nothing else, so
  // the rows are stamped with whichever mode asked for them.
  rowMode = TRANSFER_REPORT_MODES.in,
}) => {

  const transferReasonExpr = hasTransferReasonColumn
    ? "upper(coalesce(sth.transfer_reason::text, ''))"
    : "''";
  const billBookExpr = hasBillBookNoColumn
    ? "nullif(trim(sth.bill_book_no), '')"
    : "coalesce(vh.book_no, '')";
  const stockTypeExpr =
    "case when upper(vl.line_kind::text) = 'ITEM' then 'RM' else upper(coalesce(si.item_type::text, '')) end";
  const groupExpr = "coalesce(si.group_id, i.group_id)";
  const subgroupExpr = "coalesce(si.subgroup_id, i.subgroup_id)";
  const articleExpr = "coalesce(si.id, i.id)";

  let query = knex("erp.voucher_header as vh")
    .join("erp.stock_transfer_out_header as sth", "sth.voucher_id", "vh.id")
    .join("erp.voucher_line as vl", "vl.voucher_header_id", "vh.id")
    .leftJoin("erp.branches as sb", "sb.id", "vh.branch_id")
    .leftJoin("erp.branches as db", "db.id", "sth.dest_branch_id")
    .leftJoin("erp.skus as s", "s.id", "vl.sku_id")
    .leftJoin("erp.variants as v", "v.id", "s.variant_id")
    .leftJoin("erp.items as si", "si.id", "v.item_id")
    .leftJoin("erp.items as i", "i.id", "vl.item_id")
    .leftJoin("erp.colors as rm_c", "rm_c.id", knex.raw("(vl.meta->>'color_id')::bigint"))
    .leftJoin("erp.sizes as rm_sz", "rm_sz.id", knex.raw("(vl.meta->>'size_id')::bigint"))
    .leftJoin("erp.uom as u", "u.id", "vl.uom_id")
    .leftJoin("erp.product_groups as pg_si", "pg_si.id", "si.group_id")
    .leftJoin("erp.product_groups as pg_i", "pg_i.id", "i.group_id")
    .select(
      "vh.id as voucher_id",
      "vh.voucher_no",
      knex.raw("vh.voucher_date as movement_date"),
      "vh.branch_id as source_branch_id",
      localizedNameSelect("sb", "source_branch_name", filters.locale),
      "sth.dest_branch_id as destination_branch_id",
      hasWipColumns
        ? "sth.is_wip_transfer"
        : knex.raw("false as is_wip_transfer"),
      hasWipColumns
        ? knex.raw(
            "(select ps.name from erp.production_stages ps where ps.id = sth.stage_id) as wip_stage_name",
          )
        : knex.raw("null::text as wip_stage_name"),
      localizedNameSelect("db", "destination_branch_name", filters.locale),
      "vh.book_no",
      "vh.voucher_date",
      "vl.id as voucher_line_id",
      "vl.line_no",
      "vl.line_kind",
      "vl.item_id",
      "vl.sku_id",
      "vl.uom_id",
      "vl.qty",
      "vl.rate",
      "vl.amount",
      "vl.meta as line_meta",
      "s.sku_code",
      localizedNameSelect("si", "sku_item_name", filters.locale),
      "si.item_type as sku_item_type",
      "si.base_uom_id as sku_base_uom_id",
      localizedNameSelect("i", "item_name", filters.locale),
      localizedNameSelect("rm_c", "rm_color_name", filters.locale),
      localizedNameSelect("rm_sz", "rm_size_name", filters.locale),
      "i.base_uom_id as item_base_uom_id",
      "u.code as uom_code",
      localizedNameSelect("u", "uom_name", filters.locale),
      knex.raw(
        filters.locale === "ur"
          ? "coalesce(pg_si.name_ur, pg_si.name, pg_i.name_ur, pg_i.name) as group_name"
          : "coalesce(pg_si.name, pg_i.name) as group_name",
      ),
      knex.raw(`${transferReasonExpr} as transfer_reason`),
      knex.raw(`${billBookExpr} as bill_book_no`),
      knex.raw(`${groupExpr} as group_id`),
      knex.raw(`${subgroupExpr} as subgroup_id`),
      knex.raw(`${articleExpr} as article_id`),
      knex.raw(`${stockTypeExpr} as stock_type_resolved`),
    )
    .where({
      "vh.voucher_type_code": "STN_OUT",
      "vh.status": "APPROVED",
    })
    .whereNull("sth.received_voucher_id")
    .whereRaw("upper(coalesce(sth.status::text, '')) != 'RECEIVED'")
    .whereRaw("vh.voucher_date between ? and ?", [filters.from, filters.to]);

  if (filters.sourceBranchIds.length) {
    query = query.whereIn("vh.branch_id", filters.sourceBranchIds);
  }
  if (filters.destinationBranchIds.length) {
    query = query.whereIn("sth.dest_branch_id", filters.destinationBranchIds);
  }

  query = query.whereRaw(`${stockTypeExpr} = ?`, [filters.stockType]);
  applyWhereInRaw(query, groupExpr, filters.productGroupIds);
  applyWhereInRaw(query, subgroupExpr, filters.productSubgroupIds);
  if (filters.stockType !== STOCK_TYPES.rawMaterial) {
    applyWhereInRaw(query, articleExpr, filters.articleIds);
  }
  if (filters.stockItemIds.length) {
    if (filters.stockType === STOCK_TYPES.rawMaterial) {
      query = query.whereIn("vl.item_id", filters.stockItemIds);
    } else {
      query = query.whereIn("vl.sku_id", filters.stockItemIds);
    }
  }

  const rows = await query;

  return rows
    .map((row) => {
      const meta = row?.line_meta && typeof row.line_meta === "object" ? row.line_meta : {};
      const stockType = resolveTransferLineStockType(row, meta);
      if (stockType !== filters.stockType) return null;
      const lineStockStatus = resolveTransferLineFgStatus({ row, meta });
      if (!shouldIncludeTransferLineByStockStatus({ filters, stockType, lineStockStatus })) {
        return null;
      }
      // Everything here is by definition awaiting receipt, so a Transfer Status filter of
      // anything but Pending selects none of it. IN mode applies the filter to the receipts it
      // loads separately, so the guard belongs here rather than in the caller.
      if (
        filters.transferStatus &&
        filters.transferStatus !== TRANSFER_REPORT_STATUSES.pending
      ) {
        return null;
      }

      const itemLabel = resolveTransferLineLabel(row);
      const expectedQty = resolveTransferOutQty({ row, meta, stockType });
      const rate = resolveTransferDisplayRate({ row, meta, stockType });
      const dispatchDate = String(row?.movement_date || row?.voucher_date || "");

      return {
        mode: rowMode,
        voucherId: Number(row?.voucher_id || 0) || null,
        voucherNo: Number(row?.voucher_no || 0) || null,
        movementDate: dispatchDate,
        billNo: String(row?.bill_book_no || "").trim() || "-",
        refBillNo: String(row?.bill_book_no || "").trim() || "-",
        sourceBranchId: Number(row?.source_branch_id || 0) || null,
        sourceBranchName: String(row?.source_branch_name || "").trim() || "-",
        destinationBranchId: Number(row?.destination_branch_id || 0) || null,
        destinationBranchName: String(row?.destination_branch_name || "").trim() || "-",
        transferReason: String(row?.transfer_reason || "").trim().toUpperCase(),
        itemLabel,
        unitLabel: String(meta?.uom_code || row?.uom_code || row?.uom_name || "").trim() || "-",
        expectedQty,
        // Nothing has been received, so the whole dispatched quantity is still in flight. It is
        // published under qtyOut as well so the OUT-shaped totals, unit splits and summary rows
        // that IN TRANSIT mode reuses all add it up without a parallel set of accumulators.
        qtyOut: expectedQty,
        daysInTransit: daysSinceDate(dispatchDate),
        receivedQty: 0,
        rejectedQty: 0,
        varianceQty: expectedQty,
        rate,
        amount: 0,
        // A work-in-process dispatch is an SFG/FG line like any other, so without this the
        // report shows half-made pairs as ordinary finished stock.
        isWipTransfer: row?.is_wip_transfer === true,
        wipStageName: String(row?.wip_stage_name || "").trim(),
        stockStatus: lineStockStatus,
        transferStatus: TRANSFER_REPORT_STATUSES.pending,
      };
    })
    .filter(Boolean);
};

const loadStockTransferInRows = async ({
  filters,
  hasTransferReasonColumn,
  hasBillBookNoColumn,
  hasWipColumns = false,
}) => {
  const transferReasonExpr = hasTransferReasonColumn
    ? "upper(coalesce(sth.transfer_reason::text, ''))"
    : "''";
  const billBookExpr = hasBillBookNoColumn
    ? "nullif(trim(sth.bill_book_no), '')"
    : "coalesce(stn.book_no, '')";
  const stockTypeExpr =
    "case when upper(vl.line_kind::text) = 'ITEM' then 'RM' else upper(coalesce(si.item_type::text, '')) end";
  const groupExpr = "coalesce(si.group_id, i.group_id)";
  const subgroupExpr = "coalesce(si.subgroup_id, i.subgroup_id)";
  const articleExpr = "coalesce(si.id, i.id)";

  let query = knex("erp.voucher_header as vh")
    .join("erp.grn_in_header as gih", "gih.voucher_id", "vh.id")
    .join(
      "erp.stock_transfer_out_header as sth",
      "sth.voucher_id",
      "gih.against_stn_out_id",
    )
    .join("erp.voucher_header as stn", "stn.id", "sth.voucher_id")
    .join("erp.voucher_line as vl", "vl.voucher_header_id", "vh.id")
    .leftJoin("erp.branches as sb", "sb.id", "stn.branch_id")
    .leftJoin("erp.branches as db", "db.id", "sth.dest_branch_id")
    .leftJoin("erp.skus as s", "s.id", "vl.sku_id")
    .leftJoin("erp.variants as v", "v.id", "s.variant_id")
    .leftJoin("erp.items as si", "si.id", "v.item_id")
    .leftJoin("erp.items as i", "i.id", "vl.item_id")
    .leftJoin("erp.colors as rm_c", "rm_c.id", knex.raw("(vl.meta->>'color_id')::bigint"))
    .leftJoin("erp.sizes as rm_sz", "rm_sz.id", knex.raw("(vl.meta->>'size_id')::bigint"))
    .leftJoin("erp.uom as u", "u.id", "vl.uom_id")
    .leftJoin("erp.product_groups as pg_si", "pg_si.id", "si.group_id")
    .leftJoin("erp.product_groups as pg_i", "pg_i.id", "i.group_id")
    .select(
      "vh.id as voucher_id",
      "vh.voucher_no",
      knex.raw("vh.voucher_date as movement_date"),
      "stn.branch_id as source_branch_id",
      localizedNameSelect("sb", "source_branch_name", filters.locale),
      "sth.dest_branch_id as destination_branch_id",
      hasWipColumns
        ? "sth.is_wip_transfer"
        : knex.raw("false as is_wip_transfer"),
      hasWipColumns
        ? knex.raw(
            "(select ps.name from erp.production_stages ps where ps.id = sth.stage_id) as wip_stage_name",
          )
        : knex.raw("null::text as wip_stage_name"),
      localizedNameSelect("db", "destination_branch_name", filters.locale),
      "stn.book_no",
      "vh.voucher_date",
      "vl.id as voucher_line_id",
      "vl.line_no",
      "vl.line_kind",
      "vl.item_id",
      "vl.sku_id",
      "vl.uom_id",
      "vl.qty",
      "vl.rate",
      "vl.amount",
      "vl.meta as line_meta",
      "s.sku_code",
      localizedNameSelect("si", "sku_item_name", filters.locale),
      "si.item_type as sku_item_type",
      "si.base_uom_id as sku_base_uom_id",
      localizedNameSelect("i", "item_name", filters.locale),
      localizedNameSelect("rm_c", "rm_color_name", filters.locale),
      localizedNameSelect("rm_sz", "rm_size_name", filters.locale),
      "i.base_uom_id as item_base_uom_id",
      "u.code as uom_code",
      localizedNameSelect("u", "uom_name", filters.locale),
      knex.raw(
        filters.locale === "ur"
          ? "coalesce(pg_si.name_ur, pg_si.name, pg_i.name_ur, pg_i.name) as group_name"
          : "coalesce(pg_si.name, pg_i.name) as group_name",
      ),
      knex.raw(`${transferReasonExpr} as transfer_reason`),
      knex.raw(`${billBookExpr} as bill_book_no`),
      knex.raw(`${groupExpr} as group_id`),
      knex.raw(`${subgroupExpr} as subgroup_id`),
      knex.raw(`${articleExpr} as article_id`),
      knex.raw(`${stockTypeExpr} as stock_type_resolved`),
    )
    .where({
      "vh.voucher_type_code": "GRN_IN",
      "vh.status": "APPROVED",
      "stn.status": "APPROVED",
    })
    .whereRaw("vh.voucher_date between ? and ?", [filters.from, filters.to]);

  if (filters.sourceBranchIds.length) {
    query = query.whereIn("stn.branch_id", filters.sourceBranchIds);
  }
  if (filters.destinationBranchIds.length) {
    query = query.whereIn("sth.dest_branch_id", filters.destinationBranchIds);
  }

  query = query.whereRaw(`${stockTypeExpr} = ?`, [filters.stockType]);

  applyWhereInRaw(query, groupExpr, filters.productGroupIds);
  applyWhereInRaw(query, subgroupExpr, filters.productSubgroupIds);
  if (filters.stockType !== STOCK_TYPES.rawMaterial) {
    applyWhereInRaw(query, articleExpr, filters.articleIds);
  }

  if (filters.stockItemIds.length) {
    if (filters.stockType === STOCK_TYPES.rawMaterial) {
      query = query.whereIn("vl.item_id", filters.stockItemIds);
    } else {
      query = query.whereIn("vl.sku_id", filters.stockItemIds);
    }
  }

  if (hasTransferReasonColumn && filters.transferReasons.length) {
    applyWhereInRaw(query, transferReasonExpr, filters.transferReasons);
  }

  const rows = await query
    .orderBy("vh.voucher_no", "asc")
    .orderBy("vl.line_no", "asc");

  const mappedRows = (rows || [])
    .map((row) => {
      const meta =
        row?.line_meta && typeof row.line_meta === "object"
          ? row.line_meta
          : {};
      const stockType = resolveTransferLineStockType(row, meta);
      if (stockType !== filters.stockType) return null;
      const lineStockStatus = resolveTransferLineFgStatus({ row, meta });
      if (
        !shouldIncludeTransferLineByStockStatus({
          filters,
          stockType,
          lineStockStatus,
        })
      ) {
        return null;
      }

      const itemLabel = resolveTransferLineLabel(row);
      const quantities = resolveTransferInQuantities({ row, meta, stockType });
      const rate = resolveTransferDisplayRate({ row, meta, stockType });
      return {
        mode: TRANSFER_REPORT_MODES.in,
        voucherId: Number(row?.voucher_id || 0) || null,
        voucherNo: Number(row?.voucher_no || 0) || null,
        movementDate: String(row?.movement_date || row?.voucher_date || ""),
        billNo: String(row?.bill_book_no || "").trim() || "-",
        sourceBranchId: Number(row?.source_branch_id || 0) || null,
        sourceBranchName: String(row?.source_branch_name || "").trim() || "-",
        destinationBranchId: Number(row?.destination_branch_id || 0) || null,
        destinationBranchName:
          String(row?.destination_branch_name || "").trim() || "-",
        transferReason: String(row?.transfer_reason || "")
          .trim()
          .toUpperCase(),
        itemLabel,
        unitLabel:
          String(
            meta?.uom_code || row?.uom_code || row?.uom_name || "",
          ).trim() || "-",
        expectedQty: quantities.expectedQty,
        receivedQty: quantities.receivedQty,
        rejectedQty: quantities.rejectedQty,
        varianceQty: quantities.varianceQty,
        rate,
        amount: toAmount(row?.amount, 2),
        // A work-in-process dispatch is an SFG/FG line like any other, so without this the
        // report shows half-made pairs as ordinary finished stock.
        isWipTransfer: row?.is_wip_transfer === true,
        wipStageName: String(row?.wip_stage_name || "").trim(),
        stockStatus: lineStockStatus,
      };
    })
    .filter(Boolean);

  const statusByVoucherId = new Map();
  mappedRows.forEach((row) => {
    const voucherId = Number(row?.voucherId || 0);
    if (!voucherId) return;
    const current = Boolean(statusByVoucherId.get(voucherId));
    const next =
      current ||
      deriveTransferInStatus({
        rejectedQty: row.rejectedQty,
        varianceQty: row.varianceQty,
      }) === TRANSFER_REPORT_STATUSES.partiallyApproved;
    statusByVoucherId.set(voucherId, next);
  });

  const withStatus = mappedRows
    .map((row) => {
      const hasPartial = Boolean(
        statusByVoucherId.get(Number(row?.voucherId || 0)),
      );
      const transferStatus = hasPartial
        ? TRANSFER_REPORT_STATUSES.partiallyApproved
        : TRANSFER_REPORT_STATUSES.approved;
      return {
        ...row,
        transferStatus,
      };
    })
    .filter((row) => {
      if (!filters.transferStatus) return true;
      return row.transferStatus === filters.transferStatus;
    });

  // Merge pending STN_OUT transfers (not yet received) into the IN report.
  // Filter by transferStatus if set — skip pending rows when filter excludes them.
  const showPending = !filters.transferStatus || filters.transferStatus === TRANSFER_REPORT_STATUSES.pending;
  let allRows = withStatus;
  if (showPending) {
    const pendingRows = await loadStockTransferPendingForInRows({
      filters,
      hasTransferReasonColumn,
      hasBillBookNoColumn,
      hasWipColumns,
    });
    allRows = [...withStatus, ...pendingRows];
  }

  return sortStockTransferRows({ rows: allRows, filters });
};

const buildDefaultStockTransferReportData = ({
  includeSourceBranchColumn = true,
  includeDestinationBranchColumn = true,
} = {}) => ({
  rows: [],
  summaryRows: [],
  includeSourceBranchColumn: Boolean(includeSourceBranchColumn),
  includeDestinationBranchColumn: Boolean(includeDestinationBranchColumn),
  totals: {
    rowCount: 0,
    amount: 0,
    pendingCount: 0,
    partiallyApprovedCount: 0,
    approvedCount: 0,
    qtyOut: 0,
    expectedQty: 0,
    receivedQty: 0,
    rejectedQty: 0,
    varianceQty: 0,
  },
});

const getInventoryStockTransferReportPageData = async ({ req, input = {} }) => {
  const filters = parseStockTransferReportFilters({ req, input });
  const canAllBranches = userCanFilterAllBranches(
    req,
    "stock_transfer_report",
  );

  const [
    hasTransferRefColumn,
    hasTransferReasonColumn,
    hasBillBookNoColumn,
    hasWipColumns,
    branches,
    productGroupsByType,
    productSubgroupsByType,
    articlesByType,
    stockItemsByType,
  ] = await Promise.all([
    hasInventoryColumn("stock_transfer_out_header", "transfer_ref_no"),
    hasInventoryColumn("stock_transfer_out_header", "transfer_reason"),
    hasInventoryColumn("stock_transfer_out_header", "bill_book_no"),
    hasInventoryColumn("stock_transfer_out_header", "is_wip_transfer"),
    loadBranchOptions(req, canAllBranches),
    loadProductGroupOptionsByType(),
    loadProductSubgroupOptionsByType(),
    loadStockMovementArticleOptionsByType(),
    loadStockMovementItemsByType(filters.locale),
  ]);
  const transferReasonOptions = await loadTransferReasonOptions({
    hasTransferReasonColumn,
  });

  const productGroups = Array.isArray(productGroupsByType[filters.stockType])
    ? productGroupsByType[filters.stockType]
    : [];
  const productSubgroups = Array.isArray(
    productSubgroupsByType[filters.stockType],
  )
    ? productSubgroupsByType[filters.stockType]
    : [];
  const articles =
    filters.stockType === STOCK_TYPES.rawMaterial
      ? []
      : Array.isArray(articlesByType[filters.stockType])
        ? articlesByType[filters.stockType]
        : [];
  const allStockItems = Array.isArray(stockItemsByType[filters.stockType])
    ? stockItemsByType[filters.stockType]
    : [];
  const stockItems =
    filters.stockType === STOCK_TYPES.rawMaterial || !filters.articleIds.length
      ? allStockItems
      : allStockItems.filter((item) =>
          filters.articleIds.includes(Number(item.item_id || 0)),
        );

  const sanitizeSelectedIds = (selectedIds, allowedRows) => {
    if (!Array.isArray(selectedIds) || !selectedIds.length) return [];
    const allowed = new Set(
      (allowedRows || [])
        .map((row) => Number(row?.id || 0))
        .filter((id) => Number.isInteger(id) && id > 0),
    );
    return selectedIds.filter((id) => allowed.has(Number(id)));
  };

  const safeSourceBranchIds = sanitizeSelectedIds(
    filters.sourceBranchIds,
    branches,
  );
  if (safeSourceBranchIds.length !== filters.sourceBranchIds.length) {
    filters.invalidFilterInput = true;
  }
  filters.sourceBranchIds = safeSourceBranchIds;

  const safeDestinationBranchIds = sanitizeSelectedIds(
    filters.destinationBranchIds,
    branches,
  );
  if (safeDestinationBranchIds.length !== filters.destinationBranchIds.length) {
    filters.invalidFilterInput = true;
  }
  filters.destinationBranchIds = safeDestinationBranchIds;

  const safeProductGroupIds = sanitizeSelectedIds(
    filters.productGroupIds,
    productGroups,
  );
  if (safeProductGroupIds.length !== filters.productGroupIds.length) {
    filters.invalidFilterInput = true;
  }
  filters.productGroupIds = safeProductGroupIds;

  const safeProductSubgroupIds = sanitizeSelectedIds(
    filters.productSubgroupIds,
    productSubgroups,
  );
  if (safeProductSubgroupIds.length !== filters.productSubgroupIds.length) {
    filters.invalidFilterInput = true;
  }
  filters.productSubgroupIds = safeProductSubgroupIds;

  if (filters.stockType === STOCK_TYPES.rawMaterial) {
    filters.articleIds = [];
  } else {
    const safeArticleIds = sanitizeSelectedIds(filters.articleIds, articles);
    if (safeArticleIds.length !== filters.articleIds.length) {
      filters.invalidFilterInput = true;
    }
    filters.articleIds = safeArticleIds;
  }

  const safeStockItemIds = sanitizeSelectedIds(
    filters.stockItemIds,
    stockItems,
  );
  if (safeStockItemIds.length !== filters.stockItemIds.length) {
    filters.invalidFilterInput = true;
  }
  filters.stockItemIds = safeStockItemIds;

  const allowedReasonSet = new Set(
    (transferReasonOptions || [])
      .map((entry) =>
        String(entry?.value || "")
          .trim()
          .toUpperCase(),
      )
      .filter(Boolean),
  );
  filters.transferReasons = (filters.transferReasons || []).filter((value) =>
    allowedReasonSet.has(
      String(value || "")
        .trim()
        .toUpperCase(),
    ),
  );

  const options = {
    sourceBranches: branches,
    destinationBranches: branches,
    productGroups,
    productSubgroups,
    articles,
    stockItems,
    productGroupsByType,
    productSubgroupsByType,
    articlesByType,
    stockItemsByType,
    stockTypes: [
      { value: STOCK_TYPES.finished, labelKey: "finished" },
      { value: STOCK_TYPES.semiFinished, labelKey: "semi_finished" },
      { value: STOCK_TYPES.rawMaterial, labelKey: "raw_materials" },
    ],
    stockStatusOptions: [
      { value: TRANSFER_STOCK_STATUS_FILTERS.all, labelKey: "all" },
      { value: TRANSFER_STOCK_STATUS_FILTERS.packed, labelKey: "packed" },
      { value: TRANSFER_STOCK_STATUS_FILTERS.loose, labelKey: "loose" },
    ],
    transferStatusOptions: [
      { value: "", labelKey: "all" },
      { value: TRANSFER_REPORT_STATUSES.pending, labelKey: "pending" },
      {
        value: TRANSFER_REPORT_STATUSES.partiallyApproved,
        labelKey: "partially_approved",
      },
      { value: TRANSFER_REPORT_STATUSES.approved, labelKey: "approved" },
    ],
    transferModes: [
      { value: TRANSFER_REPORT_MODES.out, labelKey: "transfer_out" },
      { value: TRANSFER_REPORT_MODES.in, labelKey: "transfer_in" },
      { value: TRANSFER_REPORT_MODES.inTransit, labelKey: "in_transit" },
    ],
    orderByOptions: [
      { value: TRANSFER_REPORT_ORDER_BY_TYPES.branch, labelKey: "branch" },
      {
        value: TRANSFER_REPORT_ORDER_BY_TYPES.voucher,
        labelKey: "voucher_no",
      },
      { value: TRANSFER_REPORT_ORDER_BY_TYPES.sku, labelKey: "sku" },
    ],
    reportTypeOptions: [
      { value: VIEW_TYPES.details, labelKey: "details" },
      { value: VIEW_TYPES.summary, labelKey: "summary" },
    ],
    transferReasonOptions,
  };

  const effectiveSourceBranchCount =
    filters.sourceBranchIds.length || (options?.sourceBranches || []).length;
  const effectiveDestinationBranchCount =
    filters.destinationBranchIds.length ||
    (options?.destinationBranches || []).length;
  const includeSourceBranchColumn = effectiveSourceBranchCount !== 1;
  const includeDestinationBranchColumn = effectiveDestinationBranchCount !== 1;

  if (!filters.reportLoaded) {
    return {
      filters,
      options,
      reportData: buildDefaultStockTransferReportData({
        includeSourceBranchColumn,
        includeDestinationBranchColumn,
      }),
    };
  }

  let detailRows;
  if (filters.mode === TRANSFER_REPORT_MODES.in) {
    detailRows = await loadStockTransferInRows({
      filters,
      hasTransferReasonColumn,
      hasBillBookNoColumn,
      hasWipColumns,
    });
  } else if (filters.mode === TRANSFER_REPORT_MODES.inTransit) {
    // Same dispatched-but-unreceived set the IN report folds in as "Pending", shown on its own
    // so the stock sitting in the destination's IN_TRANSIT bucket is visible somewhere.
    detailRows = sortStockTransferRows({
      rows: await loadStockTransferPendingForInRows({
        filters,
        hasTransferReasonColumn,
        hasBillBookNoColumn,
        hasWipColumns,
        rowMode: TRANSFER_REPORT_MODES.inTransit,
      }),
      filters,
    });
  } else {
    detailRows = await loadStockTransferOutRows({
      filters,
      hasTransferRefColumn,
      hasTransferReasonColumn,
      hasBillBookNoColumn,
      hasWipColumns,
    });
  }

  const summaryRows = buildStockTransferSummaryRows({
    rows: detailRows,
    filters,
  });
  const totals = buildStockTransferTotals({ rows: detailRows, filters });

  return {
    filters,
    options,
    reportData: {
      rows: detailRows,
      summaryRows,
      totals,
      includeSourceBranchColumn,
      includeDestinationBranchColumn,
    },
  };
};

const parseLedgerFilters = ({ req, input = {} }) => {
  const canAllBranches = userCanFilterAllBranches(req, "stock_ledger");
  const { today, defaultFrom } = getDefaultLedgerDateRange();
  const parsedFrom = parseDateFilter(
    input.from_date || input.fromDate,
    defaultFrom,
  );
  const parsedTo = parseDateFilter(input.to_date || input.toDate, today);
  const stockType = normalizeStockType(input.stock_type || input.stockType);
  const stockStatus =
    stockType === STOCK_TYPES.finished
      ? normalizeStockStatus(input.stock_status || input.stockStatus)
      : null;
  const stockItemMode =
    stockType === STOCK_TYPES.finished &&
    String(input.stock_item_mode || input.stockItemMode || "SKU").trim().toUpperCase() === "ARTICLE"
      ? "ARTICLE"
      : "SKU";

  let from = parsedFrom.value;
  let to = parsedTo.value;
  let invalidDateRange = false;
  if (from > to) {
    from = defaultFrom;
    to = today;
    invalidDateRange = true;
  }

  const reportLoaded = toBoolean(input.load_report || input.loadReport, false);
  const rawFrom = String(input.from_date || input.fromDate || "").trim();
  const rawTo = String(input.to_date || input.toDate || "").trim();

  const stockItemId = toPositiveInt(
    input.stock_item_id ||
      input.stockItemId ||
      input.sku_id ||
      input.skuId ||
      input.item_id ||
      input.itemId,
  );

  const missingDateRange = reportLoaded && (!rawFrom || !rawTo);
  const missingStockItem = reportLoaded && !stockItemId;

  return {
    reportLoaded,
    locale: String(req?.locale || "en").toLowerCase(),
    from,
    to,
    stockType,
    stockStatus,
    stockItemMode,
    unitId: toPositiveInt(input.unit_id || input.unitId),
    stockItemId,
    branchIds: normalizeBranchFilter({ req, input, canAllBranches }),
    canFilterAllBranches: canAllBranches,
    missingDateRange,
    missingStockItem,
    invalidFromDate: Boolean(parsedFrom.provided && !parsedFrom.valid),
    invalidToDate: Boolean(parsedTo.provided && !parsedTo.valid),
    invalidDateRange,
    invalidFilterInput: Boolean(
      (parsedFrom.provided && !parsedFrom.valid) ||
      (parsedTo.provided && !parsedTo.valid) ||
      invalidDateRange,
    ),
  };
};

const loadLedgerStockItemsForType = async (stockType, locale = "en") => {
  if (stockType === STOCK_TYPES.rawMaterial) {
    const rows = await knex("erp.items as i")
      .select("i.id", localizedNameSelect("i", "name", locale))
      .where({ "i.is_active": true, "i.item_type": "RM" })
      .orderBy("i.name", "asc");

    return rows.map((row) => ({
      id: Number(row.id),
      label: String(row.name || "").trim(),
    }));
  }

  const skuCategories = getSkuCategoriesFromStockType(stockType);
  if (!skuCategories.length) return [];

  const rows = await knex("erp.skus as s")
    .join("erp.variants as v", "v.id", "s.variant_id")
    .join("erp.items as i", "i.id", "v.item_id")
    .select(
      "s.id",
      "s.sku_code",
      localizedNameSelect("i", "item_name", locale),
    )
    .where({ "s.is_active": true, "i.is_active": true })
    .whereIn("i.item_type", skuCategories)
    .orderBy("i.name", "asc")
    .orderBy("s.sku_code", "asc");

  return rows.map((row) => {
    const skuCode = String(row.sku_code || "").trim();
    const itemName = String(row.item_name || "").trim();
    return {
      id: Number(row.id),
      label:
        skuCode && itemName
          ? `${skuCode} - ${itemName}`
          : skuCode || itemName || "-",
    };
  });
};

const loadLedgerStockItemsByType = async (locale = "en") => {
  const [finished, semiFinished, rawMaterial] = await Promise.all([
    loadLedgerStockItemsForType(STOCK_TYPES.finished, locale),
    loadLedgerStockItemsForType(STOCK_TYPES.semiFinished, locale),
    loadLedgerStockItemsForType(STOCK_TYPES.rawMaterial, locale),
  ]);

  return {
    [STOCK_TYPES.finished]: finished,
    [STOCK_TYPES.semiFinished]: semiFinished,
    [STOCK_TYPES.rawMaterial]: rawMaterial,
  };
};

const loadLedgerFinishedArticles = async (locale = "en") => {
  const rows = await knex("erp.items as i")
    .select("i.id", localizedNameSelect("i", "name", locale))
    .where({ "i.is_active": true, "i.item_type": "FG" })
    .orderBy("i.name", "asc");
  return rows.map((row) => ({ id: Number(row.id), label: String(row.name || "").trim() }));
};

const applyStockLedgerBaseFilters = ({
  query,
  filters,
  stockItemId,
  packedFlagSql,
}) => {
  query.where({
    "sl.stock_state": "ON_HAND",
    "sl.category": filters.stockType,
  });

  if (filters.branchIds.length) {
    query.whereIn("sl.branch_id", filters.branchIds);
  }

  if (filters.stockType === STOCK_TYPES.rawMaterial) {
    query.where("sl.item_id", stockItemId);
  } else if (filters.stockType === STOCK_TYPES.finished && filters.stockItemMode === "ARTICLE") {
    query.whereIn(
      "sl.sku_id",
      knex("erp.skus as s")
        .join("erp.variants as v", "v.id", "s.variant_id")
        .select("s.id")
        .where("v.item_id", stockItemId),
    );
  } else {
    query.where("sl.sku_id", stockItemId);
  }

  if (filters.stockType === STOCK_TYPES.finished) {
    if (filters.stockStatus === STOCK_STATUS_TYPES.loose) {
      query.whereRaw(`${packedFlagSql} = false`);
    } else {
      query.whereRaw(`${packedFlagSql} = true`);
    }
  }

  return query;
};

// Some of what the ledger "Details" cell reads was added by later migrations
// (erp.dcv_line only exists once the multi-department DCV migration has run),
// so a DB that has not run them must not break the whole report.
let stockLedgerDetailColumnSupportPromise = null;
const loadStockLedgerDetailColumnSupport = () => {
  if (!stockLedgerDetailColumnSupportPromise) {
    const hasColumn = (table, column) =>
      knex.schema
        .withSchema("erp")
        .hasColumn(table, column)
        .catch(() => false);
    const hasTable = (table) =>
      knex.schema
        .withSchema("erp")
        .hasTable(table)
        .catch(() => false);
    stockLedgerDetailColumnSupportPromise = Promise.all([
      hasColumn("voucher_header", "remarks_ur"),
      hasColumn("purchase_return_header_ext", "notes"),
      hasTable("dcv_line"),
    ])
      .then(([remarksUr, purchaseReturnNotes, dcvLine]) => ({
        remarksUr,
        purchaseReturnNotes,
        dcvLine,
      }))
      .catch(() => ({
        remarksUr: false,
        purchaseReturnNotes: false,
        dcvLine: false,
      }));
  }
  return stockLedgerDetailColumnSupportPromise;
};

// The voucher cell shows the raw type code (DCV, STN_OUT, ...) because that is
// what users read on the printed voucher, but a code alone does not say what
// the movement WAS. These labels sit under it. They exist because the
// erp.voucher_type names are either module-blind ("Department Completion
// Voucher (DCV)" never says "production") or just a longer spelling of the
// code; any type not listed here falls back to its voucher_type name.
const STOCK_LEDGER_VOUCHER_TYPE_LABELS = Object.freeze({
  DCV: {
    key: "voucher_kind_production_completion",
    fallback: "Production Completion",
  },
  CONSUMP: {
    key: "voucher_kind_production_consumption",
    fallback: "Production Consumption",
  },
  LABOUR_PROD: {
    key: "voucher_kind_production_labour",
    fallback: "Production Labour",
  },
  PROD_PLAN: {
    key: "voucher_kind_production_plan",
    fallback: "Production Plan",
  },
  LOSS: { key: "voucher_kind_abnormal_loss", fallback: "Abnormal Loss" },
  STN_OUT: {
    key: "voucher_kind_branch_transfer_out",
    fallback: "Branch Transfer (Sent)",
  },
  GRN_IN: {
    key: "voucher_kind_branch_transfer_in",
    fallback: "Branch Transfer (Received)",
  },
  STOCK_COUNT_ADJ: {
    key: "voucher_kind_stock_count",
    fallback: "Stock Count Adjustment",
  },
  OPENING_STOCK: {
    key: "voucher_kind_opening_stock",
    fallback: "Opening Stock",
  },
  PI: { key: "voucher_kind_purchase_invoice", fallback: "Purchase Invoice" },
  PR: { key: "voucher_kind_purchase_return", fallback: "Purchase Return" },
  SALES_VOUCHER: { key: "voucher_kind_sale", fallback: "Sale" },
  SALES_ORDER: { key: "voucher_kind_sales_order", fallback: "Sales Order" },
  RDV: {
    key: "voucher_kind_returnable_dispatch",
    fallback: "Returnable Dispatch",
  },
  RRV: {
    key: "voucher_kind_returnable_receipt",
    fallback: "Returnable Receipt",
  },
});

// Every stock-moving voucher type keeps its narrative somewhere different:
// a reason code (stock count, abnormal loss, returnable dispatch), a reason
// enum (purchase return), free-text notes (stock count, incoming transfer,
// purchase invoice/return), a per-line return reason (sales return), or just
// voucher_header.remarks. The Details cell shows whichever ones the row has,
// so the ledger explains WHY the stock moved.
//
// It leads with the COUNTERPARTY — the branch a transfer went to, the customer
// or supplier, the production department — because that is what the voucher
// number hides: "STN_OUT-237" does not say which branch received the goods.
//
// Segments are returned untranslated-but-tagged: { text } is DB text rendered
// as-is, { key } is a translation key the view resolves, and
// { labelKey, labelFallback, text } is a translated label in front of DB text
// (never call t() on a DB-stored label).
const buildStockLedgerDetailSegments = (row, locale) => {
  if (Number(row?.movement_qty) === 0 && Math.abs(Number(row?.value || 0)) > 0) {
    return [{ key: "stock_value_adjustment" }];
  }
  const segments = [];
  const seen = new Set();

  const pushText = (value) => {
    const text = String(value || "").trim();
    if (!text || seen.has(text)) return;
    seen.add(text);
    segments.push({ text });
  };

  const pushLabeled = (labelKey, labelFallback, value) => {
    const text = String(value || "").trim();
    if (!text) return;
    const dedupeKey = `${labelKey} ${text}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    segments.push({ labelKey, labelFallback, text });
  };

  const voucherTypeCode = String(row?.voucher_type_code || "")
    .trim()
    .toUpperCase();

  // Transfers: the Branch column shows the branch this row belongs to, so the
  // half worth spelling out is the OTHER end plus the bill book the goods
  // travelled on.
  if (voucherTypeCode === "STN_OUT") {
    pushLabeled("sent_to", "Sent to", row?.transfer_dest_branch);
    pushLabeled("bill_book_no", "Bill Book No", row?.transfer_bill_no);
  } else if (voucherTypeCode === "GRN_IN") {
    pushLabeled("received_from", "Received from", row?.transfer_source_branch);
    if (Number(row?.transfer_source_voucher_no || 0) > 0) {
      pushLabeled(
        "against_voucher",
        "Against",
        `STN_OUT-${row.transfer_source_voucher_no}`,
      );
    }
    pushLabeled("bill_book_no", "Bill Book No", row?.transfer_source_bill_no);
  }

  // Production: which department/labour completed the stock, and — for the
  // consumption voucher the completion generates — which DCV it belongs to.
  pushLabeled("department", "Department", row?.production_department);
  pushLabeled("labour", "Labour", row?.production_labour);
  if (Number(row?.source_production_voucher_no || 0) > 0) {
    pushLabeled(
      "against_voucher",
      "Against",
      `DCV-${row.source_production_voucher_no}`,
    );
  }

  pushLabeled(
    "customer",
    "Customer",
    row?.sales_customer_name || row?.sales_walkin_customer,
  );
  pushLabeled(
    "supplier",
    "Supplier",
    row?.purchase_supplier_name || row?.purchase_return_supplier_name,
  );
  pushLabeled("party", "Party", row?.returnable_party_name);

  const purchaseReturnReason = String(row?.purchase_return_reason || "")
    .trim()
    .toLowerCase();
  if (purchaseReturnReason) {
    segments.push({ key: `return_reason_${purchaseReturnReason}` });
  }

  pushText(row?.stock_count_reason);
  pushText(row?.loss_reason);
  pushText(row?.returnable_reason);
  pushText(row?.sales_return_reason);

  pushText(row?.stock_count_notes);
  pushText(row?.transfer_receive_notes);
  pushText(localizePurchaseNote(row?.purchase_invoice_notes, locale));
  pushText(localizePurchaseNote(row?.purchase_return_notes, locale));

  pushText(localizePurchaseNote(row?.voucher_remarks, locale));

  return segments;
};

const buildDefaultStockLedgerReportData = () => ({
  rows: [],
  totals: {
    openingQty: 0,
    openingValue: 0,
    inQty: 0,
    outQty: 0,
    inValue: 0,
    outValue: 0,
    closingQty: 0,
    closingValue: 0,
    openingQtyConverted: {},
    inQtyConverted: {},
    outQtyConverted: {},
    closingQtyConverted: {},
  },
});

const loadStockLedgerRows = async ({
  filters,
  stockItemId,
  selectedUnitId = null,
  selectedUnitLabel = "",
  conversionUnits = [],
  uomContext = null,
  selectedBaseUomId = null,
}) => {
  const packedFlagSql = FG_PACKED_FLAG_SQL;
  const qtyColumnSql =
    filters.stockType === STOCK_TYPES.rawMaterial
      ? "COALESCE(sl.qty, 0)"
      : "COALESCE(sl.qty_pairs, 0)";
  const signedQtySql = `CASE WHEN sl.direction = 1 THEN ${qtyColumnSql} ELSE -${qtyColumnSql} END`;
  const signedValueSql = "COALESCE(sl.value, 0)";

  let openingQuery = knex("erp.stock_ledger as sl")
    .leftJoin("erp.voucher_line as vl", "vl.id", "sl.voucher_line_id")
    .leftJoin("erp.sales_line as sln", "sln.voucher_line_id", "vl.id")
    .leftJoin("erp.production_line as pl", "pl.voucher_line_id", "vl.id")
    .select(knex.raw(`COALESCE(SUM(${signedQtySql}), 0) as opening_qty`))
    .select(knex.raw(`COALESCE(SUM(${signedValueSql}), 0) as opening_value`))
    .where("sl.txn_date", "<", filters.from);

  openingQuery = applyStockLedgerBaseFilters({
    query: openingQuery,
    filters,
    stockItemId,
    packedFlagSql,
  });

  const openingRow = await openingQuery.first();
  const selectedUnitFactor = selectedUnitId
    ? getConversionFactor({
        graph: uomContext?.graph,
        fromUomId: selectedBaseUomId,
        toUomId: selectedUnitId,
      }) || 0
    : 1;
  if (!(selectedUnitFactor > 0)) {
    return buildDefaultStockLedgerReportData();
  }

  const openingQty = toQuantity(
    Number(openingRow?.opening_qty || 0) * Number(selectedUnitFactor),
    3,
  );
  const openingValue = toAmount(openingRow?.opening_value, 2);

  const detailColumnSupport = await loadStockLedgerDetailColumnSupport();

  const voucherRemarksSql = localizedNarrativeSql({
    locale: filters.locale,
    hasRemarksUr: detailColumnSupport.remarksUr,
  });

  let txnQuery = knex("erp.stock_ledger as sl")
    .join("erp.voucher_header as vh", "vh.id", "sl.voucher_header_id")
    .join("erp.voucher_type as vt", "vt.code", "vh.voucher_type_code")
    .leftJoin("erp.voucher_line as vl", "vl.id", "sl.voucher_line_id")
    .leftJoin("erp.sales_line as sln", "sln.voucher_line_id", "vl.id")
    .leftJoin("erp.production_line as pl", "pl.voucher_line_id", "vl.id")
    .leftJoin("erp.branches as b", "b.id", "sl.branch_id")
    // Voucher narrative sources for the Details cell (all 1:1 on voucher_id).
    .leftJoin("erp.stock_count_header as sch", "sch.voucher_id", "vh.id")
    .leftJoin("erp.reason_codes as scrc", "scrc.id", "sch.reason_code_id")
    .leftJoin("erp.abnormal_loss_header as alh", "alh.voucher_id", "vh.id")
    .leftJoin("erp.reason_codes as alrc", "alrc.id", "alh.reason_code_id")
    .leftJoin("erp.grn_in_header as gih", "gih.voucher_id", "vh.id")
    .leftJoin(
      "erp.purchase_invoice_header_ext as pih",
      "pih.voucher_id",
      "vh.id",
    )
    .leftJoin("erp.purchase_return_header_ext as prh", "prh.voucher_id", "vh.id")
    .leftJoin("erp.rgp_outward as rgo", "rgo.voucher_id", "vh.id")
    // An RRV carries no party/reason of its own — both live on the RDV it
    // returns against.
    .leftJoin("erp.rgp_inward as rgi", "rgi.voucher_id", "vh.id")
    .leftJoin(
      "erp.rgp_outward as rgo2",
      "rgo2.voucher_id",
      "rgi.rgp_out_voucher_id",
    )
    .leftJoin("erp.rgp_reason_registry as rgr", function () {
      this.on(
        "rgr.code",
        "=",
        knex.raw("COALESCE(rgo.reason_code, rgo2.reason_code)"),
      );
    })
    .leftJoin("erp.return_reasons as srr", "srr.id", "sln.return_reason_id")
    // Counterparty sources for the Details cell.
    .leftJoin("erp.stock_transfer_out_header as sto", "sto.voucher_id", "vh.id")
    .leftJoin("erp.branches as stob", "stob.id", "sto.dest_branch_id")
    .leftJoin(
      "erp.voucher_header as srcvh",
      "srcvh.id",
      "gih.against_stn_out_id",
    )
    .leftJoin("erp.branches as srcb", "srcb.id", "srcvh.branch_id")
    .leftJoin(
      "erp.stock_transfer_out_header as srcsto",
      "srcsto.voucher_id",
      "gih.against_stn_out_id",
    )
    .leftJoin("erp.consumption_header as coh", "coh.voucher_id", "vh.id")
    .leftJoin(
      "erp.voucher_header as prodvh",
      "prodvh.id",
      "coh.source_production_id",
    )
    .leftJoin("erp.sales_header as shd", "shd.voucher_id", "vh.id")
    .leftJoin("erp.parties as scp", "scp.id", "shd.customer_party_id")
    .leftJoin("erp.parties as pip", "pip.id", "pih.supplier_party_id")
    .leftJoin("erp.parties as prp", "prp.id", "prh.supplier_party_id")
    .leftJoin("erp.parties as rgpp", function () {
      this.on(
        "rgpp.id",
        "=",
        knex.raw("COALESCE(rgo.vendor_party_id, rgo2.vendor_party_id)"),
      );
    })
    .select(
      "sl.id",
      "sl.txn_date",
      "sl.direction",
      "sl.unit_cost",
      "sl.value",
      "sl.branch_id",
      localizedNameSelect("b", "branch_name", filters.locale),
      "vh.id as voucher_header_id",
      "vh.voucher_no",
      "vh.voucher_type_code",
      localizedNameSelect("vt", "voucher_type_name", filters.locale),
      "scrc.name as stock_count_reason",
      "sch.notes as stock_count_notes",
      "alrc.name as loss_reason",
      "gih.notes as transfer_receive_notes",
      knex.raw(`CASE WHEN NULLIF(BTRIM(pih.notes), '') = NULLIF(BTRIM(vh.remarks), '')
        THEN ${voucherRemarksSql} ELSE pih.notes END as purchase_invoice_notes`),
      "prh.reason as purchase_return_reason",
      "rgr.name as returnable_reason",
      localizedTextSelect(
        "srr",
        "description",
        "sales_return_reason",
        filters.locale,
      ),
      localizedNameSelect("stob", "transfer_dest_branch", filters.locale),
      "sto.bill_book_no as transfer_bill_no",
      localizedNameSelect("srcb", "transfer_source_branch", filters.locale),
      "srcvh.voucher_no as transfer_source_voucher_no",
      "srcsto.bill_book_no as transfer_source_bill_no",
      "prodvh.voucher_no as source_production_voucher_no",
      localizedNameSelect("scp", "sales_customer_name", filters.locale),
      "shd.customer_name as sales_walkin_customer",
      localizedNameSelect("pip", "purchase_supplier_name", filters.locale),
      localizedNameSelect(
        "prp",
        "purchase_return_supplier_name",
        filters.locale,
      ),
      localizedNameSelect("rgpp", "returnable_party_name", filters.locale),
    )
    .select(knex.raw(`${voucherRemarksSql} as voucher_remarks`))
    .select(knex.raw(`${qtyColumnSql} as movement_qty`))
    .whereBetween("sl.txn_date", [filters.from, filters.to]);

  if (detailColumnSupport.purchaseReturnNotes) {
    txnQuery = txnQuery.select(knex.raw(`CASE WHEN NULLIF(BTRIM(prh.notes), '') = NULLIF(BTRIM(vh.remarks), '')
      THEN ${voucherRemarksSql} ELSE prh.notes END as purchase_return_notes`));
  }

  // A DCV can complete several departments in one voucher, each worked by a
  // different labour, so the department that produced THIS ledger row lives on
  // erp.dcv_line. dcv_header only holds the first one — it is the fallback
  // for a DB that has not run the multi-department migration yet.
  txnQuery = txnQuery.leftJoin(
    "erp.dcv_header as dch",
    "dch.voucher_id",
    "vh.id",
  );
  if (detailColumnSupport.dcvLine) {
    txnQuery = txnQuery
      .leftJoin("erp.dcv_line as dcl", "dcl.voucher_line_id", "vl.id")
      .leftJoin("erp.departments as dcd", function () {
        this.on(
          "dcd.id",
          "=",
          knex.raw("COALESCE(dcl.dept_id, dch.dept_id)"),
        );
      })
      .leftJoin("erp.labours as dclb", function () {
        this.on(
          "dclb.id",
          "=",
          knex.raw("COALESCE(dcl.labour_id, dch.labour_id)"),
        );
      });
  } else {
    txnQuery = txnQuery
      .leftJoin("erp.departments as dcd", "dcd.id", "dch.dept_id")
      .leftJoin("erp.labours as dclb", "dclb.id", "dch.labour_id");
  }
  txnQuery = txnQuery.select(
    localizedNameSelect("dcd", "production_department", filters.locale),
    localizedNameSelect("dclb", "production_labour", filters.locale),
  );

  if (filters.stockType === STOCK_TYPES.rawMaterial) {
    txnQuery = txnQuery
      .join("erp.items as i", "i.id", "sl.item_id")
      .leftJoin("erp.colors as c", "c.id", "sl.color_id")
      .leftJoin("erp.sizes as sz", "sz.id", "sl.size_id")
      .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
      .select(
        localizedNameSelect("i", "item_name", filters.locale),
        localizedNameSelect("c", "color_name", filters.locale),
        localizedNameSelect("sz", "size_name", filters.locale),
        "u.code as unit_code",
        localizedNameSelect("u", "unit_name", filters.locale),
      );
  } else {
    txnQuery = txnQuery
      .join("erp.skus as s", "s.id", "sl.sku_id")
      .join("erp.variants as v", "v.id", "s.variant_id")
      .join("erp.items as i", "i.id", "v.item_id")
      .leftJoin("erp.uom as u", "u.id", "i.base_uom_id")
      .select(
        "s.sku_code",
        localizedNameSelect("i", "item_name", filters.locale),
        "u.code as unit_code",
        localizedNameSelect("u", "unit_name", filters.locale),
      )
      .select(knex.raw(`${packedFlagSql} as is_packed`));
  }

  txnQuery = applyStockLedgerBaseFilters({
    query: txnQuery,
    filters,
    stockItemId,
    packedFlagSql,
  });

  const txnRows = await txnQuery
    .orderBy("sl.txn_date", "asc")
    .orderBy("sl.id", "asc");

  let runningQty = openingQty;
  let runningValue = openingValue;
  let inQtyTotal = 0;
  let outQtyTotal = 0;
  let inValueTotal = 0;
  let outValueTotal = 0;

  const rows = txnRows.map((row) => {
    const direction = Number(row?.direction) === -1 ? -1 : 1;
    const movementQty = toQuantity(
      Number(row?.movement_qty || 0) * Number(selectedUnitFactor),
      3,
    );
    const movementValueSigned = toAmount(row?.value, 2);
    const inQty = direction === 1 ? movementQty : 0;
    const outQty = direction === -1 ? movementQty : 0;
    const inValue =
      direction === 1 ? toAmount(Math.abs(movementValueSigned), 2) : 0;
    const outValue =
      direction === -1 ? toAmount(Math.abs(movementValueSigned), 2) : 0;

    runningQty = toQuantity(
      runningQty + (direction === 1 ? movementQty : -movementQty),
      3,
    );
    runningValue = toAmount(runningValue + movementValueSigned, 2);
    inQtyTotal = toQuantity(inQtyTotal + inQty, 3);
    outQtyTotal = toQuantity(outQtyTotal + outQty, 3);
    inValueTotal = toAmount(inValueTotal + inValue, 2);
    outValueTotal = toAmount(outValueTotal + outValue, 2);

    const convertedQuantities = {
      inQty: {},
      outQty: {},
      runningQty: {},
    };

    (conversionUnits || []).forEach((unit) => {
      const targetUomId = toPositiveInt(unit?.id);
      if (!targetUomId || !uomContext?.graph) return;
      const factor =
        getConversionFactor({
          graph: uomContext.graph,
          fromUomId: selectedBaseUomId,
          toUomId: targetUomId,
        }) || 0;
      if (!(factor > 0)) {
        convertedQuantities.inQty[targetUomId] = 0;
        convertedQuantities.outQty[targetUomId] = 0;
        convertedQuantities.runningQty[targetUomId] = 0;
        return;
      }
      convertedQuantities.inQty[targetUomId] = toQuantity(inQty * factor, 3);
      convertedQuantities.outQty[targetUomId] = toQuantity(outQty * factor, 3);
      convertedQuantities.runningQty[targetUomId] = toQuantity(
        runningQty * factor,
        3,
      );
    });

    const voucherTypeCode = String(row?.voucher_type_code || "").trim();
    const voucherTypeName = String(row?.voucher_type_name || "").trim();
    const voucherKindLabel =
      STOCK_LEDGER_VOUCHER_TYPE_LABELS[voucherTypeCode.toUpperCase()] || null;

    return {
      id: Number(row?.id || 0),
      txnDate: String(row?.txn_date || ""),
      voucherTypeCode,
      voucherTypeName,
      // The view resolves the key and falls back to the English wording, then
      // to the DB voucher_type name for any type not in the curated map.
      voucherKindKey: voucherKindLabel?.key || "",
      voucherKindFallback: voucherKindLabel?.fallback || voucherTypeName,
      voucherNo: Number(row?.voucher_no || 0) || null,
      voucherHeaderId: Number(row?.voucher_header_id || 0) || null,
      branchId: Number(row?.branch_id || 0) || null,
      branchName: String(row?.branch_name || "").trim(),
      itemName: String(row?.item_name || "").trim(),
      skuCode: String(row?.sku_code || "").trim(),
      colorName: String(row?.color_name || "").trim(),
      sizeName: String(row?.size_name || "").trim(),
      detailSegments: buildStockLedgerDetailSegments(row, filters.locale),
      unitLabel: (selectedUnitLabel
        ? localizeReportUnit(selectedUnitLabel, null, filters.locale)
        : localizeReportUnit(row?.unit_code, row?.unit_name, filters.locale)) || "-",
      stockStatus:
        filters.stockType === STOCK_TYPES.finished
          ? row?.is_packed
            ? STOCK_STATUS_TYPES.packed
            : STOCK_STATUS_TYPES.loose
          : null,
      unitCost: toAmount(row?.unit_cost, 6),
      inQty,
      outQty,
      inValue,
      outValue,
      runningQty,
      runningValue,
      convertedQuantities,
    };
  });

  const openingQtyConverted = {};
  const inQtyConverted = {};
  const outQtyConverted = {};
  const closingQtyConverted = {};
  (conversionUnits || []).forEach((unit) => {
    const targetUomId = toPositiveInt(unit?.id);
    if (!targetUomId || !uomContext?.graph) return;
    const factor =
      getConversionFactor({
        graph: uomContext.graph,
        fromUomId: selectedBaseUomId,
        toUomId: targetUomId,
      }) || 0;
    if (!(factor > 0)) {
      openingQtyConverted[targetUomId] = 0;
      inQtyConverted[targetUomId] = 0;
      outQtyConverted[targetUomId] = 0;
      closingQtyConverted[targetUomId] = 0;
      return;
    }
    openingQtyConverted[targetUomId] = toQuantity(openingQty * factor, 3);
    inQtyConverted[targetUomId] = toQuantity(inQtyTotal * factor, 3);
    outQtyConverted[targetUomId] = toQuantity(outQtyTotal * factor, 3);
    closingQtyConverted[targetUomId] = toQuantity(runningQty * factor, 3);
  });

  return {
    rows,
    totals: {
      openingQty,
      openingValue,
      inQty: inQtyTotal,
      outQty: outQtyTotal,
      inValue: inValueTotal,
      outValue: outValueTotal,
      closingQty: runningQty,
      closingValue: runningValue,
      openingQtyConverted,
      inQtyConverted,
      outQtyConverted,
      closingQtyConverted,
    },
  };
};

const loadLedgerSelectedBaseUomId = async ({ stockType, stockItemId, stockItemMode = "SKU" }) => {
  if (!toPositiveInt(stockItemId)) return null;

  if (stockType === STOCK_TYPES.rawMaterial) {
    const row = await knex("erp.items as i")
      .select("i.base_uom_id")
      .where({ "i.id": stockItemId })
      .first();
    return toPositiveInt(row?.base_uom_id);
  }

  if (stockType === STOCK_TYPES.finished && stockItemMode === "ARTICLE") {
    const article = await knex("erp.items as i")
      .select("i.base_uom_id")
      .where({ "i.id": stockItemId })
      .first();
    return toPositiveInt(article?.base_uom_id);
  }

  const row = await knex("erp.skus as s")
    .join("erp.variants as v", "v.id", "s.variant_id")
    .join("erp.items as i", "i.id", "v.item_id")
    .select("i.base_uom_id")
    .where({ "s.id": stockItemId })
    .first();
  return toPositiveInt(row?.base_uom_id);
};

const getInventoryStockLedgerReportPageData = async ({ req, input = {} }) => {
  const canAllBranches = userCanFilterAllBranches(req, "stock_ledger");
  const filters = parseLedgerFilters({ req, input });

  const [branches, stockItemsByType, finishedArticles, unitOptions] = await Promise.all([
    loadBranchOptions(req, canAllBranches),
    loadLedgerStockItemsByType(filters.locale),
    loadLedgerFinishedArticles(filters.locale),
    loadUnitOptions(filters.stockType),
  ]);
  const conversionUnits = resolvePackedConversionUnits({
    filters,
    unitOptions,
  });
  const selectedUnit = resolveSemifinishedUnitSelection({
    filters,
    unitOptions,
  });
  if (
    filters.stockType === STOCK_TYPES.semiFinished &&
    filters.unitId &&
    !selectedUnit.unitId
  ) {
    filters.invalidFilterInput = true;
  }
  filters.unitId = selectedUnit.unitId;
  filters.unitLabel = selectedUnit.unitLabel;

  const stockItemsForType = Array.isArray(stockItemsByType[filters.stockType])
    ? stockItemsByType[filters.stockType]
    : [];
  const stockItems = filters.stockType === STOCK_TYPES.finished && filters.stockItemMode === "ARTICLE"
    ? finishedArticles
    : stockItemsForType;
  const stockItemMap = new Map(
    stockItems.map((item) => [
      Number(item.id),
      String(item.label || "").trim(),
    ]),
  );

  let selectedStockItemId = filters.stockItemId;
  if (selectedStockItemId && !stockItemMap.has(Number(selectedStockItemId))) {
    selectedStockItemId = null;
    filters.invalidFilterInput = true;
    filters.missingStockItem = Boolean(filters.reportLoaded);
  }

  filters.stockItemId = selectedStockItemId;
  filters.stockItemLabel = selectedStockItemId
    ? String(stockItemMap.get(Number(selectedStockItemId)) || "").trim()
    : "";

  const options = {
    branches,
    stockItems,
    stockItemsByType,
    finishedArticles,
    unitOptions,
    conversionUnits,
    stockTypes: [
      { value: STOCK_TYPES.finished, labelKey: "finished" },
      { value: STOCK_TYPES.semiFinished, labelKey: "semi_finished" },
      { value: STOCK_TYPES.rawMaterial, labelKey: "raw_materials" },
    ],
    stockStatuses: [
      { value: STOCK_STATUS_TYPES.packed, labelKey: "packed" },
      { value: STOCK_STATUS_TYPES.loose, labelKey: "loose" },
    ],
  };

  if (!filters.reportLoaded) {
    return {
      filters,
      options,
      reportData: buildDefaultStockLedgerReportData(),
    };
  }

  const validationErrors = [];
  if (filters.missingDateRange)
    validationErrors.push("stock_ledger_error_select_date_range");
  if (filters.missingStockItem)
    validationErrors.push("stock_ledger_error_select_stock_item");
  filters.validationErrors = validationErrors;

  if (validationErrors.length) {
    return {
      filters,
      options,
      reportData: buildDefaultStockLedgerReportData(),
    };
  }

  const selectedBaseUomId = await loadLedgerSelectedBaseUomId({
    stockType: filters.stockType,
    stockItemId: selectedStockItemId,
    stockItemMode: filters.stockItemMode,
  });
  const uomContext =
    conversionUnits.length || selectedUnit.unitId
      ? await loadUomContext()
      : null;

  const reportData = await loadStockLedgerRows({
    filters,
    stockItemId: selectedStockItemId,
    selectedUnitId: selectedUnit.unitId,
    selectedUnitLabel: selectedUnit.unitLabel,
    conversionUnits,
    uomContext,
    selectedBaseUomId,
  });

  return {
    filters,
    options,
    reportData,
  };
};

const getInventoryStockAmountReportPageData = async ({ req, input = {} }) =>
  getInventoryStockReportPageData({
    req,
    input,
    includeAmounts: true,
    scopeKey: "stock_amount",
  });

const getInventoryStockBalancesReportPageData = async ({ req, input = {} }) =>
  getInventoryStockReportPageData({
    req,
    input,
    includeAmounts: false,
    // Stock Balances is governed by the "stock_quantity" REPORT scope (see the
    // route's requirePermission and report-utils.ejs path→scope mapping).
    scopeKey: "stock_quantity",
  });

// =============================================================================
// Stock Count Accuracy Report
// -----------------------------------------------------------------------------
// Trends how closely blind physical counts matched the system, over a chosen
// period grain (week/month/year), split by category (FG/SFG/RM). Surfaces the
// trade-off between total unit (dozen) difference and total cost difference so a
// few expensive misses read differently from many cheap ones.
//
// Source: APPROVED STOCK_COUNT_ADJ vouchers with reason PHYSICAL_COUNT.
//   - Counted-vs-expected qty: erp.stock_count_line (authoritative).
//   - Point-in-time cost of the difference: erp.stock_ledger.value / unit_cost.
// =============================================================================

const STOCK_COUNT_ACCURACY_GRAINS = Object.freeze({
  week: "week",
  month: "month",
  year: "year",
});
const STOCK_COUNT_ACCURACY_CATEGORY_ALL = "ALL";
const STOCK_COUNT_VOUCHER_CODE = "STOCK_COUNT_ADJ";
const PHYSICAL_COUNT_REASON_CODE = "PHYSICAL_COUNT";
const PAIRS_PER_DOZEN = 12;
// How a line's difference (physical − system) is aggregated:
//  - net (default): signed sum — over-counts and under-counts offset each other,
//    matching the net adjustment shown on the count voucher's TOTAL row.
//  - absolute: sum of |difference| — over- and under-counts BOTH count as error,
//    nothing cancels. This is true counting accuracy.
const STOCK_COUNT_ACCURACY_BASES = Object.freeze({
  absolute: "absolute",
  net: "net",
});

const getDefaultStockCountAccuracyDateRange = () => {
  const now = new Date();
  const fromDate = new Date(now);
  fromDate.setMonth(fromDate.getMonth() - 12);
  return {
    today: toLocalDateOnly(now),
    defaultFrom: toLocalDateOnly(fromDate),
  };
};

const normalizeStockCountAccuracyGrain = (value) => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  if (normalized === STOCK_COUNT_ACCURACY_GRAINS.week) return "week";
  if (normalized === STOCK_COUNT_ACCURACY_GRAINS.year) return "year";
  return "month";
};

const normalizeStockCountAccuracyBasis = (value) => {
  const normalized = String(value || "")
    .trim()
    .toLowerCase();
  // Default is net (offsetting) so the report ties back to the count voucher's
  // TOTAL row; absolute (total mismatch) is opt-in via the filter.
  return normalized === STOCK_COUNT_ACCURACY_BASES.absolute
    ? STOCK_COUNT_ACCURACY_BASES.absolute
    : STOCK_COUNT_ACCURACY_BASES.net;
};

const normalizeStockCountAccuracyCategory = (value) => {
  const normalized = String(value || "")
    .trim()
    .toUpperCase();
  if (normalized === STOCK_TYPES.finished) return STOCK_TYPES.finished;
  if (normalized === STOCK_TYPES.semiFinished) return STOCK_TYPES.semiFinished;
  if (normalized === STOCK_TYPES.rawMaterial) return STOCK_TYPES.rawMaterial;
  return STOCK_COUNT_ACCURACY_CATEGORY_ALL;
};

const clampPercent = (value) => {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, numeric));
};

const computeAccuracyPercent = (absDiff, systemBase) => {
  const denominator = Math.abs(Number(systemBase || 0));
  const numerator = Math.abs(Number(absDiff || 0));
  if (denominator <= 0) return numerator > 0 ? 0 : 100;
  return clampPercent(100 - (numerator / denominator) * 100);
};

const categoryLabelKey = (category) => {
  if (category === STOCK_TYPES.finished) return "finished";
  if (category === STOCK_TYPES.semiFinished) return "semi_finished";
  if (category === STOCK_TYPES.rawMaterial) return "raw_materials";
  return "all";
};

const parseStockCountAccuracyFilters = ({ req, input = {} }) => {
  const canAllBranches = userCanFilterAllBranches(
    req,
    "stock_count_accuracy",
  );
  const { today, defaultFrom } = getDefaultStockCountAccuracyDateRange();
  const parsedFrom = parseDateFilter(
    input.from_date || input.fromDate,
    defaultFrom,
  );
  const parsedTo = parseDateFilter(input.to_date || input.toDate, today);

  let from = parsedFrom.value;
  let to = parsedTo.value;
  let invalidDateRange = false;
  if (from > to) {
    from = defaultFrom;
    to = today;
    invalidDateRange = true;
  }

  return {
    reportLoaded: toBoolean(input.load_report || input.loadReport, false),
    locale: String(req?.locale || "en").toLowerCase(),
    from,
    to,
    periodGrain: normalizeStockCountAccuracyGrain(
      input.period_grain || input.periodGrain,
    ),
    category: normalizeStockCountAccuracyCategory(
      input.category_filter || input.categoryFilter,
    ),
    valueBasis: normalizeStockCountAccuracyBasis(
      input.value_basis || input.valueBasis,
    ),
    branchIds: normalizeBranchFilter({ req, input, canAllBranches }),
    canFilterAllBranches: canAllBranches,
    invalidFromDate: Boolean(parsedFrom.provided && !parsedFrom.valid),
    invalidToDate: Boolean(parsedTo.provided && !parsedTo.valid),
    invalidDateRange,
    invalidFilterInput: Boolean(
      (parsedFrom.provided && !parsedFrom.valid) ||
        (parsedTo.provided && !parsedTo.valid) ||
        invalidDateRange,
    ),
  };
};

const formatStockCountAccuracyPeriodLabel = (periodStart, grain) => {
  const text = String(periodStart || "").trim();
  if (!text) return "-";
  if (grain === "year") return text.slice(0, 4);
  if (grain === "month") return text.slice(0, 7);
  return `W/C ${text}`; // week: week-commencing date
};

const getInventoryStockCountAccuracyReportPageData = async ({
  req,
  input = {},
}) => {
  const canAllBranches = userCanFilterAllBranches(
    req,
    "stock_count_accuracy",
  );
  const filters = parseStockCountAccuracyFilters({ req, input });
  const branches = await loadBranchOptions(req, canAllBranches);

  const options = {
    branches,
    periodGrains: [
      { value: STOCK_COUNT_ACCURACY_GRAINS.week, labelKey: "weekly" },
      { value: STOCK_COUNT_ACCURACY_GRAINS.month, labelKey: "monthly" },
      { value: STOCK_COUNT_ACCURACY_GRAINS.year, labelKey: "yearly" },
    ],
    categoryFilters: [
      { value: STOCK_COUNT_ACCURACY_CATEGORY_ALL, labelKey: "all" },
      { value: STOCK_TYPES.finished, labelKey: "finished" },
      { value: STOCK_TYPES.semiFinished, labelKey: "semi_finished" },
      { value: STOCK_TYPES.rawMaterial, labelKey: "raw_materials" },
    ],
    differenceBases: [
      {
        value: STOCK_COUNT_ACCURACY_BASES.net,
        labelKey: "difference_basis_net",
      },
      {
        value: STOCK_COUNT_ACCURACY_BASES.absolute,
        labelKey: "difference_basis_absolute",
      },
    ],
  };

  const emptyTotals = {
    linesCounted: 0,
    valueDifference: 0,
    qtyAccuracyPct: 100,
    valueAccuracyPct: 100,
  };
  const emptyReport = {
    rows: [],
    chart: {
      labels: [],
      qtyAccuracy: [],
      valueAccuracy: [],
      valueDifference: [],
    },
    totals: emptyTotals,
  };

  if (!filters.reportLoaded) {
    return { filters, options, reportData: emptyReport };
  }

  const grain = filters.periodGrain; // whitelisted to week/month/year
  const periodExpr = `date_trunc('${grain}', vh.voucher_date)`;

  // System (expected) qty in base units: RM decimal qty, SFG/FG integer pairs.
  const systemQtyBaseSql = `(CASE WHEN sch.item_type_scope = 'RM' THEN scl.system_qty_snapshot ELSE scl.system_qty_pairs_snapshot END)`;
  const physicalBaseSql = `(CASE WHEN sch.item_type_scope = 'RM' THEN scl.physical_qty ELSE scl.physical_qty_pairs END)`;
  const signedDiffBaseSql = `(${physicalBaseSql} - ${systemQtyBaseSql})`;
  const absDiffBaseSql = `ABS(${signedDiffBaseSql})`;
  // Value a unit at its market price, not WAC: FG/SFG use the SKU variant's
  // selling price (sale_rate, per pair); RM has no selling price (it is never
  // sold) so it falls back to its latest active purchase rate. Because price is
  // master data that exists for every line — matched or not — the value
  // denominator is exact and needs no ledger fallback.
  const unitPriceSql = `(CASE WHEN sch.item_type_scope = 'RM' THEN COALESCE(rmp.purchase_rate, 0) ELSE COALESCE(v.sale_rate, 0) END)`;

  // Representative RM purchase rate per item (rates are color/size-specific).
  const rmRate = knex("erp.rm_purchase_rates")
    .select("rm_item_id")
    .select(knex.raw("AVG(purchase_rate) as purchase_rate"))
    .where("is_active", true)
    .groupBy("rm_item_id");

  const raw = await knex({ vh: "erp.voucher_header" })
    .join({ vl: "erp.voucher_line" }, "vl.voucher_header_id", "vh.id")
    .join({ scl: "erp.stock_count_line" }, "scl.voucher_line_id", "vl.id")
    .join({ sch: "erp.stock_count_header" }, "sch.voucher_id", "vh.id")
    .join({ rc: "erp.reason_codes" }, "rc.id", "sch.reason_code_id")
    .leftJoin({ sk: "erp.skus" }, "sk.id", "vl.sku_id")
    .leftJoin({ v: "erp.variants" }, "v.id", "sk.variant_id")
    .leftJoin(rmRate.as("rmp"), "rmp.rm_item_id", "vl.item_id")
    .where("vh.voucher_type_code", STOCK_COUNT_VOUCHER_CODE)
    .where("vh.status", "APPROVED")
    .where("rc.code", PHYSICAL_COUNT_REASON_CODE)
    .whereBetween("vh.voucher_date", [filters.from, filters.to])
    .modify((qb) => {
      if (filters.branchIds.length) qb.whereIn("vh.branch_id", filters.branchIds);
      if (filters.category !== STOCK_COUNT_ACCURACY_CATEGORY_ALL) {
        qb.where("sch.item_type_scope", filters.category);
      }
    })
    .select(
      knex.raw(`to_char(${periodExpr}, 'YYYY-MM-DD') as period_start`),
      knex.raw("sch.item_type_scope as category"),
      knex.raw("COUNT(scl.voucher_line_id) as lines_counted"),
      knex.raw(`SUM(ABS(${systemQtyBaseSql})) as sum_system_qty_base`),
      knex.raw(`SUM(${absDiffBaseSql}) as sum_abs_diff_base`),
      knex.raw(`SUM(${signedDiffBaseSql}) as sum_net_diff_base`),
      knex.raw(`SUM(${absDiffBaseSql} * ${unitPriceSql}) as sum_abs_value_diff`),
      knex.raw(
        `SUM(${signedDiffBaseSql} * ${unitPriceSql}) as sum_net_value_diff`,
      ),
      knex.raw(
        `SUM(ABS(${systemQtyBaseSql}) * ${unitPriceSql}) as sum_system_value`,
      ),
    )
    .groupByRaw(`${periodExpr}, sch.item_type_scope`)
    .orderByRaw(`${periodExpr} ASC, sch.item_type_scope ASC`);

  // Net (default) sums the signed difference so over/under-counts offset,
  // matching the count voucher's TOTAL row; absolute sums |difference| so both
  // count as error. computeAccuracyPercent takes the magnitude of the numerator,
  // so a signed net value still yields a sane 0-100% accuracy.
  const useNet = filters.valueBasis === STOCK_COUNT_ACCURACY_BASES.net;

  const rows = [];
  const periodOrder = [];
  const periodAgg = new Map();
  const grandTotals = {
    linesCounted: 0,
    sumSystemQtyBase: 0,
    sumDiffBase: 0,
    valueDifference: 0,
    sumSystemValue: 0,
  };

  raw.forEach((entry) => {
    const category = String(entry.category || "").toUpperCase();
    const isPairBased =
      category === STOCK_TYPES.finished ||
      category === STOCK_TYPES.semiFinished;
    const divisor = isPairBased ? PAIRS_PER_DOZEN : 1;

    const linesCounted = Number(entry.lines_counted || 0);
    const sumSystemQtyBase = Number(entry.sum_system_qty_base || 0);
    const sumDiffBase = Number(
      (useNet ? entry.sum_net_diff_base : entry.sum_abs_diff_base) || 0,
    );
    const valueDifference = toAmount(
      (useNet ? entry.sum_net_value_diff : entry.sum_abs_value_diff) || 0,
      2,
    );
    const sumSystemValue = Number(entry.sum_system_value || 0);

    const periodStart = String(entry.period_start || "");
    const periodLabel = formatStockCountAccuracyPeriodLabel(periodStart, grain);

    rows.push({
      periodKey: periodStart,
      periodLabel,
      category,
      categoryLabelKey: categoryLabelKey(category),
      unitLabelKey: isPairBased ? "dozens" : "units",
      linesCounted,
      systemQtyDisplay: toQuantity(sumSystemQtyBase / divisor, 3),
      unitDiffDisplay: toQuantity(sumDiffBase / divisor, 3),
      qtyAccuracyPct: toAmount(
        computeAccuracyPercent(sumDiffBase, sumSystemQtyBase),
        2,
      ),
      valueDifference,
      valueAccuracyPct: toAmount(
        computeAccuracyPercent(valueDifference, sumSystemValue),
        2,
      ),
    });

    if (!periodAgg.has(periodStart)) {
      periodOrder.push(periodStart);
      periodAgg.set(periodStart, {
        periodLabel,
        sumSystemQtyBase: 0,
        sumDiffBase: 0,
        valueDifference: 0,
        sumSystemValue: 0,
      });
    }
    const agg = periodAgg.get(periodStart);
    agg.sumSystemQtyBase += sumSystemQtyBase;
    agg.sumDiffBase += sumDiffBase;
    agg.valueDifference += valueDifference;
    agg.sumSystemValue += sumSystemValue;

    grandTotals.linesCounted += linesCounted;
    grandTotals.sumSystemQtyBase += sumSystemQtyBase;
    grandTotals.sumDiffBase += sumDiffBase;
    grandTotals.valueDifference += valueDifference;
    grandTotals.sumSystemValue += sumSystemValue;
  });

  const chart = {
    labels: [],
    qtyAccuracy: [],
    valueAccuracy: [],
    valueDifference: [],
  };
  periodOrder.forEach((periodStart) => {
    const agg = periodAgg.get(periodStart);
    chart.labels.push(agg.periodLabel);
    chart.qtyAccuracy.push(
      toAmount(
        computeAccuracyPercent(agg.sumDiffBase, agg.sumSystemQtyBase),
        2,
      ),
    );
    chart.valueAccuracy.push(
      toAmount(
        computeAccuracyPercent(agg.valueDifference, agg.sumSystemValue),
        2,
      ),
    );
    chart.valueDifference.push(toAmount(agg.valueDifference, 2));
  });

  const totals = {
    linesCounted: grandTotals.linesCounted,
    valueDifference: toAmount(grandTotals.valueDifference, 2),
    qtyAccuracyPct: toAmount(
      computeAccuracyPercent(
        grandTotals.sumDiffBase,
        grandTotals.sumSystemQtyBase,
      ),
      2,
    ),
    valueAccuracyPct: toAmount(
      computeAccuracyPercent(
        grandTotals.valueDifference,
        grandTotals.sumSystemValue,
      ),
      2,
    ),
  };

  return { filters, options, reportData: { rows, chart, totals } };
};

module.exports = {
  STOCK_TYPES,
  RATE_TYPES,
  VIEW_TYPES,
  ALL_MULTI_FILTER_VALUE,
  getInventoryStockAmountReportPageData: withLatestPhysicalCounts(getInventoryStockAmountReportPageData, "stock_amount"),
  getInventoryStockBalancesReportPageData: withLatestPhysicalCounts(getInventoryStockBalancesReportPageData, "stock_quantity"),
  getInventoryStockLedgerReportPageData: withLatestPhysicalCounts(getInventoryStockLedgerReportPageData, "stock_ledger"),
  getInventoryStockMovementReportPageData: withLatestPhysicalCounts(getInventoryStockMovementReportPageData, "stock_item_activity"),
  getInventoryStockTransferReportPageData: withLatestPhysicalCounts(getInventoryStockTransferReportPageData, "stock_transfer_report"),
  getInventoryDeadStockReportPageData: withLatestPhysicalCounts(getInventoryDeadStockReportPageData, "dead_stock_report"),
  getInventoryStockCountAccuracyReportPageData,
  __test: {
    parseStockTransferReportFilters,
    userCanFilterAllBranches,
  },
};
