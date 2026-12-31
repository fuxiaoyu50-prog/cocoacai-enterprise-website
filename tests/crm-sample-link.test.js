'use strict';
// 客户档案：索样申请自动建档与销售关联（用占位表 ID + mock 飞书接口）
process.env.TABLE_CRM_CUSTOMERS = 'tblTestCrmCustomers';
process.env.TABLE_CRM_FOLLOWUPS = 'tblTestCrmFollowups';
process.env.TABLE_USERS = 'tblTestUsers';
process.env.TABLE_DICT = 'tblTestDict';
process.env.TABLE_AUDIT = 'tblTestAudit';

const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');
const lark = require('../server/lark');

const samplePayload = (extra) => Object.assign({
  收货人: '张经理',
  联系电话: '13800000000',
  收货地址: '上海市浦东新区某某路 88 号',
  服务销售经理: '李销售',
}, extra || {});

function mock(customers, users) {
  const created = [];
  const updated = [];
  const origin = {
    listRecords: lark.listRecords,
    listFields: lark.listFields,
    createField: lark.createField,
    createRecord: lark.createRecord,
    updateRecord: lark.updateRecord,
  };
  lark.listFields = async () => [];
  lark.createField = async () => ({});
  lark.listRecords = async (tableId) => {
    if (tableId === data.TABLES.crm_customers) return customers || [];
    if (tableId === data.TABLES.users) return users || [];
    return [];
  };
  lark.createRecord = async (tableId, fields) => { created.push({ tableId, fields }); return { record_id: 'rec_new' }; };
  lark.updateRecord = async (tableId, id, fields) => { updated.push({ tableId, id, fields }); return { ok: true }; };
  return {
    created,
    updated,
    restore() {
      lark.listRecords = origin.listRecords;
      lark.listFields = origin.listFields;
      lark.createField = origin.createField;
      lark.createRecord = origin.createRecord;
      lark.updateRecord = origin.updateRecord;
    },
  };
}

test('索样自动建档：未填服务销售经理时不建档', async () => {
  const m = mock([]);
  try {
    const r = await data.autoCreateCrmFromSampleOrder('某某饮品有限公司', samplePayload({ 服务销售经理: '  ' }), 'SO-1');
    assert.strictEqual(r.created, false);
    assert.strictEqual(r.reason, 'no_manager');
    assert.strictEqual(m.created.length, 0, '未填销售经理不能写客户档案');
  } finally { m.restore(); }
});

test('索样自动建档：填了服务销售经理则新建客户并关联负责人', async () => {
  const m = mock([]);
  try {
    const r = await data.autoCreateCrmFromSampleOrder('某某饮品有限公司', samplePayload(), 'SO-2');
    assert.strictEqual(r.created, true);
    const rec = m.created.find((x) => x.tableId === data.TABLES.crm_customers);
    assert.ok(rec, '应写入客户档案');
    assert.strictEqual(rec.fields['客户名称'], '某某饮品有限公司');
    assert.strictEqual(rec.fields['负责人'], '李销售', '负责人应为服务销售经理');
    assert.strictEqual(rec.fields['客户来源'], '官网索样');
    assert.strictEqual(rec.fields['状态'], '潜在');
    assert.strictEqual(rec.fields['联系电话'], '13800000000');
    assert.strictEqual(rec.fields['建档人'], '', '自动建档客户为共享客户，全公司可见');
  } finally { m.restore(); }
});

test('索样自动建档：30 天内同手机号重复提交不再建档', async () => {
  const m = mock([{ record_id: 'c9', fields: { 客户名称: '旧公司', 联系电话: '13800000000', 客户来源: '官网索样', 创建时间: new Date().toISOString(), 负责人: '李销售' } }]);
  try {
    const r = await data.autoCreateCrmFromSampleOrder('新公司名', samplePayload(), 'SO-9');
    assert.strictEqual(r.created, false);
    assert.strictEqual(r.reason, 'recent');
    assert.strictEqual(m.created.filter((x) => x.tableId === data.TABLES.crm_customers).length, 0);
  } finally { m.restore(); }
});

test('索样自动建档：销售经理能对上账号则标注已匹配，对不上标注待核实', async () => {
  const m = mock([], [{ record_id: 'u1', fields: { 显示名: '李销售', 用户名: 'lixiaoshou' } }]);
  try {
    const r1 = await data.autoCreateCrmFromSampleOrder('甲公司', samplePayload(), 'SO-10');
    assert.strictEqual(r1.managerMatched, true);
    const rec1 = m.created.find((x) => x.tableId === data.TABLES.crm_customers);
    assert.ok(!/未匹配到系统账号/.test(rec1.fields['备注']));
    assert.strictEqual(rec1.fields['建档人'], 'lixiaoshou', '匹配到账号时客户应归到该账号名下');
    assert.strictEqual(rec1.fields['建档人姓名'], '李销售');
    const r2 = await data.autoCreateCrmFromSampleOrder('乙公司', samplePayload({ 联系电话: '13700000000', 服务销售经理: '查无此人' }), 'SO-11');
    assert.strictEqual(r2.managerMatched, false);
    const rec2 = m.created.filter((x) => x.tableId === data.TABLES.crm_customers).pop();
    assert.ok(/未匹配到系统账号/.test(rec2.fields['备注']), '匹配不到账号时应标注待核实');
  } finally { m.restore(); }
});

test('索样自动建档：同名或同电话已存在时不重复建，只补空缺字段且不覆盖已有负责人', async () => {
  const existing = [
    { record_id: 'c1', fields: { 客户名称: '某某饮品有限公司', 联系电话: '', 负责人: '', 联系人: '' } },
    { record_id: 'c2', fields: { 客户名称: '另一家公司', 联系电话: '13900000000', 负责人: '王销售' } },
  ];
  const m = mock(existing);
  try {
    const r1 = await data.autoCreateCrmFromSampleOrder('某某饮品有限公司', samplePayload(), 'SO-3');
    assert.strictEqual(r1.created, false);
    assert.strictEqual(r1.matched, 'c1');
    const up1 = m.updated.find((x) => x.id === 'c1');
    assert.ok(up1, '应补全已有客户');
    assert.strictEqual(up1.fields['负责人'], '李销售');
    assert.strictEqual(up1.fields['联系电话'], '13800000000');

    // 同电话命中另一家客户：不新建，也不覆盖已有负责人
    const r2 = await data.autoCreateCrmFromSampleOrder('新公司名', samplePayload({ 联系电话: '13900000000' }), 'SO-4');
    assert.strictEqual(r2.created, false);
    assert.strictEqual(r2.matched, 'c2');
    const up2 = m.updated.find((x) => x.id === 'c2');
    assert.ok(!up2 || up2.fields['负责人'] === undefined, '已有负责人不能被自动覆盖');
    assert.strictEqual(m.created.filter((x) => x.tableId === data.TABLES.crm_customers).length, 0);
  } finally { m.restore(); }
});
