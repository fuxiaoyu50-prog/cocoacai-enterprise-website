'use strict';
const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');

test('发样克重折算 kg：20g→0.02kg，保留 3 位', () => {
  assert.strictEqual(data.sampleGramsToKg(20), 0.02);
  assert.strictEqual(data.sampleGramsToKg(1), 0.001);
  assert.strictEqual(data.sampleGramsToKg(2500), 2.5);
  assert.strictEqual(data.sampleGramsToKg(0), 0);
  assert.strictEqual(data.sampleGramsToKg(''), 0);
  assert.strictEqual(data.sampleGramsToKg('abc'), 0);
});

test('发样扣减函数已导出', () => {
  assert.strictEqual(typeof data.deductSampleByKg, 'function');
});

test('发样扣减：缺少产品/地点/克重时给出明确报错', async () => {
  await assert.rejects(() => data.deductSampleByKg({ username: 't' }, { product: '', place: '保税仓', grams: 20 }), /请选择发样产品/);
  await assert.rejects(() => data.deductSampleByKg({ username: 't' }, { product: '巴西莓浆', place: '保税仓', grams: 0 }), /克重必须大于 0/);
  await assert.rejects(() => data.deductSampleByKg({ username: 't' }, { product: '巴西莓浆', place: '', grams: 20 }), /请先选择发出地点/);
});
