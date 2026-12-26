const { test, expect } = require("@playwright/test");
const ejs = require("ejs");
const fs = require("node:fs");
const path = require("node:path");
const { resolveTranslation } = require("../../src/middleware/core/locale");

const template = path.resolve(__dirname, "../../src/views/dashboard/party-balance-alerts.ejs");
const initial = {
  status: "ok", suppliers: 1, customers: 1, supplierAmount: "100", customerAmount: "200", total: 2,
  items: [
    { partyId: "1", partyType: "SUPPLIER", name: "<img src=x onerror=alert(1)>", nameUr: "سپلائر", amount: "100", direction: "receivable", href: "/reports/purchases/supplier-ledger?party_id=1&load_report=1" },
    { partyId: "2", partyType: "CUSTOMER", name: "Customer B", nameUr: "کسٹمر", amount: "200", direction: "payable", href: "/reports/sales/customer-ledger?party_id=2&load_report=1" },
  ],
};

for (const locale of ["en", "ur"]) {
  test("dashboard renders names/amounts and updates immediately on live change: " + locale, async ({ page }) => {
    let payload = initial;
    const html = ejs.render(fs.readFileSync(template, "utf8"), {
      locale, t: (key) => resolveTranslation(locale, key),
    }, { filename: template });
    await page.route("http://balance.test/**", (route) => {
      if (new URL(route.request().url()).pathname === "/dashboard/balance-alerts") {
        return route.fulfill({ json: payload });
      }
      return route.fulfill({ body: '<!doctype html><html><head><meta charset="utf-8"></head><body>' + html + "</body></html>", contentType: "text/html" });
    });
    await page.goto("http://balance.test");
    await expect(page.locator("[data-balance-count]")).toHaveText("2");
    await expect(page.locator("[data-party-balance-alerts]")).not.toHaveAttribute("open");
    await page.locator("[data-party-balance-alerts] > summary").click();
    await expect(page.locator("[data-balance-content]")).toBeVisible();
    await expect(page.locator("[data-balance-suppliers], [data-balance-customers]")).toHaveCount(0);
    await expect(page.locator("[data-balance-items] li")).toHaveCount(2);
    await expect(page.locator("[data-balance-items] img")).toHaveCount(0);
    await expect(page.locator("[data-balance-items] a").first()).toHaveAttribute("href", /supplier-ledger.*party_id=1/);
    payload = { ...initial, suppliers: 0, customers: 0, supplierAmount: "0", customerAmount: "0", total: 0, items: [] };
    await page.evaluate(() => window.dispatchEvent(new Event("erp:party-balance-changed")));
    await expect(page.locator("[data-balance-items] li")).toHaveCount(0);
    await expect(page.locator("[data-balance-count]")).toHaveText("0");
    await expect(page.locator("[data-party-balance-alerts]")).toHaveAttribute("open", "");
    await expect(page.locator("[data-balance-state]")).toHaveText(resolveTranslation(locale, "all_clear"));
  });
}

test("failed dashboard load shows retry and recovers", async ({ page }) => {
  let fail = true;
  const html = ejs.render(fs.readFileSync(template, "utf8"), {
    locale: "en", t: (key) => resolveTranslation("en", key),
  }, { filename: template });
  await page.route("http://balance.test/**", (route) => {
    if (new URL(route.request().url()).pathname === "/dashboard/balance-alerts") {
      return fail ? route.fulfill({ status: 503, body: "Unavailable" }) : route.fulfill({ json: initial });
    }
    return route.fulfill({ body: '<!doctype html><html><head><meta charset="utf-8"></head><body>' + html + "</body></html>", contentType: "text/html" });
  });
  await page.goto("http://balance.test");
  await expect(page.locator("[data-balance-count]")).toHaveText("—");
  await expect(page.locator("[data-party-balance-alerts]")).not.toHaveAttribute("open");
  await page.locator("[data-party-balance-alerts] > summary").click();
  await expect(page.locator("[data-balance-retry]")).toBeVisible();
  fail = false;
  await page.locator("[data-balance-retry]").click();
  await expect(page.locator("[data-balance-items] li")).toHaveCount(2);
  await expect(page.locator("[data-balance-retry]")).toBeHidden();
});

test("shared layout and dashboard templates compile", () => {
  for (const relative of ["base/layouts/main.ejs", "dashboard/index.ejs"]) {
    const filename = path.resolve(__dirname, "../../src/views", relative);
    expect(() => ejs.compile(fs.readFileSync(filename, "utf8"), { filename })).not.toThrow();
  }
});

for (const width of [390, 980, 1440]) {
  test("balance reversal row stays collapsed while other alerts remain visible at width " + width, async ({ page }) => {
    const filename = path.resolve(__dirname, "../../src/views/dashboard/index.ejs");
    const html = ejs.render(fs.readFileSync(filename, "utf8"), {
      locale: "en", isAdmin: true, user: { isAdmin: true }, can: () => true,
      t: (key) => resolveTranslation("en", key),
      metrics: { kpis: {}, alerts: { overdueReceivables: 2 } }, branchBreakdown: null,
      dashboard: { recentVouchers: [], summary: {} },
      dashboardPeriod: { mode: "rolling", today: "2026-12-26" },
      analyticsRange: { period: "last30", from: "2026-11-27", to: "2026-12-26" },
      dashboardCurrency: "PKR",
      formatNumberDisplay: (value) => String(value ?? 0),
      formatDateDisplay: (value) => value || "-",
    }, { filename });
    // Run the actual alert markup and section navigation without loading charts.
    const alerts = html.match(/<section id="alerts-panel"[\s\S]*?<\/section>/)[0];
    const navigation = html.match(/<nav[^>]*data-dashboard-navigation[\s\S]*?<\/nav>/)[0];
    const marker = html.indexOf("const sections = document.querySelector");
    const script = html.slice(html.lastIndexOf("<script>", marker), html.indexOf("</script>", marker) + 9);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("http://collapse.test/**", (route) => {
      if (new URL(route.request().url()).pathname === "/dashboard/balance-alerts") {
        return route.fulfill({ json: initial });
      }
      return route.fulfill({ contentType: "text/html", body:
        "<!doctype html><html><body>" + navigation + alerts + script + "</body></html>" });
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto("http://collapse.test");
    const details = page.locator("details[data-party-balance-alerts]");
    const summary = details.locator(":scope > summary");
    await expect(details).not.toHaveAttribute("open");
    await expect(details).toBeVisible();
    await expect(page.locator("[data-balance-content]")).toBeHidden();
    await expect(page.locator('#alerts-panel a[href="/reports/sales/customer-balances"]')).toBeVisible();
    await expect(page.locator("[data-balance-count]")).toHaveText("2");
    await summary.click();
    await expect(details).toHaveAttribute("open", "");
    await expect(page.locator("[data-balance-items] li")).toHaveCount(2);
    await expect(page.locator("[data-balance-suppliers], [data-balance-customers]")).toHaveCount(0);
    await expect(details).toHaveClass(/bg-white/);
    await page.setViewportSize({ width: width === 1440 ? 390 : 1440, height: 900 });
    await expect(details).toHaveAttribute("open", "");
    await summary.click();
    await expect(details).not.toHaveAttribute("open");
    await page.locator('[data-dashboard-navigation] a[href="#alerts-panel"]').click();
    await expect(details).not.toHaveAttribute("open");
    await page.evaluate(() => window.dispatchEvent(new Event("erp:party-balance-changed")));
    await expect(details).not.toHaveAttribute("open");
    await page.reload();
    await expect(details).not.toHaveAttribute("open");
    await summary.focus();
    await summary.press("Enter");
    await expect(details).toHaveAttribute("open", "");
    expect(errors).toEqual([]);
  });
}


function liveScripts(locals) {
  const filename = path.resolve(__dirname, "../../src/views/base/layouts/main.ejs");
  const source = fs.readFileSync(filename, "utf8");
  return ["// Live approval event stream", "// Notifications bell:"].map((marker) => {
    const at = source.indexOf(marker);
    const start = source.lastIndexOf("<script>", at);
    const end = source.indexOf("</script>", at) + "</script>".length;
    return ejs.render(source.slice(start, end), locals, { filename });
  }).join("\n");
}

for (const locale of ["en", "ur"]) {
  test("live supplier reversal appears immediately in the existing bell and popup: " + locale, async ({ page }) => {
    const t = (key) => resolveTranslation(locale, key);
    const scripts = liveScripts({ locale, t, user: { id: 1, isAdmin: true }, csrfToken: "test-token" });
    await page.route("http://live.test/**", (route) => {
      if (new URL(route.request().url()).pathname === "/notifications") {
        return route.fulfill({ json: { unreadCount: 0, items: [] } });
      }
      return route.fulfill({ contentType: "text/html", body:
        '<!doctype html><html><head><meta charset="utf-8"><style>.hidden{display:none}</style></head><body>' +
        '<div data-notif-root><button data-notif-toggle></button><div data-notif-panel class="hidden"><div data-notif-list></div><button data-notif-readall></button></div><span data-notif-badge></span></div>' +
        '<script>window.EventSource=class{constructor(){window.fakeSource=this;this.handlers={}}addEventListener(name,fn){this.handlers[name]=fn}close(){}};</script>' +
        scripts + "</body></html>" });
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("http://live.test");
    await expect.poll(() => page.evaluate(() => Boolean(window.erpNotifyBell && window.fakeSource))).toBe(true);
    await expect(page.locator("[data-notif-empty]")).toHaveCount(1);
    await page.evaluate(() => window.fakeSource.handlers.notification({
      data: JSON.stringify({
        id: "1", type: "PARTY_BALANCE_REVERSAL", recipientUserId: "1", unreadCount: 1,
        link: "/reports/purchases/supplier-ledger?party_id=1&load_report=1",
        context_json: { partyType: "SUPPLIER", name: "Supplier A", nameUr: "سپلائر", amount: "500", direction: "receivable" },
      }),
    }));
    await expect(page.locator("[data-notif-toast]")).toBeVisible();
    await expect(page.locator("[data-notif-toast]")).toContainText(t("supplier_balance_receivable"));
    await expect(page.locator("[data-notif-toast]")).toContainText("500.00");
    await expect(page.locator("[data-notif-badge]")).toHaveText("1");
    expect(errors).toEqual([]);
  });
}

test("non-admin browser cannot display a forwarded balance notification", async ({ page }) => {
  const scripts = liveScripts({
    locale: "en", t: (key) => resolveTranslation("en", key),
    user: { id: 2, isAdmin: false }, csrfToken: "test-token",
  });
  await page.route("http://restricted.test/**", (route) => {
    if (new URL(route.request().url()).pathname === "/notifications") {
      return route.fulfill({ json: { unreadCount: 0, items: [] } });
    }
    return route.fulfill({ contentType: "text/html", body:
      '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
      '<div data-notif-root><button data-notif-toggle></button><div data-notif-panel><div data-notif-list></div><button data-notif-readall></button></div><span data-notif-badge></span></div>' +
      '<script>window.EventSource=class{constructor(){this.handlers={}}addEventListener(name,fn){this.handlers[name]=fn}close(){}};</script>' +
      scripts + "</body></html>" });
  });
  await page.goto("http://restricted.test");
  await page.evaluate(() => window.erpNotifyBell.onRemote({
    id: "1", type: "PARTY_BALANCE_REVERSAL", recipientUserId: "1", unreadCount: 1,
    context_json: { partyType: "SUPPLIER", name: "Private supplier", amount: "500", direction: "receivable" },
  }));
  await expect(page.locator("[data-notif-item]")).toHaveCount(0);
  await expect(page.locator("[data-notif-toast]")).toHaveCount(0);
});

