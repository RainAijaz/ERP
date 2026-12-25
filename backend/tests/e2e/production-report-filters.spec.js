const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');
const express = require('express');
const { normalizeReportArticleFilters } = require('../../src/services/inventory/report-article-filter-service');
test.afterAll(async()=>{ await require('../../src/db/knex').destroy(); });

const root = path.resolve(__dirname, '../..');
function render(locale = 'en', selected = {}) {
  const t = key => ({ all: locale === 'ur' ? 'تمام' : 'All', category: locale === 'ur' ? 'قسم' : 'Category',
    articles: 'Articles', sku: 'SKU', advanced_filters: 'Advanced Filters', load: 'Load' }[key] || key);
  const options = {
    branches: [{id:1,name:'Factory'}], departments: [{id:1,name:'Cutting'}], labours: [{id:1,name:'Worker'}],
    categories: [{id:1,name:'Men'},{id:2,name:'Women'}],
    productGroups: [{id:1,name:'Shoes'},{id:2,name:'Uppers'}],
    productSubgroups: [{id:1,name:'Formal',group_id:1},{id:2,name:'Upper',group_id:2}],
    articleFilterOptions: {
      articles: [{id:11,name:'Article A',item_type:'FG',category_id:1,group_id:1,subgroup_id:1},
        {id:12,name:'Article B',item_type:'SFG',category_id:2,group_id:2,subgroup_id:2}],
      skus: [{id:101,name:'A-40 - Article A',article_id:11,item_type:'FG',category_id:1,group_id:1,subgroup_id:1},
        {id:102,name:'A-41 - Article A',article_id:11,item_type:'FG',category_id:1,group_id:1,subgroup_id:1},
        {id:103,name:'B-40 - Article B',article_id:12,item_type:'SFG',category_id:2,group_id:2,subgroup_id:2}],
    },
    productionTypes: [{value:'ALL',labelKey:'all'},{value:'FG',labelKey:'finished'},{value:'SFG',labelKey:'semi_finished'}],
    skuUnits: [{value:'ALL',labelKey:'all'},{value:'PAIR',labelKey:'unit_pair'},{value:'DZN',labelKey:'unit_dozen'}],
    stageScopes: [{value:'ALL',labelKey:'all'},{value:'FINAL_ONLY',labelKey:'final_stage_only'}],
  };
  const locals = {t, user:{isAdmin:true},branchId:1,csrfToken:'test',reportPath:'/reports/production/control',options,
    filters:{reportLoaded:false,articleIds:[],skuIds:[],categoryIds:[],...selected},reportData:{},
    formatDateDisplay: value => value || '-',formatNumberDisplay: value => String(value)};
  const filename = path.join(root,'src/views/reports/production-control.ejs');
  const script = ejs.render(fs.readFileSync(path.join(root,'src/views/base/partials/searchable-select.js'),'utf8'),locals);
  const body = ejs.render(fs.readFileSync(filename,'utf8'),locals,{filename});
  return '<!doctype html><html dir="'+(locale === 'ur' ? 'rtl' : 'ltr')+'"><head><meta charset="utf-8"><style>.hidden{display:none!important}input{min-height:30px} [data-searchable-wrapper]{min-height:35px;position:relative}form{max-width:800px}</style><script>'+script+'</script></head><body>'+body+'</body></html>';
}
const selected = (page,name) => page.locator(`select[name="${name}"]`).evaluate(el => Array.from(el.selectedOptions,o=>o.value));
const visibleOptions = (page,name) => page.locator(`select[name="${name}"]`).evaluate(el => Array.from(el.options).filter(o=>!o.hidden&&!o.disabled).map(o=>o.value));

for (const locale of ['en','ur']) for (const width of [390,1366]) {
  test(`category/article/SKU cascade and submission (${locale}, ${width}px)`,async ({page}) => {
    await page.setViewportSize({width,height:900});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.setContent(render(locale));
    await page.locator('[data-advanced-filter-toggle]').click();
    await expect(page.locator('[data-advanced-filter-panel]')).toBeVisible();
    await page.selectOption('[name="article_ids"]',['11']);
    expect(await visibleOptions(page,'sku_ids')).toEqual(['__ALL__','101','102']);
    await page.selectOption('[name="sku_ids"]',['101']);
    await page.selectOption('[name="article_ids"]',['12']);
    expect(await selected(page,'sku_ids')).toEqual(['__ALL__']);
    expect(await visibleOptions(page,'sku_ids')).toEqual(['__ALL__','103']);
    await page.selectOption('[name="category_ids"]',['1']);
    expect(await selected(page,'article_ids')).toEqual(['__ALL__']);
    expect(await visibleOptions(page,'article_ids')).toEqual(['__ALL__','11']);
    expect(await visibleOptions(page,'sku_ids')).toEqual(['__ALL__','101','102']);
    await page.selectOption('[name="article_ids"]',['11']);
    await page.selectOption('[name="sku_ids"]',['102']);
    const payload = await page.locator('form[data-production-control-filter-form]').evaluate(form=>Object.fromEntries(new FormData(form)));
    expect(payload).toMatchObject({category_ids:'1',article_ids:'11',sku_ids:'102',load_report:'1'});
    await page.selectOption('[name="production_type"]','SFG');
    expect(await selected(page,'article_ids')).toEqual(['__ALL__']);
    expect(await selected(page,'sku_ids')).toEqual(['__ALL__']);
    await page.selectOption('[name="category_ids"]',['__ALL__']);
    expect(await visibleOptions(page,'article_ids')).toEqual(['__ALL__','12']);
    expect(errors).toEqual([]);
  });
}
test('group changes clear incompatible subgroups; browser reset restores ALL',async ({page})=>{
  await page.setContent(render());
  await page.locator('[data-advanced-filter-toggle]').click();
  await page.selectOption('[name="product_subgroup_ids"]',['2']);
  await page.selectOption('[name="product_group_ids"]',['1']);
  expect(await selected(page,'product_subgroup_ids')).toEqual(['__ALL__']);
  expect(await visibleOptions(page,'product_subgroup_ids')).toEqual(['__ALL__','1']);
  await page.selectOption('[name="article_ids"]',['11']);
  await page.locator('form[data-production-control-filter-form]').evaluate(form=>form.reset());
  for(const name of ['category_ids','product_group_ids','product_subgroup_ids','article_ids','sku_ids'])
    expect(await selected(page,name)).toEqual(['__ALL__']);
});
test('loaded category/article/SKU selections remain selected after render',async ({page})=>{
  await page.setContent(render('en',{categoryIds:[1],articleIds:[11],skuIds:[102]}));
  for(const [name,value] of [['category_ids','1'],['article_ids','11'],['sku_ids','102']])
    expect(await selected(page,name)).toEqual([value]);
});
test('searchable dropdown clicks enforce exclusive ALL and send the chosen article',async ({page})=>{
  await page.setContent(render());
  await page.locator('[data-advanced-filter-toggle]').click();
  const wrapper = page.locator('[data-searchable-wrapper]').filter({has:page.locator('select[name="article_ids"]')});
  await wrapper.locator('input[type="text"]').click();
  await wrapper.getByRole('button',{name:'Article A',exact:true}).click();
  expect(await selected(page,'article_ids')).toEqual(['11']);
  await wrapper.getByRole('button',{name:'All',exact:true}).click();
  expect(await selected(page,'article_ids')).toEqual(['__ALL__']);
  await wrapper.getByRole('button',{name:'Article B',exact:true}).click();
  expect(await selected(page,'article_ids')).toEqual(['12']);
  const payload=await page.locator('form[data-production-control-filter-form]').evaluate(form=>new FormData(form).getAll('article_ids'));
  expect(payload).toEqual(['12']);
});

for (const locale of ['en','ur']) {
  test(`multiple articles survive actual POST and repeated Load (${locale})`,async ({page})=>{
    const app=express();
    app.use(express.urlencoded({extended:false}));
    const bodies=[];
    app.get('/reports/production/control',(req,res)=>res.send(render(locale)));
    app.post('/reports/production/control',(req,res)=>{
      bodies.push(req.body);
      res.send(render(locale,normalizeReportArticleFilters(req.body)));
    });
    const server=await new Promise(resolve=>{const server=app.listen(0,'127.0.0.1',()=>resolve(server));});
    try {
      await page.goto(`http://127.0.0.1:${server.address().port}/reports/production/control`);
      await page.locator('[data-advanced-filter-toggle]').click();
      const wrapper=page.locator('[data-searchable-wrapper]').filter({has:page.locator('select[name="article_ids"]')});
      await wrapper.locator('input[type="text"]').click();
      await wrapper.getByRole('button',{name:'Article A',exact:true}).click();
      await wrapper.getByRole('button',{name:'Article B',exact:true}).click();
      expect(await selected(page,'article_ids')).toEqual(['11','12']);
      await page.locator('button[type="submit"]').click();
      await expect.poll(()=>bodies.length).toBe(1);
      expect(Object.values(bodies[0].article_ids)).toEqual(['11','12']);
      expect(await selected(page,'article_ids')).toEqual(['11','12']);
      await expect(page.locator('[data-advanced-filter-panel]')).toBeVisible();
      await expect(wrapper.locator('[data-chip-value="11"]')).toBeVisible();
      await expect(wrapper.locator('[data-chip-value="12"]')).toBeVisible();
      await page.locator('button[type="submit"]').click();
      await expect.poll(()=>bodies.length).toBe(2);
      expect(Object.values(bodies[1].article_ids)).toEqual(['11','12']);
      expect(await selected(page,'article_ids')).toEqual(['11','12']);
    } finally { await new Promise(resolve=>server.close(resolve)); }
  });
}
