const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const createKnex = require('knex');

function loadService() {
  // Compile the real queries, replacing execution so this suite needs no DB.
  const db = createKnex({ client: 'pg' });
  const queries = [];
  let fail = false;
  db.client.runner = (builder) => ({ run: async () => {
    queries.push({ sql: builder.toSQL().sql, timeout: builder._timeout, cancel: builder._cancelOnTimeout });
    if (fail) throw new Error('query timed out');
    const row = {
      bucket: builder._method === 'first' ? undefined : '2026-12-18',
      gross_sales: 100, sales_returns: 10, line_discounts: 5,
      extra_discount: 2, order_extra_discount: 3, cogs: 20,
    };
    return builder._method === 'first' ? row : [row];
  } });
  const filename = path.resolve(__dirname, '../../src/services/financial/report-service.js');
  const context = {
    module: { exports: {} }, console,
    require: (name) => name === '../../db/knex' ? db : {},
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
  return { db, queries, service: context.module.exports, setFail: () => { fail = true; } };
}

for (const bucketFormat of [undefined, 'YYYY-MM-DD', 'YYYY-MM']) {
  test(`P&L ${bucketFormat || 'comparison totals'} bounds every SQL query`, async () => {
    const { db, queries, service } = loadService();
    try {
      const result = await service.getProfitLossPeriods({ from: '2026-12-01', to: '2026-12-18' }, { db, bucketFormat });
      assert.equal(queries.length, 5);
      for (const query of queries) {
        assert.equal(query.timeout, 12000, query.sql);
        assert.equal(query.cancel, true, query.sql);
      }
      const period = result.get(bucketFormat ? '2026-12-18' : undefined);
      assert.equal(period.netSales, 80);
      assert.equal(period.netProfitBeforeTax, 60);
    } finally {
      await db.destroy();
    }
  });
}

test('comparison query failures propagate instead of becoming fake zero totals', async () => {
  const { db, service, setFail } = loadService();
  try {
    setFail();
    await assert.rejects(service.getProfitLossPeriods({ from: '2026-12-01', to: '2026-12-18' }, { db }), /query timed out/);
  } finally {
    await db.destroy();
  }
});
