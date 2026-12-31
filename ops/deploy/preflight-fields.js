'use strict';
// 发布前字段预检（P0-3）：在发布窗口内把新增字段准备好，
// 避免上线后「首位客户下单」才触发飞书表结构变更。
// 用法（在发布目录内、带 api.env 环境变量）：node ops/deploy/preflight-fields.js
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const lark = require(path.join(ROOT, 'server', 'lark.js'));
const data = require(path.join(ROOT, 'server', 'data.js'));

const PLAN = [
  { table: 'orders', label: '客户订单', fields: ['服务销售经理', '请求ID', '通知状态'] },
  { table: 'shop_orders', label: '商城订单', fields: ['请求ID', '通知状态'] },
];

(async () => {
  if (lark.RUNTIME.readOnly) {
    console.log(JSON.stringify({ skipped: true, reason: `当前环境只读（${lark.RUNTIME.environment}）` }));
    return;
  }
  const out = [];
  let failed = 0;
  for (const item of PLAN) {
    const tableId = String(data.TABLES[item.table] || '');
    if (!tableId) {
      out.push({ table: item.table, label: item.label, skipped: '未配置表 ID' });
      continue;
    }
    try {
      const existing = new Set(await lark.listFields(tableId));
      const created = [];
      for (const name of item.fields) {
        if (existing.has(name)) continue;
        await lark.createField(tableId, name, 1);
        created.push(name);
      }
      out.push({ table: item.table, label: item.label, table_id: tableId, created });
    } catch (e) {
      failed += 1;
      out.push({ table: item.table, label: item.label, error: e.message });
    }
  }
  console.log(JSON.stringify({
    environment: lark.RUNTIME.environment, tables: out, failed,
  }, null, 2));
  if (failed) process.exitCode = 1;
})().catch((e) => {
  console.error('[preflight] 失败：', e.message);
  process.exitCode = 1;
});
