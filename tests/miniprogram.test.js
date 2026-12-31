'use strict';
// 小程序接入相关：验证码位图、openid 查「我的记录」
process.env.TABLE_ORDERS = 'tblTestOrders';
process.env.TABLE_SHIPPING = 'tblTestShipping';

const test = require('node:test');
const assert = require('node:assert');
const captcha = require('../server/captcha');
const data = require('../server/data');
const lark = require('../server/lark');

test('验证码位图：返回可直接渲染的 PNG data URI，并保留一次性校验', () => {
  const c = captcha.createPng();
  assert.ok(c.id && c.id.length >= 16, '应返回验证码 id');
  assert.ok(c.ttl_seconds > 0, '应返回有效期');
  assert.ok(c.image.startsWith('data:image/png;base64,'), '应为 base64 位图');
  const buf = Buffer.from(c.image.split(',')[1], 'base64');
  // PNG 文件头：89 50 4E 47 0D 0A 1A 0A
  assert.deepStrictEqual([...buf.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.strictEqual(captcha.verify(c.id, '0000'), false, '错误验证码应被拒绝');
  assert.strictEqual(captcha.verify(c.id, '0000'), false, '校验一次后即作废');
});

test('验证码位图：不存在的 id 一律拒绝', () => {
  assert.strictEqual(captcha.verify('not-exist', '1234'), false);
  assert.strictEqual(captcha.verify('', '1234'), false);
});

function withOrders(orders) {
  const origin = lark.listRecords;
  lark.listRecords = async (tableId) => {
    if (tableId === data.TABLES.orders) return orders;
    return [];
  };
  return () => { lark.listRecords = origin; };
}

const MINE = {
  record_id: 'o1',
  fields: {
    订单号: 'KH20261229151911110', openid: 'oid-mini-1', 联系电话: '13800000001',
    订单类型: '样品', 状态: '已发货', 收货人: '张三丰', 产品名称: '巴西莓浆',
    数量: 1, 单位: '份', 提交时间: '2026-12-29T07:19:11.794Z', 发货单号: 'FH1798529873275',
  },
};
const OTHER = {
  record_id: 'o2',
  fields: {
    订单号: 'KH20261228100000001', openid: 'oid-mini-2', 联系电话: '13900000002',
    订单类型: '样品', 状态: '待处理', 收货人: '李四', 产品名称: '冻干粉',
    数量: 1, 单位: 'kg', 提交时间: '2026-12-28T10:00:00Z',
  },
};

test('openid 可自动列出「我的记录」，且只返回本人的', async () => {
  const restore = withOrders([MINE, OTHER]);
  try {
    const out = await data.queryCustomerOrders({ openid: 'oid-mini-1' });
    assert.strictEqual(out.orders.length, 1);
    assert.strictEqual(out.orders[0]['订单号'], 'KH20261229151911110');
    assert.strictEqual(out.orders[0]['收货人'], '张**');
    assert.ok(!('收货地址' in out.orders[0]));
  } finally { restore(); }
});

test('openid + 手机号同时提供时取交集', async () => {
  const restore = withOrders([MINE, OTHER]);
  try {
    const hit = await data.queryCustomerOrders({ openid: 'oid-mini-1', phone: '13800000001' });
    assert.strictEqual(hit.orders.length, 1);
    const miss = await data.queryCustomerOrders({ openid: 'oid-mini-1', phone: '13900000002' });
    assert.strictEqual(miss.orders.length, 0);
  } finally { restore(); }
});

test('openid 没有对应订单时返回空，不报错', async () => {
  const restore = withOrders([MINE, OTHER]);
  try {
    const out = await data.queryCustomerOrders({ openid: 'oid-unknown' });
    assert.strictEqual(out.orders.length, 0);
    assert.strictEqual(out.count, 0);
  } finally { restore(); }
});
