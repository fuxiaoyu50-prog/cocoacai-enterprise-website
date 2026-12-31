'use strict';
// 测试环境没有飞书表配置：这里给定占位表 ID，便于用 mock 校验取数逻辑
process.env.TABLE_BONDED = 'tblTestBonded';
process.env.TABLE_SHANGHAI_IN = 'tblTestShanghaiIn';
process.env.TABLE_SUPP_IN = 'tblTestSuppIn';
process.env.TABLE_PICKUP = 'tblTestPickup';
process.env.TABLE_SHANGHAI_OUT = 'tblTestShanghaiOut';
process.env.TABLE_SUPP_OUT = 'tblTestSuppOut';
process.env.TABLE_SALES = 'tblTestSales';

const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');
const lark = require('../server/lark');

const row = (fields) => ({ record_id: `r${Math.random().toString(36).slice(2)}`, fields });

test('销售金额口径：合同金额优先，未填时按销售单价×折合kg估算', () => {
  assert.strictEqual(data.salesAmountOf({ 合同金额: 186500, 销售单价: 400 }, 500), 186500);
  assert.strictEqual(data.salesAmountOf({ 合同金额: 0, 销售单价: 40 }, 816), 32640);
  assert.strictEqual(data.salesAmountOf({ 合同金额: 0, 销售单价: 0 }, 816), 0);
  assert.strictEqual(data.salesAmountOf({}, 816), 0);
  assert.strictEqual(data.salesAmountOf({ 销售单价: 40 }, 0), 0, '没有折合重量时不能凭空产生金额');
});

test('订单数口径：同客户同日多条产品行算一单，单均销售额不被拆行摊薄', async () => {
  const originList = lark.listRecords;
  const originFields = lark.listFields;
  const originCreate = lark.createField;
  lark.listFields = async () => ['销售单价'];
  lark.createField = async () => ({});
  lark.listRecords = async (tableId) => {
    if (tableId === data.TABLES.sales) {
      return [
        { record_id: 's1', fields: { 客户名称: '甲公司', 采购产品名称: '浆', 供应商: 'X', 采购数量: 10, 数量单位: '袋', 合同金额: 1000, 出库日期: '2026-08-05', 来源记录ID: 'o1' } },
        { record_id: 's2', fields: { 客户名称: '甲公司', 采购产品名称: '粉', 供应商: 'Y', 采购数量: 2, 数量单位: 'kg', 合同金额: 500, 出库日期: '2026-08-05', 来源记录ID: 'o2' } },
        { record_id: 's3', fields: { 客户名称: '甲公司', 采购产品名称: '浆', 供应商: 'X', 采购数量: 5, 数量单位: '袋', 合同金额: 800, 出库日期: '2026-08-20', 来源记录ID: 'o3' } },
      ];
    }
    if (tableId === data.TABLES.shanghai_out) {
      return [
        { record_id: 'o1', fields: { 产品名称: '浆', 供应商: 'X', 产品规格: '40.8kg/袋', 规格单位: '袋', 发货数量: 10 } },
        { record_id: 'o2', fields: { 产品名称: '粉', 供应商: 'Y', 产品规格: '1kg/包', 规格单位: '包', 发货数量: 2 } },
        { record_id: 'o3', fields: { 产品名称: '浆', 供应商: 'X', 产品规格: '40.8kg/袋', 规格单位: '袋', 发货数量: 5 } },
      ];
    }
    return [];
  };
  try {
    const out = await data.getSalesSummary('2026-08');
    assert.strictEqual(out.总单数, 3, '产品行数仍为 3 行');
    assert.strictEqual(out.订单数, 2, '同客户同日出货的多产品行应合并为 1 单');
    const amount = out.客户.reduce((n, c) => n + c.金额, 0);
    assert.strictEqual(amount, 2300);
    // 单均销售额 = 收入 ÷ 订单数 = 1150；若按行算只有 766.67，会把单笔规模低估三分之一
    assert.strictEqual(Math.round(amount / out.订单数), 1150);
  } finally {
    lark.listRecords = originList;
    lark.listFields = originFields;
    lark.createField = originCreate;
  }
});

test('运输费计入产品毛利成本：按来源出库行的运费归到对应产品', async () => {
  const originList = lark.listRecords;
  const originFields = lark.listFields;
  const originCreate = lark.createField;
  lark.listFields = async () => ['销售单价'];
  lark.createField = async () => ({});
  lark.listRecords = async (tableId) => {
    if (tableId === data.TABLES.sales) {
      return [
        { record_id: 's1', fields: { 客户名称: '甲公司', 采购产品名称: 'HPP冷冻巴西莓浆', 供应商: 'ECOFOODS', 采购数量: 10, 数量单位: '袋', 合同金额: 20000, 出库日期: '2026-07-10', 来源记录ID: 'o1' } },
        { record_id: 's2', fields: { 客户名称: '乙公司', 采购产品名称: '巴西莓冻干粉', 供应商: '果香园', 采购数量: 5, 数量单位: 'kg', 合同金额: 1900, 出库日期: '2026-07-11', 来源记录ID: 'o2' } },
      ];
    }
    if (tableId === data.TABLES.shanghai_out) {
      return [
        { record_id: 'o1', fields: { 产品名称: 'HPP冷冻巴西莓浆', 供应商: 'ECOFOODS', 产品规格: '40.8kg/袋', 规格单位: '袋', 发货数量: 10, 运输费: 800 } },
        { record_id: 'o2', fields: { 产品名称: '巴西莓冻干粉', 供应商: '果香园', 产品规格: '1kg/包', 规格单位: '包', 发货数量: 5 } },
      ];
    }
    return [];
  };
  try {
    const out = await data.getSalesSummary('2026-07');
    const pulp = out.产品占比.find((p) => p.产品名称 === 'HPP冷冻巴西莓浆');
    const powder = out.产品占比.find((p) => p.产品名称 === '巴西莓冻干粉');
    assert.ok(pulp && powder);
    assert.strictEqual(pulp.运费, 800, '运费应按来源出库行归到对应产品');
    assert.strictEqual(powder.运费, 0, '未填运输费的产品运费为 0');
    assert.strictEqual(pulp.kg, 408, '运费不影响销量口径');
    assert.strictEqual(pulp.金额, 20000);
  } finally {
    lark.listRecords = originList;
    lark.listFields = originFields;
    lark.createField = originCreate;
  }
});

test('入库成本单价：按「产品+供应商」取最近一次入库录入值', async () => {
  const originList = lark.listRecords;
  const originFields = lark.listFields;
  const originCreate = lark.createField;
  lark.listFields = async () => ['成本单价'];
  lark.createField = async () => ({});
  lark.listRecords = async (tableId) => {
    if (tableId === data.TABLES.bonded) {
      return [
        row({ 产品名称: '巴西莓浆', 供应商: 'ECOFOODS', 成本单价: 38, 入库日期: '2026-11-01', 入库时间: '2026-11-01T02:00:00.000Z' }),
        row({ 产品名称: '巴西莓浆', 供应商: 'ECOFOODS', 成本单价: 40, 入库日期: '2026-12-05', 入库时间: '2026-12-05T02:00:00.000Z' }),
        // 同产品不同供应商：分别独立，不能互相覆盖
        row({ 产品名称: '巴西莓浆', 供应商: '果香园', 成本单价: 45, 入库日期: '2026-12-06', 入库时间: '2026-12-06T02:00:00.000Z' }),
        // 未填成本的行不参与
        row({ 产品名称: '巴西莓浆', 供应商: 'ECOFOODS', 成本单价: 0, 入库日期: '2026-12-20', 入库时间: '2026-12-20T02:00:00.000Z' }),
      ];
    }
    if (tableId === data.TABLES.shanghai_in) {
      return [row({ 产品名称: '巴西莓冻干粉', 供应商: '果香园', 成本单价: 210, 入库日期: '2026-12-01' })];
    }
    return [];
  };
  try {
    const out = await data.getProductCosts();
    const eco = out.find((x) => x.产品名称 === '巴西莓浆' && x.供应商 === 'ECOFOODS');
    const gxy = out.find((x) => x.产品名称 === '巴西莓浆' && x.供应商 === '果香园');
    const powder = out.find((x) => x.产品名称 === '巴西莓冻干粉');
    assert.ok(eco && gxy && powder, '同产品不同供应商应分别返回');
    assert.strictEqual(eco.成本单价, 40, '应取最近一次入库录入的成本');
    assert.strictEqual(gxy.成本单价, 45);
    assert.strictEqual(powder.成本单价, 210);
    assert.strictEqual(powder.仓库, '上海仓');
  } finally {
    lark.listRecords = originList;
    lark.listFields = originFields;
    lark.createField = originCreate;
  }
});
