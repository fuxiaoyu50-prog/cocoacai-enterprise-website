'use strict';
// 审计脱敏与幂等缓存上限（复核第 1、3 项）
const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');

test('审计详情：手机号 / 地址 / 收货信息被脱敏，业务字段保留', () => {
  const detail = data.auditDetail({
    订单号: 'KH20261220100000123',
    品牌公司: '某某饮品有限公司',
    联系电话: '13800000001',
    收货地址: '上海市浦东新区某某路 88 号',
    收货信息: '张三 13800000001 上海市浦东新区某某路 88 号',
    数量: 2,
  });
  assert.ok(!/13800000001/.test(detail), '审计详情不得出现完整手机号');
  assert.ok(!/某某路 88 号/.test(detail), '审计详情不得出现完整地址');
  assert.ok(/KH20261220100000123/.test(detail), '订单号要保留便于追查');
  assert.ok(/某某饮品有限公司/.test(detail), '公司名保留');
  const parsed = JSON.parse(detail);
  assert.strictEqual(parsed['联系电话'], '13***01');
  assert.strictEqual(parsed['数量'], 2);
});

test('审计详情：空值与短值不报错', () => {
  assert.strictEqual(data.auditDetail(null), '');
  assert.strictEqual(JSON.parse(data.auditDetail({ 联系电话: '' }))['联系电话'], '');
  assert.strictEqual(JSON.parse(data.auditDetail({ 联系电话: '123' }))['联系电话'], '***');
  assert.strictEqual(data.auditDetail('纯文本'), '纯文本');
});

test('幂等缓存有上限，不会无限增长', () => {
  const cache = new Map();
  for (let i = 0; i < 2600; i += 1) data.rememberRequest(cache, `req-${i}`, { 订单号: `KH${i}` });
  assert.ok(cache.size <= 2000, `缓存条数应被限制，实际 ${cache.size}`);
  assert.ok(cache.has('req-2599'), '最新的幂等键必须还在');
  assert.ok(!cache.has('req-0'), '最旧的幂等键应被淘汰');
});
