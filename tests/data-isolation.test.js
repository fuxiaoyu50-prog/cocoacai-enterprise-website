'use strict';
// 预览 / 生产数据隔离（T1-P1 P0-4）：环境标识与表 ID 只来自服务端进程环境变量
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SCRIPT = `
  const data = require('./server/data');
  const lark = require('./server/lark');
  console.log(JSON.stringify({
    environment: lark.RUNTIME.environment,
    readOnly: lark.RUNTIME.readOnly,
    orders: data.TABLES.orders,
    shop_orders: data.TABLES.shop_orders,
    shop_products: data.TABLES.shop_products,
  }));
`;

function probe(env) {
  const clean = { ...process.env };
  // 清掉外部可能带进来的表 ID 配置，保证探针结果只由本用例给定
  Object.keys(clean).filter((k) => k.startsWith('TABLE_')).forEach((k) => { delete clean[k]; });
  const result = spawnSync(process.execPath, ['-e', SCRIPT], {
    cwd: ROOT,
    env: { ...clean, ...env },
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

test('非生产环境不会回落到生产商城表 ID', () => {
  const staging = probe({ COCOACAI_ENV: 'staging', DATA_ACCESS_MODE: 'readwrite', NODE_ENV: 'production' });
  assert.equal(staging.environment, 'staging');
  assert.equal(staging.shop_orders, '', '预览环境未配置时必须为空，不能指向生产商城表');
  assert.equal(staging.shop_products, '', '预览环境未配置时必须为空，不能指向生产商城表');
});

test('生产环境未显式配置时沿用既有商城表 ID', () => {
  const prod = probe({ COCOACAI_ENV: 'production', DATA_ACCESS_MODE: 'readwrite', NODE_ENV: 'production' });
  assert.equal(prod.readOnly, false);
  assert.equal(prod.shop_orders, 'tblyK05FJ4tgrGII');
});

test('预览环境用独立测试表：显式配置后只读该表', () => {
  const staging = probe({
    COCOACAI_ENV: 'staging',
    DATA_ACCESS_MODE: 'readwrite',
    NODE_ENV: 'production',
    TABLE_ORDERS: 'tblStagingOrders',
    TABLE_SHOP_ORDERS: 'tblStagingShopOrders',
  });
  assert.equal(staging.orders, 'tblStagingOrders');
  assert.equal(staging.shop_orders, 'tblStagingShopOrders');
  assert.notEqual(staging.shop_orders, 'tblyK05FJ4tgrGII', '预览环境必须与生产表 ID 不同');
});

test('环境标识缺失或不明时默认只读（无法通过参数绕过）', () => {
  for (const env of [
    { COCOACAI_ENV: '', DATA_ACCESS_MODE: 'readwrite', NODE_ENV: 'production' },
    { COCOACAI_ENV: 'preview', DATA_ACCESS_MODE: 'readwrite', NODE_ENV: 'production' },
    { COCOACAI_ENV: 'staging', DATA_ACCESS_MODE: '', NODE_ENV: 'production' },
  ]) {
    assert.equal(probe(env).readOnly, true, `${JSON.stringify(env)} 必须只读`);
  }
});
