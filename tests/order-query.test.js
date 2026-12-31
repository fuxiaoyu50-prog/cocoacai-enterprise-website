'use strict';
const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');

test('客户自助查询：手机号必须是 11 位大陆手机号', async () => {
  for (const bad of ['123', '1380000111', '138000011112', 'abcdefghijk', '23800001111']) {
    await assert.rejects(() => data.queryCustomerOrdersByPhone(bad), /正确的 11 位手机号/, `${bad} 应被拒绝`);
  }
});

test('客户自助查询：订单号与手机号都为空时提示任填其一', async () => {
  await assert.rejects(() => data.queryCustomerOrders({}), /订单号或下单手机号/);
  await assert.rejects(() => data.queryCustomerOrders({ phone: '', orderNo: '' }), /订单号或下单手机号/);
});

test('客户自助查询：收货人脱敏，不暴露完整姓名', () => {
  assert.strictEqual(data.maskCustomerName('张三丰'), '张**');
  assert.strictEqual(data.maskCustomerName('李'), '李');
  assert.strictEqual(data.maskCustomerName(''), '');
  assert.strictEqual(data.maskCustomerName(null), '');
});

test('客户自助查询：查询函数已导出', () => {
  assert.strictEqual(typeof data.queryCustomerOrdersByPhone, 'function');
});
