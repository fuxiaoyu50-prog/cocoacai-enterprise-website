'use strict';
const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');

test('客户档案：客户名称为必填且不能超长', () => {
  assert.throws(() => data.normalizeCrmCustomer({}), /请填写客户名称/);
  assert.throws(() => data.normalizeCrmCustomer({ 客户名称: '   ' }), /请填写客户名称/);
  assert.throws(() => data.normalizeCrmCustomer({ 客户名称: '客'.repeat(61) }), /不能超过 60/);
});

test('客户档案：电话与邮箱格式校验', () => {
  assert.throws(() => data.normalizeCrmCustomer({ 客户名称: '甲公司', 联系电话: '电话号abc' }), /联系电话/);
  assert.throws(() => data.normalizeCrmCustomer({ 客户名称: '甲公司', 邮箱: 'not-an-email' }), /邮箱格式/);
});

test('客户档案：状态与等级只接受固定选项', () => {
  assert.throws(() => data.normalizeCrmCustomer({ 客户名称: '甲公司', 状态: '已作废' }), /客户状态只能选择/);
  assert.throws(() => data.normalizeCrmCustomer({ 客户名称: '甲公司', 客户等级: 'S' }), /客户等级只能选择/);
  assert.deepStrictEqual(data.CRM_CUSTOMER_STATUS, ['潜在', '跟进中', '已成交', '暂停']);
  assert.deepStrictEqual(data.CRM_CUSTOMER_LEVELS, ['A', 'B', 'C']);
});

test('客户档案：默认状态为潜在并自动去空格', () => {
  const out = data.normalizeCrmCustomer({ 客户名称: '  巴西莓饮品有限公司  ', 联系人: ' 张经理 ', 联系电话: '+86 138-0000-0000' });
  assert.strictEqual(out['客户名称'], '巴西莓饮品有限公司');
  assert.strictEqual(out['联系人'], '张经理');
  assert.strictEqual(out['状态'], '潜在');
  assert.strictEqual(out['客户等级'], '');
});

test('客户档案：所在省份只接受省份简称，非法值留空', () => {
  assert.strictEqual(data.normalizeCrmCustomer({ 客户名称: '甲公司', 所在省份: '上海' })['所在省份'], '上海');
  assert.strictEqual(data.normalizeCrmCustomer({ 客户名称: '甲公司', 所在省份: '上海市' })['所在省份'], '');
  assert.strictEqual(data.normalizeCrmCustomer({ 客户名称: '甲公司' })['所在省份'], '');
});

test('跟进记录：客户与跟进内容必填', () => {
  assert.throws(() => data.normalizeCrmFollowup({}), /请选择客户/);
  assert.throws(() => data.normalizeCrmFollowup({ 客户名称: '甲公司' }), /请填写跟进内容/);
});

test('跟进记录：日期格式与跟进方式校验', () => {
  assert.throws(() => data.normalizeCrmFollowup({ 客户名称: '甲公司', 跟进内容: '电话沟通', 跟进日期: '2026/12/28' }), /跟进日期格式/);
  assert.throws(() => data.normalizeCrmFollowup({ 客户名称: '甲公司', 跟进内容: '电话沟通', 下次跟进日期: '2026-13-40' }), /下次跟进日期格式/);
  assert.throws(() => data.normalizeCrmFollowup({ 客户名称: '甲公司', 跟进内容: '电话沟通', 跟进方式: '面谈' }), /跟进方式只能选择/);
});

test('跟进记录：未填日期时默认今天，内容超长截断', () => {
  const out = data.normalizeCrmFollowup({ 客户名称: '甲公司', 跟进内容: 'x'.repeat(1200) });
  assert.match(out['跟进日期'], /^\d{4}-\d{2}-\d{2}$/);
  assert.strictEqual(out['跟进方式'], '电话');
  assert.strictEqual(out['跟进内容'].length, 1000);
});

test('客户与跟进权限点已注册', () => {
  const keys = data.PERMISSIONS.map((p) => p.key);
  assert.ok(keys.includes('crm_view'));
  assert.ok(keys.includes('crm_edit'));
  assert.ok(data.ALL_PERM_KEYS.includes('crm_view'));
  assert.ok(data.ALL_PERM_KEYS.includes('crm_edit'));
});

test('客户与跟进数据接口已导出', () => {
  ['listCrmCustomers', 'saveCrmCustomer', 'deleteCrmCustomer', 'listCrmFollowups', 'saveCrmFollowup', 'deleteCrmFollowup', 'crmSummary']
    .forEach((name) => assert.strictEqual(typeof data[name], 'function', `${name} 未导出`));
});
