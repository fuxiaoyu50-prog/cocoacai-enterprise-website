'use strict';
// 客户自助查询：订单号或手机号任填其一即可查询
process.env.TABLE_ORDERS = 'tblTestOrders';
process.env.TABLE_SHIPPING = 'tblTestShipping';

const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');
const lark = require('../server/lark');

function withOrders(orders, ships) {
  const origin = lark.listRecords;
  const shipRows = ships || [{ fields: { 申请单号: 'SH001', 承运公司: '顺丰', 运单号: 'SF123', 发出地点: '上海仓' } }];
  lark.listRecords = async (tableId) => {
    if (tableId === data.TABLES.orders) return orders;
    if (tableId === data.TABLES.shipping) return shipRows;
    return [];
  };
  return () => { lark.listRecords = origin; };
}

const ORDER_A = {
  record_id: 'o1',
  fields: {
    订单号: 'FH1798529873275', 联系电话: '13800000001', 订单类型: '样品', 状态: '已发货',
    收货人: '张三丰', 收货地址: '上海市某路 1 号', 产品名称: '巴西莓浆', 数量: 2, 单位: '袋',
    提交时间: '2026-12-20T10:00:00Z', 发货单号: 'SH001',
  },
};
const ORDER_B = {
  record_id: 'o2',
  fields: {
    订单号: 'FH1798529879999', 联系电话: '13900000002', 订单类型: '样品', 状态: '待处理',
    收货人: '李四', 收货地址: '杭州市某路 2 号', 产品名称: '冻干粉', 数量: 1, 单位: 'kg',
    提交时间: '2026-12-19T09:00:00Z',
  },
};

test('仅凭订单号即可查询，且不返回收货地址、收货人脱敏', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    const out = await data.queryCustomerOrders({ orderNo: 'FH1798529873275' });
    assert.strictEqual(out.orders.length, 1);
    assert.strictEqual(out.orders[0]['订单号'], 'FH1798529873275');
    assert.strictEqual(out.orders[0]['运单号'], 'SF123', '应带出物流信息');
    assert.ok(!('收货地址' in out.orders[0]), '不得返回收货地址');
    assert.strictEqual(out.orders[0]['收货人'], '张**', '收货人需脱敏');
  } finally { restore(); }
});

test('订单号支持部分匹配（客户只记得尾号）', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    const out = await data.queryCustomerOrders({ orderNo: '9999' });
    assert.strictEqual(out.orders.length, 1);
    assert.strictEqual(out.orders[0]['订单号'], 'FH1798529879999');
  } finally { restore(); }
});

test('订单号 + 手机号都填时取交集，不匹配则为空', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    const hit = await data.queryCustomerOrders({ orderNo: 'FH1798529873275', phone: '13800000001' });
    assert.strictEqual(hit.orders.length, 1);
    const miss = await data.queryCustomerOrders({ orderNo: 'FH1798529873275', phone: '13900000002' });
    assert.strictEqual(miss.orders.length, 0);
  } finally { restore(); }
});

test('系统生成的发货单号也能查到对应发样订单', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    const out = await data.queryCustomerOrders({ orderNo: 'SH001' });
    assert.strictEqual(out.orders.length, 1);
    assert.strictEqual(out.orders[0]['订单号'], 'FH1798529873275');
    assert.strictEqual(out.orders[0]['运单号'], 'SF123');
  } finally { restore(); }
});

test('后台发样历史里的申请单号（FH 编码）可直接查到该发样订单', async () => {
  // 手工发样申请只落在发货表，与客户订单表无关联，凭申请单号也必须能查
  const ships = [{
    fields: {
      申请单号: 'FH1798321093842', 申请类型: '发样', 状态: '已完成', 客户名称: '某品牌',
      产品名称: '巴西莓浆', 数量: 20, 单位: 'g', 备注: '样品测试', 申请时间: '2026-12-21T08:00:00Z',
      收货信息: '张三 13800000001 上海市某路 1 号', 承运公司: '顺丰', 运单号: 'SF888',
      发出地点: '上海仓', 完成时间: '2026-12-22T09:00:00Z',
    },
  }];
  const restore = withOrders([ORDER_A, ORDER_B], ships);
  try {
    const out = await data.queryCustomerOrders({ orderNo: 'FH1798321093842' });
    assert.strictEqual(out.orders.length, 1);
    assert.strictEqual(out.orders[0]['订单号'], 'FH1798321093842');
    assert.strictEqual(out.orders[0]['状态'], '已完成');
    assert.strictEqual(out.orders[0]['运单号'], 'SF888');
    assert.strictEqual(out.orders[0]['收货人'], '', '发货表不含独立收货人，不得回填收货信息');
    assert.ok(!('收货地址' in out.orders[0]), '不得返回收货地址');
    // 同时填手机号时按收货信息里的手机号取交集
    const hit = await data.queryCustomerOrders({ orderNo: 'FH1798321093842', phone: '13800000001' });
    assert.strictEqual(hit.orders.length, 1);
    const miss = await data.queryCustomerOrders({ orderNo: 'FH1798321093842', phone: '13900000002' });
    assert.strictEqual(miss.orders.length, 0);
  } finally { restore(); }
});

test('订单号与手机号都不填时报错', async () => {
  const restore = withOrders([ORDER_A]);
  try {
    await assert.rejects(() => data.queryCustomerOrders({}), /订单号或下单手机号/);
  } finally { restore(); }
});

test('手机号格式不对仍会拦截', async () => {
  const restore = withOrders([ORDER_A]);
  try {
    await assert.rejects(() => data.queryCustomerOrders({ phone: '12345' }), /11 位手机号/);
  } finally { restore(); }
});
