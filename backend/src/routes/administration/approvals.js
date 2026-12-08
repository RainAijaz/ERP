const express = require("express");
const knex = require("../../db/knex");
const { resolveApprovalVoucherLink } = require("../../services/administration/approval-voucher-link-service");
const { HttpError } = require("../../middleware/errors/http-error");
const { publicErrorMessage } = require("../../middleware/errors/friendly-error");
const { validateEmployeeApprovalConfiguration } = require("../../services/hr-payroll/employee-configuration-service");
const { validateLabourApprovalConfiguration } = require('../../services/hr-payroll/guaranteed-pay-service');
const {
  requirePermission,
} = require("../../middleware/access/role-permissions");
const { applyMasterDataChange } = require("../../utils/approval-applier");
const { supportsVoucherRemarksUr } = require("../../utils/localized-name");
const { voucherRemarksUpdateFields } = require("../../utils/voucher-urdu-text");
const { sendSkuRateNotification } = require("../../utils/sku-rate-notification");
const {
  sendVoucherPaymentNotifications,
} = require("../../utils/payment-notification");
const {
  postPartyOpeningBalance,
} = require("../../utils/party-opening-balance");
const { navConfig, getNavScopes } = require("../../utils/nav-config");
const {
  BASIC_INFO_ENTITY_TYPES,
  SCREEN_ENTITY_TYPES,
} = require("../../utils/approval-entity-map");
const {
  resolveApprovalPreview,
} = require("../../utils/approval-preview-registry");
const { notifyApprovalDecision } = require("../../utils/approval-events");
const {
  notifyApprovalDecisionInApp,
} = require("../../utils/in-app-notifications");
const {
  normalizeDecisionNote,
  resolveDecisionNoteText,
} = require("../../utils/approval-decision-notes");
const { setCookie } = require("../../middleware/utils/cookies");
const { UI_NOTICE_COOKIE } = require("../../middleware/core/ui-notice");
const { insertActivityLog } = require("../../utils/audit-log");
const {
  updateDcvSfgAvailabilityPolicyTx,
} = require("../../services/production/dcv-sfg-policy-service");
const {
  logPendingApprovalEditTx,
} = require("../../utils/approval-activity-log");
const {
  inferAction,
  parseEditedPayload,
  sanitizeEditedValues,
  getEditableKeys,
} = require("../../utils/approval-request-edit");
const {
  syncAutoBankSettlementForVoucherTx,
  markBankVoucherLinesRejectedTx,
} = require("../../services/financial/voucher-service");
const {
  syncVoucherGlPostingTx,
} = require("../../services/financial/gl-posting-service");
const {
  PURCHASE_VOUCHER_TYPES,
  applyPurchaseVoucherUpdatePayloadTx,
  applyPurchaseVoucherDeletePayloadTx,
  ensurePurchaseVoucherDerivedDataTx,
} = require("../../services/purchase/purchase-voucher-service");
const {
  SALES_VOUCHER_TYPES,
  applySalesVoucherUpdatePayloadTx,
  applySalesVoucherDeletePayloadTx,
  ensureSalesVoucherDerivedDataTx,
} = require("../../services/sales/sales-voucher-service");
const {
  RETURNABLE_VOUCHER_TYPES,
  applyReturnableVoucherCreatePayloadTx,
  applyReturnableVoucherUpdatePayloadTx,
  applyReturnableVoucherDeletePayloadTx,
} = require("../../services/returnables/returnable-voucher-service");
const {
  isProductionVoucherType,
  ensureProductionVoucherDerivedDataTx,
  applyProductionVoucherUpdatePayloadTx,
  applyProductionVoucherDeletePayloadTx,
} = require("../../services/production/production-voucher-service");
const {
  INVENTORY_VOUCHER_TYPES,
  isInventoryVoucherTypeCode,
  ensureInventoryVoucherDerivedDataTx,
  applyInventoryVoucherUpdatePayloadTx,
  applyInventoryVoucherDeletePayloadTx,
} = require("../../services/inventory/inventory-voucher-service");
const {
  STOCK_TRANSFER_VOUCHER_TYPES,
  ensureStockTransferVoucherDerivedDataTx,
  applyStockTransferVoucherUpdatePayloadTx,
  applyStockTransferVoucherDeletePayloadTx,
} = require("../../services/inventory/stock-transfer-voucher-service");
const basicInfoRoutes = require("../master_data/basic-info");
const uomConversionsRoutes = require("../master_data/basic-info/uom-conversions");
const accountsRoutes = require("../master_data/accounts");
const partiesRoutes = require("../master_data/parties");
const returnableAssetsRoutes = require("../master_data/returnable-assets");
const assetTypesRoutes = require("../master_data/asset-types");
const finishedRoutes = require("../master_data/products/finished");
const rawMaterialsRoutes = require("../master_data/products/raw-materials");
const semiFinishedRoutes = require("../master_data/products/semi-finished");
const skuRoutes = require("../master_data/products/skus");
const hrEmployeesRoutes = require("../hr-payroll/employees");
const hrLaboursRoutes = require("../hr-payroll/labours");
const hrCommissionsRoutes = require("../hr-payroll/commissions");
const hrAllowancesRoutes = require("../hr-payroll/allowances");
const {
  buildBulkPreviewRows: buildCommissionBulkPreviewRows,
} = require("../../services/hr-payroll/commission-rules-service");
const {
  ALL_LABOURS_VALUE,
  resolveLabourIds,
  buildBulkPreviewRows: buildLabourRateBulkPreviewRows,
} = require("../../services/hr-payroll/labour-rates-service");
const bomService = require("../../services/bom/service");
const bomCopyService = require("../../services/bom/copy-service");
const { buildVersionChangeSummary } = require("../../services/bom/version-change-summary-service");

const router = express.Router();

// Helper for rendering
const renderPage = (req, res, view, title, payload = {}) =>
  res.render("base/layouts/main", {
    title,
    user: req.user,
    branchId: req.branchId,
    branchScope: req.branchScope,
    csrfToken: res.locals.csrfToken,
    view,
    t: res.locals.t,
    ...payload,
  });

const setUiNotice = (res, message, options = {}) => {
  if (!message) return;
  setCookie(res, UI_NOTICE_COOKIE, JSON.stringify({ message, ...options }), {
    path: "/",
    maxAge: 30,
    sameSite: "Lax",
  });
};

const ACTION_LABELS = {
  create: "create",
  update: "edit",
  delete: "delete",
};

const applyVoucherApprovalChangeTx = async ({
  trx,
  request,
  approverId,
  req,
}) => {
  const payload =
    request?.new_value && typeof request.new_value === "object"
      ? request.new_value
      : {};
  const action = String(payload.action || "").toLowerCase();
  const payloadVoucherTypeCode = String(payload.voucher_type_code || "")
    .trim()
    .toUpperCase();
  const isReturnableVoucherType =
    payloadVoucherTypeCode === RETURNABLE_VOUCHER_TYPES.dispatch ||
    payloadVoucherTypeCode === RETURNABLE_VOUCHER_TYPES.receipt;
  const approvalReq = {
    ...req,
    branchId: Number(request.branch_id || req?.branchId || 0),
    user: { ...(req?.user || {}), id: approverId },
  };
  if (payload.mode === "SFG_VALUATION_RECONCILIATION") {
    const { applySfgValuationPlanTx } = require("../../services/inventory/sfg-valuation-reconciliation-service");
    return applySfgValuationPlanTx({ trx, req: approvalReq, skuIds: payload.sku_ids,
      expectedHash: payload.expected_hash, approvalRequestId: request.id });
  }
  const requestEntityId = String(request.entity_id || "").trim();
  const voucherId = Number(request.entity_id || payload.voucher_id || 0);

  if (
    action === "create" &&
    requestEntityId === "NEW" &&
    isReturnableVoucherType
  ) {
    const created = await applyReturnableVoucherCreatePayloadTx({
      trx,
      payload,
      approverId,
      req: approvalReq,
    });
    return {
      appliedEntityId: created?.id ? String(created.id) : null,
    };
  }

  if (!Number.isInteger(voucherId) || voucherId <= 0) {
    throw new Error("Invalid voucher id in approval payload");
  }

  if (isReturnableVoucherType && action === "delete") {
    await applyReturnableVoucherDeletePayloadTx({
      trx,
      voucherId,
      voucherTypeCode: payloadVoucherTypeCode,
      approverId,
    });
    return;
  }

  if (isReturnableVoucherType && action === "update") {
    await applyReturnableVoucherUpdatePayloadTx({
      trx,
      voucherId,
      voucherTypeCode: payloadVoucherTypeCode,
      payload,
      approverId,
      req: approvalReq,
    });
    return;
  }

  if (action === "delete") {
    const existing = await trx("erp.voucher_header")
      .select("id", "voucher_type_code")
      .where({ id: voucherId })
      .first();
    if (!existing) {
      throw new Error("Voucher not found during delete approval apply");
    }
    const existingVoucherTypeCode = String(
      existing.voucher_type_code || "",
    ).toUpperCase();
    if (isProductionVoucherType(existingVoucherTypeCode)) {
      await applyProductionVoucherDeletePayloadTx({
        trx,
        voucherId,
        voucherTypeCode: existingVoucherTypeCode,
        approverId,
        allowNegativeRollback: approvalReq?.user?.isAdmin === true,
      });
      return;
    }
    if (
      existingVoucherTypeCode === PURCHASE_VOUCHER_TYPES.goodsReceiptNote ||
      existingVoucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase ||
      existingVoucherTypeCode === PURCHASE_VOUCHER_TYPES.purchaseReturn
    ) {
      await applyPurchaseVoucherDeletePayloadTx({
        trx,
        voucherId,
        voucherTypeCode: existingVoucherTypeCode,
        approverId,
        allowNegativeRollback: approvalReq?.user?.isAdmin === true,
      });
      return;
    }
    if (
      existingVoucherTypeCode === SALES_VOUCHER_TYPES.salesOrder ||
      existingVoucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher
    ) {
      await applySalesVoucherDeletePayloadTx({
        trx,
        voucherId,
        voucherTypeCode: existingVoucherTypeCode,
        approverId,
        allowNegativeRollback: approvalReq?.user?.isAdmin === true,
      });
      return;
    }
    // Inventory vouchers (opening stock + stock count) use dedicated stock rollback replay.
    if (isInventoryVoucherTypeCode(existingVoucherTypeCode)) {
      await applyInventoryVoucherDeletePayloadTx({
        trx,
        voucherId,
        voucherTypeCode: existingVoucherTypeCode,
        approverId,
        allowNegativeRollback: approvalReq?.user?.isAdmin === true,
      });
      return;
    }
    if (
      existingVoucherTypeCode === STOCK_TRANSFER_VOUCHER_TYPES.out ||
      existingVoucherTypeCode === STOCK_TRANSFER_VOUCHER_TYPES.in
    ) {
      await applyStockTransferVoucherDeletePayloadTx({
        trx,
        voucherId,
        voucherTypeCode: existingVoucherTypeCode,
        approverId,
        allowNegativeRollback: approvalReq?.user?.isAdmin === true,
      });
      return;
    }

    if (existingVoucherTypeCode === "BANK_VOUCHER") {
      await markBankVoucherLinesRejectedTx({ trx, voucherId });
    }

    const updated = await trx("erp.voucher_header")
      .where({ id: voucherId })
      .whereNot({ status: "REJECTED" })
      .update({
        status: "REJECTED",
        approved_by: approverId,
        approved_at: trx.fn.now(),
      });
    if (!updated) {
      throw new Error("Voucher delete approval apply failed");
    }
    await syncAutoBankSettlementForVoucherTx({
      trx,
      voucherId,
      actorUserId: approverId,
    });
    await syncVoucherGlPostingTx({ trx, voucherId });
    return;
  }

  if (action !== "update") {
    const existing = await trx("erp.voucher_header")
      .select("id", "voucher_type_code")
      .where({ id: voucherId })
      .first();
    if (!existing) {
      throw new Error("Voucher not found during approval apply");
    }
    const voucherTypeCode = String(
      existing.voucher_type_code || payloadVoucherTypeCode || "",
    ).toUpperCase();

    const updated = await trx("erp.voucher_header")
      .where({ id: voucherId, status: "PENDING" })
      .update({
        status: "APPROVED",
        approved_by: approverId,
        approved_at: trx.fn.now(),
      });
    if (!updated) {
      throw new Error("Voucher approval apply failed");
    }
    if (isProductionVoucherType(voucherTypeCode)) {
      await ensureProductionVoucherDerivedDataTx({
        trx,
        voucherId,
        voucherTypeCode,
        actorUserId: approverId,
        // A request that reaches the applier has already been approved, so the shortage
        // it was raised for is sanctioned -- never refuse the replay at posting time.
        allowNegativeRm: true,
      });
    }
    if (
      voucherTypeCode === PURCHASE_VOUCHER_TYPES.goodsReceiptNote ||
      voucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase ||
      voucherTypeCode === PURCHASE_VOUCHER_TYPES.purchaseReturn
    ) {
      await ensurePurchaseVoucherDerivedDataTx({
        trx,
        voucherId,
        voucherTypeCode,
        req: approvalReq,
      });
    }
    if (
      voucherTypeCode === SALES_VOUCHER_TYPES.salesOrder ||
      voucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher
    ) {
      await ensureSalesVoucherDerivedDataTx({
        trx,
        voucherId,
        voucherTypeCode,
        allowNegativeRollback: approvalReq?.user?.isAdmin === true,
      });
    }
    if (isInventoryVoucherTypeCode(voucherTypeCode)) {
      // Inventory vouchers must replay derived stock sync on approve.
      await ensureInventoryVoucherDerivedDataTx({
        trx,
        voucherId,
        voucherTypeCode,
        allowNegativeRollback: approvalReq?.user?.isAdmin === true,
      });
    }
    if (
      voucherTypeCode === STOCK_TRANSFER_VOUCHER_TYPES.out ||
      voucherTypeCode === STOCK_TRANSFER_VOUCHER_TYPES.in
    ) {
      await ensureStockTransferVoucherDerivedDataTx({
        trx,
        voucherId,
        voucherTypeCode,
        allowNegativeRollback: approvalReq?.user?.isAdmin === true,
      });
    }
    await syncAutoBankSettlementForVoucherTx({
      trx,
      voucherId,
      actorUserId: approverId,
    });
    await syncVoucherGlPostingTx({ trx, voucherId });
    return;
  }

  const lines = Array.isArray(payload.lines) ? payload.lines : [];
  const existing = await trx("erp.voucher_header")
    .select("id", "voucher_type_code")
    .where({ id: voucherId })
    .first();
  if (!existing) {
    throw new Error("Voucher not found during approval apply");
  }
  const voucherTypeCode = String(
    existing.voucher_type_code || "",
  ).toUpperCase();
  if (isProductionVoucherType(voucherTypeCode)) {
    await applyProductionVoucherUpdatePayloadTx({
      trx,
      voucherId,
      voucherTypeCode,
      payload,
      req: approvalReq,
      approverId,
    });
    await syncAutoBankSettlementForVoucherTx({
      trx,
      voucherId,
      actorUserId: approverId,
    });
    return;
  }

  const hasHeaderAccount = Object.prototype.hasOwnProperty.call(
    payload,
    "header_account_id",
  );
  const hasReferenceNo = Object.prototype.hasOwnProperty.call(
    payload,
    "reference_no",
  );
  const hasDescription = Object.prototype.hasOwnProperty.call(
    payload,
    "description",
  );
  const hasRemarks = Object.prototype.hasOwnProperty.call(payload, "remarks");
  const hasVoucherDate = Object.prototype.hasOwnProperty.call(
    payload,
    "voucher_date",
  );
  const remarks = hasDescription ? payload.description : payload.remarks;
  const remarksUrFields = (hasDescription || hasRemarks) && (await supportsVoucherRemarksUr())
    ? voucherRemarksUpdateFields(trx, remarks, { remarks_ur: payload.remarks_ur ?? null })
    : {};

  await trx("erp.voucher_header")
    .where({ id: voucherId })
    .update({
      voucher_date: hasVoucherDate
        ? payload.voucher_date || null
        : trx.raw("voucher_date"),
      header_account_id: hasHeaderAccount
        ? Number(payload.header_account_id || 0) > 0
          ? Number(payload.header_account_id)
          : null
        : trx.raw("header_account_id"),
      book_no: hasReferenceNo
        ? payload.reference_no || null
        : trx.raw("book_no"),
      remarks: hasDescription || hasRemarks ? remarks ?? null : trx.raw("remarks"),
      ...remarksUrFields,
      status: "APPROVED",
      approved_by: approverId,
      approved_at: trx.fn.now(),
    });

  await trx("erp.voucher_line").where({ voucher_header_id: voucherId }).del();
  if (lines.length) {
    const lineRows = lines.map((line, index) => {
      const toNullableId = (value) => {
        const n = Number(value || 0);
        return Number.isInteger(n) && n > 0 ? n : null;
      };
      const colorId = toNullableId(line.color_id);
      const lineMeta =
        line.meta && typeof line.meta === "object" ? { ...line.meta } : {};
      if (colorId && !lineMeta.color_id) lineMeta.color_id = colorId;

      return {
        voucher_header_id: voucherId,
        line_no: Number(line.line_no || index + 1),
        line_kind: String(
          line.line_kind || (toNullableId(line.item_id) ? "ITEM" : "ACCOUNT"),
        ).toUpperCase(),
        item_id: toNullableId(line.item_id),
        sku_id: toNullableId(line.sku_id),
        account_id: toNullableId(line.account_id),
        party_id: toNullableId(line.party_id),
        labour_id: toNullableId(line.labour_id),
        employee_id: toNullableId(line.employee_id),
        uom_id: toNullableId(line.uom_id),
        qty: Number(line.qty || 0),
        rate: Number(line.rate || 0),
        amount: Number(line.amount || 0),
        reference_no: line.reference_no || null,
        meta: lineMeta,
      };
    });
    await trx("erp.voucher_line").insert(lineRows);
  }

  if (
    voucherTypeCode === PURCHASE_VOUCHER_TYPES.goodsReceiptNote ||
    voucherTypeCode === PURCHASE_VOUCHER_TYPES.generalPurchase ||
    voucherTypeCode === PURCHASE_VOUCHER_TYPES.purchaseReturn
  ) {
    await applyPurchaseVoucherUpdatePayloadTx({
      trx,
      voucherId,
      voucherTypeCode,
      payload,
      req: approvalReq,
    });
  }

  if (
    voucherTypeCode === SALES_VOUCHER_TYPES.salesOrder ||
    voucherTypeCode === SALES_VOUCHER_TYPES.salesVoucher
  ) {
    await applySalesVoucherUpdatePayloadTx({
      trx,
      voucherId,
      voucherTypeCode,
      payload,
      req: approvalReq,
      allowNegativeRollback: approvalReq?.user?.isAdmin === true,
    });
  }

  if (isInventoryVoucherTypeCode(voucherTypeCode)) {
    // Approved edit replay recalculates inventory balance/ledger from current lines.
    await applyInventoryVoucherUpdatePayloadTx({
      trx,
      voucherId,
      voucherTypeCode,
      payload,
      allowNegativeRollback: approvalReq?.user?.isAdmin === true,
    });
  }
  if (
    voucherTypeCode === STOCK_TRANSFER_VOUCHER_TYPES.out ||
    voucherTypeCode === STOCK_TRANSFER_VOUCHER_TYPES.in
  ) {
    await applyStockTransferVoucherUpdatePayloadTx({
      trx,
      voucherId,
      voucherTypeCode,
      payload,
      req: approvalReq,
      approverId,
    });
  }

  await syncAutoBankSettlementForVoucherTx({
    trx,
    voucherId,
    actorUserId: approverId,
  });
  await syncVoucherGlPostingTx({ trx, voucherId });
};

const ENTITY_TO_BASIC_INFO = Object.entries(BASIC_INFO_ENTITY_TYPES).reduce(
  (acc, [key, value]) => {
    acc[value] = key;
    return acc;
  },
  {},
);

const ENTITY_TO_SCREEN = Object.entries(SCREEN_ENTITY_TYPES).reduce(
  (acc, [screen, entity]) => {
    acc[entity] = screen;
    return acc;
  },
  {},
);

const getPreviewValues = (request, side) => {
  if (side === "old") return request?.old_value || null;
  return request?.new_value || null;
};

const normalizeArray = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === "object") return Object.values(value);
  return String(value)
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
};

const compactJoin = (parts) =>
  parts
    .map((part) => (part == null ? "" : String(part).trim()))
    .filter(Boolean)
    .join(" ");

const buildSkuLabel = ({
  skuCode,
  itemName,
  sizeName,
  packingName,
  gradeName,
  colorName,
  suffix,
}) => {
  const detailed = compactJoin([
    itemName,
    sizeName,
    packingName,
    gradeName,
    colorName,
    suffix,
  ]);
  if (detailed) return detailed;
  return skuCode || "-";
};

const safeJson = (value) => {
  if (!value) return null;
  if (typeof value === "object") return value;
  try {
    return JSON.parse(value);
  } catch (err) {
    return null;
  }
};

const BOM_LEVEL_TYPE_LABELS = { FINISHED: "FG", SEMI_FINISHED: "SFG" };

// Resolves "<article name> (FG|SFG)" labels for the BOM rows on an approvals
// page in a single query, keyed by bom_header.id (== approval_request.entity_id
// for BOM rows). Locale-aware so Urdu names surface when active.
const buildBomApprovalLabelMap = async (rows, locale) => {
  const labelById = new Map();
  const bomIds = [
    ...new Set(
      (rows || [])
        .filter((r) => r?.entity_type === "BOM")
        .map((r) => Number(r.entity_id))
        .filter((n) => Number.isFinite(n) && n > 0),
    ),
  ];
  if (!bomIds.length) return labelById;
  const useUr = locale === "ur";
  const headers = await knex("erp.bom_header as bh")
    .leftJoin("erp.items as i", "i.id", "bh.item_id")
    .select(
      "bh.id",
      "bh.level",
      useUr
        ? knex.raw("COALESCE(i.name_ur, i.name) as item_name")
        : "i.name as item_name",
    )
    .whereIn("bh.id", bomIds);
  for (const h of headers) {
    const name = String(h.item_name || "").trim();
    if (!name) continue;
    const type = BOM_LEVEL_TYPE_LABELS[String(h.level || "").toUpperCase()] || "";
    labelById.set(Number(h.id), type ? `${name} (${type})` : name);
  }
  return labelById;
};

// Resolves "<item> <size> <packing> <grade> <color>" labels for the SKU rows on
// an approvals page, keyed by variant id (== approval_request.entity_id for SKU
// rows). Without it a queue of SKU edits reads as a wall of identical
// "Edit SKUs" lines with nothing to tell them apart.
//
// One query for the whole page, mirroring buildBomApprovalLabelMap. The
// original implementation issued six per render and was removed in 3b734bf
// ("Improve UI and Navigation Speed"), which dropped the labels with it.
const buildSkuApprovalLabelMap = async (rows, locale) => {
  const labelById = new Map();
  const variantIds = [
    ...new Set(
      (rows || [])
        .filter((row) => row?.entity_type === "SKU")
        .map((row) => Number(row.entity_id))
        .filter((id) => Number.isFinite(id) && id > 0),
    ),
  ];
  if (!variantIds.length) return labelById;

  const useUr = locale === "ur";
  const nameAs = (alias, out) =>
    knex.raw(
      useUr
        ? `COALESCE(${alias}.name_ur, ${alias}.name) as ${out}`
        : `${alias}.name as ${out}`,
    );

  const variants = await knex("erp.variants as v")
    .leftJoin("erp.items as i", "i.id", "v.item_id")
    .leftJoin("erp.sizes as s", "s.id", "v.size_id")
    .leftJoin("erp.grades as g", "g.id", "v.grade_id")
    .leftJoin("erp.colors as c", "c.id", "v.color_id")
    .leftJoin("erp.packing_types as p", "p.id", "v.packing_type_id")
    .leftJoin("erp.skus as k", "k.variant_id", "v.id")
    .whereIn("v.id", variantIds)
    .select(
      "v.id",
      "k.sku_code",
      nameAs("i", "item_name"),
      nameAs("s", "size_name"),
      nameAs("g", "grade_name"),
      nameAs("c", "color_name"),
      nameAs("p", "packing_name"),
    );

  for (const row of variants) {
    const label = buildSkuLabel({
      skuCode: row.sku_code,
      itemName: row.item_name,
      sizeName: row.size_name,
      packingName: row.packing_name,
      gradeName: row.grade_name,
      colorName: row.color_name,
    });
    if (label && label !== "-") labelById.set(Number(row.id), label);
  }
  return labelById;
};

const parseSummaryVoucherTypeCode = (summary) => {
  const text = String(summary || "").toUpperCase();
  if (!text) return "";
  const match = text.match(/([A-Z]+_VOUCHER)/);
  return match ? String(match[1]) : "";
};

const parseSummaryVoucherNo = (summary) => {
  const text = String(summary || "");
  const match = text.match(/#\s*(\d+)/);
  if (!match) return null;
  const voucherNo = Number(match[1]);
  return Number.isInteger(voucherNo) && voucherNo > 0 ? voucherNo : null;
};

const parseSummaryAction = (summary) => {
  const firstWord = String(summary || "").trim().split(/\s+/)[0].toLowerCase();
  if (firstWord === "add") return "create";
  if (firstWord === "edit" || firstWord === "update") return "update";
  if (firstWord === "delete") return "delete";
  return "";
};

const getLocalizedLabel = (t, key, fallback) => {
  if (typeof t !== "function") return fallback;
  const translated = String(t(key) || "").trim();
  if (!translated || translated === key) return fallback;
  return translated;
};

const mapVoucherActionLabel = (action, t) => {
  const normalized = String(action || "")
    .trim()
    .toLowerCase();
  if (normalized === "create") return getLocalizedLabel(t, "add", "ADD");
  if (normalized === "update") return getLocalizedLabel(t, "edit", "EDIT");
  if (normalized === "delete") return getLocalizedLabel(t, "delete", "DELETE");
  if (normalized === "update_bank_line_status") {
    const statusLabel = getLocalizedLabel(t, "status", "STATUS");
    const updateLabel = getLocalizedLabel(t, "edit", "UPDATE");
    return `${statusLabel} ${updateLabel}`.trim();
  }
  return "";
};

const normalizeVoucherApprovalSummary = (row, t) => {
  const requestType = String(row?.request_type || "").toUpperCase();
  const entityType = String(row?.entity_type || "").toUpperCase();
  if (requestType !== "VOUCHER" && entityType !== "VOUCHER")
    return String(row?.summary || "");

  const newValue = safeJson(row?.new_value) || {};
  const oldValue = safeJson(row?.old_value) || {};

  const payloadAction = String(newValue?.action || "")
    .trim()
    .toLowerCase();
  const rowAction = String(row?.action || "")
    .trim()
    .toLowerCase();
  const summaryAction = parseSummaryAction(row?.summary);
  const fallbackAction =
    oldValue && Object.keys(oldValue).length ? "update" : "create";
  const effectiveAction = payloadAction || rowAction || summaryAction || fallbackAction;

  const actionLabel =
    mapVoucherActionLabel(effectiveAction, t) ||
    getLocalizedLabel(t, "action", "ACTION");
  const rawTypeCode = String(newValue?.voucher_type_code || row?.voucher_type_code || "")
    .trim()
    .toUpperCase();
  const voucherTypeCode = rawTypeCode || parseSummaryVoucherTypeCode(row?.summary);

  const voucherTypeLabel = voucherTypeCode
    ? voucherTypeCode.replace(/_/g, " ")
    : "VOUCHER";
  const voucherNoFromPayload = Number(newValue?.voucher_no || 0);
  const voucherNo =
    Number.isInteger(voucherNoFromPayload) && voucherNoFromPayload > 0
      ? voucherNoFromPayload
      : parseSummaryVoucherNo(row?.summary);
  const lineNo = Number(newValue?.line_no || 0);

  if (effectiveAction === "update_bank_line_status") {
    const lineWord = getLocalizedLabel(t, "line", "LINE");
    const lineLabel =
      Number.isInteger(lineNo) && lineNo > 0 ? ` ${lineWord} ${lineNo}` : "";
    return `${actionLabel} ${voucherTypeLabel}${lineLabel}`.trim();
  }

  const approvalReason = String(newValue?.approval_reason || "").trim();

  if (Number.isInteger(voucherNo) && voucherNo > 0) {
    const base = `${actionLabel} ${voucherTypeLabel} #${voucherNo}`;
    return approvalReason ? `${base} — ${approvalReason}` : base;
  }

  const base = `${actionLabel} ${voucherTypeLabel}`;
  return approvalReason ? `${base} — ${approvalReason}` : base;
};

const resolveApprovalRequestVoucherTypeCode = (request) => {
  const direct = String(request?.voucher_type_code || "")
    .trim()
    .toUpperCase();
  if (direct) return direct;

  const payload = safeJson(request?.new_value) || {};
  const fromPayload = String(
    payload?.voucher_type_code || payload?.voucherTypeCode || "",
  )
    .trim()
    .toUpperCase();
  if (fromPayload) return fromPayload;

  return parseSummaryVoucherTypeCode(request?.summary);
};

const resolveHrScopeKey = (request, values = {}) => {
  const scopeKey = String(
    values?._scope_key ||
      request?.new_value?._scope_key ||
      request?.old_value?._scope_key ||
      "",
  ).trim();
  if (scopeKey) return scopeKey;

  const mode = String(
    values?.mode || request?.new_value?.mode || "",
  ).toUpperCase();
  if (mode === "BULK_COMMISSION_SKU_UPSERT" || mode === "SKU_MULTI_UPSERT")
    return "hr_payroll.commissions";
  if (
    mode === "BULK_LABOUR_RATE_SKU_UPSERT" ||
    mode === "BULK_LABOUR_RATE_COPY"
  )
    return "hr_payroll.labour_rates";

  // Shape check before the summary text: it works regardless of the locale the
  // request was raised in, and it is the only way to tell an employee allowance
  // from a labour one when both summaries read "... Allowances".
  const allowancePayloads = [
    safeJson(values),
    safeJson(request?.new_value),
    safeJson(request?.old_value),
  ].filter(
    (candidate) =>
      candidate &&
      typeof candidate === "object" &&
      "allowance_type" in candidate,
  );
  for (const candidate of allowancePayloads) {
    if ("labour_id" in candidate) return "hr_payroll.labour_allowances";
    if ("employee_id" in candidate) return "hr_payroll.allowances";
  }

  // Shape checks for the remaining screens, for the same reason as the
  // allowance check above: summary text is written in the requester's locale,
  // so an Urdu-raised request matches none of the English keywords below and
  // used to fall through to "" -- which resolved no preview page at all and
  // left the approver staring at an empty modal.
  const shapeCandidates = [
    safeJson(values),
    safeJson(request?.new_value),
    safeJson(request?.old_value),
  ].filter((candidate) => candidate && typeof candidate === "object");
  for (const candidate of shapeCandidates) {
    if ("rate_type" in candidate || "labour_rate_rules" in candidate)
      return "hr_payroll.labour_rates";
    if ("commission_type" in candidate || "commission_rules" in candidate)
      return "hr_payroll.commissions";
  }

  const summary = String(request?.summary || "").toLowerCase();
  if (summary.includes("commission")) return "hr_payroll.commissions";
  // "Add Labour Allowances" also contains "allowance", so the labour variant
  // must be tested first or it is mis-routed to the employee allowance screen
  // (which would render an Employees dropdown for a labour_id payload).
  if (summary.includes("labour allowance"))
    return "hr_payroll.labour_allowances";
  if (summary.includes("allowance")) return "hr_payroll.allowances";
  if (summary.includes("labour rate")) return "hr_payroll.labour_rates";
  if (summary.includes("labour")) return "hr_payroll.labours";
  if (summary.includes("employee")) return "hr_payroll.employees";

  // Nothing identified the screen. Fall back on the entity type rather than
  // giving up: the employee/labour master form is the right shape for every
  // HR request, and showing it beats showing nothing.
  const entityType = String(request?.entity_type || "").toUpperCase();
  if (entityType === "LABOUR") return "hr_payroll.labours";
  if (entityType === "EMPLOYEE") return "hr_payroll.employees";
  return "";
};

const normalizeRowsForLookup = (rowsValue) => {
  const rows = Array.isArray(rowsValue) ? rowsValue : [];
  return rows
    .map((row) => (row && typeof row === "object" ? row : {}))
    .map((row) => {
      const skuId = Number(row.sku_id || row.skuId || 0);
      const rate = row.new_rate ?? row.rate ?? row.value ?? null;
      if (!Number.isInteger(skuId) || skuId <= 0) return null;
      return { ...row, sku_id: skuId, new_rate: rate };
    })
    .filter(Boolean);
};

const hydrateSkuRows = async (rows) => {
  if (!rows.length) return rows;
  const skuIds = [
    ...new Set(
      rows
        .map((row) => Number(row.sku_id))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  ];
  if (!skuIds.length) return rows;
  const skuRows = await knex("erp.skus as s")
    .leftJoin("erp.variants as v", "s.variant_id", "v.id")
    .leftJoin("erp.items as i", "v.item_id", "i.id")
    .leftJoin("erp.product_groups as pg", "pg.id", "i.group_id")
    .select(
      "s.id as sku_id",
      "s.variant_id",
      "s.sku_code",
      "i.name as item_name",
      "pg.name as group_name",
    )
    .where(function whereSkuOrVariant() {
      this.whereIn("s.id", skuIds).orWhereIn("s.variant_id", skuIds);
    });
  const skuMap = new Map(skuRows.map((row) => [Number(row.sku_id), row]));
  const variantMap = new Map(
    skuRows
      .map((row) => [Number(row.variant_id), row])
      .filter(([variantId]) => Number.isInteger(variantId) && variantId > 0),
  );
  return rows.map((row) => {
    const lookupId = Number(row.sku_id);
    const hydrated = skuMap.get(lookupId) || variantMap.get(lookupId);
    return {
      ...row,
      sku_code: hydrated?.sku_code || row.sku_code || "",
      item_name: hydrated?.item_name || row.item_name || "",
      group_name: hydrated?.group_name || row.group_name || "",
    };
  });
};

const enrichCommissionRowsFromScope = async (values, t) => {
  const toPositiveIdList = (...rawValues) => [
    ...new Set(
      rawValues
        .flatMap((raw) => {
          if (Array.isArray(raw)) return raw;
          const text = String(raw || "").trim();
          return text ? text.split(",") : [];
        })
        .map((value) => Number(value))
        .filter((value) => Number.isInteger(value) && value > 0),
    ),
  ];

  const employeeId = Number(values?.employee_id || 0);
  const applyOn = String(values?.apply_on || "")
    .trim()
    .toUpperCase();
  const subgroupIds = toPositiveIdList(
    values?.subgroup_ids,
    values?.subgroup_id,
  );
  const groupIds = toPositiveIdList(values?.group_ids, values?.group_id);
  if (!Number.isInteger(employeeId) || employeeId <= 0) return [];
  if (applyOn !== "SUBGROUP" && applyOn !== "GROUP") return [];
  return buildCommissionBulkPreviewRows({
    db: knex,
    employeeId,
    applyOn,
    subgroupId: subgroupIds[0] || null,
    subgroupIds,
    groupId: groupIds[0] || null,
    groupIds,
    baseRate: null,
    t,
  });
};

const enrichLabourRateRowsFromScope = async (values, t) => {
  const toPositiveIdList = (...rawValues) => [
    ...new Set(
      rawValues
        .flatMap((raw) => {
          if (Array.isArray(raw)) return raw;
          const text = String(raw || "").trim();
          return text ? text.split(",") : [];
        })
        .map((value) => Number(value))
        .filter((value) => Number.isInteger(value) && value > 0),
    ),
  ];

  const deptId = Number(values?.dept_id || 0);
  const applyOn = String(values?.apply_on || "")
    .trim()
    .toUpperCase();
  const articleType = String(values?.article_type || "")
    .trim()
    .toUpperCase();
  const rateType = String(values?.rate_type || "")
    .trim()
    .toUpperCase();
  const labourRaw = String(values?.labour_id || "").trim();
  const labourIdsSelected = toPositiveIdList(
    values?.labour_ids,
    values?.labour_id,
  );
  const subgroupIds = toPositiveIdList(
    values?.subgroup_ids,
    values?.subgroup_id,
  );
  const groupIds = toPositiveIdList(values?.group_ids, values?.group_id);
  if (!Number.isInteger(deptId) || deptId <= 0) return [];
  if (!labourRaw) return [];
  if (!rateType) return [];
  if (!articleType) return [];
  const labourSelection =
    labourRaw.toUpperCase() === ALL_LABOURS_VALUE
      ? { all: true, labourId: null, raw: ALL_LABOURS_VALUE }
      : {
          all: false,
          labourId: labourIdsSelected[0] || Number(labourRaw || 0) || null,
          labourIds: labourIdsSelected,
          raw: labourIdsSelected.length
            ? labourIdsSelected.join(",")
            : labourRaw,
        };
  const labourIds = await resolveLabourIds({
    db: knex,
    deptId,
    labourSelection,
    t,
  });
  return buildLabourRateBulkPreviewRows({
    db: knex,
    labourIds,
    deptId,
    applyOn,
    skuId: values?.sku_id ? Number(values.sku_id) : null,
    skuIds: toPositiveIdList(values?.sku_ids, values?.sku_id),
    subgroupId: values?.subgroup_id ? Number(values.subgroup_id) : null,
    subgroupIds,
    groupId: values?.group_id ? Number(values.group_id) : null,
    groupIds,
    articleType,
    rateType,
    baseRate: null,
    t,
  });
};

// Rebuilds a voucher payload (same shape the approval request stores) from the
// live voucher row, so a side whose snapshot is missing can still be shown.
const loadVoucherSnapshot = async (entityId) => {
  const voucherId = Number(entityId);
  if (!Number.isInteger(voucherId) || voucherId <= 0) return null;
  const header = await knex("erp.voucher_header")
    .select(
      "id",
      "voucher_type_code",
      "voucher_no",
      "voucher_date",
      "book_no",
      "remarks",
      "header_account_id",
      "status",
    )
    .where({ id: voucherId })
    .first();
  if (!header) return null;
  const lines = await knex("erp.voucher_line")
    .select(
      "line_no",
      "line_kind",
      "item_id",
      "sku_id",
      "account_id",
      "party_id",
      "labour_id",
      "employee_id",
      "uom_id",
      "qty",
      "rate",
      "amount",
      "reference_no",
      "meta",
    )
    .where({ voucher_header_id: voucherId })
    .orderBy("line_no");
  return {
    ...header,
    reference_no: header.book_no || null,
    lines,
  };
};

const buildPreviewPayload = async (req, res, request, side) => {
  const action = inferAction(request);
  const values = getPreviewValues(request, side) || {};
  const entityType = request.entity_type;
  const locale = req.locale;

  const basePayload = {
    previewAction: action,
    previewLabel: res.locals.t(ACTION_LABELS[action] || action) || action,
    previewValues: values,
    locale,
  };

  const basicInfoKey = ENTITY_TO_BASIC_INFO[entityType];
  if (basicInfoKey) {
    if (basicInfoKey === "uom-conversions") {
      const uoms = await uomConversionsRoutes.preview.fetchUoms();
      return {
        ...basePayload,
        previewType: "basic-info-uom",
        previewTitle: res.locals.t("uom_conversions"),
        formPartial:
          "../../master_data/basic-info/uom-conversions/form-fields.ejs",
        uoms,
      };
    }

    const page = basicInfoRoutes.preview.getPageConfig(basicInfoKey);
    if (!page) return null;
    const hydrated = await basicInfoRoutes.preview.hydratePage(page, locale, req);
    return {
      ...basePayload,
      previewType: "basic-info",
      previewTitle: res.locals.t(page.titleKey) || page.titleKey,
      formPartial: "../../master_data/basic-info/form-fields.ejs",
      page: hydrated,
      isAdmin: req.user?.isAdmin || false,
    };
  }

  const screen = ENTITY_TO_SCREEN[entityType];
  if (screen === "master_data.accounts") {
    const hydrated = await accountsRoutes.preview.hydratePage(
      accountsRoutes.preview.page,
      locale,
      req,
    );
    return {
      ...basePayload,
      previewType: "accounts",
      previewTitle: res.locals.t("accounts"),
      formPartial: "../../master_data/accounts/form-fields.ejs",
      page: hydrated,
      isAdmin: req.user?.isAdmin || false,
    };
  }

  if (screen === "master_data.parties") {
    const hydrated = await partiesRoutes.preview.hydratePage(
      partiesRoutes.preview.page,
      locale,
      req,
    );
    return {
      ...basePayload,
      previewType: "parties",
      previewTitle: res.locals.t("parties"),
      formPartial: "../../master_data/parties/form-fields.ejs",
      page: hydrated,
      isAdmin: req.user?.isAdmin || false,
    };
  }

  if (screen === "master_data.returnable_assets") {
    const hydrated = await returnableAssetsRoutes.preview.hydratePage(
      returnableAssetsRoutes.preview.page,
      locale,
      req,
    );
    const hydratedFields = Array.isArray(hydrated?.fields) ? hydrated.fields : [];
    const assetTypeField = hydratedFields.find(
      (field) => field && field.name === "asset_type_code",
    );
    const branchField = hydratedFields.find(
      (field) => field && field.name === "home_branch_id",
    );
    const options = {
      assetTypes: Array.isArray(assetTypeField?.options)
        ? assetTypeField.options.map((row) => ({
            code: row?.value,
            name: row?.label,
          }))
        : [],
      branches: Array.isArray(branchField?.options)
        ? branchField.options.map((row) => ({
            id: row?.value,
            name: row?.label,
          }))
        : [],
    };
    return {
      ...basePayload,
      previewType: "returnable-assets",
      previewTitle: res.locals.t("asset_master"),
      page: hydrated,
      options,
      formPartial: "../../master_data/returnable-assets/form-fields.ejs",
    };
  }

  if (screen === "master_data.asset_types") {
    const hydrated = await assetTypesRoutes.preview.hydratePage(
      assetTypesRoutes.preview.page,
      locale,
      req,
    );
    return {
      ...basePayload,
      previewType: "asset-types",
      previewTitle: res.locals.t("asset_types"),
      page: hydrated,
      formPartial: "../../master_data/asset-types/form-fields.ejs",
    };
  }

  const hrScopeKey = resolveHrScopeKey(request, values);
  const hrPreviewMap = {
    "hr_payroll.employees": hrEmployeesRoutes.preview?.page,
    "hr_payroll.labours": hrLaboursRoutes.preview?.page,
    "hr_payroll.commissions": hrCommissionsRoutes.preview?.page,
    "hr_payroll.allowances": hrAllowancesRoutes.preview?.page,
    "hr_payroll.labour_rates": hrLaboursRoutes.preview?.labourRatesPage,
    "hr_payroll.labour_allowances":
      hrLaboursRoutes.preview?.labourAllowancesPage,
  };
  const hrPage = hrPreviewMap[hrScopeKey] || null;
  if (hrPage && typeof hrEmployeesRoutes.preview?.hydratePage === "function") {
    const hydrateHrPage = hrEmployeesRoutes.preview.hydratePage;
    const hydrated = await hydrateHrPage(hrPage, locale, req);
    const previewValues =
      values && typeof values === "object" ? { ...values } : {};
    if (['hr_payroll.employees','hr_payroll.labours'].includes(hrScopeKey)) {
      const kind = hrScopeKey === 'hr_payroll.employees' ? 'employee' : 'labour';
      const existing = request.entity_id === 'NEW' ? null : await knex(hrPage.table).where('id',request.entity_id).first();
      for (const key of kind === 'employee' ? ['pay_arrangement'] : ['pay_arrangement','basic_salary','salary_effective_from']) {
        if (!Object.prototype.hasOwnProperty.call(previewValues,key))
          previewValues[key] = existing?.[key] ?? (key === 'pay_arrangement' ? 'EXISTING' : key === 'basic_salary' ? 0 : null);
      }
    }
    if (previewValues && Array.isArray(previewValues.rows)) {
      const normalizedRows = normalizeRowsForLookup(previewValues.rows);
      let mergedRows = normalizedRows;
      try {
        if (hrScopeKey === "hr_payroll.commissions") {
          const scopedRows = await enrichCommissionRowsFromScope(
            previewValues,
            res.locals.t,
          );
          if (Array.isArray(scopedRows) && scopedRows.length) {
            const scopedBySku = new Map(
              scopedRows.map((row) => [Number(row.sku_id || 0), row]),
            );
            mergedRows = normalizedRows.map((row) => {
              const scoped = scopedBySku.get(Number(row.sku_id));
              return scoped
                ? {
                    ...scoped,
                    new_rate: row.new_rate ?? scoped.new_rate ?? null,
                  }
                : row;
            });
          }
        }
        if (hrScopeKey === "hr_payroll.labour_rates") {
          const scopedRows = await enrichLabourRateRowsFromScope(
            previewValues,
            res.locals.t,
          );
          if (Array.isArray(scopedRows) && scopedRows.length) {
            const scopedBySku = new Map(
              scopedRows.map((row) => [Number(row.sku_id || 0), row]),
            );
            mergedRows = normalizedRows.map((row) => {
              const scoped = scopedBySku.get(Number(row.sku_id));
              return scoped
                ? {
                    ...scoped,
                    new_rate: row.new_rate ?? scoped.new_rate ?? null,
                  }
                : row;
            });
          }
        }
      } catch (err) {
        console.error("Error in ApprovalPreviewRowsHydration:", err);
      }
      previewValues.rows = await hydrateSkuRows(mergedRows);
    }
    return {
      ...basePayload,
      previewValues,
      previewType: "hr-payroll",
      previewTitle: res.locals.t(hydrated.titleKey) || hydrated.titleKey,
      formPartial: "../../hr_payroll/form-fields.ejs",
      page: hydrated,
      isAdmin: req.user?.isAdmin || false,
    };
  }

  if (entityType === "VOUCHER") {
    let voucherData = safeJson(side === "old" ? request.old_value : request.new_value) || {};
    // An edit request whose old_value snapshot was never stored leaves the
    // "Before" pane with nothing to show. The voucher row itself is still the
    // pre-change state, so read it back rather than rendering an empty pane.
    if (!Object.keys(voucherData).length) {
      const loaded = await loadVoucherSnapshot(request.entity_id);
      if (loaded) voucherData = loaded;
    }
    const payloadVtc = String(voucherData.voucher_type_code || "").trim().toUpperCase();

    if (payloadVtc === STOCK_TRANSFER_VOUCHER_TYPES.out || payloadVtc === STOCK_TRANSFER_VOUCHER_TYPES.in) {
      const stnLines = Array.isArray(voucherData.lines) ? voucherData.lines : [];
      const skuIds = [...new Set(stnLines.map((l) => Number(l.sku_id || 0)).filter((id) => id > 0))];
      const itemIds = [...new Set(stnLines.map((l) => Number(l.item_id || 0)).filter((id) => id > 0))];
      const branchIds = [...new Set([
        Number(voucherData.destination_branch_id || 0),
        Number(voucherData.source_branch_id || 0),
      ].filter((id) => id > 0))];

      const [skuRows, itemRows, branchRows] = await Promise.all([
        skuIds.length
          ? knex("erp.skus as s")
              .leftJoin("erp.variants as v", "s.variant_id", "v.id")
              .leftJoin("erp.items as i", "v.item_id", "i.id")
              .leftJoin("erp.product_groups as pg", "pg.id", "i.group_id")
              .select("s.id", "i.name as item_name", "s.sku_code", "pg.name as group_name")
              .whereIn("s.id", skuIds)
          : Promise.resolve([]),
        itemIds.length ? knex("erp.items").select("id", "name").whereIn("id", itemIds) : Promise.resolve([]),
        branchIds.length ? knex("erp.branches").select("id", "name").whereIn("id", branchIds) : Promise.resolve([]),
      ]);

      const skuNameMap = new Map(skuRows.map((r) => {
        const base = r.item_name || r.sku_code || "";
        const group = r.group_name ? ` (${r.group_name})` : "";
        return [Number(r.id), `${base}${group}`];
      }));
      const itemNameMap = new Map(itemRows.map((r) => [Number(r.id), r.name || ""]));
      const branchNameMap = new Map(branchRows.map((r) => [Number(r.id), r.name || ""]));

      const hydratedStnLines = stnLines.map((line, idx) => {
        const skuId = Number(line.sku_id || 0);
        const itemId = Number(line.item_id || 0);
        const label = skuId
          ? (skuNameMap.get(skuId) || `SKU #${skuId}`)
          : (itemId ? (itemNameMap.get(itemId) || `Item #${itemId}`) : "—");
        return { ...line, line_no: line.line_no || idx + 1, item_label: label };
      });

      const voucherNo = Number(voucherData.voucher_no || 0);
      const previewTitle = [payloadVtc.replace(/_/g, " "), voucherNo > 0 ? `#${voucherNo}` : ""].filter(Boolean).join(" ");

      return {
        ...basePayload,
        previewType: "stn-voucher",
        previewTitle,
        formPartial: "../../administration/approvals/stn-voucher-preview.ejs",
        previewVoucher: {
          ...voucherData,
          destination_branch_name: branchNameMap.get(Number(voucherData.destination_branch_id || 0)) || String(voucherData.destination_branch_id || ""),
          source_branch_name: branchNameMap.get(Number(voucherData.source_branch_id || 0)) || String(voucherData.source_branch_id || ""),
          lines: hydratedStnLines,
        },
      };
    }
    if (!voucherData || !Object.keys(voucherData).length) return null;

    const lines = Array.isArray(voucherData.lines) ? voucherData.lines : [];
    const headerAccountId = Number(voucherData.header_account_id || 0);
    const getLineMeta = (l) => (l.meta && typeof l.meta === "object" ? l.meta : {});
    const getLineDeptId = (l) => Number(l.department_id || getLineMeta(l).department_id || 0);
    const departmentIds = [...new Set(lines.map(getLineDeptId).filter((id) => id > 0))];
    const accountIds = [...new Set(lines.map((l) => Number(l.account_id || 0)).filter((id) => id > 0))];
    const partyIds = [...new Set(lines.map((l) => Number(l.party_id || 0)).filter((id) => id > 0))];
    const labourIds = [...new Set(lines.map((l) => Number(l.labour_id || 0)).filter((id) => id > 0))];
    const employeeIds = [...new Set(lines.map((l) => Number(l.employee_id || 0)).filter((id) => id > 0))];
    const allAccountIds = [...new Set([...(headerAccountId > 0 ? [headerAccountId] : []), ...accountIds])];

    const [accountRows, partyRows, labourRows, employeeRows, deptRows] = await Promise.all([
      allAccountIds.length ? knex("erp.accounts").select("id", "name").whereIn("id", allAccountIds) : [],
      partyIds.length ? knex("erp.parties").select("id", "name").whereIn("id", partyIds) : [],
      labourIds.length ? knex("erp.labours").select("id", "name").whereIn("id", labourIds) : [],
      employeeIds.length ? knex("erp.employees").select("id", "name").whereIn("id", employeeIds) : [],
      departmentIds.length ? knex("erp.departments").select("id", "name").whereIn("id", departmentIds) : [],
    ]);

    const nameMap = (rows) => new Map(rows.map((r) => [Number(r.id), r.name || ""]));
    const accountNames = nameMap(accountRows);
    const partyNames = nameMap(partyRows);
    const labourNames = nameMap(labourRows);
    const employeeNames = nameMap(employeeRows);
    const deptNames = nameMap(deptRows);

    const resolveEntityName = (line) => {
      if (Number(line.account_id || 0) > 0) return accountNames.get(Number(line.account_id)) || `Acct #${line.account_id}`;
      if (Number(line.party_id || 0) > 0) return partyNames.get(Number(line.party_id)) || `Party #${line.party_id}`;
      if (Number(line.labour_id || 0) > 0) return labourNames.get(Number(line.labour_id)) || `Labour #${line.labour_id}`;
      if (Number(line.employee_id || 0) > 0) return employeeNames.get(Number(line.employee_id)) || `Employee #${line.employee_id}`;
      return "—";
    };

    const hydratedLines = lines.map((line, idx) => {
      const meta = getLineMeta(line);
      const deptId = getLineDeptId(line);
      const debit  = line.debit  ?? meta.debit  ?? 0;
      const credit = line.credit ?? meta.credit ?? 0;
      const description = line.description || meta.description || "";
      return {
        ...line,
        line_no: line.line_no || idx + 1,
        debit,
        credit,
        description,
        entityName: resolveEntityName(line),
        departmentName: deptId > 0 ? (deptNames.get(deptId) || "") : "",
      };
    });

    const previewVoucher = {
      ...voucherData,
      headerAccountName: headerAccountId > 0 ? (accountNames.get(headerAccountId) || "") : "",
      lines: hydratedLines,
    };

    const voucherTypeCode = String(voucherData.voucher_type_code || "").toUpperCase();
    const voucherNo = Number(voucherData.voucher_no || 0);
    const previewTitle = [voucherTypeCode.replace(/_/g, " "), voucherNo > 0 ? `#${voucherNo}` : ""].filter(Boolean).join(" ");

    // Compute diff for UPDATE actions only — highlight lines that changed vs the other side
    const isUpdateAction = action === "update";
    const changedLineNos = new Set();
    let changedHeader = false;

    if (isUpdateAction) {
      const otherSideRaw = safeJson(side === "new" ? request.old_value : request.new_value) || {};
      const otherLines = Array.isArray(otherSideRaw.lines) ? otherSideRaw.lines : [];
      const otherByLineNo = new Map(otherLines.map((l, i) => [l.line_no ?? i + 1, l]));

      hydratedLines.forEach((line) => {
        const other = otherByLineNo.get(line.line_no);
        if (!other) { changedLineNos.add(line.line_no); return; }
        const otherMeta = (other.meta && typeof other.meta === "object") ? other.meta : {};
        const changed =
          Number(line.account_id  || 0) !== Number(other.account_id  || 0) ||
          Number(line.party_id    || 0) !== Number(other.party_id    || 0) ||
          Number(line.labour_id   || 0) !== Number(other.labour_id   || 0) ||
          Number(line.employee_id || 0) !== Number(other.employee_id || 0) ||
          Number(line.debit  || 0) !== Number(other.debit  ?? otherMeta.debit  ?? 0) ||
          Number(line.credit || 0) !== Number(other.credit ?? otherMeta.credit ?? 0) ||
          (line.description || "") !== (other.description || otherMeta.description || "");
        if (changed) changedLineNos.add(line.line_no);
      });
      if (otherLines.length !== hydratedLines.length) {
        hydratedLines.forEach((l) => changedLineNos.add(l.line_no));
      }

      changedHeader =
        String(voucherData.voucher_date  || "") !== String(otherSideRaw.voucher_date  || "") ||
        Number(voucherData.header_account_id || 0) !== Number(otherSideRaw.header_account_id || 0) ||
        String(voucherData.remarks || "") !== String(otherSideRaw.remarks || "");
    }

    return {
      ...basePayload,
      previewType: "voucher",
      previewTitle,
      formPartial: "../../administration/approvals/voucher-preview.ejs",
      previewVoucher,
      changedLineNos: [...changedLineNos],
      changedHeader,
    };
  }

  if (entityType === "ITEM") {
    let itemType = String(
      values.item_type ||
        request?.old_value?.item_type ||
        request?.new_value?.item_type ||
        "",
    ).toUpperCase();
    // Delete requests store only {_action:"delete"} in new_value, and older
    // rows predate item_type being written into the payload at all. Read the
    // discriminator off the item itself before giving up -- otherwise none of
    // the three branches below match and the approver gets an empty modal.
    if (!itemType) {
      const itemId = Number(request.entity_id);
      if (Number.isInteger(itemId) && itemId > 0) {
        const item = await knex("erp.items")
          .select("item_type")
          .where({ id: itemId })
          .first();
        itemType = String(item?.item_type || "").toUpperCase();
      }
    }
    if (itemType === rawMaterialsRoutes.preview.ITEM_TYPE) {
      const options = await rawMaterialsRoutes.preview.loadOptions();
      return {
        ...basePayload,
        previewType: "raw-materials",
        previewTitle: res.locals.t("raw_materials"),
        formPartial: "../../master_data/products/raw-materials/form-fields.ejs",
        ...options,
      };
    }
    if (itemType === semiFinishedRoutes.preview.ITEM_TYPE) {
      const options = await semiFinishedRoutes.preview.loadOptions();
      return {
        ...basePayload,
        previewType: "semi-finished",
        previewTitle: res.locals.t("semi_finished"),
        formPartial: "../../master_data/products/semi-finished/form-fields.ejs",
        ...options,
      };
    }
    if (itemType === finishedRoutes.preview.ITEM_TYPE) {
      const options = await finishedRoutes.preview.loadOptions();
      return {
        ...basePayload,
        previewType: "finished",
        previewTitle: res.locals.t("finished"),
        formPartial: "../../master_data/products/finished/form-fields.ejs",
        ...options,
      };
    }
  }

  if (entityType === "SKU") {
    let itemType = "FG";
    let lookupValues = values;
    const entityId = request.entity_id;
    if (entityId && entityId !== "NEW") {
      const variant = await knex("erp.variants as v")
        .select(
          "v.item_id",
          "v.size_id",
          "v.grade_id",
          "v.color_id",
          "v.packing_type_id",
          "v.sale_rate",
          "i.item_type",
        )
        .leftJoin("erp.items as i", "v.item_id", "i.id")
        .where("v.id", Number(entityId))
        .first();
      if (variant) {
        itemType = variant.item_type === "SFG" ? "SFG" : "FG";
        lookupValues = {
          ...values,
          item_id: values.item_id || variant.item_id,
          size_id: values.size_id || variant.size_id,
          grade_id: values.grade_id || variant.grade_id,
          color_id: values.color_id || variant.color_id,
          packing_type_id: values.packing_type_id || variant.packing_type_id,
          sale_rate: values.sale_rate || variant.sale_rate,
        };
      }
    } else if (values.item_type) {
      itemType = values.item_type === "SFG" ? "SFG" : "FG";
    }

    const options = await skuRoutes.preview.loadOptions(itemType);
    const normalized = {
      ...lookupValues,
      size_ids: normalizeArray(lookupValues.size_ids || lookupValues.size_id),
      grade_ids: normalizeArray(
        lookupValues.grade_ids || lookupValues.grade_id,
      ),
      color_ids: normalizeArray(
        lookupValues.color_ids || lookupValues.color_id,
      ),
      packing_type_ids: normalizeArray(
        lookupValues.packing_type_ids || lookupValues.packing_type_id,
      ),
    };

    return {
      ...basePayload,
      previewValues: normalized,
      previewType: "skus",
      previewTitle: res.locals.t("skus"),
      formPartial: "../../administration/approvals/preview-sku-compact.ejs",
      ...options,
    };
  }

  if (entityType === "SKU_BULK_CREATE") {
    // One "Add SKUs" submission = one request carrying every planned variant.
    // Nothing exists in erp.variants yet, so the row labels have to be rebuilt
    // from the ids in the payload (the stored _summary is only the planned SKU
    // code, and the batch can mix the article with its linked SFGs).
    const newValue = safeJson(request.new_value) || {};
    const rawVariants = Array.isArray(newValue.variants)
      ? newValue.variants
      : [];
    const idsOf = (key) => [
      ...new Set(
        rawVariants
          .map((variant) => Number(variant?.[key]))
          .filter((id) => Number.isFinite(id) && id > 0),
      ),
    ];
    const useUr = locale === "ur";
    const nameColumns = useUr
      ? ["id", knex.raw("COALESCE(name_ur, name) as name")]
      : ["id", "name"];
    const loadNames = async (table, ids) => {
      if (!ids.length) return new Map();
      const rows = await knex(table).select(nameColumns).whereIn("id", ids);
      return new Map(rows.map((row) => [Number(row.id), row.name]));
    };
    const [itemMap, sizeMap, gradeMap, colorMap, packingMap] =
      await Promise.all([
        loadNames("erp.items", idsOf("item_id")),
        loadNames("erp.sizes", idsOf("size_id")),
        loadNames("erp.grades", idsOf("grade_id")),
        loadNames("erp.colors", idsOf("color_id")),
        loadNames("erp.packing_types", idsOf("packing_type_id")),
      ]);
    const enrichedVariants = rawVariants.map((variant, index) => {
      const parts = [
        sizeMap.get(Number(variant?.size_id)),
        packingMap.get(Number(variant?.packing_type_id)),
        gradeMap.get(Number(variant?.grade_id)),
        colorMap.get(Number(variant?.color_id)),
      ].filter(Boolean);
      return {
        ...variant,
        row_no: index + 1,
        sku_code: variant?._summary || "",
        item_name: itemMap.get(Number(variant?.item_id)) || "",
        variant_label: parts.join(" "),
      };
    });
    const itemLabel =
      itemMap.get(Number(newValue.item_id)) ||
      newValue.item_name ||
      res.locals.t("skus");
    return {
      ...basePayload,
      previewAction: "create",
      previewLabel: res.locals.t("add"),
      previewValues: { ...newValue, variants: enrichedVariants },
      previewType: "sku-bulk-create",
      previewTitle: `${itemLabel} (${enrichedVariants.length})`,
      formPartial: "../../administration/approvals/preview-sku-bulk-create.ejs",
    };
  }

  if (entityType === "SKU_BULK_RATE_UPDATE") {
    const newValue = safeJson(request.new_value) || {};
    const rawVariants = Array.isArray(newValue.variants) ? newValue.variants : [];
    const variantIds = rawVariants.map((v) => Number(v.id)).filter((id) => id > 0);
    let enrichedVariants = rawVariants;
    if (variantIds.length > 0) {
      const dbRows = await knex("erp.variants as v")
        .select(
          "v.id",
          "i.name as item_name",
          knex.raw("COALESCE(sz.name, '') as size_name"),
          knex.raw("COALESCE(gr.name, '') as grade_name"),
          knex.raw("COALESCE(co.name, '') as color_name"),
          knex.raw("COALESCE(pk.name, '') as packing_name"),
          "s.sku_code",
          "pg.name as group_name",
        )
        .leftJoin("erp.items as i", "v.item_id", "i.id")
        .leftJoin("erp.sizes as sz", "v.size_id", "sz.id")
        .leftJoin("erp.grades as gr", "v.grade_id", "gr.id")
        .leftJoin("erp.colors as co", "v.color_id", "co.id")
        .leftJoin("erp.packing_types as pk", "v.packing_type_id", "pk.id")
        .leftJoin("erp.skus as s", "s.variant_id", "v.id")
        .leftJoin("erp.product_groups as pg", "pg.id", "i.group_id")
        .whereIn("v.id", variantIds);
      const dbMap = new Map(dbRows.map((row) => [Number(row.id), row]));
      enrichedVariants = rawVariants.map((v) => {
        const db = dbMap.get(Number(v.id)) || {};
        const parts = [db.size_name, db.packing_name, db.grade_name, db.color_name].filter(Boolean);
        const groupSuffix = db.group_name ? ` (${db.group_name})` : "";
        return {
          ...v,
          sku_code: db.sku_code || `#${v.id}`,
          item_name: `${db.item_name || ""}${groupSuffix}`,
          variant_label: parts.join(" "),
        };
      });
    }
    const itemName = enrichedVariants[0]?.item_name || newValue.item_name || res.locals.t("skus");
    return {
      ...basePayload,
      previewAction: "update",
      previewLabel: res.locals.t("edit"),
      previewValues: { ...newValue, variants: enrichedVariants },
      previewSide: side,
      previewType: "sku-bulk-rates",
      previewTitle: itemName,
      formPartial: "../../administration/approvals/preview-sku-bulk-rates.ejs",
    };
  }

  if (entityType === "BOM") {
    const payload = safeJson(request.new_value) || {};
    const bomAction = String(payload._action || "").toLowerCase();
    const bomId = Number(payload.bom_id || request.entity_id || 0) || null;
    const headerRow = bomId
      ? await knex("erp.bom_header as bh")
          .select("bh.bom_no", "bh.version_no", "i.name as item_name")
          .leftJoin("erp.items as i", "bh.item_id", "i.id")
          .where({ "bh.id": bomId })
          .first()
      : null;
    const previewTitle = headerRow
      ? `${headerRow.item_name || ""} — ${headerRow.bom_no}`.trim()
      : res.locals.t("bom_header");

    let bomSnapshot = null;
    let bomComparison = null;
    let bomVersionSummary = null;
    if (bomAction === "approve_draft" && payload.snapshot) {
      bomSnapshot = await bomCopyService.hydrateBomSnapshotForPreview(
        knex,
        payload.snapshot,
        locale,
      );
      bomComparison = bomId
        ? await bomCopyService.buildCopyComparison(knex, { bomId, locale })
        : null;
      bomVersionSummary = bomId
        ? await buildVersionChangeSummary(knex, {
            bomId,
            snapshot: payload.snapshot,
            t: res.locals.t,
            locale,
          })
        : null;
    }

    return {
      ...basePayload,
      previewType: "bom",
      previewTitle,
      formPartial: "../../administration/approvals/bom-preview.ejs",
      bomAction,
      bomSnapshot,
      bomComparison,
      bomVersionSummary,
      bomId,
    };
  }

  return null;
};

// Every entity type reaching this point has no bespoke preview -- either it is
// newly registered, or its payload lacks the discriminator its screen preview
// needs. Rendering the stored values generically is always better than the
// empty modal the approver used to get.
const buildGenericPreviewPayload = (req, res, request, side) => {
  const action = inferAction(request);
  const values = getPreviewValues(request, side);
  const entityType = String(request?.entity_type || "").trim();
  const entityLabel =
    getLocalizedLabel(res.locals.t, entityType.toLowerCase(), "") ||
    entityType.replace(/_/g, " ") ||
    res.locals.t("details");
  const entityId = String(request?.entity_id || "").trim();
  const titleSuffix = entityId && entityId !== "NEW" ? ` #${entityId}` : "";

  return {
    previewAction: action,
    previewLabel: res.locals.t(ACTION_LABELS[action] || action) || action,
    previewValues: values && typeof values === "object" ? values : {},
    locale: req.locale,
    previewType: "generic",
    previewTitle: `${entityLabel}${titleSuffix}`,
    formPartial: "../../administration/approvals/generic-preview.ejs",
  };
};

// Resolution must never leave the approver with nothing: a thrown hydration
// error (a dropped option table, a payload the screen loader chokes on) is
// downgraded to the generic view instead of bubbling up as a 500, which the
// modal could only render as "No entries".
const resolvePreviewPayload = async (req, res, request, side) => {
  try {
    const payload =
      (await resolveApprovalPreview({ req, res, request, side })) ||
      (await buildPreviewPayload(req, res, request, side));
    if (payload) return payload;
  } catch (err) {
    console.error("[approvals:preview] falling back to generic preview", {
      id: request?.id,
      entityType: request?.entity_type,
      side,
      error: err?.message || err,
    });
  }
  return buildGenericPreviewPayload(req, res, request, side);
};

// GET / - Dashboard
router.get(
  "/",
  requirePermission("SCREEN", "administration.approvals", "navigate"),
  async (req, res, next) => {
    try {
      const status = (req.query.status || "PENDING").toUpperCase();
      const requestedPage = Number.parseInt(String(req.query.page || "1"), 10);
      const page =
        Number.isInteger(requestedPage) && requestedPage > 0
          ? requestedPage
          : 1;
      const pageSize = 25;

      const statusCountsQuery = knex("erp.approval_request as ar");
      if (!req.user?.isAdmin) {
        statusCountsQuery.where("ar.requested_by", req.user.id);
      }
      const statusCountRows = await statusCountsQuery
        .clone()
        .select("ar.status")
        .count({ count: "ar.id" })
        .groupBy("ar.status");
      const statusCounts = {
        PENDING: 0,
        APPROVED: 0,
        REJECTED: 0,
        WITHDRAWN: 0,
      };
      statusCountRows.forEach((row) => {
        const key = String(row?.status || "").toUpperCase();
        if (!key) return;
        statusCounts[key] = Number(row?.count || 0);
      });

      const baseQuery = knex("erp.approval_request as ar").where(
        "ar.status",
        status,
      );
      if (!req.user?.isAdmin) {
        baseQuery.andWhere("ar.requested_by", req.user.id);
      }

      const totalRow = await baseQuery
        .clone()
        .count({ count: "ar.id" })
        .first();
      const totalRows = Number(totalRow?.count || 0);
      const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
      const currentPage = Math.min(page, totalPages);
      const offset = (currentPage - 1) * pageSize;

      const rowsQuery = baseQuery
        .clone()
        .select(
          "ar.id",
          "ar.entity_type",
          "ar.entity_id",
          "ar.request_type",
          "ar.status",
          "ar.summary",
          // normalizeVoucherApprovalSummary rebuilds a voucher row's summary from the
          // payload -- the voucher type, the action, and any approval_reason the
          // service attached. Without these two it fell back to a bare
          // "Add VOUCHER" and silently dropped every approval_reason written by the
          // sales, inventory, stock-transfer, production and returnable services.
          "ar.new_value",
          "ar.old_value",
          "ar.requested_at",
          "ar.requested_by",
          "ar.decided_at",
          // Why a rejected/withdrawn request was closed. Rendered under the
          // summary, and NOT folded into it: normalizeVoucherApprovalSummary
          // discards the stored summary for VOUCHER rows, and the BOM label
          // pass below runs replace(/#\S+/) over it -- either would mangle an
          // appended reason.
          "ar.decision_notes",
          "u.username as requester_name",
        )
        .leftJoin("erp.users as u", "ar.requested_by", "u.id")
        .orderBy("ar.requested_at", "desc")
        .limit(pageSize)
        .offset(offset);

      const rows = await rowsQuery;

      // Enrich BOM approval summaries with the article name + type (e.g.
      // "Cotton Shirt (FG)") in place of the opaque BOM number. Done at render
      // time so rows saved before this change also display correctly, no
      // backfill needed.
      const [bomLabelById, skuLabelById] = await Promise.all([
        buildBomApprovalLabelMap(rows, req.locale),
        buildSkuApprovalLabelMap(rows, req.locale),
      ]);

      for (const row of rows) {
        row.summary = normalizeVoucherApprovalSummary(row, res.locals.t);
        // Machine-written notes are stored as SYSTEM: sentinels, so resolve
        // them to the viewer's language here rather than in the template.
        row.decision_note_text = resolveDecisionNoteText(
          row.decision_notes,
          res.locals.t,
        );
        if (row.entity_type === "SKU") {
          const label = skuLabelById.get(Number(row.entity_id));
          const summaryText = String(row.summary || "");
          // Append rather than replace: the summary ("Edit SKUs") carries the
          // action, the label identifies which article. Guard against
          // double-appending if a summary already embeds the label.
          if (label && !summaryText.includes(label)) {
            row.summary = `${summaryText} - ${label}`.trim();
          }
        }
        if (row.entity_type === "BOM") {
          const label = bomLabelById.get(Number(row.entity_id));
          const summaryText = String(row.summary || "");
          // Replace the "#<bom_no>" token with the article label; leave
          // already-enriched summaries (no token) untouched to avoid dupes.
          if (label && /#\S+/.test(summaryText)) {
            row.summary = summaryText.replace(/#\S+/, label);
          }
        }
      }

      renderPage(
        req,
        res,
        "../../administration/approvals/index",
        res.locals.t("approvals"),
        {
          rows,
          currentStatus: status,
          basePath: req.baseUrl,
          paging: {
            currentPage,
            totalPages,
            totalRows,
            pageSize,
          },
          statusCounts,
        },
      );
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/:id/view-voucher",
  requirePermission("SCREEN", "administration.approvals", "navigate"),
  async (req, res, next) => {
    const id = Number(req.params.id);
    if (!id) return next(new HttpError(400, res.locals.t("error_invalid_id")));
    try {
      const request = await knex("erp.approval_request").where({ id }).first();
      if (!request)
        return next(new HttpError(404, res.locals.t("approval_request_not_found")));

      const href = await resolveApprovalVoucherLink({ request, user: req.user, can: res.locals.can });
      if (!href) return next(new HttpError(404, res.locals.t("approval_request_not_found")));
      return res.redirect(href);
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  "/:id/preview",
  requirePermission("SCREEN", "administration.approvals", "navigate"),
  async (req, res, next) => {
    const id = Number(req.params.id);
    if (!id) return next(new HttpError(400, res.locals.t("error_invalid_id")));
    const side = req.query.side === "old" ? "old" : "new";

    try {
      const request = await knex("erp.approval_request").where({ id }).first();
      if (!request)
        return next(
          new HttpError(404, res.locals.t("approval_request_not_found")),
        );
      if (process.env.DEBUG_APPROVAL_PREVIEW === "1") {
        console.log("[APPROVAL PREVIEW DEBUG] request", {
          id: request.id,
          side,
          entityType: request.entity_type,
          entityId: request.entity_id,
          oldType: typeof request.old_value,
          newType: typeof request.new_value,
        });
      }

      // Registered providers first, then the per-entity builders, then a
      // generic render of the raw payload -- so this always returns something
      // the approver can read.
      const payload = await resolvePreviewPayload(req, res, request, side);
      if (process.env.DEBUG_APPROVAL_PREVIEW === "1") {
        console.log("[APPROVAL PREVIEW DEBUG] payload", {
          id: request.id,
          side,
          hasPayload: Boolean(payload),
          previewType: payload?.previewType || null,
          formPartial: payload?.formPartial || null,
          previewValuesType: typeof payload?.previewValues,
          previewValueKeys:
            payload?.previewValues && typeof payload.previewValues === "object"
              ? Object.keys(payload.previewValues)
              : null,
        });
      }
      if (!payload) {
        return res.status(204).send("");
      }

      return res.render("administration/approvals/preview", {
        t: res.locals.t,
        locale: req.locale,
        fieldErrors: {},
        formValues: {},
        ...payload,
        editableFields: getEditableKeys(request),
        voucherHref: await resolveApprovalVoucherLink({ request, user: req.user, can: res.locals.can }),
      });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/:id/edit",
  requirePermission("SCREEN", "administration.approvals", "approve"),
  async (req, res, next) => {
    const id = Number(req.params.id);
    if (!id) return next(new HttpError(400, res.locals.t("error_invalid_id")));
    if (!req.user?.isAdmin)
      return next(new HttpError(403, res.locals.t("permission_denied")));

    try {
      const submitted = parseEditedPayload(req.body?.edited_payload);
      if (
        !submitted ||
        typeof submitted !== "object" ||
        Array.isArray(submitted)
      ) {
        return res.status(400).json({
          ok: false,
          message: res.locals.t("approval_edit_invalid_payload"),
        });
      }

      let changedFields = [];
      let requestSnapshot = null;
      let cancelledByEmptyRateSelection = false;
      await knex.transaction(async (trx) => {
        const request = await trx("erp.approval_request").where({ id }).first();
        if (!request || request.status !== "PENDING") {
          throw new HttpError(404, res.locals.t("approval_request_not_found"));
        }
        requestSnapshot = request;

        const sanitized = sanitizeEditedValues(request, submitted);
        if (sanitized.error) {
          if (sanitized.error === "approval_edit_empty_rate_selection") {
            cancelledByEmptyRateSelection = true;
            await trx("erp.approval_request").where({ id }).update({
              status: "REJECTED",
              decided_by: req.user.id,
              decided_at: trx.fn.now(),
              decision_notes: res.locals.t("approval_rate_selection_cancelled"),
            });
            await insertActivityLog(trx, {
              branch_id: request.branch_id,
              user_id: req.user.id,
              entity_type: request.entity_type,
              entity_id: request.entity_id,
              action: "REJECT",
              ip_address: req.ip,
              context: {
                source: "approval-request-edit",
                approval_request_id: request.id,
                reason: "empty_rate_selection",
              },
            });
            return;
          }
          throw new HttpError(400, res.locals.t(sanitized.error));
        }
        if (!sanitized.changedFields.length) {
          throw new HttpError(400, res.locals.t("approval_no_changes"));
        }

        if (resolveHrScopeKey(request, sanitized.nextValue) === "hr_payroll.employees")
          await validateEmployeeApprovalConfiguration(trx, { ...request, new_value: sanitized.nextValue });
        if (resolveHrScopeKey(request, sanitized.nextValue) === 'hr_payroll.labours')
          await validateLabourApprovalConfiguration(trx, { ...request, new_value: sanitized.nextValue });

        changedFields = sanitized.changedFields;
        await trx("erp.approval_request").where({ id }).update({
          new_value: sanitized.nextValue,
          decided_by: null,
          decided_at: null,
          decision_notes: null,
        });

        await logPendingApprovalEditTx({
          db: trx,
          req,
          request,
          changedFields,
          newValue: sanitized.nextValue || null,
          source: "approval-request-edit",
          extraContext: {
            request_action: inferAction(request),
            editable_keys: getEditableKeys(request),
          },
        });
      });

      if (process.env.DEBUG_APPROVAL_PREVIEW === "1") {
        console.log("[APPROVAL EDIT DEBUG] approval request updated", {
          id,
          editorUserId: req.user.id,
          changedCount: changedFields.length,
          changedFields: changedFields.map((entry) => entry.field),
        });
      }

      if (requestSnapshot?.requested_by) {
        notifyApprovalDecision({
          userId: requestSnapshot.requested_by,
          payload: {
            status: cancelledByEmptyRateSelection ? "REJECTED" : "PENDING",
            requestId: requestSnapshot.id,
            summary: requestSnapshot.summary || "",
            link: "/administration/approvals?status=PENDING",
            message: res.locals
              .t(cancelledByEmptyRateSelection ? "approval_rejected_detail" : "approval_request_updated_detail")
              .replace("{summary}", requestSnapshot.summary || ""),
            sticky: true,
          },
        });
      }

      return res.json({
        ok: true,
        message: res.locals.t(
          cancelledByEmptyRateSelection
            ? "approval_rate_selection_cancelled"
            : "approval_request_updated",
        ),
        changed_fields: changedFields,
        cancelled: cancelledByEmptyRateSelection,
      });
    } catch (err) {
      console.error("[approvals:edit]", {
        id,
        userId: req.user?.id,
        error: err?.message || err,
      });
      if (err instanceof HttpError) {
        return res.status(err.status).json({ ok: false, message: err.message });
      }
      return res.status(400).json({ ok: false, message: publicErrorMessage(err, res.locals.t) });
    }
  },
);

// GET /settings - Approval policy settings (voucher types + screens)
router.get(
  "/settings",
  requirePermission("SCREEN", "administration.approval_settings", "navigate"),
  async (req, res, next) => {
    try {
      const [voucherTypes, policyRows] = await Promise.all([
        knex("erp.voucher_type")
          .select("code", "name", "affects_stock", "enforce_sfg_availability")
          .orderBy("name"),
        knex("erp.approval_policy").select(
          "entity_type",
          "entity_key",
          "action",
          "requires_approval",
        ),
      ]);

      const excludedScreens = new Set([
        "administration.audit_logs",
        "administration.approvals",
        "administration.approval_settings",
        "administration.permissions",
        "administration.branches",
      ]);

      const shouldIncludeScreen = (scopeKey, route) => {
        if (!scopeKey) return false;
        if (scopeKey.startsWith("administration.")) return false;
        if (excludedScreens.has(scopeKey)) return false;
        if (scopeKey.includes(".approval") || scopeKey.includes(".versions"))
          return false;
        if (route && route.startsWith("/reports")) return false;
        if (scopeKey.includes("report")) return false;
        if (!route) return false;
        // Data-entry screens eligible for approval policy live under master-data and hr-payroll.
        if (
          !route.startsWith("/master-data") &&
          !route.startsWith("/hr-payroll")
        )
          return false;
        return true;
      };

      const policyMap = policyRows.reduce((acc, row) => {
        if (!acc[row.entity_type]) acc[row.entity_type] = {};
        if (!acc[row.entity_type][row.entity_key])
          acc[row.entity_type][row.entity_key] = {};
        acc[row.entity_type][row.entity_key][row.action] =
          row.requires_approval;
        return acc;
      }, {});

      const voucherTypeMap = new Map(
        voucherTypes.map((vt) => [vt.code, vt.name]),
      );

      // The Neg. Stock column only means something for vouchers that move stock;
      // offering it on a cash or journal voucher is a checkbox that can never fire.
      const stockVoucherCodes = voucherTypes
        .filter((vt) => vt.affects_stock === true)
        .map((vt) => vt.code);

      const buildScreenRows = (nodes, parentPath = "", depth = 0) => {
        let rows = [];
        nodes.forEach((node) => {
          const path = parentPath ? `${parentPath}.${node.key}` : node.key;
          const hasChildren =
            Array.isArray(node.children) && node.children.length > 0;
          const childRows = hasChildren
            ? buildScreenRows(node.children, path, depth + 1)
            : [];
          const isScreen =
            node.scopeType === "SCREEN" &&
            node.route &&
            shouldIncludeScreen(node.scopeKey, node.route);
          const isVoucher = node.scopeType === "VOUCHER";
          const includeGroup = childRows.length > 0;

          if (isScreen || isVoucher || includeGroup) {
            rows.push({
              key: node.key,
              path,
              parentPath: parentPath || null,
              depth,
              hasChildren: childRows.length > 0,
              scopeKey: isScreen || isVoucher ? node.scopeKey : null,
              scopeType: isVoucher ? "VOUCHER" : "SCREEN",
              labelKey: node.labelKey,
              description: node.labelKey,
              voucherName: isVoucher
                ? voucherTypeMap.get(node.scopeKey) || null
                : null,
            });
            rows = rows.concat(childRows);
          }
        });
        return rows;
      };

      let screenRows = buildScreenRows(navConfig);

      // Inject Customer / Supplier sub-rows under Parties
      const partiesIdx = screenRows.findIndex((r) => r.scopeKey === "master_data.parties");
      if (partiesIdx !== -1) {
        const partiesRow = screenRows[partiesIdx];
        screenRows[partiesIdx] = { ...partiesRow, hasChildren: true };
        screenRows.splice(partiesIdx + 1, 0,
          {
            key: "parties.customer",
            path: `${partiesRow.path}.customer`,
            parentPath: partiesRow.path,
            depth: partiesRow.depth + 1,
            hasChildren: false,
            scopeKey: "master_data.parties.customer",
            scopeType: "SCREEN",
            labelKey: "customers",
            description: "customers",
            voucherName: null,
          },
          {
            key: "parties.supplier",
            path: `${partiesRow.path}.supplier`,
            parentPath: partiesRow.path,
            depth: partiesRow.depth + 1,
            hasChildren: false,
            scopeKey: "master_data.parties.supplier",
            scopeType: "SCREEN",
            labelKey: "suppliers",
            description: "suppliers",
            voucherName: null,
          },
        );
      }

      renderPage(
        req,
        res,
        "../../administration/approvals/settings",
        res.locals.t("approval_settings"),
        {
          screenRows,
          policyMap,
          stockVoucherCodes,
          dcvEnforceSfgAvailability:
            voucherTypes.find((row) => row.code === "DCV")
              ?.enforce_sfg_availability === true,
        },
      );
    } catch (err) {
      next(err);
    }
  },
);

// POST /settings - Save approval policy settings
router.post(
  "/settings",
  requirePermission("SCREEN", "administration.approval_settings", "edit"),
  async (req, res, next) => {
    const trx = await knex.transaction();
    try {
      const { ...fields } = req.body;

      if (fields.dcv_sfg_policy_present === "1") {
        await updateDcvSfgAvailabilityPolicyTx({
          trx,
          req,
          enabled: fields.dcv_enforce_sfg_availability === "1",
          t: res.locals.t,
        });
      }

      await trx("erp.approval_policy")
        .whereIn("entity_type", ["VOUCHER_TYPE", "SCREEN"])
        .del();

      const policyInsertRows = [];
      Object.keys(fields).forEach((key) => {
        if (!key.includes(":")) return;
        const [entityType, entityKey, action] = key.split(":");
        if (!entityType || !entityKey || !action) return;
        if (!["VOUCHER_TYPE", "SCREEN"].includes(entityType)) return;

        policyInsertRows.push({
          entity_type: entityType,
          entity_key: entityKey,
          action,
          requires_approval: true,
          updated_by: req.user?.id || null,
        });
      });

      if (policyInsertRows.length) {
        await trx("erp.approval_policy").insert(policyInsertRows);
      }

      await trx.commit();
      res.redirect(`${req.baseUrl}/settings?success=1`);
    } catch (err) {
      await trx.rollback();
      next(err);
    }
  },
);

// POST /:id/approve
router.post(
  "/:id/approve",
  requirePermission("SCREEN", "administration.approvals", "approve"),
  async (req, res, next) => {
    const id = Number(req.params.id);
    if (!id) return next(new HttpError(400, res.locals.t("error_invalid_id")));
    if (!req.user?.isAdmin)
      return next(new HttpError(403, res.locals.t("permission_denied")));

    try {
      let requestSnapshot = null;
      let appliedEntityId = null;
      // Variants created by a batched SKU_BULK_CREATE. Unlike a single create
      // there is no one entity id to notify on, so the applier hands back the
      // whole list.
      let appliedCreatedVariants = [];
      await knex.transaction(async (trx) => {
        const request = await trx("erp.approval_request").where({ id }).first();
        if (!request || request.status !== "PENDING") {
          throw new Error(res.locals.t("approval_request_not_found"));
        }
        requestSnapshot = request;

        if (request.request_type === "MASTER_DATA_CHANGE") {
          const applyResult = await applyMasterDataChange(
            trx,
            request,
            req.user.id,
          );
          const applied =
            typeof applyResult === "object"
              ? applyResult.applied !== false
              : Boolean(applyResult);
          appliedEntityId =
            typeof applyResult === "object" && applyResult.entityId
              ? String(applyResult.entityId)
              : null;
          appliedCreatedVariants =
            typeof applyResult === "object" &&
            Array.isArray(applyResult.createdVariants)
              ? applyResult.createdVariants
              : [];
          if (!applied) {
            const err = new Error(res.locals.t("approval_apply_failed"));
            err.code = "APPROVAL_APPLY_FAILED";
            throw err;
          }
        } else if (
          request.request_type === "VOUCHER" &&
          request.entity_type === "VOUCHER"
        ) {
          const voucherApplyResult = await applyVoucherApprovalChangeTx({
            trx,
            request,
            approverId: req.user.id,
            req,
          });
          appliedEntityId =
            voucherApplyResult?.appliedEntityId || appliedEntityId;
        }
        await trx("erp.approval_request").where({ id }).update({
          status: "APPROVED",
          decided_by: req.user.id,
          decided_at: trx.fn.now(),
          decision_notes: null,
        });

        await insertActivityLog(trx, {
          branch_id: request.branch_id,
          user_id: req.user.id,
          entity_type: request.entity_type,
          entity_id:
            request.entity_id === "NEW" && appliedEntityId
              ? appliedEntityId
              : request.entity_id,
          voucher_type_code:
            resolveApprovalRequestVoucherTypeCode(request) || null,
          action: "APPROVE",
          ip_address: req.ip,
          context: {
            source: "approval-decision",
            approval_request_id: request.id,
            requested_entity_id: request.entity_id,
            applied_entity_id: appliedEntityId,
            decision: "APPROVED",
            request_type: request.request_type,
            summary: request.summary || null,
            old_value: request.old_value || null,
            new_value: request.new_value || null,
          },
        });
      });

      if (requestSnapshot?.requested_by) {
        notifyApprovalDecision({
          userId: requestSnapshot.requested_by,
          payload: {
            status: "APPROVED",
            requestId: requestSnapshot.id,
            summary: requestSnapshot.summary || "",
            link: "/administration/approvals?status=APPROVED",
            message: res.locals
              .t("approval_approved_detail")
              .replace("{summary}", requestSnapshot.summary || ""),
            sticky: true,
          },
        });
      }
      // Every rate approval -- new article, single edit, or bulk update --
      // messages the whole sales group, so none of them may fire without the
      // approver saying so. The approvals screen intercepts Approve with a
      // Send / Approve-only modal that sets this field; a request that somehow
      // arrives without it stays silent, which is the safe direction.
      const rateNotifyOptIn = req.body?.send_article_rate === "1";

      if (requestSnapshot?.entity_type === "SKU_BULK_CREATE") {
        // Same opt-in rule as a single new article, applied to the batch: only
        // variants that actually got created and carry a real rate are sent.
        // SFG mirrors queue at rate 0, so the > 0 filter drops them.
        const updates = appliedCreatedVariants
          .filter((variant) => Number(variant?.sale_rate) > 0)
          .map((variant) => ({
            id: Number(variant.id),
            newRate: variant.sale_rate,
          }));
        if (rateNotifyOptIn && updates.length > 0) {
          await sendSkuRateNotification({
            knex,
            chatId: process.env.WHATSAPP_RATE_NOTIFY_CHAT_ID,
            updates,
            user: req.user,
            approved: true,
            isNew: true,
          });
        } else {
          console.log(
            `[WhatsApp] new-article batch rate notify skipped: optedIn=${rateNotifyOptIn} created=${updates.length} (request ${requestSnapshot.id})`,
          );
        }
      }
      if (requestSnapshot?.entity_type === "SKU_BULK_RATE_UPDATE") {
        const variants = requestSnapshot.new_value?.variants;
        if (rateNotifyOptIn && Array.isArray(variants) && variants.length > 0) {
          await sendSkuRateNotification({
            knex,
            chatId: process.env.WHATSAPP_RATE_NOTIFY_CHAT_ID,
            updates: variants,
            user: req.user,
            approved: true,
          });
        } else if (!rateNotifyOptIn) {
          console.log(
            `[WhatsApp] bulk rate notify skipped: approver did not opt in (request ${requestSnapshot.id})`,
          );
        }
      }
      if (requestSnapshot?.entity_type === "SKU") {
        const isCreate =
          String(requestSnapshot.entity_id).toUpperCase() === "NEW" ||
          requestSnapshot.new_value?._action === "create";
        const singleRate = requestSnapshot.new_value?.sale_rate;
        if (isCreate) {
          // New article SKU: only notify when the admin opted in on approval and
          // the variant was actually created (appliedEntityId, not the "NEW"
          // placeholder) with a real rate. SFG variants queue with rate 0, so the
          // > 0 guard excludes them without a separate FG check.
          const optedIn = rateNotifyOptIn;
          const rate = Number(singleRate);
          if (optedIn && appliedEntityId && rate > 0) {
            await sendSkuRateNotification({
              knex,
              chatId: process.env.WHATSAPP_RATE_NOTIFY_CHAT_ID,
              updates: [{ id: Number(appliedEntityId), newRate: singleRate }],
              user: req.user,
              approved: true,
              isNew: true,
            });
          } else {
            console.log(
              `[WhatsApp] new-article rate notify skipped: optedIn=${optedIn} appliedEntityId=${appliedEntityId} sale_rate=${singleRate}`,
            );
          }
        } else if (singleRate !== null && singleRate !== undefined) {
          // A rate EDIT used to send here unconditionally -- no modal on the
          // approvals screen, and the requester's own checkbox never made it
          // into the payload, so nobody got a say. Now it needs the same
          // explicit opt-in the create branch above has always had.
          if (rateNotifyOptIn) {
            await sendSkuRateNotification({
              knex,
              chatId: process.env.WHATSAPP_RATE_NOTIFY_CHAT_ID,
              updates: [
                {
                  id: Number(requestSnapshot.entity_id),
                  newRate: singleRate,
                  oldRate: requestSnapshot.old_value?.sale_rate ?? null,
                },
              ],
              user: req.user,
              approved: true,
            });
          } else {
            console.log(
              `[WhatsApp] rate-edit notify skipped: approver did not opt in (request ${requestSnapshot.id})`,
            );
          }
        }
      }

      // Post the opening balance a party was created with. Runs here, after the
      // approve transaction has committed, because createVoucher opens its own
      // transaction and cannot be nested inside applyMasterDataChange's.
      // appliedEntityId is the real new party id — entity_id is still "NEW".
      if (requestSnapshot?.entity_type === "PARTY" && appliedEntityId) {
        const openingBalance = requestSnapshot.new_value?._opening_balance;
        if (openingBalance?.amount) {
          try {
            const party = await knex("erp.parties")
              .select("party_type", "branch_id")
              .where({ id: Number(appliedEntityId) })
              .first();
            await postPartyOpeningBalance({
              partyId: Number(appliedEntityId),
              partyType: party?.party_type,
              // The party's branch, NOT req.branchId — the approver may well be
              // working in a different branch than the party belongs to.
              branchId: party?.branch_id,
              amount: openingBalance.amount,
              direction: openingBalance.direction,
              asOfDate: openingBalance.as_of_date,
              req,
            });
          } catch (e) {
            // The party was created and the approval IS approved. Surface the
            // posting failure without making the approval look rejected.
            console.error("[parties] opening balance post failed:", e);
            setUiNotice(
              res,
              `${res.locals.t("error_opening_balance_post_failed")} ${e?.message || e}`,
            );
          }
        }
      }

      // Notify suppliers/labours/employees paid on an approved cash/journal
      // voucher. The request snapshot records the maker's supplier default or
      // an admin's chosen recipient kinds. Older snapshots without that choice
      // stay silent. A global env flag can disable the feature entirely. The
      // service re-validates voucher type/status and never throws.
      if (
        requestSnapshot?.entity_type === "VOUCHER" &&
        process.env.WHATSAPP_PAYMENT_NOTIFY_ENABLED !== "0" &&
        requestSnapshot?.new_value?.notify_payees === true
      ) {
        const voucherId = appliedEntityId || requestSnapshot.entity_id;
        const recipientKinds =
          requestSnapshot.new_value.notify_payee_kinds === undefined
            ? true
            : requestSnapshot.new_value.notify_payee_kinds;
        // Fire-and-observe (not awaited): the notifier paces itself across
        // payees to avoid WhatsApp throttling, which for a many-payee voucher
        // can take several seconds — that must never hold up the approval
        // response. It re-validates state and never throws; failures are logged
        // to erp.whatsapp_notification_log and surface on the dashboard alert.
        sendVoucherPaymentNotifications({ knex, voucherId, recipientKinds }).catch(
          (e) => console.error("[WhatsApp] payment notify error:", e?.message || e),
        );
      }

      // Informational only: any failure here must not turn an approval that
      // already committed into a reported failure, so it's fully isolated
      // from the outer catch and falls back to the plain success message.
      const approvedMessage = res.locals.t("approval_approved");
      let approvedNoticeMessage = approvedMessage;
      let hasDependents = false;
      let reviewUrl = null;
      try {
        if (requestSnapshot?.entity_type === "BOM") {
          const bomPayload = safeJson(requestSnapshot.new_value) || {};
          if (String(bomPayload._action || "").toLowerCase() === "approve_draft") {
            const approvedBomId = Number(
              appliedEntityId || bomPayload.bom_id || requestSnapshot.entity_id || 0,
            );
            const headerRow = approvedBomId
              ? await knex("erp.bom_header")
                  .select("item_id", "level")
                  .where({ id: approvedBomId })
                  .first()
              : null;
            if (headerRow) {
              ({ message: approvedNoticeMessage, hasDependents, reviewUrl } =
                await bomCopyService.buildApprovedNoticeMessage(knex, {
                  itemId: headerRow.item_id,
                  level: headerRow.level,
                  excludeBomId: approvedBomId,
                  baseMessage: approvedMessage,
                  t: res.locals.t,
                }));
            }
          }
        }
      } catch (noticeErr) {
        approvedNoticeMessage = approvedMessage;
        hasDependents = false;
        reviewUrl = null;
      }

      setUiNotice(
        res,
        approvedNoticeMessage,
        hasDependents
          ? { link: { href: reviewUrl, label: res.locals.t("bom_cascade_review_link") } }
          : { autoClose: true },
      );
      return res.redirect(`${req.baseUrl}?status=PENDING`);
    } catch (err) {
      console.error("[ERROR][Approval] Error in applyMasterDataChange:", err);
      let msg = res.locals.t("approval_apply_failed");
      if (err && err.code === "DUPLICATE_NAME") {
        msg = res.locals.t("error_duplicate_name");
      } else if (err?.code === "stock_transfer_out_received_locked") {
        msg = res.locals.t(err.code);
      } else if (err && err.code === "BOM_SNAPSHOT_MISMATCH") {
        msg = res.locals.t("bom_error_snapshot_mismatch");
      } else if (err && String(err.message || "").startsWith("wip_count_")) {
        msg = res.locals.t(err.message);
      } else if (err && err.message) {
        msg = publicErrorMessage(err, res.locals.t);
      }
      setUiNotice(res, msg, { autoClose: true, type: "error" });
      return res.redirect(`${req.baseUrl}?status=PENDING`);
    }
  },
);

// POST /:id/reject
/**
 * Undo the side effects a queued request left on the underlying entity.
 *
 * Shared by /:id/reject and /:id/withdraw: both close a PENDING request
 * without applying it, so both owe the same cleanup. Keeping it in one place
 * means a new entity type with pending state can't be handled by one path and
 * forgotten by the other.
 *
 * @param {object} trx      knex transaction
 * @param {object} request  the approval_request row being closed
 * @param {number} userId   whoever is closing it (rejecter or withdrawer)
 */
async function unwindPendingApprovalRequestTx(trx, request, userId) {
  if (request.entity_type === "BOM") {
    await bomService.resetPendingBomAfterRejectTx(trx, request);
  }

  if (request.request_type === "VOUCHER" && request.entity_type === "VOUCHER") {
    const payload =
      request?.new_value && typeof request.new_value === "object"
        ? request.new_value
        : {};
    const action = String(payload.action || "").toLowerCase();
    const voucherId = Number(request.entity_id || 0);
    // A PENDING header has posted nothing: only the approve path writes stock
    // and GL, and it flips the status as it does so. So once this request is
    // closed, a header still sitting on PENDING is a zombie -- no request is
    // left that could ever approve it -- and must be closed as REJECTED. The
    // `status: "PENDING"` guard below is what protects an already posted
    // voucher when a queued edit to it is rejected: that header is APPROVED,
    // so it keeps its status and only the request closes.
    //
    // The action label alone cannot decide this. createApprovalRequest keeps
    // one PENDING request per voucher and REWRITES it in place, so re-saving a
    // queued Physical Count Correction relabels its original "create" request
    // as "update" -- and a rejection then left the voucher reading "Pending"
    // on the voucher screen forever. The approve path already ignores the
    // label for exactly this reason (an "update" apply flips PENDING to
    // APPROVED); reject has to match it.
    //
    // "delete" is the one action excluded: rejecting a deletion must never be
    // what deletes the voucher.
    //
    // A withdrawal lands the header on REJECTED too: the voucher screens
    // already understand that status, and the approval_request row is what
    // records that this was a withdrawal rather than a rejection.
    const rejectsHeader = action !== "delete";
    if (rejectsHeader && Number.isInteger(voucherId) && voucherId > 0) {
      // Defensive: only close the header if this really was its last pending
      // decision. The de-dupe makes a second PENDING row unreachable today,
      // but voiding a voucher that another request still expects to approve
      // would strand that request.
      const otherPending = await trx("erp.approval_request")
        .where({
          request_type: "VOUCHER",
          entity_type: "VOUCHER",
          entity_id: String(request.entity_id),
          status: "PENDING",
        })
        .whereNot({ id: request.id })
        .first("id");

      if (!otherPending) {
        await trx("erp.voucher_header")
          .where({ id: voucherId, status: "PENDING" })
          .update({
            status: "REJECTED",
            approved_by: userId,
            approved_at: trx.fn.now(),
          });
      }
    }
  }
}

/**
 * Read the mandatory decision note off a reject/withdraw POST.
 *
 * Closing a request is the one place where the person deciding owes the other
 * side an explanation, so a blank note is refused before any DB work happens
 * and the request stays PENDING. The UI blocks empty submissions client-side;
 * this is the backstop for a direct POST.
 *
 * HttpError(400) gives both audiences the right thing: a browser POST carries a
 * referer, so the error handler redirects back to the approvals page with the
 * message in the ui_error modal, while a headless POST gets a plain 400 body.
 *
 * @returns {string} the normalized note
 * @throws  {HttpError} 400 when the note is missing or whitespace-only
 */
function readDecisionNote(req, res, requiredMessageKey) {
  const note = normalizeDecisionNote(req.body?.decision_notes);
  if (!note) throw new HttpError(400, res.locals.t(requiredMessageKey));
  return note;
}

// POST /:id/withdraw - the requester pulls back their own pending request.
// Deliberately gated on "navigate", not "approve": this is not a checker
// decision, so it needs no approval rights and no new role grants. The row is
// closed as WITHDRAWN (never deleted) so admins keep the full audit trail and
// any pending state on the underlying entity is unwound exactly as a rejection
// would unwind it.
router.post(
  "/:id/withdraw",
  requirePermission("SCREEN", "administration.approvals", "navigate"),
  async (req, res, next) => {
    const id = Number(req.params.id);
    if (!id) return next(new HttpError(400, res.locals.t("error_invalid_id")));
    const userId = Number(req.user?.id || 0);
    if (!userId)
      return next(new HttpError(403, res.locals.t("permission_denied")));

    try {
      const reason = readDecisionNote(req, res, "withdraw_reason_required");
      await knex.transaction(async (trx) => {
        const request = await trx("erp.approval_request").where({ id }).first();
        if (!request || request.status !== "PENDING") {
          throw new Error(res.locals.t("approval_request_not_found"));
        }
        // Own requests only - admins included. Withdrawing someone else's
        // request is a rejection, and that path records who decided it.
        if (Number(request.requested_by) !== userId) {
          throw new HttpError(403, res.locals.t("permission_denied"));
        }

        await unwindPendingApprovalRequestTx(trx, request, userId);

        // decided_by = requested_by is legal only for WITHDRAWN
        // (approval_request_maker_checker_check, 102_approval_withdraw.sql).
        await trx("erp.approval_request").where({ id }).update({
          status: "WITHDRAWN",
          decided_by: userId,
          decided_at: trx.fn.now(),
          decision_notes: reason,
        });

        await insertActivityLog(trx, {
          branch_id: request.branch_id,
          user_id: userId,
          entity_type: request.entity_type,
          entity_id: request.entity_id,
          voucher_type_code:
            resolveApprovalRequestVoucherTypeCode(request) || null,
          action: "CANCEL",
          ip_address: req.ip,
          context: {
            source: "approval-withdraw",
            approval_request_id: request.id,
            requested_entity_id: request.entity_id,
            decision: "WITHDRAWN",
            decision_notes: reason,
            request_type: request.request_type,
            summary: request.summary || null,
            old_value: request.old_value || null,
            new_value: request.new_value || null,
          },
        });
      });

      // No notification: the requester is the one who did this.
      setUiNotice(res, res.locals.t("approval_withdrawn"), { autoClose: true });
      res.redirect(`${req.baseUrl}?status=PENDING`);
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  "/:id/reject",
  requirePermission("SCREEN", "administration.approvals", "approve"),
  async (req, res, next) => {
    const id = Number(req.params.id);
    if (!req.user?.isAdmin)
      return next(new HttpError(403, res.locals.t("permission_denied")));

    try {
      const reason = readDecisionNote(req, res, "reject_reason_required");
      let requestSnapshot = null;
      await knex.transaction(async (trx) => {
        const request = await trx("erp.approval_request").where({ id }).first();
        if (!request || request.status !== "PENDING") {
          throw new Error(res.locals.t("approval_request_not_found"));
        }
        requestSnapshot = request;

        await unwindPendingApprovalRequestTx(trx, request, req.user.id);

        await trx("erp.approval_request").where({ id }).update({
          status: "REJECTED",
          decided_by: req.user.id,
          decided_at: trx.fn.now(),
          decision_notes: reason,
        });

        await insertActivityLog(trx, {
          branch_id: request.branch_id,
          user_id: req.user.id,
          entity_type: request.entity_type,
          entity_id: request.entity_id,
          voucher_type_code:
            resolveApprovalRequestVoucherTypeCode(request) || null,
          action: "REJECT",
          ip_address: req.ip,
          context: {
            source: "approval-decision",
            approval_request_id: request.id,
            requested_entity_id: request.entity_id,
            decision: "REJECTED",
            decision_notes: reason,
            request_type: request.request_type,
            summary: request.summary || null,
            old_value: request.old_value || null,
            new_value: request.new_value || null,
          },
        });
      });
      if (requestSnapshot?.requested_by) {
        // Deep-link to the request itself, not just the Rejected tab: the
        // approvals page auto-opens the detail modal for ?request_id=, so the
        // requester lands on the full reason rather than on a filtered list.
        const link = `/administration/approvals?status=REJECTED&request_id=${encodeURIComponent(
          String(requestSnapshot.id),
        )}`;
        // The reason rides inside `message` deliberately. The toast renderer
        // assigns message via textContent, whereas payload.summary is
        // interpolated into innerHTML -- so this keeps user-typed text off the
        // unescaped path.
        const message = res.locals
          .t("approval_rejected_detail_with_reason")
          .replace("{summary}", requestSnapshot.summary || "")
          .replace("{reason}", reason);

        notifyApprovalDecision({
          userId: requestSnapshot.requested_by,
          payload: {
            status: "REJECTED",
            requestId: requestSnapshot.id,
            summary: requestSnapshot.summary || "",
            link,
            message,
            decisionNotes: reason,
            sticky: true,
          },
        });

        // The SSE push above is in-memory only: capped, wiped on restart, and
        // acked away by any visit to this page. This is the durable copy, so a
        // requester who was offline still finds out why. Fire-and-forget -- a
        // notification failure must never fail the rejection itself.
        notifyApprovalDecisionInApp({
          knex,
          approvalRequestId: requestSnapshot.id,
          userId: requestSnapshot.requested_by,
          branchId: requestSnapshot.branch_id || null,
          title: res.locals.t("approval_rejected"),
          body: message,
          link,
        });
      }
      setUiNotice(res, res.locals.t("approval_rejected"), { autoClose: true });
      res.redirect(`${req.baseUrl}?status=PENDING`);
    } catch (err) {
      next(err);
    }
  },
);

module.exports = router;
// Exported for src/scripts/test-approval-reject-voucher-status.js. Reject and
// withdraw both delegate their cleanup here, so pinning this one function down
// covers both paths without standing up an HTTP request.
module.exports.unwindPendingApprovalRequestTx = unwindPendingApprovalRequestTx;
