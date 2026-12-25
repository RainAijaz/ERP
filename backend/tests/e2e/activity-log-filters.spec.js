const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');
const root = path.resolve(__dirname, '../..');
function render(params = new URLSearchParams()) {
  const filename = path.join(root,'src/views/administration/audit-logs/index.ejs');
  const locals = { t:key=>key, rows:[], users:[], branches:[{id:1,name:'Factory'}], entityTypes:[],
    actionTypes:[{code:'VIEW',name:'View'}], canViewDetails:false, pagination:null,
    filters:{start_date:params.get('start_date') || '2026-12-25',end_date:params.get('end_date') || '2026-12-25'} };
  const branch = ejs.render(fs.readFileSync(path.join(root,'src/views/base/partials/branch-tab-context.js'),'utf8'),{branchId:params.get('branch_id') || 1});
  const body = ejs.render(fs.readFileSync(filename,'utf8'),locals,{filename});
  return '<!doctype html><html><head><style>.hidden{display:none!important}</style><script>'+branch+'</script></head><body>'+body+'</body></html>';
}
test.beforeEach(async ({page})=>{
  await page.clock.install({time:new Date('2026-12-25T09:00:00Z')});
  await page.route('http://activity.test/**',route=>{
    const url=new URL(route.request().url());
    return route.fulfill({contentType:'text/html',body:render(url.searchParams)});
  });
  await page.goto('http://activity.test/administration/audit-logs');
});
for(const [days,start] of [[0,'2026-12-25'],[7,'2026-12-19'],[30,'2026-11-26']]) {
  test(`Activity Log quick range ${days} submits to its own route`,async({page})=>{
    await page.locator(`[data-filter-quick][data-days="${days}"]`).click();
    await page.waitForURL(url=>url.searchParams.has('start_date'));
    const url=new URL(page.url());
    expect(url.pathname).toBe('/administration/audit-logs');
    expect(url.searchParams.get('start_date')).toBe(start);
    expect(url.searchParams.get('end_date')).toBe('2026-12-25');
    expect(url.searchParams.get('branch_id')).toBe('1');
  });
}
test('custom dates and action filter survive Apply',async({page})=>{
  await page.locator('[data-filter-toggle]').click();
  await page.locator('[data-filter-date-from]').fill('2026-12-01');
  await page.locator('[data-filter-date-to]').fill('2026-12-10');
  await page.selectOption('select[name="action"]','VIEW');
  await page.locator('[data-filter-apply]').click();
  await page.waitForURL(url=>url.searchParams.has('start_date'));
  const url=new URL(page.url());
  expect(url.pathname).toBe('/administration/audit-logs');
  expect(url.searchParams.get('start_date')).toBe('2026-12-01');
  expect(url.searchParams.get('end_date')).toBe('2026-12-10');
  expect(url.searchParams.get('action')).toBe('VIEW');
  expect(url.searchParams.get('branch_id')).toBe('1');
  expect(await page.locator('[data-filter-date-from]').inputValue()).toBe('2026-12-01');
  expect(await page.locator('[data-filter-date-to]').inputValue()).toBe('2026-12-10');
});
test('native submit preserves an explicit destination and selected branch with an action control',async({page})=>{
  const branch=ejs.render(fs.readFileSync(path.join(root,'src/views/base/partials/branch-tab-context.js'),'utf8'),{branchId:1});
  await page.route('http://activity.test/ordinary',route=>route.fulfill({contentType:'text/html',body:
    '<!doctype html><html><head><script>'+branch+'</script></head><body><form method="get" action="/administration/audit-logs"><input type="hidden" name="branch_id" value="2"><select name="action"><option value="VIEW">View</option></select><button type="submit">Go</button></form></body></html>'}));
  await page.goto('http://activity.test/ordinary');
  await page.getByRole('button',{name:'Go',exact:true}).click();
  await page.waitForURL(url=>url.pathname==='/administration/audit-logs');
  const url=new URL(page.url());
  expect(url.searchParams.getAll('branch_id')).toEqual(['2']);
  expect(url.searchParams.get('action')).toBe('VIEW');
});
