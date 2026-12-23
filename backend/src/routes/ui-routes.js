const { loadPartyBalanceAlerts } = require("../services/administration/party-balance-alert-service");
const express = require("express");
const knex = require("../db/knex");
const authRoutes = require("./administration/auth");
const approvalRoutes = require("./administration/approvals");
const administrationRoutes = require("./administration");
const voucherRoutes = require("./vouchers");
const reportRoutes = require("./reports");
const masterDataRoutes = require("./master_data");
const hrPayrollRoutes = require("./hr-payroll");
const {
  loadDashboardData,
  loadRecentDashboardVouchers,
} = require("../services/administration/dashboard-service");
const { resolveDashboardPeriod } = require("../services/administration/dashboard-period-service");
const {
  loadAdminDashboardOverview,
} = require("../services/administration/dashboard-metrics-service");
const {
  loadDashboardCharts,
  resolveRange,
} = require("../services/administration/dashboard-charts-service");
const {
  loadActivityFeed,
} = require("../services/administration/dashboard-activity-service");
const { requirePermission } = require("../middleware/access/role-permissions");
const { translateUrduWithFallback } = require("../utils/translate");
const {
  registerApprovalStream,
  ackApprovalDecisions,
} = require("../utils/approval-events");
const {
  listNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  backfillPendingApprovalNotifications,
} = require("../utils/in-app-notifications");

const router = express.Router();

router.use("/auth", authRoutes);
router.use("/administration", administrationRoutes);
router.use("/administration/approvals", approvalRoutes); // keep for direct/legacy links
router.use("/master-data", masterDataRoutes);
router.use("/hr-payroll", hrPayrollRoutes);
router.use("/vouchers", voucherRoutes);
router.use("/reports", reportRoutes);

router.get("/events/approvals", (req, res) => {
  if (!req.user) {
    return res.status(401).end();
  }
  registerApprovalStream(req, res);
  // Safety net: pick up any recent pending approvals that weren't delivered by
  // an instant trigger (e.g. SKU screen inserts). Registered above first so the
  // live push in notifyPendingApproval reaches this now-connected user.
  backfillPendingApprovalNotifications(knex).catch((err) => {
    console.error("[notifications] backfill on stream connect failed", {
      error: err?.message || err,
    });
  });
});

router.post("/events/approvals/ack", (req, res) => {
  if (!req.user) {
    return res.status(401).end();
  }
  ackApprovalDecisions(req.user.id);
  res.json({ ok: true });
});

// In-ERP notifications (bell + unread count). All keyed off req.user.id.
router.get("/notifications", async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  try {
    // Generate any missing notifications for recent pending approvals before
    // listing, so paths without an instant trigger still surface here.
    await backfillPendingApprovalNotifications(knex);
    const data = await listNotifications(knex, req.user.id);
    res.json({ ok: true, ...data });
  } catch (err) {
    next(err);
  }
});

router.post("/notifications/:id/read", async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: "Invalid notification id" });
  }
  try {
    await markNotificationRead(knex, req.user.id, id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.post("/notifications/read-all", async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  try {
    await markAllNotificationsRead(knex, req.user.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

router.get("/whoami", (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  res.json({
    id: req.user.id,
    username: req.user.username,
    role: req.user.primaryRoleName,
    branchIds: req.user.branchIds,
    branchId: req.branchId,
  });
});

router.get(
  "/test-permission",
  requirePermission("MODULE", "administration", "navigate"),
  (req, res) => {
    res.json({ ok: true, permission: "MODULE:administration:navigate" });
  },
);

router.post("/translate", async (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }

  const text = typeof req.body.text === "string" ? req.body.text.trim() : "";
  const mode =
    typeof req.body.mode === "string" ? req.body.mode.trim() : "translate";
  if (!text) {
    return res.json({ translated: "" });
  }

  const startedAt = Date.now();
  const requestId = `tr-${startedAt}-${Math.random().toString(36).slice(2, 8)}`;
  const textPreview = text.length > 64 ? `${text.slice(0, 64)}...` : text;
  const routeLogger = {
    error: (message, details = {}) => {
      console.error(message, {
        request_id: requestId,
        mode,
        user_id: req.user?.id || null,
        text_length: text.length,
        text_preview: textPreview,
        ...details,
      });
    },
  };

  try {
    const translatePromise = translateUrduWithFallback({
      text,
      mode,
      logger: routeLogger,
    });
    const timeoutPromise = new Promise((_, reject) => {
      setTimeout(
        () => reject(new Error("Translation request timed out")),
        12000,
      );
    });
    const {
      translated,
      provider,
      azure_error: azureError,
    } = await Promise.race([translatePromise, timeoutPromise]);
    console.log("[translate-route] success", {
      request_id: requestId,
      mode,
      provider,
      duration_ms: Date.now() - startedAt,
      text_length: text.length,
    });
    return res.json({ translated, provider, azure_error: azureError });
  } catch (err) {
    console.error("[translate-route] translation failed", {
      request_id: requestId,
      mode,
      user_id: req.user?.id || null,
      duration_ms: Date.now() - startedAt,
      text_length: text.length,
      text_preview: textPreview,
      error: err?.message || err,
      stack: err?.stack || null,
    });
    return res
      .status(502)
      .json({ error: "Translation unavailable", detail: err.message });
  }
});

// Company-wide balance anomalies are visible only to administrators.
router.get("/dashboard/balance-alerts", async (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: "Not authenticated" });
  if (!req.user.isAdmin) return res.status(403).json({ error: "Forbidden" });
  res.set("Cache-Control", "no-store");
  try {
    const data = await loadPartyBalanceAlerts({ knex, isAdmin: req.user.isAdmin });
    res.json({ status: "ok", ...data });
  } catch (err) {
    console.error("Error in PartyBalanceAlertController:", err);
    next(err);
  }
});

router.get("/", async (req, res, next) => {
  try {
    // The premium Admin Home dashboard (KPIs, alerts, analytics, activity feed)
    // is admin-only; other users keep the lightweight summary dashboard.
    const isAdmin = Boolean(req.user?.isAdmin);
    const wantsHtml = Boolean(req.accepts("html"));
    const dashboardPeriod = resolveDashboardPeriod({ mode: req.query.periodMode });
    const analyticsRange = resolveRange({
      period: req.query.analytics_period || "last30",
      from: req.query.analytics_from,
      to: req.query.analytics_to,
    });
    // Admin HTML uses the recent vouchers here and loads activity separately.
    const [dashboard, overview] = await Promise.all([
      isAdmin && wantsHtml
        ? loadRecentDashboardVouchers({ knex, req }).then((recentVouchers) => ({ recentVouchers }))
        : loadDashboardData({ knex, req, can: res.locals.can }),
      isAdmin
        ? loadAdminDashboardOverview({
            knex,
            req,
            can: res.locals.can,
            period: dashboardPeriod,
            includeBranchBreakdown: wantsHtml,
          })
        : null,
    ]);
    const { metrics = null, branchBreakdown = null } = overview || {};

    if (wantsHtml) {
      return res.render("base/layouts/main", {
        title: res.locals.t("dashboard"),
        user: req.user,
        branchId: req.branchId,
        branchScope: req.branchScope,
        csrfToken: res.locals.csrfToken,
        view: "../../dashboard/index",
        t: res.locals.t,
        dashboard,
        metrics,
        isAdmin,
        branchBreakdown,
        dashboardPeriod,
        analyticsRange,
        dashboardCurrency: /^[A-Z]{3}$/.test(process.env.ERP_CURRENCY_CODE || "")
          ? process.env.ERP_CURRENCY_CODE : "PKR",
      });
    }

    res.json({ status: "ok", dashboard, metrics, dashboardPeriod });
  } catch (err) {
    next(err);
  }
});

// Async analytics feed for the Admin Home dashboard charts (Section 3).
router.get("/dashboard/analytics", async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  if (!req.user.isAdmin) {
    return res.status(403).json({ error: "Forbidden" });
  }
  try {
    const range = resolveRange({
      period: req.query.period || "last30",
      from: req.query.from,
      to: req.query.to,
    });
    const data = await loadDashboardCharts({
      knex,
      req,
      can: res.locals.can,
      from: range.from,
      to: range.to,
    });
    res.json({ status: "ok", period: range.period, ...data });
  } catch (err) {
    next(err);
  }
});

// Paginated recent-activity feed for the Admin Home dashboard (Section 4).
router.get("/dashboard/activity", async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  if (!req.user.isAdmin) {
    return res.status(403).json({ error: "Forbidden" });
  }
  try {
    const feed = await loadActivityFeed({
      knex,
      req,
      t: res.locals.t,
      query: req.query,
    });
    res.json({ status: "ok", ...feed });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
