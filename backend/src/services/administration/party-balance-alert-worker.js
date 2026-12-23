"use strict";

const { Client } = require("pg");
const { notifyUser } = require("../../utils/approval-events");
const { getUnreadCount } = require("../../utils/in-app-notifications");
const { adminRoleSqlPredicate } = require("../../utils/admin-role");
const { resolveDashboardPeriod } = require("./dashboard-period-service");
const {
  TYPE, drainBalanceAlerts, enqueueBalanceReview, getActiveAdminIds,
} = require("./party-balance-alert-service");

// LISTEN uses a dedicated connection, never a permanently checked-out pool
// connection. Durable queue + recovery sweep cover disconnects and restarts.
const startPartyBalanceAlertWorker = ({ knex }) => {
  let client;
  let stopped = false;
  let reconnectTimer;
  let interval;
  let draining;
  let rerun = false;
  let reviewedDate;
  const log = (error) => console.error("Error in PartyBalanceAlertWorker:", error?.message || error);

  const requestDrain = () => {
    rerun = true;
    if (draining) return draining;
    draining = (async () => {
      while (rerun && !stopped) {
        rerun = false;
        let result;
        do {
          result = await drainBalanceAlerts({ knex });
        } while (result.more && !stopped);
      }
    })().catch(log).finally(() => { draining = null; });
    return draining;
  };

  const publishChange = async () => {
    const predicate = await adminRoleSqlPredicate({ table: "rt" });
    const ids = await getActiveAdminIds(knex, predicate);
    for (const id of ids) {
      notifyUser({ userId: Number(id), event: "party_balance_changed", payload: { changed: true } });
    }
  };

  const publishNotification = async (id) => {
    if (!/^[1-9][0-9]*$/.test(String(id))) return;
    const predicate = await adminRoleSqlPredicate({ table: "rt" });
    const row = await knex("erp.notification as n")
      .join("erp.users as u", "u.id", "n.user_id")
      .join("erp.role_templates as rt", "rt.id", "u.primary_role_id")
      .join("erp.party_balance_alert as a", "a.id", "n.party_balance_alert_id")
      .where({ "n.id": id, "n.type": TYPE, "a.active": true, "n.is_read": false })
      .whereColumn("a.episode", "n.balance_alert_episode")
      .whereRaw(predicate).whereRaw("lower(trim(u.status)) = 'active'")
      .first("n.id", "n.user_id", "n.type", "n.title", "n.body", "n.link", "n.context_json");
    if (!row) return;
    const unreadCount = await getUnreadCount(knex, row.user_id);
    notifyUser({
      userId: Number(row.user_id), event: "notification",
      payload: { ...row, recipientUserId: String(row.user_id), unreadCount },
    });
  };

  const recover = async () => {
    const date = resolveDashboardPeriod().today;
    if (date !== reviewedDate) {
      await enqueueBalanceReview(knex);
      reviewedDate = date;
    }
    await requestDrain();
  };

  const reconnect = () => {
    if (stopped || reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect().catch(log);
    }, 5000);
    reconnectTimer.unref?.();
  };

  const connect = async () => {
    if (stopped) return;
    const settings = knex.client.connectionSettings;
    const connection = new Client({
      // Knex makes password non-enumerable; an object spread alone drops it.
      ...(typeof settings === "string" ? { connectionString: settings }
        : { ...settings, password: settings.password }),
      application_name: "erp-party-balance-alerts",
    });
    client = connection;
    connection.on("notification", (message) => {
      if (message.channel === "erp_party_balance_dirty") requestDrain();
      if (message.channel === "erp_party_balance_notification") publishNotification(message.payload).catch(log);
      if (message.channel === "erp_party_balance_changed") publishChange().catch(log);
    });
    const disconnected = () => {
      if (client !== connection) return;
      client = null;
      connection.end().catch(log);
      reconnect();
    };
    connection.on("error", (error) => { log(error); disconnected(); });
    connection.on("end", disconnected);
    try {
      await connection.connect();
      await connection.query("LISTEN erp_party_balance_dirty; LISTEN erp_party_balance_notification; LISTEN erp_party_balance_changed");
      // Rehydrate every connected admin tab after reconnect, including when a
      // different Node process handled the write while this listener was down.
      await recover();
      await publishChange();
    } catch (error) {
      log(error);
      disconnected();
    }
  };

  interval = setInterval(() => recover().catch(log), 15000);
  interval.unref?.();
  connect().catch(log);
  return async () => {
    stopped = true;
    clearInterval(interval);
    clearTimeout(reconnectTimer);
    const connection = client;
    client = null;
    if (connection) await connection.end();
    if (draining) await draining;
  };
};

module.exports = { startPartyBalanceAlertWorker };
