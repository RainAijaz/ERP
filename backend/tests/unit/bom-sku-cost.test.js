const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateSkuCost } = require('../../src/services/bom/sku-cost-calculator');

function fixture() {
  const finished = { id: 141, item_id: 1, output_qty: 120, output_uom_id: 1 };
  const upper = { id: 136, item_id: 2, output_qty: 120, output_uom_id: 1 };
  const sku = { id: 11, item_id: 1, size_id: 40, sku_code: 'GL02-BLK-40' };
  const other = { id: 12, item_id: 1, size_id: 41, sku_code: 'GL02-BLK-41' };
  const child = { id: 21, item_id: 2, size_id: 40, sku_code: 'UPPER-BLK-40' };
  const childOther = { id: 22, item_id: 2, size_id: 41, sku_code: 'UPPER-BLK-41' };
  const rm = (id, dept, qty) => ({rm_item_id: id, dept_id: dept, qty, uom_id: 1});
  const sfg = (size, childSku, extra = {}) => ({fg_size_id: size, sfg_sku_id: childSku, required_qty: 120, uom_id: 1, sfg_item_id: 2, consumed_in_stage_id: 3, ...extra});
  const context = {
    rmLinesByBom: new Map([[141,[rm(101,3,120)]],[136,[rm(102,2,240)]]]),
    labourLinesByBom: new Map(), overridesByBom: new Map(),
    stagesByBom: new Map([[141,[{dept_id:3,dept_name:'Finishing'}]],[136,[{dept_id:2,dept_name:'Stitching'}]]]),
    ratesByItem: new Map([[1,[{sku_id:11,dept_id:3,rate_type:'PER_PAIR',rate_value:5}, {sku_id:12,dept_id:3,rate_type:'PER_DOZEN',rate_value:120}]],
      [2,[{sku_id:21,dept_id:2,rate_type:'PER_DOZEN',rate_value:24}, {sku_id:22,dept_id:2,rate_type:'PER_PAIR',rate_value:3}]]]),
    sfgLinesByBom: new Map([[141,[sfg(40,21),sfg(41,22)]]]),
    skuById: new Map([[11,sku],[12,other],[21,child],[22,childOther]]), preferredBomByItem: new Map([[1,finished],[2,upper]]),
    outputPairs: row => row.output_qty * (row.output_uom_id === 12 ? 12 : 1),
    resolveRmRate: line => ({effectiveRate:Number(line.rm_item_id) === 101 ? 10 : 20, source:'PURCHASE_RATE',wacRate:0,purchaseRate:20}),
    rmItemsById: new Map([[101,{name:'Sole',base_uom_id:1}],[102,{name:'Leather',base_uom_id:1}]]),
    rmUomFactors: new Map([['1:1',1]]), pairFactor: id => id === 1 ? 1 : id === 12 ? 12 : 0,
    sfgWacBySku: new Map([[21,50],[22,60]]), explosionMode:'EXPLODED',labourAggregation:'SUM',
  };
  return {finished,upper,sku,other,child,context, run(pairs=1, chosen=sku){return calculateSkuCost({bom:finished,sku:chosen,pairs,context})}};
}

test('one SKU uses one matching upper size and includes finished materials and labour',()=>{
  const f=fixture(),r=f.run();
  assert.equal(r.children.length,1);assert.equal(r.children[0].sku.id,21);
  assert.equal(r.upperCost,42);assert.equal(r.ownRmCost,10);assert.equal(r.ownLabourCost,5);
  assert.equal(r.totalCost,57);assert.equal(r.rmCost,50);assert.equal(r.labourCost,7);
});
test('each SKU has its own labour and upper costs',()=>{
  const f=fixture();assert.equal(f.run(1,f.other).totalCost,63);assert.equal(f.run().totalCost,57);
});
test('quantity scales totals without changing per-pair costs, including fractional display basis',()=>{
  const f=fixture();for(const pairs of [0.5,1,12,120,1000])assert.ok(Math.abs(f.run(pairs).totalCost/pairs-57)<1e-9);
});
test('exact output SKU overrides legacy size lines only within its stage',()=>{
  const f=fixture(),rows=f.context.sfgLinesByBom.get(141);rows.push({...rows[0],output_sku_id:11,sfg_sku_id:22});
  const r=f.run();assert.equal(r.children.length,1);assert.equal(r.children[0].sku.id,22);assert.equal(r.totalCost,58);
});
test('upper material override is selected by actual child SKU',()=>{
  const f=fixture();f.context.overridesByBom.set(136,[{sku_id:21,target_rm_item_id:102,dept_id:2,override_qty:360}]);
  assert.equal(f.run().totalCost,77);assert.equal(f.run(1,f.other).totalCost,63);
});
test('null override quantity retains base qty and explicit zero removes a material',()=>{
  const f=fixture(),o={sku_id:11,target_rm_item_id:101,dept_id:3,override_qty:null};f.context.overridesByBom.set(141,[o]);
  assert.equal(f.run().totalCost,57);o.override_qty=0;assert.equal(f.run().totalCost,47);
});
test('zero base quantity with a SKU override includes the finished material',()=>{
  const f=fixture();f.context.rmLinesByBom.get(141)[0].qty=0;
  f.context.overridesByBom.set(141,[{sku_id:11,target_rm_item_id:101,dept_id:3,override_qty:120}]);
  assert.equal(f.run().ownRmCost,10);assert.equal(f.run().totalCost,57);
});
test('material replacement, loss and UOM conversion are costed together',()=>{
  const f=fixture();f.context.overridesByBom.set(141,[{sku_id:11,target_rm_item_id:101,dept_id:3,replacement_rm_item_id:102,override_uom_id:2}]);
  f.context.rmUomFactors.set('2:1',2);f.context.rmLinesByBom.get(141)[0].normal_loss_pct=10;
  assert.ok(Math.abs(f.run().ownRmCost-44)<1e-8);
});
test('size-scoped legacy labour excludes another size and rate column is per pair',()=>{
  const f=fixture();f.context.ratesByItem.delete(1);f.context.labourLinesByBom.set(141,[
    {dept_id:3,size_scope:'SPECIFIC',size_id:40,rate_type:'PER_DOZEN',rate_value:60},
    {dept_id:3,size_scope:'SPECIFIC',size_id:41,rate_type:'PER_PAIR',rate_value:99}]);
  const r=f.run(120);assert.equal(r.ownLabourCost,600);assert.equal(r.lines.find(l=>l.component_type==='LABOUR').unit_rate,5);
});
test('department rate is counted once even when multiple workers are in BOM',()=>{
  const f=fixture();f.context.labourLinesByBom.set(141,[1,2].map(labour_id=>({dept_id:3,labour_id,rate_type:'PER_PAIR',rate_value:5})));
  assert.equal(f.run().ownLabourCost,5);
});
test('mixed worker rates withhold total instead of choosing a worker',()=>{
  const f=fixture();f.context.ratesByItem.get(1)[0].mixed=true;const r=f.run();
  assert.equal(r.totalCost,null);assert.ok(r.warnings.includes('bom_cost_mixed_labour_rates'));
});
test('missing labour rate is incomplete, explicit zero labour rate is valid',()=>{
  const f=fixture();f.context.ratesByItem.delete(1);assert.equal(f.run().totalCost,null);
  f.context.ratesByItem.set(1,[{sku_id:11,dept_id:3,rate_type:'PER_PAIR',rate_value:0}]);assert.equal(f.run().totalCost,52);
});
test('missing material rate or conversion withholds total',()=>{
  const f=fixture();f.context.rmUomFactors.delete('1:1');assert.equal(f.run().totalCost,null);
  const g=fixture();g.context.resolveRmRate=()=>({effectiveRate:0});assert.equal(g.run().totalCost,null);
});
test('direct stock valuation does not also explode and double count the upper',()=>{
  const f=fixture();f.context.explosionMode='DIRECT';const r=f.run();assert.equal(r.children.length,0);assert.equal(r.upperCost,50);assert.equal(r.totalCost,65);
});
test('a cycle terminates with an explicit incomplete result',()=>{
  const f=fixture();f.context.sfgLinesByBom.set(136,[{sfg_sku_id:11,sfg_item_id:1,required_qty:120,uom_id:1,fg_size_id:40}]);
  const r=f.run();assert.equal(r.totalCost,null);assert.ok(r.warnings.includes('bom_cost_bom_cycle'));
});
test('BOM and SFG quantities expressed in dozens are converted to pairs',()=>{
  const f=fixture();f.finished.output_qty=10;f.finished.output_uom_id=12;
  f.context.sfgLinesByBom.get(141).forEach(l=>{l.required_qty=10;l.uom_id=12});assert.equal(f.run().totalCost,57);
});
test('an unmapped output size is incomplete rather than omitting its upper',()=>{
  const f=fixture();f.sku.size_id=99;const r=f.run();assert.equal(r.totalCost,null);
  assert.ok(r.warnings.includes('bom_cost_missing_sfg_mapping'));
});
