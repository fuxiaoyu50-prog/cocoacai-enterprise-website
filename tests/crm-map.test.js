'use strict';
const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');

test('客户分布地图：从地址识别省份', () => {
  assert.strictEqual(data.crmProvinceOf('浙江省杭州市余杭区文一西路 969 号'), '浙江');
  assert.strictEqual(data.crmProvinceOf('上海市浦东新区张江路 88 号'), '上海');
  assert.strictEqual(data.crmProvinceOf('广东省深圳市南山区科技园'), '广东');
  assert.strictEqual(data.crmProvinceOf('内蒙古自治区呼和浩特市赛罕区'), '内蒙古');
  assert.strictEqual(data.crmProvinceOf('新疆维吾尔自治区乌鲁木齐市'), '新疆');
});

test('客户分布地图：位置优先，避免简称误判', () => {
  // 「上海南汇」里含「海南」，但「上海」位置更靠前，应判为上海
  assert.strictEqual(data.crmProvinceOf('上海市南汇区惠南镇'), '上海');
  // 「吉林市」属于吉林省
  assert.strictEqual(data.crmProvinceOf('吉林省吉林市船营区'), '吉林');
  // 地址里没有省份时返回空（归入未标注）
  assert.strictEqual(data.crmProvinceOf('杭州市余杭区'), '');
  assert.strictEqual(data.crmProvinceOf(''), '');
  assert.strictEqual(data.crmProvinceOf(null), '');
});

test('客户分布地图：省份口径与地图一致', () => {
  assert.strictEqual(data.CRM_PROVINCES.length, 34);
  assert.ok(data.CRM_PROVINCES.includes('内蒙古'));
  assert.ok(data.CRM_PROVINCES.includes('澳门'));
});
