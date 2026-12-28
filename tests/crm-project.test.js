'use strict';
const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');

test('项目商机：阶段固定七档且顺序稳定', () => {
  assert.deepStrictEqual(data.CRM_PROJECT_STAGES, ['初次接触', '需求确认', '报价中', '打样中', '谈判中', '已成交', '已搁置']);
  assert.deepStrictEqual(data.CRM_PROJECT_CURRENCIES, ['CNY', 'USD', 'EUR']);
});

test('项目商机：项目名称与所属客户必填', () => {
  assert.throws(() => data.normalizeCrmProject({}), /请填写项目名称/);
  assert.throws(() => data.normalizeCrmProject({ 项目名称: '项目A' }), /请选择所属客户/);
  assert.throws(() => data.normalizeCrmProject({ 项目名称: '项'.repeat(81), 客户名称: '甲公司' }), /不能超过 80/);
});

test('项目商机：阶段与币种只接受固定选项', () => {
  assert.throws(() => data.normalizeCrmProject({ 项目名称: '项目A', 客户名称: '甲公司', 阶段: '已签约' }), /阶段只能选择/);
  assert.throws(() => data.normalizeCrmProject({ 项目名称: '项目A', 客户名称: '甲公司', 币种: 'JPY' }), /币种只能选择/);
});

test('项目商机：金额与预计成交日期校验', () => {
  assert.throws(() => data.normalizeCrmProject({ 项目名称: '项目A', 客户名称: '甲公司', 预计金额: -1 }), /不能为负数/);
  assert.throws(() => data.normalizeCrmProject({ 项目名称: '项目A', 客户名称: '甲公司', 预计金额: 'abc' }), /必须是数字/);
  assert.throws(() => data.normalizeCrmProject({ 项目名称: '项目A', 客户名称: '甲公司', 预计金额: 2000000000 }), /金额过大/);
  assert.throws(() => data.normalizeCrmProject({ 项目名称: '项目A', 客户名称: '甲公司', 预计成交日期: '2026-02-30' }), /预计成交日期格式/);
});

test('项目商机：默认阶段与币种，金额留两位小数', () => {
  const out = data.normalizeCrmProject({ 项目名称: ' 年度巴西莓浆直供 ', 客户名称: '甲公司', 预计金额: '1234.5678' });
  assert.strictEqual(out['项目名称'], '年度巴西莓浆直供');
  assert.strictEqual(out['阶段'], '初次接触');
  assert.strictEqual(out['币种'], 'CNY');
  assert.strictEqual(out['预计金额'], 1234.57);
  assert.strictEqual(out['预计成交日期'], '');
});

test('项目商机：未填金额按 0 处理', () => {
  const out = data.normalizeCrmProject({ 项目名称: '项目A', 客户名称: '甲公司' });
  assert.strictEqual(out['预计金额'], 0);
});

test('项目商机接口已导出', () => {
  ['listCrmProjects', 'saveCrmProject', 'advanceCrmProject', 'deleteCrmProject']
    .forEach((name) => assert.strictEqual(typeof data[name], 'function', `${name} 未导出`));
});
