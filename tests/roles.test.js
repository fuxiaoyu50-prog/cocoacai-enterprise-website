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

test('客户归属：全量列表与汇总接口已导出', () => {
  ['listCrmCustomers', 'listCrmCustomersAll', 'crmOverview'].forEach((name) => {
    assert.strictEqual(typeof data[name], 'function', `${name} 未导出`);
  });
});
