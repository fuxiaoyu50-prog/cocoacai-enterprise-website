'use strict';
// 注册 / 代注册：邮箱可以留空，之后在用户管理里补填
process.env.TABLE_REGISTRATIONS = 'tblTestRegistrations';
process.env.TABLE_USERS = 'tblTestUsers';
process.env.TABLE_NOTIFICATIONS = 'tblTestNotifications';
process.env.TABLE_AUDIT = 'tblTestAudit';
process.env.TABLE_DICT = 'tblTestDict';

const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');
const lark = require('../server/lark');

const base = { 操作单位: '某某公司', 操作人姓名: '张三', 联系电话: '13700000001', 密码: 'abc123456', 归属: '销售' };

function mock() {
  const created = [];
  const origin = {
    listRecords: lark.listRecords,
    listFields: lark.listFields,
    createField: lark.createField,
    createRecord: lark.createRecord,
    batchCreate: lark.batchCreate,
  };
  lark.listFields = async () => [];
  lark.createField = async () => ({});
  lark.listRecords = async () => [];
  lark.createRecord = async (tableId, fields) => { created.push({ tableId, fields }); return { record_id: 'reg1' }; };
  lark.batchCreate = async () => ({});
  return {
    created,
    restore() {
      Object.keys(origin).forEach((k) => { lark[k] = origin[k]; });
    },
  };
}

test('注册：邮箱留空也能提交，记录里邮箱为空', async () => {
  const m = mock();
  try {
    const r = await data.createRegistration(Object.assign({}, base, { 操作人姓名: '李四', 联系电话: '13700000002' }));
    assert.ok(r);
    const rec = m.created.find((x) => x.tableId === data.TABLES.registrations);
    assert.ok(rec, '应写入注册申请');
    assert.ok(!rec.fields['邮箱'], '邮箱应为空');
  } finally { m.restore(); }
});

test('注册：填了邮箱就必须是正确格式', async () => {
  const m = mock();
  try {
    await assert.rejects(
      () => data.createRegistration(Object.assign({}, base, { 操作人姓名: '王五', 联系电话: '13700000003', 邮箱: 'not-an-email' })),
      /邮箱格式/,
    );
  } finally { m.restore(); }
});
