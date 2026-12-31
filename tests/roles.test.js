'use strict';
const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');

test('岗位：五个新岗位与超级管理员均已登记', () => {
  ['client_manager', 'designer', 'warehouse', 'production_manager', 'super']
    .forEach((k) => assert.ok(data.ROLE_KEYS.includes(k), `${k} 未登记`));
  assert.strictEqual(data.ROLE_LABELS.client_manager, '客户经理');
  assert.strictEqual(data.ROLE_LABELS.designer, '设计师');
  assert.strictEqual(data.ROLE_LABELS.warehouse, '库存管理');
  assert.strictEqual(data.ROLE_LABELS.production_manager, '生产管理');
  assert.strictEqual(data.ROLE_LABELS.super, '超级管理员');
});

test('岗位：默认权限覆盖各自业务且全部是合法权限点', () => {
  const has = (role, key) => data.DEFAULT_PERMS_BY_ROLE[role].includes(key);
  assert.ok(has('client_manager', 'crm_view') && has('client_manager', 'crm_edit'));
  assert.ok(has('warehouse', 'bonded_edit') && has('warehouse', 'shanghai_edit') && has('warehouse', 'pickup'));
  assert.ok(has('production_manager', 'production'));
  assert.ok(has('designer', 'product_edit') && has('designer', 'shop'));
  Object.keys(data.DEFAULT_PERMS_BY_ROLE).forEach((role) => {
    data.DEFAULT_PERMS_BY_ROLE[role].forEach((k) => assert.ok(data.ALL_PERM_KEYS.includes(k), `${role} 含非法权限 ${k}`));
  });
  assert.deepStrictEqual(data.DEFAULT_PERMS_BY_ROLE.super.slice().sort(), data.ALL_PERM_KEYS.slice().sort());
});

test('岗位：注册「归属」映射到角色，超级管理员不开放自助注册', () => {
  assert.strictEqual(data.AFFILIATION_ROLE['客户经理'], 'client_manager');
  assert.strictEqual(data.AFFILIATION_ROLE['设计师'], 'designer');
  assert.strictEqual(data.AFFILIATION_ROLE['库存管理'], 'warehouse');
  assert.strictEqual(data.AFFILIATION_ROLE['生产管理'], 'production_manager');
  assert.strictEqual(data.AFFILIATION_ROLE['氧芙森林内部管理员'], 'admin');
  assert.strictEqual(data.AFFILIATION_ROLE['超级管理员'], undefined);
});

test('岗位：销售岗位默认只给能干活的最小集合，不含改总账与看全公司', () => {
  const has = (key) => data.DEFAULT_PERMS_BY_ROLE.sales.includes(key);
  ['sales', 'ship_apply', 'ship_handle', 'crm_view', 'crm_edit', 'doc_view', 'stock_view'].forEach((k) => assert.ok(has(k), `销售缺少 ${k}`));
  ['bonded_edit', 'shanghai_edit', 'pickup', 'stats', 'audit', 'perm_admin', 'user_admin', 'register', 'approve'].forEach((k) => assert.ok(!has(k), `销售不应拥有 ${k}`));
  assert.strictEqual(data.AFFILIATION_ROLE['销售'], 'sales');
});

test('样品权限：独立于发货权限，库存管理岗默认含样品管理', () => {
  assert.ok(data.ALL_PERM_KEYS.includes('sample'));
  assert.ok(data.DEFAULT_PERMS_BY_ROLE.warehouse.includes('sample'));
  assert.ok(!data.DEFAULT_PERMS_BY_ROLE.sales.includes('sample'), '销售岗默认不含发样处理');
  const keys = data.PERMISSIONS.filter((p) => p.group === '样品明细').map((p) => p.key);
  assert.deepStrictEqual(keys, ['sample'], '「样品明细」分组应只含样品管理权限');
});

test('权限点：每个权限都有分组、说明与风险级别，分组覆盖完整', () => {
  data.PERMISSIONS.forEach((p) => {
    assert.ok(p.group && data.PERM_GROUPS.includes(p.group), `${p.key} 分组非法`);
    assert.ok(String(p.desc || '').length > 5, `${p.key} 缺少说明`);
    assert.ok(['normal', 'mid', 'high'].includes(p.risk), `${p.key} 风险级别非法`);
  });
  data.PERM_GROUPS.forEach((g) => assert.ok(data.PERMISSIONS.some((p) => p.group === g), `分组 ${g} 无权限点`));
  assert.ok(data.ALL_PERM_KEYS.includes('stock_view'), '库存只读权限未注册');
});

test('客户归属：全量列表与汇总接口已导出', () => {
  ['listCrmCustomers', 'listCrmCustomersAll', 'crmOverview'].forEach((name) => {
    assert.strictEqual(typeof data[name], 'function', `${name} 未导出`);
  });
});
