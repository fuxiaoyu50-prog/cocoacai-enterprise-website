'use strict';
const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');

const rec = (fields) => ({ record_id: `r${Math.random().toString(36).slice(2)}`, fields });

// 与线上一致的真实场景：两款 HPP 巴西莓浆来自不同供应商，货柜号/批次号均为「无」
const eco = rec({ 货柜号: '无', 产品名称: 'HPP冷压巴西莓浆', 批次号: '无', 产品规格: '0.95kg/瓶', 供应商: 'ECO FOODS', 到货数量: 300 });
const beihai = rec({ 货柜号: '无', 产品名称: 'HPP冷压巴西莓浆', 批次号: '无', 产品规格: '0.95kg/瓶', 供应商: '北海集尚食品', 到货数量: 378 });

test('库存剩余：同批次不同供应商分别计算，不合并', () => {
  const stock = data.buildBatchStock([eco, beihai], [], false, null);
  assert.strictEqual(stock.length, 2, '两个供应商应各占一行');
  const a = stock.find((s) => s.fields['供应商'] === 'ECO FOODS');
  const b = stock.find((s) => s.fields['供应商'] === '北海集尚食品');
  assert.ok(a && b);
  assert.strictEqual(a.kg, 285);
  assert.strictEqual(b.kg, 359.1);
  assert.strictEqual(a.qty, 300);
  assert.strictEqual(b.qty, 378);
  assert.notStrictEqual(a.supplierKey, b.supplierKey, '两条库存的 supplierKey 必须不同');
  assert.strictEqual(a.batchKey, b.batchKey, '批次键保持一致，出库校验口径不变');
});

test('库存剩余：出库填了供应商时只扣该供应商的库存', () => {
  const out = rec({ 货柜号: '无', 产品名称: 'HPP冷压巴西莓浆', 批次号: '无', 产品规格: '0.95kg/瓶', 供应商: 'ECO FOODS', 发货数量: 100 });
  const stock = data.buildBatchStock([eco, beihai], [out], false, null);
  const a = stock.find((s) => s.fields['供应商'] === 'ECO FOODS');
  const b = stock.find((s) => s.fields['供应商'] === '北海集尚食品');
  assert.strictEqual(a.kg, 190);
  assert.strictEqual(b.kg, 359.1);
});

test('库存剩余：出库未填供应商且同批次有多个供应商时退回合并口径，不产生负数行', () => {
  const out = rec({ 货柜号: '无', 产品名称: 'HPP冷压巴西莓浆', 批次号: '无', 产品规格: '0.95kg/瓶', 供应商: '', 发货数量: 100 });
  const stock = data.buildBatchStock([eco, beihai], [out], false, null);
  assert.strictEqual(stock.length, 1, '无法归属供应商时合并为一行');
  assert.strictEqual(stock[0].kg, 549.1);
  assert.strictEqual(stock[0].supplierKey, stock[0].batchKey);
});

test('库存剩余：单一供应商时行为不变（仍按整批汇总）', () => {
  const a1 = rec({ 货柜号: 'C1', 产品名称: '巴西莓浆', 批次号: 'B1', 产品规格: '20kg/箱', 供应商: '甲', 到货数量: 2 });
  const a2 = rec({ 货柜号: 'C1', 产品名称: '巴西莓浆', 批次号: 'B1', 产品规格: '20kg/箱', 供应商: '甲', 到货数量: 1 });
  const stock = data.buildBatchStock([a1, a2], [], false, null);
  assert.strictEqual(stock.length, 1);
  assert.strictEqual(stock[0].kg, 60);
});
