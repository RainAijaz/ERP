"use strict";

// Calculate a SKU recipe at full precision. Batch size changes presentation,
// never which size/colour components or rates apply.
const calculateSkuCost = ({ bom, sku, pairs, context, path = [], depth = 0 }) => {
  const { rmLinesByBom, sfgLinesByBom, labourLinesByBom, overridesByBom,
    stagesByBom, ratesByItem, skuById, preferredBomByItem, outputPairs,
    resolveRmRate, rmItemsById, rmUomFactors, pairFactor, sfgWacBySku,
    explosionMode, labourAggregation } = context;
  const bomId = Number(bom.id), itemId = Number(bom.item_id);
  const lotPairs = outputPairs(bom);
  const ratio = pairs / lotPairs;
  const result = { bom, sku, pairs, rmCost: 0, labourCost: 0, sfgCost: 0,
    ownRmCost: 0, ownLabourCost: 0, upperCost: 0, children: [], lines: [], warnings: [] };
  const warn = (key) => { if (!result.warnings.includes(key)) result.warnings.push(key); };
  const overrides = new Map((overridesByBom.get(bomId) || [])
    .filter(row => Number(row.sku_id) === Number(sku.id))
    .map(row => [`${row.target_rm_item_id}:${row.dept_id}`, row]));
  for (const line of rmLinesByBom.get(bomId) || []) {
    const override = overrides.get(`${line.rm_item_id}:${line.dept_id}`);
    if (override?.is_excluded === true) continue;
    const hasQty = override?.override_qty != null;
    const baseQty = Number(hasQty ? override.override_qty : line.qty);
    if (baseQty === 0) continue;
    const rmId = Number(override?.replacement_rm_item_id || line.rm_item_id);
    const item = rmItemsById.get(rmId);
    const uomId = Number(override?.override_uom_id || line.uom_id);
    const conversion = rmUomFactors.get(`${uomId}:${item?.base_uom_id}`);
    const rawQty = baseQty * (1 + Number(line.normal_loss_pct || 0) / 100) * ratio;
    const qty = rawQty * Number(conversion || 0);
    const rate = resolveRmRate({ rm_item_id: rmId,
      color_id: override?.rm_color_id || line.color_id,
      size_id: override?.rm_size_id || line.size_id });
    const valid = Number.isFinite(baseQty) && baseQty >= 0 && conversion > 0 && rate.effectiveRate > 0;
    if (!valid) warn(conversion > 0 ? "bom_cost_missing_material_rate" : "bom_cost_missing_uom");
    const cost = valid ? qty * rate.effectiveRate : 0;
    result.rmCost += cost;
    result.ownRmCost += cost;
    result.lines.push({ component_type: "RM", component_label: item?.name || item?.code || `RM#${rmId}`,
      qty: conversion > 0 ? qty : rawQty, unit_rate: valid ? rate.effectiveRate : null,
      line_cost: valid ? cost : null, rate_source: valid ? rate.source : "bom_cost_incomplete",
      uom_code: conversion > 0 ? item?.uom_code : null,
      variance_pct: rate.wacRate > 0 ? (rate.purchaseRate - rate.wacRate) / rate.wacRate * 100 : null });
  }

  const applicableLabour = (labourLinesByBom.get(bomId) || []).filter(line =>
    String(line.size_scope || "ALL").toUpperCase() !== "SPECIFIC" || Number(line.size_id) === Number(sku.size_id));
  const globalRates = (ratesByItem.get(itemId) || []).filter(row => Number(row.sku_id) === Number(sku.id));
  const departments = new Map();
  for (const line of [...(stagesByBom.get(bomId) || []), ...applicableLabour,
    ...(rmLinesByBom.get(bomId) || [])]) {
    const deptId = Number(line.dept_id);
    if (deptId) departments.set(deptId, line.dept_name || `Dept#${deptId}`);
  }
  for (const [deptId, deptName] of departments) {
    const global = globalRates.find(row => Number(row.dept_id) === deptId);
    const legacy = applicableLabour.filter(row => Number(row.dept_id) === deptId);
    let rate = null, source = "bom_cost_incomplete";
    if (global && !global.mixed && Number.isFinite(Number(global.rate_value)) && global.rate_value != null) {
      rate = Number(global.rate_value) / (global.rate_type === "PER_DOZEN" ? 12 : 1);
      source = "bom_cost_department_rate";
    } else if (!global && legacy.length) {
      const values = legacy.map(row => ["PER_PAIR", "PER_DOZEN"].includes(row.rate_type) &&
        row.rate_value != null && Number.isFinite(Number(row.rate_value)) && Number(row.rate_value) >= 0
        ? Number(row.rate_value) / (row.rate_type === "PER_DOZEN" ? 12 : 1) : NaN);
      if (values.every(Number.isFinite)) {
        const sum = values.reduce((a, b) => a + b, 0);
        rate = labourAggregation === "MAX" ? Math.max(...values) : labourAggregation === "AVG" ? sum / values.length : sum;
        source = "bom_cost_bom_labour_rate";
      }
    }
    if (rate == null) warn(global?.mixed ? "bom_cost_mixed_labour_rates" : "bom_cost_missing_labour_rate");
    const cost = rate == null ? 0 : rate * pairs;
    result.labourCost += cost;
    result.ownLabourCost += cost;
    result.lines.push({ component_type: "LABOUR", component_label: deptName, qty: pairs,
      unit_rate: rate, line_cost: rate == null ? null : cost, rate_source: source, uom_code: "PAIR" });
  }

  const allSfgLines = sfgLinesByBom.get(bomId) || [];
  // Exact output SKU overrides the legacy size mapping within its stage,
  // matching production's buildSfgRequirementsForStage selection policy.
  const exactStages = new Set(allSfgLines.filter(line => Number(line.output_sku_id) === Number(sku.id))
    .map(line => Number(line.consumed_in_stage_id || 0)));
  const selectedSfgLines = allSfgLines.filter(line => line.output_sku_id
    ? Number(line.output_sku_id) === Number(sku.id)
    : Number(line.fg_size_id) === Number(sku.size_id) && !exactStages.has(Number(line.consumed_in_stage_id || 0)));
  if (allSfgLines.length && !selectedSfgLines.length) warn("bom_cost_missing_sfg_mapping");
  const requirements = new Map();
  for (const line of selectedSfgLines) {
    const key = `${line.sfg_sku_id}:${line.consumed_in_stage_id || 0}`;
    const quantity = Number(line.required_qty) * pairFactor(line.uom_id) * ratio;
    if (!Number.isFinite(quantity) || !(quantity > 0)) { warn("bom_cost_missing_uom"); continue; }
    const current = requirements.get(key);
    requirements.set(key, { line, quantity: quantity + (current?.quantity || 0) });
  }
  for (const { line, quantity } of requirements.values()) {
    const childSku = skuById.get(Number(line.sfg_sku_id));
    const childBom = preferredBomByItem.get(Number(line.sfg_item_id));
    if (explosionMode === "EXPLODED" && childSku && childBom && depth < 15 && ![...path, bomId].includes(Number(childBom.id))) {
      const child = calculateSkuCost({ bom: childBom, sku: childSku, pairs: quantity, context, path: [...path, bomId], depth: depth + 1 });
      result.children.push(child);
      result.rmCost += child.rmCost;
      result.labourCost += child.labourCost;
      result.sfgCost += child.sfgCost;
      result.upperCost += child.knownCost;
      child.warnings.forEach(warn);
    } else {
      if (explosionMode === "EXPLODED") warn(childBom ? "bom_cost_bom_cycle" : "bom_cost_missing_child_bom");
      const rate = Number(sfgWacBySku.get(Number(line.sfg_sku_id)) || 0);
      if (!(rate > 0)) warn("bom_cost_missing_sfg_rate");
      const cost = quantity * rate;
      result.sfgCost += cost;
      result.upperCost += cost;
      result.lines.push({ component_type: "SFG", component_label: childSku?.sku_code || line.sku_code,
        qty: quantity, unit_rate: rate > 0 ? rate : null, line_cost: rate > 0 ? cost : null,
        rate_source: rate > 0 ? "WAC" : "bom_cost_incomplete", uom_code: "PAIR" });
    }
  }
  result.knownCost = result.rmCost + result.labourCost + result.sfgCost;
  result.complete = result.warnings.length === 0;
  result.totalCost = result.complete ? result.knownCost : null;
  return result;
};

module.exports = { calculateSkuCost };
