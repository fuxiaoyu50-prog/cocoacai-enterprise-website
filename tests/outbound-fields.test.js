'use strict';
// 写入前字段裁剪：表中不存在的列不能让整批出库失败（飞书 1254005 Failed to parse the request）
process.env.TABLE_SHANGHAI_OUT = 'tblTestOut';
process.env.LARK_APP_ID = 'test-app';
process.env.LARK_APP_SECRET = 'test-secret';

const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');
const lark = require('../server/lark');

function withFields(names) {
  const origin = lark.listFields;
  lark.listFields = async () => names;
  data.invalidateFieldSet('shanghai_out');
  return () => { lark.listFields = origin; data.invalidateFieldSet('shanghai_out'); };
}

const REAL_FIELDS = ['出库日期', '产品名称', '批次号', '产品规格', '发货数量', '数量单位', '小计(kg)', '收货人', '用途'];

test('表里已删掉的字段（如运输费）会被裁掉，其余字段原样保留', async () => {
  const restore = withFields(REAL_FIELDS);
  try {
    const rows = await data.writableRows('shanghai_out', [{
      出库日期: '2026-12-31', 产品名称: '巴西莓粉', 批次号: 'B1', 产品规格: '40.8kg/袋',
      发货数量: 100, 数量单位: 'kg', '小计(kg)': 100, 收货人: '张三', 用途: '生产',
      运输费: 0,
    }]);
    assert.strictEqual(rows.length, 1);
    assert.strictEqual(rows[0]['运输费'], undefined, '不存在的列必须裁掉，否则飞书整批拒绝');
    assert.strictEqual(rows[0]['产品名称'], '巴西莓粉');
    assert.strictEqual(rows[0]['发货数量'], 100);
  } finally { restore(); }
});

test('字段全都在时不做任何删改', async () => {
  const restore = withFields(REAL_FIELDS.concat(['运输费']));
  try {
    const input = { 产品名称: '巴西莓粉', 运输费: 12 };
    const rows = await data.writableRows('shanghai_out', [input]);
    assert.deepStrictEqual(rows[0], input);
  } finally { restore(); }
});

test('读不到表结构时不裁剪（宁可失败也不误删数据）', async () => {
  const origin = lark.listFields;
  lark.listFields = async () => { throw new Error('network down'); };
  data.invalidateFieldSet('shanghai_out');
  try {
    const rows = await data.writableRows('shanghai_out', [{ 产品名称: 'x', 运输费: 1 }]);
    assert.deepStrictEqual(rows[0], { 产品名称: 'x', 运输费: 1 });
  } finally { lark.listFields = origin; data.invalidateFieldSet('shanghai_out'); }
});
