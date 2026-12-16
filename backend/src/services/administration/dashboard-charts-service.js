// Admin Home Dashboard — Section 3 analytics charts.
//
// Returns permission-gated datasets (null when the user lacks the scope).
// Query failures carry an explicit error marker rather than fake zero totals.
// Time-based charts honour the [from, to]
// range; snapshot charts (inventory status, receivables vs payables) ignore it.

const SALES_VOUCHER_CODE = "SALES_VOUCHER";
const { normalizeDateOnly } = require("../../utils/date-only");
const { HttpError } = require("../../middleware/errors/http-error");
const { createTaskQueue } = require("../../utils/task-queue");
const { resolveDashboardPeriod } = require("./dashboard-period-service");
const { buildLowStockMaterialsQuery } = require("./dashboard-inventory-service");
const { getProfitLossPeriods } = require("../financial/report-service");
const runChartQuery = createTaskQueue(4);

const toNumber = (value) => {
  const n = Number(value || 0);
  return Number.isFinite(n) ? n : 0;
};

const getCan = (canFn, scopeType, scopeKey, action = "view") => {
  if (typeof canFn !== "function") return false;
  try {
    return Boolean(canFn(scopeType, scopeKey, action));
  } catch (_e) {
    return false;
  }
};

// Admin Home analytics are always consolidated across ALL branches (admin-only),
// so branch scoping is intentionally a no-op — the active-branch selector must
// not change these charts.
const applyBranchScope = (_req, qb) => qb;

const safe = async (label, fallback, factory) => {
  try {
    return await runChartQuery(factory);
  } catch (err) {
    console.error("Error in DashboardChartsService:", { label, error: err?.message || err });
    return { ...fallback, error: true };
  }
};

// Build an ordered list of bucket keys between two ISO dates.
const buildBucketKeys = (fromKey, toKey, granularity) => {
  const keys = [];
  if (granularity === "day") {
    const cur = new Date(`${fromKey}T00:00:00Z`);
    const end = new Date(`${toKey}T00:00:00Z`);
    while (cur <= end) {
      keys.push(cur.toISOString().slice(0, 10));
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
  } else {
    const cur = new Date(`${fromKey.slice(0, 7)}-01T00:00:00Z`);
    const end = new Date(`${toKey.slice(0, 7)}-01T00:00:00Z`);
    while (cur <= end) {
      keys.push(cur.toISOString().slice(0, 7));
      cur.setUTCMonth(cur.getUTCMonth() + 1);
    }
  }
  return keys;
};

// day granularity for spans up to ~2 months, otherwise month.
const resolveGranularity = (fromKey, toKey) => {
  const from = new Date(fromKey);
  const to = new Date(toKey);
  const spanDays = Math.round((to - from) / 86400000);
  return spanDays <= 62 ? "day" : "month";
};

const loadDashboardCharts = async ({ knex, req, can, from, to }) => {
  const range = resolveRange({ period: "custom", from, to });
  const fromKey = range.from;
  const toKey = range.to;
  const snapshotKey = resolveDashboardPeriod().today;
  const granularity = resolveGranularity(fromKey, toKey);
  const pgFmt = granularity === "day" ? "YYYY-MM-DD" : "YYYY-MM";
  const bucketKeys = buildBucketKeys(fromKey, toKey, granularity);
  const dayMs = 86400000;
  const rangeDays = Math.round((Date.parse(toKey) - Date.parse(fromKey)) / dayMs) + 1;
  const previous = {
    from: new Date(Date.parse(fromKey) - rangeDays * dayMs).toISOString().slice(0, 10),
    to: new Date(Date.parse(fromKey) - dayMs).toISOString().slice(0, 10),
  };

  const canSales = getCan(can, "REPORT", "sales_report");
  const canPurchase = getCan(can, "REPORT", "purchase_report");
  const canRevenue = getCan(can, "REPORT", "profit_and_loss");
  const canFinancial = canRevenue || getCan(can, "REPORT", "expense_trends");
  const canProduction = getCan(can, "REPORT", "production_report");
  const canInventory =
    getCan(can, "REPORT", "stock_quantity") || getCan(can, "REPORT", "stock_ledger");
  const canCustomerBalances = getCan(can, "REPORT", "customer_balances");
  const canSupplierBalances = getCan(can, "REPORT", "supplier_balances");

  const approvedVoucherScope = (qb) => {
    qb.leftJoin("erp.gl_batch as gb", "gb.id", "ge.batch_id")
      .leftJoin("erp.voucher_header as vh", "vh.id", "gb.source_voucher_id")
      .where(function approvedOrManual() {
        this.whereNull("vh.id").orWhere("vh.status", "APPROVED");
      });
  };

  const mapBuckets = (rows, valueField = "v") => {
    const byKey = new Map();
    for (const r of rows) byKey.set(String(r.k), toNumber(r[valueField]));
    return bucketKeys.map((k) => toNumber(byKey.get(k) || 0));
  };

  // Share the P&L result across charts; never calculate profit from procurement.
  let profitPeriods;
  const loadProfitPeriods = () => profitPeriods ??= getProfitLossPeriods(
    { from: fromKey, to: toKey }, { db: knex, bucketFormat: pgFmt },
  );

  // voucher_line.amount is signed on returns; sales_line.total_amount is always
  // positive. Use the same signed source the sales voucher actually stores.
  const salesLines = () => knex("erp.voucher_line as vl")
    .join("erp.voucher_header as vh", "vh.id", "vl.voucher_header_id")
    .where({ "vh.voucher_type_code": SALES_VOUCHER_CODE, "vh.status": "APPROVED", "vl.line_kind": "SKU" })
    .whereBetween("vh.voucher_date", [fromKey, toKey])
    .timeout(12000, { cancel: true });
  let salesBucketRows;
  const salesBuckets = () => salesBucketRows ??= salesLines()
    .groupByRaw(`to_char(vh.voucher_date, '${pgFmt}')`)
    .select(knex.raw(`to_char(vh.voucher_date, '${pgFmt}') as k`))
    .select(knex.raw("COALESCE(SUM(vl.amount),0) as v"))
    .then((rows) => rows);

  // ---- 1) Monthly Sales Trend (sales voucher net amount) ------------------
  const salesTrend = () =>
    safe("salesTrend", { labels: bucketKeys, values: [] }, async () => {
      const rows = await salesBuckets();
      return { labels: bucketKeys, values: mapBuckets(rows), hasData: rows.length > 0 };
    });

  // ---- 1b) Sales vs purchase invoice value (accrual activity, not cash) ----
  // Sales = approved SALES_VOUCHER line net amount; Purchase = approved PI line
  // amount. Each series is gated independently and returns [] when the viewer
  // lacks the scope, so the renderer draws whichever series it has.
  const salesVsPurchase = () =>
    safe("salesVsPurchase", { labels: bucketKeys, sales: [], purchase: [] }, async () => {
      const salesRowsP = canSales
        ? salesBuckets()
        : Promise.resolve([]);
      const purchaseRowsP = canPurchase
        ? knex("erp.voucher_line as vl")
            .join("erp.voucher_header as vh", "vh.id", "vl.voucher_header_id")
            .where("vh.voucher_type_code", "PI")
            .where("vh.status", "APPROVED")
            .whereBetween("vh.voucher_date", [fromKey, toKey])
            .modify((qb) => applyBranchScope(req, qb, "vh.branch_id"))
            .groupByRaw(`to_char(vh.voucher_date, '${pgFmt}')`)
            .select(knex.raw(`to_char(vh.voucher_date, '${pgFmt}') as k`))
            .select(knex.raw("COALESCE(SUM(vl.amount),0) as v"))
            .timeout(12000, { cancel: true })
        : Promise.resolve([]);
      const [salesRows, purchaseRows] = await Promise.all([salesRowsP, purchaseRowsP]);
      return {
        labels: bucketKeys,
        sales: canSales ? mapBuckets(salesRows) : [],
        purchase: canPurchase ? mapBuckets(purchaseRows) : [],
        hasData: salesRows.length > 0 || purchaseRows.length > 0,
      };
    });

  // The profitability chart uses the exact same components as the P&L report.
  // Expense-only viewers receive no sales, COGS or profit series.
  const revenueVsExpenses = () =>
    safe("revenueVsExpenses", { labels: bucketKeys, revenue: [], cogs: [], expense: [], netProfitBeforeTax: [] }, async () => {
      if (canRevenue) {
        const periods = await loadProfitPeriods();
        return {
          labels: bucketKeys,
          revenue: bucketKeys.map((key) => periods.get(key)?.netSales ?? 0),
          cogs: bucketKeys.map((key) => periods.get(key)?.cogs ?? 0),
          expense: bucketKeys.map((key) => {
            const p = periods.get(key);
            return p ? Number((p.operatingExpenses + p.otherExpenses + p.financeCost + p.inventoryAdjustments).toFixed(2)) : 0;
          }),
          netProfitBeforeTax: bucketKeys.map((key) => periods.get(key)?.netProfitBeforeTax ?? 0),
          hasData: periods.size > 0,
        };
      }
      const rows = await knex("erp.gl_entry as ge")
        .join("erp.accounts as a", "a.id", "ge.account_id")
        .join("erp.account_groups as ag", "ag.id", "a.subgroup_id")
        .modify(approvedVoucherScope)
        .where("ag.account_type", "EXPENSE")
        .whereBetween("ge.entry_date", [fromKey, toKey])
        .modify((qb) => applyBranchScope(req, qb, "ge.branch_id"))
        .groupByRaw(`to_char(ge.entry_date, '${pgFmt}')`)
        .select(knex.raw(`to_char(ge.entry_date, '${pgFmt}') as k`))
        .select(knex.raw("COALESCE(SUM(CASE WHEN ag.account_type='EXPENSE' THEN COALESCE(ge.dr,0)-COALESCE(ge.cr,0) ELSE 0 END),0) as exp"))
        .timeout(12000, { cancel: true });
      return {
        labels: bucketKeys,
        revenue: [], cogs: [], netProfitBeforeTax: [],
        expense: mapBuckets(rows, "exp"),
        hasData: rows.length > 0,
      };
    });

  const profitTrend = () =>
    safe("profitTrend", { labels: bucketKeys, grossProfit: [], netProfitBeforeTax: [] }, async () => {
      const periods = await loadProfitPeriods();
      return {
        labels: bucketKeys,
        grossProfit: bucketKeys.map((key) => periods.get(key)?.grossProfit ?? 0),
        netProfitBeforeTax: bucketKeys.map((key) => periods.get(key)?.netProfitBeforeTax ?? 0),
        hasData: periods.size > 0,
      };
    });

  const topRawMaterials = () =>
    safe("topRawMaterials", { labels: [], labels_ur: [], values: [] }, async () => {
      // Match purchase report line values and the overview procurement KPI.
      // Assets, consumables, SFG, drafts and returns are outside this ranking.
      const rows = await knex("erp.voucher_line as vl")
        .join("erp.voucher_header as vh", "vh.id", "vl.voucher_header_id")
        .join("erp.items as i", "i.id", "vl.item_id")
        .where({ "vh.status": "APPROVED", "vh.voucher_type_code": "PI", "vl.line_kind": "ITEM", "i.item_type": "RM" })
        .whereBetween("vh.voucher_date", [fromKey, toKey])
        .groupBy("i.id", "i.code", "i.name", "i.name_ur")
        .select("i.id", "i.code", "i.name", "i.name_ur")
        .sum("vl.amount as value")
        .havingRaw("SUM(vl.amount) > 0")
        .orderBy("value", "desc").orderBy("i.id", "asc")
        .limit(10).timeout(12000, { cancel: true });
      return {
        labels: rows.map((row) => [row.code, row.name].filter(Boolean).join(' · ')),
        labels_ur: rows.map((row) => [row.code, row.name_ur || row.name].filter(Boolean).join(' · ')),
        itemIds: rows.map((row) => Number(row.id)),
        values: rows.map((row) => toNumber(row.value)),
        hasData: rows.length > 0,
      };
    });

  const loadComparison = () => safe("comparison", {}, async () => {
    const [sales, purchases, profit] = await Promise.all([
      canSales ? knex("erp.voucher_line as vl")
        .join("erp.voucher_header as vh", "vh.id", "vl.voucher_header_id")
        .where({ "vh.voucher_type_code": SALES_VOUCHER_CODE, "vh.status": "APPROVED", "vl.line_kind": "SKU" })
        .whereBetween("vh.voucher_date", [previous.from, previous.to])
        .sum("vl.amount as value").first().timeout(12000, { cancel: true }) : null,
      canPurchase ? knex("erp.voucher_line as vl")
        .join("erp.voucher_header as vh", "vh.id", "vl.voucher_header_id")
        .where({ "vh.voucher_type_code": "PI", "vh.status": "APPROVED" })
        .whereBetween("vh.voucher_date", [previous.from, previous.to])
        .sum("vl.amount as value").first().timeout(12000, { cancel: true }) : null,
      canRevenue ? getProfitLossPeriods({ from: previous.from, to: previous.to }, { db: knex }) : null,
    ]);
    return { sales: sales ? toNumber(sales.value) : null,
      purchases: purchases ? toNumber(purchases.value) : null,
      profitSales: profit ? toNumber(profit.get(undefined)?.netSales) : null,
      netProfit: profit ? toNumber(profit.get(undefined)?.netProfitBeforeTax) : null };
  });

  // ---- 3) Production by Stage (horizontal bar) ----------------------------
  const productionByStage = () =>
    safe("productionByStage", { labels: [], labels_ur: [], values: [] }, async () => {
      // Stage throughput comes from DCVs, as in the production control report.
      // FG completion vouchers are a separate operation and must not double it.
      const rows = await knex("erp.voucher_line as vl")
        .join("erp.voucher_header as vh", "vh.id", "vl.voucher_header_id")
        .join("erp.dcv_header as dh", "dh.voucher_id", "vh.id")
        .leftJoin("erp.dcv_line as dl", "dl.voucher_line_id", "vl.id")
        .leftJoin("erp.production_stages as ps", "ps.id", knex.raw("COALESCE(dl.stage_id, dh.stage_id)"))
        .where({ "vh.voucher_type_code": "DCV", "vh.status": "APPROVED", "vl.line_kind": "SKU" })
        .whereBetween("vh.voucher_date", [fromKey, toKey])
        .groupBy("ps.id", "ps.name", "ps.name_ur")
        .select("ps.name", "ps.name_ur")
        .select(knex.raw("COALESCE(SUM(COALESCE(NULLIF(vl.meta->>'total_pairs','')::numeric, CASE WHEN UPPER(COALESCE(vl.meta->>'unit','')) = 'DZN' THEN vl.qty * 12 ELSE vl.qty END)),0) as v"))
        .orderBy("v", "desc")
        .orderBy("ps.id", "asc")
        .timeout(12000, { cancel: true });
      return {
        labels: rows.map((r) => r.name),
        labels_ur: rows.map((r) => r.name_ur || r.name),
        values: rows.map((r) => toNumber(r.v)),
      };
    });

  // ---- 4) Inventory Status (separate count bars, current snapshot) --------
  const inventoryStatus = () =>
    safe("inventoryStatus", { available: 0, lowStock: 0, outOfStock: 0 }, async () => {
      const stock = knex("erp.stock_balance_sku")
        .where("stock_state", "ON_HAND").groupBy("sku_id")
        .select("sku_id").sum("qty_pairs as qty");
      const skuAgg = await knex("erp.skus as s")
        .join("erp.variants as v", "v.id", "s.variant_id")
        .join("erp.items as i", "i.id", "v.item_id")
        .leftJoin(stock.as("sb"), "sb.sku_id", "s.id")
        .where({ "s.is_active": true, "i.is_active": true })
        .whereIn("i.item_type", ["FG", "SFG"])
        .select(
          knex.raw("COUNT(*) FILTER (WHERE COALESCE(sb.qty,0) > 0) as available"),
          knex.raw("COUNT(*) FILTER (WHERE COALESCE(sb.qty,0) <= 0) as out_of_stock"),
        )
        .first().timeout(12000, { cancel: true });

      const lowRows = await buildLowStockMaterialsQuery(knex);

      return {
        available: toNumber(skuAgg?.available),
        lowStock: lowRows.length,
        outOfStock: toNumber(skuAgg?.out_of_stock),
      };
    });

  // ---- 5) Top 10 Selling Products ----------------------------------------
  const rankProducts = (groupByArticle = false) =>
    safe(
      groupByArticle ? "topProductsByArticle" : "topProducts",
      { labels: [], values: [], byDozens: { labels: [], values: [] } },
      async () => {
        const salesOnly = "COALESCE(vl.meta->>'movement_kind','SALE') = 'SALE'";
        const totals = salesLines().join("erp.skus as s", "s.id", "vl.sku_id");
        if (groupByArticle) {
          totals.join("erp.variants as v", "v.id", "s.variant_id")
            .join("erp.items as i", "i.id", "v.item_id")
            .groupBy("i.id", "i.code")
            .select("i.id as product_id", "i.code as label");
        } else {
          totals.groupBy("s.id", "s.sku_code")
            .select("s.id as product_id", "s.sku_code as label");
        }

        // Return-only products can rank by net amount. A null dozen total
        // sorts after all sold products and is excluded from the volume list.
        totals.select(
          knex.raw("COALESCE(SUM(vl.amount),0) as amount"),
          knex.raw(`SUM(COALESCE(NULLIF(vl.meta->>'total_pairs', '')::numeric, vl.qty, 0)) FILTER (WHERE ${salesOnly}) / 12.0 as dozens`),
        );
        const ranked = knex.from(totals.as("totals")).select(
          "label", "amount", "dozens",
          knex.raw("ROW_NUMBER() OVER (ORDER BY amount DESC, label, product_id) as amount_rank"),
          knex.raw("ROW_NUMBER() OVER (ORDER BY dozens DESC NULLS LAST, label, product_id) as dozen_rank"),
        );
        const rows = await knex.from(ranked.as("ranked"))
          .where("amount_rank", "<=", 10)
          .orWhere((qb) => qb.where("dozen_rank", "<=", 10).whereNotNull("dozens"))
          .orderBy("amount_rank")
          .timeout(12000, { cancel: true });
        const amountRows = rows.filter((r) => r.amount_rank <= 10);
        const dozenRows = rows.filter((r) => r.dozens != null && r.dozen_rank <= 10)
          .sort((a, b) => a.dozen_rank - b.dozen_rank);

        return {
          labels: amountRows.map((r) => r.label),
          values: amountRows.map((r) => toNumber(r.amount)),
          byDozens: {
            labels: dozenRows.map((r) => r.label),
            values: dozenRows.map((r) => Math.round(toNumber(r.dozens) * 10) / 10),
          },
        };
      },
    );

  const topProducts = async () => {
    const [bySku, byArticle] = await Promise.all([rankProducts(), rankProducts(true)]);
    return { ...bySku, byArticle };
  };

  // ---- 6) Receivables vs Payables (bar, snapshot) -------------------------
  const partyBalanceTotal = async (partyTypes, direction) => {
    const debitExpr = "COALESCE(ge.dr,0) - COALESCE(ge.cr,0)";
    const partySub = knex("erp.gl_entry as ge")
      .join("erp.parties as p", "p.id", "ge.party_id")
      .whereNotNull("ge.party_id")
      .whereRaw(
        `upper(coalesce(p.party_type::text,'')) in (${partyTypes.map(() => "?").join(",")})`,
        partyTypes,
      )
      .modify(approvedVoucherScope)
      .where("ge.entry_date", "<=", snapshotKey)
      .modify((qb) => applyBranchScope(req, qb, "ge.branch_id"))
      .groupBy("ge.party_id")
      .select("ge.party_id")
      .select(knex.raw(`SUM(${debitExpr}) as bal`));
    const row = await knex
      .from(partySub.as("pb"))
      .select(
        knex.raw(
          direction === "PAYABLE"
            ? "COALESCE(SUM(CASE WHEN pb.bal < 0 THEN -pb.bal ELSE 0 END),0) as value"
            : "COALESCE(SUM(CASE WHEN pb.bal > 0 THEN pb.bal ELSE 0 END),0) as value",
        ),
      )
      .first().timeout(12000, { cancel: true });
    return toNumber(row?.value);
  };

  const receivablesVsPayables = () =>
    safe("receivablesVsPayables", { receivable: null, payable: null }, async () => ({
      receivable: canCustomerBalances ? await partyBalanceTotal(["CUSTOMER", "BOTH"], "RECEIVABLE") : null,
      payable: canSupplierBalances ? await partyBalanceTotal(["SUPPLIER", "BOTH"], "PAYABLE") : null,
    }));

  const [
    salesTrendData,
    salesVsPurchaseData,
    revenueVsExpensesData,
    profitTrendData,
    productionByStageData,
    inventoryStatusData,
    topProductsData,
    receivablesVsPayablesData,
    topRawMaterialsData,
    comparison,
  ] = await Promise.all([
    canSales ? salesTrend() : Promise.resolve(null),
    canSales || canPurchase ? salesVsPurchase() : Promise.resolve(null),
    canFinancial ? revenueVsExpenses() : Promise.resolve(null),
    canRevenue ? profitTrend() : Promise.resolve(null),
    canProduction ? productionByStage() : Promise.resolve(null),
    canInventory ? inventoryStatus() : Promise.resolve(null),
    canSales ? topProducts() : Promise.resolve(null),
    canCustomerBalances || canSupplierBalances ? receivablesVsPayables() : Promise.resolve(null),
    canPurchase ? topRawMaterials() : Promise.resolve(null),
    loadComparison(),
  ]);

  const sum = (values) => Number((values || []).reduce((total, value) => total + toNumber(value), 0).toFixed(2));
  const summary = (value, oldValue) => ({ value, previous: oldValue,
    changePercent: oldValue === null || oldValue === 0 || value === null ? null
      : Number(((value - oldValue) / Math.abs(oldValue) * 100).toFixed(1)) });

  return {
    range: { from: fromKey, to: toKey, granularity, snapshotDate: snapshotKey, previous },
    comparisonUnavailable: Boolean(comparison.error),
    summary: {
      margin: { value: canRevenue && !revenueVsExpensesData?.error && sum(revenueVsExpensesData?.revenue) > 0
        ? Number((sum(profitTrendData?.netProfitBeforeTax) / sum(revenueVsExpensesData.revenue) * 100).toFixed(1)) : null,
        previous: !comparison.error && comparison.profitSales > 0 ? Number((comparison.netProfit / comparison.profitSales * 100).toFixed(1)) : null, changePercent: null },
      sales: summary(canSales && !salesTrendData?.error ? sum(salesTrendData?.values) : null,
        comparison.error ? null : comparison.sales ?? null),
      purchases: summary(canPurchase && !salesVsPurchaseData?.error ? sum(salesVsPurchaseData?.purchase) : null,
        comparison.error ? null : comparison.purchases ?? null),
      netProfit: summary(canRevenue && !profitTrendData?.error ? sum(profitTrendData?.netProfitBeforeTax) : null,
        comparison.error ? null : comparison.netProfit ?? null),
    },
    charts: {
      salesTrend: salesTrendData,
      salesVsPurchase: salesVsPurchaseData,
      revenueVsExpenses: revenueVsExpensesData,
      profitTrend: profitTrendData,
      productionByStage: productionByStageData,
      inventoryStatus: inventoryStatusData,
      topProducts: topProductsData,
      receivablesVsPayables: receivablesVsPayablesData,
      topRawMaterials: topRawMaterialsData,
    },
    generatedAt: new Date().toISOString(),
  };
};

// Resolve a preset period (or explicit from/to) into an ISO [from, to] range.
const resolveRange = ({ period = "last30", from, to, now = new Date() } = {}) => {
  const rolling = resolveDashboardPeriod({ now });
  const calendar = resolveDashboardPeriod({ mode: "calendar", now });
  if (period === "custom") {
    // Reject arrays, impossible dates and unbounded scans before building SQL
    // or allocating chart buckets. Never silently substitute a different range.
    if (typeof from !== "string" || typeof to !== "string" ||
        !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
        !normalizeDateOnly(from) || !normalizeDateOnly(to)) {
      throw new HttpError(400, "Invalid date range.");
    }
    const low = from <= to ? from : to;
    const high = from <= to ? to : from;
    if ((Date.parse(high) - Date.parse(low)) / 86400000 > 3660) {
      throw new HttpError(400, "Invalid date range.");
    }
    return { from: low, to: high, period };
  }
  switch (period) {
    case "today":
      return { from: rolling.today, to: rolling.today, period };
    case "yesterday":
      return { from: rolling.yesterday, to: rolling.yesterday, period };
    case "last7": return { ...rolling.week, period };
    case "week": return { ...calendar.week, period };
    case "year": return { from: `${rolling.today.slice(0, 4)}-01-01`, to: rolling.today, period };
    case "month":
      return { ...calendar.month, period };
    case "last30": return { ...rolling.month, period };
    default: throw new HttpError(400, "Invalid date range.");
  }
};

module.exports = {
  loadDashboardCharts,
  resolveRange,
};
