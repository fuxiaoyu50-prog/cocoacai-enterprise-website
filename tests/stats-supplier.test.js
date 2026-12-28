'use strict';
const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');

const row = (fields) => ({ record_id: `r${Math.random().toString(36).slice(2)}`, fields });

test('库存汇总：同产品不同供应商分别成行，不合并', () => {
  const bonded = [
    row({ 货柜号: 'C1', 产品名称: '巴西莓浆', 批次号: 'B1', 产品规格: '20kg/箱', 供应商: '供应商A', 到货数量: 2 }),
    row({ 货柜号: 'C2', 产品名称: '巴西莓浆', 批次号: 'B2', 产品规格: '20kg/箱', 供应商: '供应商B', 到货数量: 3 }),
  ];
  const out = data.aggregateStockByLocation({ bonded });
  const rows = out.filter((r) => r.产品名称 === '巴西莓浆');
  assert.strictEqual(rows.length, 2, '两个供应商应各占一行');
  const a = rows.find((r) => r.供应商 === '供应商A');
  const b = rows.find((r) => r.供应商 === '供应商B');
  assert.ok(a && b);
  assert.strictEqual(a.现存kg, 40);
  assert.strictEqual(b.现存kg, 60);
});

test('库存汇总：出库未填供应商时按批次归到对应入库供应商', () => {
  const bonded = [
    row({ 货柜号: 'C1', 产品名称: '巴西莓浆', 批次号: 'B1', 产品规格: '20kg/箱', 供应商: '供应商A', 到货数量: 2 }),
    row({ 货柜号: 'C2', 产品名称: '巴西莓浆', 批次号: 'B2', 产品规格: '20kg/箱', 供应商: '供应商B', 到货数量: 3 }),
  ];
  const picks = [
    row({ 货柜号: 'C2', 产品名称: '巴西莓浆', 批次号: 'B2', 产品规格: '20kg/箱', 供应商: '', 发货数量: 1 }),
  ];
  const out = data.aggregateStockByLocation({ bonded, picks });
  const rows = out.filter((r) => r.产品名称 === '巴西莓浆');
  assert.strictEqual(rows.length, 2, '不应因出库未填供应商而多出一行');
  assert.strictEqual(rows.find((r) => r.供应商 === '供应商A').现存kg, 40);
  assert.strictEqual(rows.find((r) => r.供应商 === '供应商B').现存kg, 40);
});

test('库存汇总：补充仓按仓库+产品+供应商分行，现存为 0 不展示', () => {
  const pIn = [
    row({ 仓库: '杭州临时仓', 货柜号: 'C9', 产品名称: '冻干粉', 批次号: 'B9', 产品规格: '5kg/袋', 供应商: '甲', 到货数量: 2 }),
    row({ 仓库: '杭州临时仓', 货柜号: 'C8', 产品名称: '冻干粉', 批次号: 'B8', 产品规格: '5kg/袋', 供应商: '乙', 到货数量: 1 }),
  ];
  const pOut = [
    row({ 仓库: '杭州临时仓', 货柜号: 'C8', 产品名称: '冻干粉', 批次号: 'B8', 产品规格: '5kg/袋', 发货数量: 1 }),
  ];
  const out = data.aggregateStockByLocation({ pIn, pOut });
  assert.strictEqual(out.length, 1, '供应商乙的库存已出完，只剩供应商甲一行');
  assert.strictEqual(out[0].仓储位置, '杭州临时仓');
  assert.strictEqual(out[0].供应商, '甲');
  assert.strictEqual(out[0].现存kg, 10);
});

test('库存汇总：未填供应商的产品归入「未标注」分组', () => {
  const bonded = [row({ 货柜号: 'C3', 产品名称: '针叶樱桃粉', 批次号: 'B3', 产品规格: '10kg/箱', 到货数量: 1 })];
  const out = data.aggregateStockByLocation({ bonded });
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].供应商, '');
  assert.strictEqual(out[0].现存kg, 10);
});
