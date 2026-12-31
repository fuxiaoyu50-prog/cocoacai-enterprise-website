'use strict';
// 上游出库记录删除后，下游自动生成的记录必须同步清除
process.env.TABLE_PICKUP = 'tblTestPickup';
process.env.TABLE_PRODUCTION = 'tblTestProduction';
process.env.TABLE_SHANGHAI_IN = 'tblTestShanghaiIn';
process.env.TABLE_SUPP_IN = 'tblTestSuppIn';
process.env.TABLE_BONDED = 'tblTestBonded';
process.env.TABLE_AUDIT = 'tblTestAudit';

const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');
const lark = require('../server/lark');

function setup({ pickup, production, inbound }) {
  const origin = {
    getRecord: lark.getRecord,
    deleteRecord: lark.deleteRecord,
    listRecords: lark.listRecords,
    createRecord: lark.createRecord,
    batchDelete: lark.batchDelete,
  };
  const deleted = [];
  lark.getRecord = async () => ({ record_id: 'p1', fields: pickup });
  lark.deleteRecord = async () => ({ code: 0 });
  lark.listRecords = async (tableId) => {
    if (tableId === data.TABLES.production) return production || [];
    if (tableId === data.TABLES.shanghai_in) return inbound || [];
    if (tableId === data.TABLES.supp_in || tableId === data.TABLES.bonded) return [];
    return [];
  };
  lark.createRecord = async () => ({ record_id: 'audit1' });
  lark.batchDelete = async (tableId, ids) => {
    ids.forEach((id) => deleted.push({ tableId, id }));
    return { code: 0 };
  };
  return {
    deleted,
    restore() { Object.assign(lark, origin); },
  };
}

const PICKUP = { 产品名称: '巴西莓粉', 用途: '生产', 发货数量: 100, 数量单位: 'kg', 出库日期: '2026-12-31' };

test('删除生产用途出库后，自动生成的生产使用明细被同步删除', async () => {
  const s = setup({
    pickup: PICKUP,
    production: [
      { record_id: 'prod1', fields: { 来源出库记录ID: 'p1', 状态: '待处理', 产出数量: 0 } },
      { record_id: 'prodOther', fields: { 来源出库记录ID: 'p2', 状态: '待处理', 产出数量: 0 } },
    ],
  });
  try {
    const out = await data.deleteRow('pickup', 'p1', 'tester');
    assert.strictEqual(out.removedProduction, 1);
    assert.deepStrictEqual(s.deleted, [{ tableId: data.TABLES.production, id: 'prod1' }]);
  } finally { s.restore(); }
});

test('已完成或有产出的生产记录不会被级联删除', async () => {
  const s = setup({
    pickup: PICKUP,
    production: [
      { record_id: 'done1', fields: { 来源出库记录ID: 'p1', 状态: '已完成', 产出数量: 50 } },
      { record_id: 'produced1', fields: { 来源出库记录ID: 'p1', 状态: '待处理', 产出数量: 10 } },
      { record_id: 'inbounded1', fields: { 关联出库记录ID: 'p1', 状态: '待处理', 产出入库记录ID: 'x1' } },
    ],
  });
  try {
    const out = await data.deleteRow('pickup', 'p1', 'tester');
    assert.strictEqual(out.removedProduction, 0);
    assert.strictEqual(out.keptProduction, 3);
    assert.strictEqual(s.deleted.length, 0);
  } finally { s.restore(); }
});

test('删除出库后，带「来源出库:id」标记的下游自动入库被同步删除', async () => {
  const s = setup({
    pickup: PICKUP,
    production: [],
    inbound: [
      { record_id: 'in1', fields: { 备注: '自动入库（来源出库:p1） 发货扣减' } },
      { record_id: 'in2', fields: { 备注: '手工入库' } },
    ],
  });
  try {
    const out = await data.deleteRow('pickup', 'p1', 'tester');
    assert.strictEqual(out.removedInbound, 1);
    assert.deepStrictEqual(s.deleted, [{ tableId: data.TABLES.shanghai_in, id: 'in1' }]);
  } finally { s.restore(); }
});
