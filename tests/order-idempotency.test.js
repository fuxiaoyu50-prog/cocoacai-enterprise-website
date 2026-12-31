'use strict';
// 下单幂等（T1-P1 P0-3）：同 request_id 只建一单；通知失败不让已创建订单变成「提交失败」
process.env.TABLE_ORDERS = 'tblTestOrders';
process.env.TABLE_SHIPPING = 'tblTestShipping';
process.env.TABLE_USERS = 'tblTestUsers';
process.env.TABLE_NOTIFICATIONS = 'tblTestNotifications';
process.env.TABLE_AUDIT = 'tblTestAudit';
process.env.TABLE_CRM_CUSTOMERS = 'tblTestCrm';
process.env.TABLE_CRM_FOLLOWUPS = 'tblTestFollowups';
process.env.TABLE_DICT = 'tblTestDict';

const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');
const lark = require('../server/lark');

const BASE_PAYLOAD = {
  订单类型: '样品',
  品牌公司: '测试品牌有限公司',
  收货人: '张经理',
  联系电话: '13800000001',
  收货地址: '上海市浦东新区某某路 88 号',
  用途: '打样测试',
  样品说明: '想先要 20g 试机',
  请求ID: '',
};

function fixtures(seedOrders, opts) {
  const cfg = opts || {};
  const state = { orders: (seedOrders || []).slice(), notifications: [], created: [], updates: [] };
  const origin = {
    listRecords: lark.listRecords,
    listFields: lark.listFields,
    createField: lark.createField,
    createRecord: lark.createRecord,
    updateRecord: lark.updateRecord,
    batchCreate: lark.batchCreate,
    getRecord: lark.getRecord,
  };
  lark.listFields = async () => ['服务销售经理', '请求ID', '通知状态'];
  lark.createField = async () => ({});
  lark.listRecords = async (tableId) => {
    if (tableId === data.TABLES.orders) return state.orders;
    if (tableId === data.TABLES.users) {
      if (cfg.usersFail) throw new Error('飞书用户表不可用');
      return [{ record_id: 'u1', fields: { 用户名: 'staff1', 角色: 'warehouse', 显示名: '仓管' } }];
    }
    return [];
  };
  lark.createRecord = async (tableId, fields) => {
    if (tableId === data.TABLES.orders) {
      const rec = { record_id: `o${state.orders.length + 1}`, fields: { ...fields } };
      state.orders.push(rec);
      state.created.push(fields);
      return rec;
    }
    if (tableId === data.TABLES.notifications) {
      state.notifications.push(fields);
      return { record_id: `n${state.notifications.length}` };
    }
    return { record_id: 'audit1' };
  };
  lark.batchCreate = async (tableId, list) => {
    if (tableId === data.TABLES.notifications) {
      if (cfg.notifyFail) throw new Error('通知写入失败');
      list.forEach((x) => state.notifications.push(x));
      return { records: list.map((_, i) => ({ record_id: `n${i}` })) };
    }
    return { records: [] };
  };
  lark.updateRecord = async (tableId, id, fields) => {
    state.updates.push({ tableId, id, fields });
    return { ok: true };
  };
  lark.getRecord = async (tableId, id) => state.orders.find((r) => r.record_id === id) || null;
  return {
    state,
    restore() {
      lark.listRecords = origin.listRecords;
      lark.listFields = origin.listFields;
      lark.createField = origin.createField;
      lark.createRecord = origin.createRecord;
      lark.updateRecord = origin.updateRecord;
      lark.batchCreate = origin.batchCreate;
      lark.getRecord = origin.getRecord;
    },
  };
}

test('同一 request_id 重复提交只建一单，第二次返回原订单号', async () => {
  const f = fixtures();
  try {
    const payload = { ...BASE_PAYLOAD, request_id: 'req-0001-abcd' };
    const first = await data.createCustomerOrder(payload);
    const second = await data.createCustomerOrder(payload);
    assert.strictEqual(f.state.created.length, 1, '只能创建一条订单');
    assert.strictEqual(second.订单号, first.订单号, '重复提交必须返回原订单号');
    assert.strictEqual(second.duplicated, true);
    assert.strictEqual(second.record_id, first.record_id);
    assert.strictEqual(f.state.created[0]['请求ID'], 'req-0001-abcd', '幂等键要落在订单表里');
  } finally { f.restore(); }
});

test('并发重复提交（同 request_id 同时到达）也只建一单', async () => {
  const f = fixtures();
  try {
    const payload = { ...BASE_PAYLOAD, request_id: 'req-0002-abcd' };
    const [a, b] = await Promise.all([
      data.createCustomerOrder(payload),
      data.createCustomerOrder(payload),
    ]);
    assert.strictEqual(f.state.created.length, 1);
    assert.strictEqual(a.订单号, b.订单号);
  } finally { f.restore(); }
});

test('进程重启后仍能靠表内「请求ID」去重（不依赖内存缓存）', async () => {
  const f = fixtures([{ record_id: 'old1', fields: { 订单号: 'KH20261230000000001', 请求ID: 'req-0003-abcd' } }]);
  try {
    const out = await data.createCustomerOrder({ ...BASE_PAYLOAD, request_id: 'req-0003-abcd' });
    assert.strictEqual(out.订单号, 'KH20261230000000001');
    assert.strictEqual(out.duplicated, true);
    assert.strictEqual(f.state.created.length, 0, '不得再建新单');
  } finally { f.restore(); }
});

test('通知失败不得让已创建的订单返回失败，且标记为待补发', async () => {
  const f = fixtures([], { notifyFail: true });
  try {
    const out = await data.createCustomerOrder({ ...BASE_PAYLOAD, request_id: 'req-0004-abcd' });
    assert.strictEqual(out.ok, true);
    assert.strictEqual(out.notified, false);
    assert.ok(out.订单号, '订单号必须返回给客户');
    assert.strictEqual(f.state.created.length, 1, '订单必须已落库');
    const statusUpdate = f.state.updates.find((u) => u.fields['通知状态']);
    assert.strictEqual(statusUpdate.fields['通知状态'], '待补发');
  } finally { f.restore(); }
});

test('通知正常时记录「已通知」，并可手动补发（不重复建单）', async () => {
  const f = fixtures();
  try {
    const out = await data.createCustomerOrder({ ...BASE_PAYLOAD, request_id: 'req-0005-abcd' });
    assert.strictEqual(out.notified, true);
    const statusUpdate = f.state.updates.find((u) => u.fields['通知状态']);
    assert.strictEqual(statusUpdate.fields['通知状态'], '已通知');
    const before = f.state.orders.length;
    const re = await data.resendOrderNotification({ username: 'staff1' }, out.record_id);
    assert.strictEqual(re.ok, true);
    assert.strictEqual(f.state.orders.length, before, '补发通知不得建新单');
    const resent = f.state.updates.filter((u) => u.fields['通知状态'] === '已补发');
    assert.strictEqual(resent.length, 1);
  } finally { f.restore(); }
});

test('请求体里的 openid 不再被信任，只有后端身份才能绑定 openid', async () => {
  const f = fixtures();
  try {
    await data.createCustomerOrder({ ...BASE_PAYLOAD, request_id: 'req-0006-abcd', openid: 'forged-openid' });
    assert.strictEqual(f.state.created[0].openid, '', '请求体 openid 必须被忽略');
    await data.createCustomerOrder({ ...BASE_PAYLOAD, request_id: 'req-0007-abcd' }, { openid: 'oid-verified' });
    assert.strictEqual(f.state.created[1].openid, 'oid-verified', '只接受后端验证过的身份');
  } finally { f.restore(); }
});

test('非法 request_id 直接拒绝，不静默忽略', async () => {
  const f = fixtures();
  try {
    await assert.rejects(() => data.createCustomerOrder({ ...BASE_PAYLOAD, request_id: 'short' }), /提交标识/);
    assert.strictEqual(f.state.created.length, 0);
  } finally { f.restore(); }
});
