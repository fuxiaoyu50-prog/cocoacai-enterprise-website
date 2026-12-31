'use strict';
// 删除账号时客户交接：把该用户名下客户转给执行删除的管理员
process.env.TABLE_USERS = 'tblTestUsers';
process.env.TABLE_CRM_CUSTOMERS = 'tblTestCrmCustomers';
process.env.TABLE_DICT = 'tblTestDict';
process.env.TABLE_AUDIT = 'tblTestAudit';

const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');
const lark = require('../server/lark');

function mock(customers) {
  const updated = [];
  const deleted = [];
  const origin = {
    listRecords: lark.listRecords,
    listFields: lark.listFields,
    createField: lark.createField,
    updateRecord: lark.updateRecord,
    deleteRecord: lark.deleteRecord,
  };
  lark.listFields = async () => [];
  lark.createField = async () => ({});
  lark.listRecords = async (tableId) => {
    if (tableId === data.TABLES.users) {
      return [{ record_id: 'u9', fields: { 用户名: 'lisi', 显示名: '李四', 角色: 'sales' } }];
    }
    if (tableId === data.TABLES.crm_customers) return customers || [];
    return [];
  };
  lark.updateRecord = async (tableId, id, fields) => { updated.push({ tableId, id, fields }); return { ok: true }; };
  lark.deleteRecord = async (tableId, id) => { deleted.push({ tableId, id }); return { ok: true }; };
  return {
    updated,
    deleted,
    restore() {
      lark.listRecords = origin.listRecords;
      lark.listFields = origin.listFields;
      lark.createField = origin.createField;
      lark.updateRecord = origin.updateRecord;
      lark.deleteRecord = origin.deleteRecord;
    },
  };
}

test('删除账号：名下客户转交给当前管理员，并写清原建档人', async () => {
  const m = mock([
    { record_id: 'c1', fields: { 客户名称: '甲公司', 建档人: 'lisi', 建档人姓名: '李四', 备注: '老客户' } },
    { record_id: 'c2', fields: { 客户名称: '乙公司', 建档人: 'wangwu', 建档人姓名: '王五' } },
  ]);
  try {
    const r = await data.deleteUser('u9', { username: 'admin', display_name: '管理员' });
    assert.strictEqual(r.customersMoved, 1, '只转交该账号名下的客户');
    const up = m.updated.find((x) => x.id === 'c1');
    assert.ok(up, '应转交甲公司');
    assert.strictEqual(up.fields['建档人'], 'admin');
    assert.strictEqual(up.fields['建档人姓名'], '管理员');
    assert.ok(/原建档人 李四 账号已删除/.test(up.fields['备注']));
    assert.ok(up.fields['备注'].includes('老客户'), '原备注不能丢');
    assert.ok(!m.updated.some((x) => x.id === 'c2'), '别人的客户不能被转走');
    assert.deepStrictEqual(m.deleted.map((x) => x.id), ['u9'], '转交后仍要删除账号');
  } finally { m.restore(); }
});

test('删除账号：名下没有客户时不写客户表', async () => {
  const m = mock([{ record_id: 'c3', fields: { 客户名称: '丙公司', 建档人: 'wangwu' } }]);
  try {
    const r = await data.deleteUser('u9', { username: 'admin', display_name: '管理员' });
    assert.strictEqual(r.customersMoved, 0);
    assert.strictEqual(m.updated.length, 0);
    assert.deepStrictEqual(m.deleted.map((x) => x.id), ['u9']);
  } finally { m.restore(); }
});
