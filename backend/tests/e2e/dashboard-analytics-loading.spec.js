const { test, expect } = require('@playwright/test');
const ejs = require('ejs');
const fs = require('node:fs');
const path = require('node:path');

// Exercise the real dashboard, picker, charts and shared overlay without
// requiring production credentials or changing any ERP data.
const views = path.resolve(__dirname, '../../src/views');
const origin = 'http://dashboard.test';
const overlay = '[data-global-loading-overlay]';
const translations = {
  loading: 'Loading', generic_error: 'Unable to load',
  invalid_date_range: 'Invalid date range', dashboard_updated: 'Updated',
};

function dashboardHtml(locale = 'en', isAdmin = true) {
  const locals = {
    locale, isAdmin, user: { isAdmin }, can: () => isAdmin,
    t: (key) => translations[key] || key,
    metrics: { kpis: {}, alerts: {} }, branchBreakdown: null,
    dashboard: { recentVouchers: [], summary: {} },
    dashboardPeriod: { mode: 'rolling', today: '2026-12-18' },
    analyticsRange: { period: 'last30', from: '2026-11-19', to: '2026-12-18' },
    dashboardCurrency: 'PKR',
    formatNumberDisplay: (value) => String(value ?? 0),
    formatDateDisplay: (value) => value || '-',
  };
  const render = (file) => ejs.render(fs.readFileSync(file, 'utf8'), locals, { filename: file });
  const loader = render(path.join(views, 'base/partials/global-loading-overlay.ejs'));
  const dashboard = render(path.join(views, 'dashboard/index.ejs'));
  return `<!doctype html><html lang="${locale}" dir="${locale === 'ur' ? 'rtl' : 'ltr'}"><head><meta charset="utf-8">
    <style>.hidden,[hidden]{display:none!important} canvas{max-height:260px}</style>
    <script>window.erpDisplay={formatDate:(value)=>value};</script>
    </head><body>${loader}${dashboard}</body></html>`;
}

function payload(from = '2026-11-19', to = '2026-12-18') {
  const series = { labels: [from], hasData: true };
  const summary = Object.fromEntries(['sales', 'purchases', 'netProfit', 'margin']
    .map((key) => [key, { value: 100, previous: 90, changePercent: 11.1 }]));
  return {
    status: 'ok', generatedAt: '2026-12-18T08:00:00Z', summary,
    range: { from, to, snapshotDate: '2026-12-18', previous: { from: '2026-10-20', to: '2026-11-18' } },
    charts: {
      salesVsPurchase: { ...series, sales: [100], purchase: [50] },
      revenueVsExpenses: { ...series, revenue: [100], cogs: [30], expense: [20], netProfitBeforeTax: [50] },
      profitTrend: { ...series, grossProfit: [70], netProfitBeforeTax: [50] },
      topProducts: { labels: ['Article 1'], values: [100] },
      topRawMaterials: { labels: ['Material 1'], values: [50] },
      productionByStage: { labels: ['Cutting'], values: [12] },
      inventoryStatus: { available: 1, lowStock: 0, outOfStock: 0 },
      receivablesVsPayables: { receivable: 100, payable: 50 },
    },
  };
}

async function openDashboard(page, options = {}) {
  const html = dashboardHtml(options.locale, options.isAdmin);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route(`${origin}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/dashboard/analytics') {
      if (options.respond) return options.respond(route, url);
      return route.fulfill({ json: payload(url.searchParams.get('from') || undefined, url.searchParams.get('to') || undefined) });
    }
    if (url.pathname === '/vendor/chart.umd.min.js') {
      return route.fulfill({ path: path.resolve(__dirname, '../../public/vendor/chart.umd.min.js'), contentType: 'application/javascript' });
    }
    if (url.pathname === '/dashboard/activity') return route.fulfill({ json: { status: 'ok', items: [] } });
    return route.fulfill({ body: html, contentType: 'text/html' });
  });
  await page.goto(origin);
  if (options.isAdmin !== false) {
    await page.locator('#dashboard-analytics').scrollIntoViewIfNeeded();
    await expect(page.locator('[data-analytics-message]')).toContainText('Updated');
  }
  expect(errors).toEqual([]);
  return errors;
}

async function applyCustom(page, from = '2026-12-01', to = '2026-12-15') {
  await page.locator('[data-analytics-options] summary').click();
  await page.locator('[data-from-date-hidden]').evaluate((input, value) => { input.value = value; }, from);
  await page.locator('[data-to-date-hidden]').evaluate((input, value) => { input.value = value; }, to);
  await page.locator('[data-analytics-filter] button[type="submit"]').click();
}

for (const locale of ['en', 'ur']) {
  test(`custom analytics dates finish without a stuck overlay (${locale})`, async ({ page }) => {
    let release;
    const responseGate = new Promise((resolve) => { release = resolve; });
    const errors = await openDashboard(page, { locale, respond: async (route, url) => {
      if (url.searchParams.get('period') === 'custom') await responseGate;
      return route.fulfill({ json: payload(url.searchParams.get('from') || undefined, url.searchParams.get('to') || undefined) });
    } });
    await applyCustom(page);
    await expect(page.locator('[data-analytics-message]')).toHaveText('Loading');
    await expect(page.locator(overlay)).toHaveCount(0);
    release();
    await expect(page.locator('[data-analytics-message]')).toContainText('Updated');
    await expect(page).toHaveURL(/analytics_from=2026-12-01/);
    await expect(page.locator('[data-analytics-applied]')).toHaveText('2026-12-01 – 2026-12-15');
    await expect(page.locator('[data-chart="revenueVsExpenses"]')).toBeVisible();
    await expect(page.locator(overlay)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('invalid dates do not start an overlay or another analytics request', async ({ page }) => {
  let requests = 0;
  await openDashboard(page, { respond: (route) => { requests++; return route.fulfill({ json: payload() }); } });
  await applyCustom(page, '', '');
  await expect(page.locator('[data-analytics-message]')).toHaveText('Invalid date range');
  await expect(page.locator(overlay)).toHaveCount(0);
  expect(requests).toBe(1);
});

test('failed analytics can be retried without an overlay blocking the controls', async ({ page }) => {
  let fail = false;
  await openDashboard(page, { respond: (route) => fail
    ? route.fulfill({ status: 503, body: 'Unavailable' }) : route.fulfill({ json: payload() }) });
  fail = true;
  await applyCustom(page);
  await expect(page.locator('[data-analytics-message]')).toHaveText('Unable to load');
  await expect(page.locator(overlay)).toHaveCount(0);
  fail = false;
  await page.locator('[data-analytics-retry]').first().click();
  await expect(page.locator('[data-analytics-message]')).toContainText('Updated');
  await expect(page.locator(overlay)).toHaveCount(0);
});

test('preset and reset still update in place', async ({ page }) => {
  await openDashboard(page);
  await page.locator('[data-analytics-options] summary').click();
  await page.locator('[data-analytics-preset="today"]').click();
  await expect(page).toHaveURL(/analytics_period=today/);
  await page.locator('[data-analytics-options] summary').click();
  await page.locator('[data-analytics-reset]').click();
  await expect(page).toHaveURL(/analytics_period=last30/);
  await expect(page.locator(overlay)).toHaveCount(0);
});

test('a network timeout ends loading and keeps retry accessible', async ({ page }) => {
  let pendingRoute;
  await openDashboard(page, { respond: (route, url) => {
    if (url.searchParams.get('period') === 'custom') { pendingRoute = route; return; }
    return route.fulfill({ json: payload() });
  } });
  await page.clock.install();
  await applyCustom(page);
  await expect.poll(() => Boolean(pendingRoute)).toBe(true);
  await page.clock.fastForward(30001);
  await expect(page.locator('[data-analytics-message]')).toHaveText('Unable to load');
  await expect(page.locator('[data-analytics-retry]').first()).toBeVisible();
  await expect(page.locator(overlay)).toHaveCount(0);
  await pendingRoute.abort();
});

test('restricted dashboard keeps analytics hidden', async ({ page }) => {
  await openDashboard(page, { isAdmin: false });
  await expect(page.locator('[data-analytics-filter]')).toHaveCount(0);
});

test('normal GET forms still show the shared navigation overlay', async ({ page }) => {
  await openDashboard(page);
  const count = await page.evaluate(() => {
    const form = document.createElement('form');
    form.method = 'get';
    document.body.appendChild(form);
    // Dispatch only: inspect the overlay without navigating the fixture away.
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    return document.querySelectorAll('[data-global-loading-overlay]').length;
  });
  expect(count).toBe(1);
});
