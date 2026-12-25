const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const createKnex = require('knex');

const enabled = process.env.PRODUCTION_FILTER_TEST_DB === '1';
let db, report;
const root = path.resolve(__dirname, '../..');
function load(relative, replacements = {}) {
  const filename = path.join(root, relative), localRequire = createRequire(filename);
  const context = { module: { exports: {} }, console, require: name =>
    Object.hasOwn(replacements, name) ? replacements[name] : localRequire(name) };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  return context.module.exports;
}
before(async () => {
  if (!enabled) return;
  const url = new URL(process.env.PRODUCTION_FILTER_TEST_URL);
  assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
  assert.equal(url.pathname, '/production_filter_test');
  db = createKnex({ client: 'pg', connection: url.href, pool: { min: 0, max: 4 } });
  await db.raw(`DROP SCHEMA IF EXISTS erp CASCADE; CREATE SCHEMA erp;
    CREATE TABLE erp.branches(id bigint,name text,name_ur text,is_active boolean);
    CREATE TABLE erp.departments(id bigint,name text,name_ur text,is_active boolean,is_production boolean);
    CREATE TABLE erp.labours(id bigint,name text,name_ur text);
    CREATE TABLE erp.labour_branch(labour_id bigint,branch_id bigint);
    CREATE TABLE erp.product_types(id bigint,name text,name_ur text,is_active boolean);
    CREATE TABLE erp.product_groups(id bigint,name text,name_ur text,is_active boolean);
    CREATE TABLE erp.product_subgroups(id bigint,name text,name_ur text,group_id bigint,is_active boolean);
    CREATE TABLE erp.items(id bigint,name text,name_ur text,item_type text,group_id bigint,subgroup_id bigint,product_type_id bigint,is_active boolean);
    CREATE TABLE erp.variants(id bigint,item_id bigint,is_active boolean);
    CREATE TABLE erp.skus(id bigint,variant_id bigint,sku_code text,is_active boolean);
    CREATE TABLE erp.production_stages(id bigint,name text,name_ur text,code text);
    CREATE TABLE erp.voucher_header(id bigint,voucher_no int,voucher_date date,branch_id bigint,remarks text,book_no text,voucher_type_code text,status text);
    CREATE TABLE erp.voucher_line(id bigint,voucher_header_id bigint,line_no int,line_kind text,qty numeric,sku_id bigint,item_id bigint,labour_id bigint,dept_id bigint,stage_id bigint,meta jsonb);
    CREATE TABLE erp.dcv_header(voucher_id bigint,dept_id bigint,stage_id bigint,labour_id bigint,bill_book_no text);
    CREATE TABLE erp.dcv_line(voucher_line_id bigint,dept_id bigint,stage_id bigint,labour_id bigint,bill_book_no text);
    CREATE TABLE erp.production_line(voucher_line_id bigint,stage_id bigint,is_packed boolean);
    CREATE TABLE erp.abnormal_loss_line(voucher_line_id bigint,dept_id bigint,stage_id bigint);
    CREATE TABLE erp.labour_voucher_line(voucher_line_id bigint,dept_id bigint);
    INSERT INTO erp.branches VALUES(1,'Factory','فیکٹری',true),(2,'Other','دوسری',true);
    INSERT INTO erp.departments VALUES(1,'Cutting','کٹائی',true,true),(2,'Finishing','فنشنگ',true,true);
    INSERT INTO erp.labours VALUES(1,'Worker A','کاریگر اے'),(2,'Worker B','کاریگر بی');
    INSERT INTO erp.labour_branch VALUES(1,1),(2,1);
    INSERT INTO erp.product_types VALUES(1,'Men','مردانہ',true),(2,'Women','زنانہ',true);
    INSERT INTO erp.product_groups VALUES(1,'Shoes','جوتے',true),(2,'Uppers','اپر',true);
    INSERT INTO erp.product_subgroups VALUES(1,'Formal','فارمل',1,true),(2,'Upper','اپر',2,true);
    INSERT INTO erp.items VALUES(11,'Article A','آرٹیکل اے','FG',1,1,1,true),(12,'Article B','آرٹیکل بی','SFG',2,2,2,true),(13,'Article C','آرٹیکل سی','FG',1,1,1,true);
    INSERT INTO erp.variants VALUES(11,11,true),(12,12,true),(13,13,true);
    INSERT INTO erp.skus VALUES(101,11,'A-40',true),(102,12,'B-40',true),(103,13,'C-40',true);
    INSERT INTO erp.production_stages VALUES(1,'Cut','کٹ','CUT'),(2,'Finish','فنش','FIN');
    INSERT INTO erp.voucher_header VALUES
      (1,1,'2026-12-24',1,'',null,'DCV','APPROVED'),(2,2,'2026-12-24',1,'',null,'DCV','APPROVED'),
      (3,3,'2026-12-24',2,'',null,'DCV','APPROVED'),(4,4,'2026-12-23',1,'',null,'DCV','APPROVED'),
      (5,5,'2026-12-24',1,'',null,'DCV','DRAFT');
    INSERT INTO erp.voucher_line VALUES
      (1,1,1,'SKU',12,101,null,1,1,1,'{"dcv_entry_row":1,"unit":"PAIR"}'),
      (2,1,2,'SKU',12,101,null,2,2,2,'{"dcv_entry_row":1,"unit":"PAIR"}'),
      (3,2,1,'SKU',24,102,null,2,1,1,'{"unit":"DZN"}'),
      (4,3,1,'SKU',3,103,null,null,1,1,'{}'),
      (5,4,1,'ITEM',5,null,null,1,1,1,null),
      (6,5,1,'SKU',999,101,null,1,1,1,'{}');
    INSERT INTO erp.dcv_line VALUES(1,1,1,1,'B1'),(2,2,2,2,'B2'),(3,1,1,2,'B3');`);
  await db('erp.voucher_line').where('id', 5).update({ meta: JSON.stringify(JSON.stringify({ source_sku_id: 101, unit: 'PAIR' })) });
  const localized = load('src/utils/localized-name.js', { '../db/knex': db });
  const scope = load('src/utils/report-branch-scope.js', {
    '../middleware/access/role-permissions': { canAccessScope: () => false },
  });
  const shared = { '../../db/knex': db, '../../utils/localized-name': localized, '../../utils/report-branch-scope': scope };
  const articles = load('src/services/inventory/report-article-filter-service.js', shared);
  const labour = load('src/services/production/production-labour-report-service.js', shared);
  report = load('src/services/production/production-report-service.js', { ...shared,
    '../inventory/report-article-filter-service': articles,
    './production-labour-report-service': labour,
    './consumption-source-filter-service': {},
    './production-voucher-service': { PRODUCTION_VOUCHER_TYPES: { departmentCompletion: 'DCV' },
      loadBomProfileBySkuTx: async ({ skuId }) => ({ stageRoutes: [{ stage_id: skuId === 101 ? 2 : 1, sequence_no: 2 }] }) },
  }).getProductionControlReportPageData;
});
after(async () => { if (db) await db.destroy(); });
const req = { user: { id: 1, isAdmin: true }, locale: 'en', res: { locals: { t: key => key } } };
const run = (input = {}, request = req) => report({ req: request, input: { load_report: '1', ...input } });
const ids = data => Array.from(data.reportData.rows, row => row.line_id).sort((a,b) => a-b);
const check = (name, fn) => test(name, { skip: !enabled }, fn);
check('each production filter restricts the actual database rows', async () => {
  const cases = [
    [{}, [1,2,3,4,5]], [{ article_ids: '11' }, [1,2,5]],
    [{ article_ids: ['11,12'] }, [1,2,3,5]], [{ sku_ids: '102' }, [3]],
    [{ article_ids: {0:'11',1:'12'} }, [1,2,3,5]],
    [{ sku_ids: {0:'101',1:'102'} }, [1,2,3,5]],
    [{ category_ids: '1' }, [1,2,4,5]], [{ category_ids: ['1,2'] }, [1,2,3,4,5]],
    [{ product_group_ids: '2' }, [3]], [{ product_subgroup_ids: '2' }, [3]],
    [{ department_ids: '2' }, [2]], [{ labour_ids: '1' }, [1,5]],
    [{ labour_ids: '__UNASSIGNED__' }, [4]], [{ labour_ids: ['1','__UNASSIGNED__'] }, [1,4,5]],
    [{ branch_ids: '2' }, [4]], [{ production_type: 'SFG' }, [3]],
    [{ sku_unit: 'DZN' }, [3]], [{ stage_scope: 'FINAL_ONLY' }, [2,3,4]],
    [{ from_date: '2026-12-24', to_date: '2026-12-24' }, [1,2,3,4]],
    [{ category_ids: '2', article_ids: '11' }, []], [{ article_ids: '99999' }, []],
    [{ category_ids: '1', article_ids: '11', sku_ids: '101', department_ids: '2', labour_ids: '2',
       branch_ids: '1', production_type: 'FG', sku_unit: 'PAIR', stage_scope: 'FINAL_ONLY',
       from_date: '2026-12-24', to_date: '2026-12-24' }, [2]],
  ];
  for (const [filters, expected] of cases) assert.deepEqual(ids(await run(filters)), expected, JSON.stringify(filters));
});
check('ALL clears other IDs consistently, and reset returns empty selections', async () => {
  const data = await run({ article_ids: ['__ALL__','11'], category_ids: ['__ALL__','2'],
    department_ids: ['__ALL__','2'], product_group_ids: ['__ALL__','2'], product_subgroup_ids: ['__ALL__','2'] });
  assert.deepEqual(ids(data), [1,2,3,4,5]);
  const empty = await run({ load_report: '0' });
  assert.deepEqual(ids(empty), []);
  for (const key of ['articleIds','skuIds','categoryIds','departmentIds','productGroupIds','productSubgroupIds'])
    assert.equal(empty.filters[key].length, 0);
});
check('detail and summary grouping use filtered quantities without double counting voucher entries', async () => {
  for (const report_type of ['details','summary']) for (const order_by of ['voucher','date','sku','department']) {
    const data = await run({ category_ids: '1', article_ids: '11', order_by, report_type });
    assert.equal(data.reportData.totals.qty, order_by === 'voucher' ? 17 : 29);
    assert.equal(data.reportData.summaryRows.reduce((sum,row) => sum + row.qty, 0), data.reportData.totals.qty);
  }
});
check('restricted users stay within branch access, including explicit outside-branch filters', async () => {
  const restricted = { ...req, user: { id: 2, isAdmin: false }, branchId: 1, branchScope: [1] };
  assert.deepEqual(ids(await run({ article_ids: '13', branch_ids: '2' }, restricted)), []);
  assert.deepEqual(ids(await run({ category_ids: '1' }, restricted)), [1,2,5]);
  await assert.rejects(run({}, { ...restricted, branchId: null, branchScope: [] }), error => error.status === 403 || error.statusCode === 403);
});
check('invalid article IDs and reversed dates fail instead of silently widening results', async () => {
  await assert.rejects(run({ article_ids: '11 OR 1=1' }));
  await assert.rejects(run({ article_ids: {0:'11',1:'12 OR 1=1'} }));
  await assert.rejects(run({ sku_ids: '-1' }));
  await assert.rejects(run({ from_date: '2026-12-24', to_date: '2026-12-23' }));
});
check('localized category/article choices retain the same filter IDs', async () => {
  const data = await run({ category_ids: '1', article_ids: '11' }, { ...req, locale: 'ur' });
  assert.deepEqual(ids(data), [1,2,5]);
  assert.equal(data.options.categories.find(row => Number(row.id) === 1).name, 'مردانہ');
  assert.equal(data.options.articleFilterOptions.articles.find(row => Number(row.id) === 11).name, 'آرٹیکل اے');
});
