const { insertActivityLog } = require("../../utils/audit-log");
const { HttpError } = require("../../middleware/errors/http-error");

// Called behind the screen's existing handling permission. Acknowledging a
// failure preserves its outcome and reason; queued/sent messages are untouched.
const markWhatsAppFailuresHandled = async ({ knex, req, id }) => {
  if (!req?.user) throw new HttpError(403, "Permission denied");
  const single = id !== undefined;
  const notificationId = Number(id);
  if (single && (!Number.isSafeInteger(notificationId) || notificationId <= 0)) {
    throw new HttpError(400, "Invalid notification ID");
  }
  if (typeof req.applyBranchScope !== "function" && !req.user.isAdmin) {
    throw new HttpError(403, "Branch access unavailable");
  }
  return knex.transaction(async trx => {
    const query = trx("erp.whatsapp_notification_log")
      .where({ status: "FAILED" }).whereNull("resolved_at");
    if (single) query.where("id", notificationId);
    if (req.applyBranchScope) req.applyBranchScope(query, "branch_id");
    const rows = await query.update({ resolved_at: trx.fn.now() }).returning(["id", "branch_id"]);
    if (rows.length) {
      const branches = [...new Set(rows.map(row => Number(row.branch_id)).filter(Boolean))];
      await insertActivityLog(trx, {
        userId: req.user.id,
        branchId: branches.length === 1 ? branches[0] : null,
        entityType: "WHATSAPP_NOTIFICATION",
        entityId: single ? notificationId : "ALL",
        action: "UPDATE",
        ipAddress: req.ip || null,
        context: { operation: "MARK_HANDLED", affectedCount: rows.length, branchIds: branches },
      });
    }
    return rows.length;
  });
};

module.exports = { markWhatsAppFailuresHandled };
