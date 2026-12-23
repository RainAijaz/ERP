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
    await expect(page.locator("[data-balance-suppliers]")).toHaveText("1 · 100.00");
    await expect(page.locator("[data-balance-customers]")).toHaveText("1 · 200.00");
    await expect(page.locator("[data-balance-items] li")).toHaveCount(2);
    await expect(page.locator("[data-balance-items] img")).toHaveCount(0);
    await expect(page.locator("[data-balance-items] a").first()).toHaveAttribute("href", /supplier-ledger.*party_id=1/);
    payload = { ...initial, suppliers: 0, customers: 0, supplierAmount: "0", customerAmount: "0", total: 0, items: [] };
    await page.evaluate(() => window.dispatchEvent(new Event("erp:party-balance-changed")));
    await expect(page.locator("[data-balance-items] li")).toHaveCount(0);
    await expect(page.locator("[data-balance-suppliers]")).toHaveText("0 · 0.00");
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
