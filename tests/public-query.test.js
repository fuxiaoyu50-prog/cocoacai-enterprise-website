'use strict';
// 客户自助查询（T1-P1 P0-1）：完整编码精确匹配 / 尾号必须配手机号 / FH 需身份校验
process.env.TABLE_ORDERS = 'tblTestOrders';
process.env.TABLE_SHIPPING = 'tblTestShipping';
process.env.TABLE_AUDIT = 'tblTestAudit';

const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');
const lark = require('../server/lark');

function withOrders(orders, ships) {
  const origin = { listRecords: lark.listRecords, createRecord: lark.createRecord };
  const shipRows = ships || [{ fields: { 申请单号: 'FH1798529873275', 承运公司: '顺丰', 运单号: 'SF123', 发出地点: '上海仓' } }];
  lark.listRecords = async (tableId) => {
    if (tableId === data.TABLES.orders) return orders;
    if (tableId === data.TABLES.shipping) return shipRows;
    return [];
  };
  lark.createRecord = async () => ({ record_id: 'audit1' });
  return () => { lark.listRecords = origin.listRecords; lark.createRecord = origin.createRecord; };
}

const ORDER_A = {
  record_id: 'o1',
  fields: {
    订单号: 'KH20261220100000123', 联系电话: '13800000001', 订单类型: '样品', 状态: '已发货',
    收货人: '张三丰', 收货地址: '上海市某路 1 号', 产品名称: '巴西莓浆', 数量: 2, 单位: '袋',
    提交时间: '2026-12-20T10:00:00Z', 发货单号: 'FH1798529873275', openid: 'oid-a',
  },
};
const ORDER_B = {
  record_id: 'o2',
  fields: {
    订单号: 'KH20261219100000456', 联系电话: '13900000002', 订单类型: '样品', 状态: '待处理',
    收货人: '李四', 收货地址: '杭州市某路 2 号', 产品名称: '冻干粉', 数量: 1, 单位: 'kg',
    提交时间: '2026-12-19T09:00:00Z', openid: 'oid-b',
  },
};
const SAMPLE_SHIP = {
  fields: {
    申请单号: 'FH1798321093842', 申请类型: '发样', 状态: '已完成', 客户名称: '某品牌',
    产品名称: '巴西莓浆', 数量: 20, 单位: 'g', 备注: '样品测试', 申请时间: '2026-12-21T08:00:00Z',
    收货信息: '张三 13800000001 上海市某路 1 号', 承运公司: '顺丰', 运单号: 'SF888',
    发出地点: '上海仓', 完成时间: '2026-12-22T09:00:00Z',
  },
};

test('输入公共前缀 KH / FH 不得返回任何订单', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    for (const prefix of ['KH', 'FH', 'kh', 'fh']) {
      await assert.rejects(() => data.queryCustomerOrders({ orderNo: prefix }), /完整订单编码/, `${prefix} 应被拒绝`);
    }
  } finally { restore(); }
});

test('输入短时间戳片段不得返回订单', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    for (const frag of ['1798529873', '20261220100000', '00000123', '2026-12-20']) {
      const out = await data.queryCustomerOrders({ orderNo: frag });
      assert.strictEqual(out.orders.length, 0, `${frag} 不得命中任何订单`);
    }
  } finally { restore(); }
});

test('输入完整订单编码可以查询，且不返回收货地址、收货人脱敏', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    const out = await data.queryCustomerOrders({ orderNo: 'KH20261220100000123' });
    assert.strictEqual(out.orders.length, 1);
    assert.strictEqual(out.orders[0]['订单号'], 'KH20261220100000123');
    assert.strictEqual(out.orders[0]['运单号'], 'SF123', '应带出物流信息');
    assert.ok(!('收货地址' in out.orders[0]), '不得返回收货地址');
    assert.strictEqual(out.orders[0]['收货人'], '张**', '收货人需脱敏');
    assert.ok(!('联系电话' in out.orders[0]), '不得返回完整联系电话');
  } finally { restore(); }
});

test('完整编码 + 错误手机号不得查询', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    const out = await data.queryCustomerOrders({ orderNo: 'KH20261220100000123', phone: '13900000002' });
    assert.strictEqual(out.orders.length, 0);
  } finally { restore(); }
});

test('尾号没有正确手机号不得查询，尾号 + 正确手机号才返回本人订单', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    const noPhone = await data.queryCustomerOrders({ orderNo: '000123' });
    assert.strictEqual(noPhone.orders.length, 0, '只给尾号不得返回订单');
    const wrongPhone = await data.queryCustomerOrders({ orderNo: '000123', phone: '13900000002' });
    assert.strictEqual(wrongPhone.orders.length, 0, '尾号 + 他人手机号不得返回');
    const hit = await data.queryCustomerOrders({ orderNo: '000123', phone: '13800000001' });
    assert.strictEqual(hit.orders.length, 1);
    assert.strictEqual(hit.orders[0]['订单号'], 'KH20261220100000123');
  } finally { restore(); }
});

test('不得通过部分匹配拿到其他客户的记录', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    // B 的单号尾号 0456，用 A 的手机号拼进来也不能拿到 B
    const out = await data.queryCustomerOrders({ orderNo: '0456', phone: '13800000001' });
    assert.strictEqual(out.orders.length, 0);
  } finally { restore(); }
});

test('FH 发样单号必须带身份校验（手机号），完整编码单独查不到', async () => {
  const restore = withOrders([ORDER_A, ORDER_B], [SAMPLE_SHIP]);
  try {
    await assert.rejects(() => data.queryCustomerOrders({ orderNo: 'FH1798321093842' }), /下单手机号/);
    const wrong = await data.queryCustomerOrders({ orderNo: 'FH1798321093842', phone: '13900000002' });
    assert.strictEqual(wrong.orders.length, 0, '手机号不符不得返回发样单');
    const hit = await data.queryCustomerOrders({ orderNo: 'FH1798321093842', phone: '13800000001' });
    assert.strictEqual(hit.orders.length, 1);
    assert.strictEqual(hit.orders[0]['订单号'], 'FH1798321093842');
    assert.strictEqual(hit.orders[0]['运单号'], 'SF888');
    assert.strictEqual(hit.orders[0]['收货人'], '', '发货表不含独立收货人，不得回填收货信息');
    assert.ok(!('收货地址' in hit.orders[0]), '不得返回收货地址');
  } finally { restore(); }
});

test('已验证的小程序身份（openid 来自后端 Token）只能看到自己的订单', async () => {
  const restore = withOrders([ORDER_A, ORDER_B], []);
  try {
    const out = await data.queryCustomerOrders({ openid: 'oid-a' });
    assert.strictEqual(out.orders.length, 1);
    assert.strictEqual(out.orders[0]['订单号'], 'KH20261220100000123');
    const empty = await data.queryCustomerOrders({ openid: 'oid-unknown' });
    assert.strictEqual(empty.orders.length, 0);
    // 用别人的 openid 也拿不到别人的记录
    const other = await data.queryCustomerOrders({ openid: 'oid-b' });
    assert.strictEqual(other.orders.length, 1);
    assert.strictEqual(other.orders[0]['订单号'], 'KH20261219100000456');
  } finally { restore(); }
});

test('查询失败统一返回空结果；输入异常与未命中都记入异常查询（已脱敏）', async () => {
  const restore = withOrders([ORDER_A, ORDER_B]);
  try {
    const before = data.listAbnormalQueries().length;
    const out = await data.queryCustomerOrders({ orderNo: 'KH20261230000000000', ip: '1.2.3.4', source: 'test' });
    assert.deepStrictEqual(out, { orders: [], count: 0 });
    await assert.rejects(() => data.queryCustomerOrders({ orderNo: 'KH' }), /完整订单编码/);
    const list = data.listAbnormalQueries();
    assert.ok(list.length >= before + 2, '未命中与短编码都要记录');
    const notFound = list[list.length - 2];
    assert.strictEqual(notFound.类型, 'not_found');
    assert.strictEqual(notFound.IP, '1.2.3.4');
    assert.strictEqual(notFound.来源, 'test');
    assert.ok(!/KH2026/.test(notFound.输入), '记录里的编码需脱敏');
    assert.strictEqual(list[list.length - 1].类型, 'short_code');
  } finally { restore(); }
});

test('订单号与手机号都不填时报错；手机号格式不对仍会拦截', async () => {
  const restore = withOrders([ORDER_A]);
  try {
    await assert.rejects(() => data.queryCustomerOrders({}), /订单号或下单手机号/);
    await assert.rejects(() => data.queryCustomerOrders({ phone: '12345' }), /11 位手机号/);
  } finally { restore(); }
});
