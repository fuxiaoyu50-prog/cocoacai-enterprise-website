'use strict';
// 飞书多维表格每日备份（P0-5）
// 只读飞书、只写本地/对象存储，不改任何业务数据。
// 环境变量：
//   BACKUP_DIR            备份根目录（默认 /var/backups/cocoacai/feishu）
//   BACKUP_KEEP_DAYS      本地快照保留天数（默认 30）
//   OSS_URI               可选，形如 oss://bucket/prefix，设置后用 ossutil 同步冷备
//   OSSUTIL_BIN           ossutil 可执行文件（默认 ossutil）
//   FEISHU_ALERT_WEBHOOK  失败告警群机器人地址
//   LARK_BASE_TOKEN / LARK_APP_ID / LARK_APP_SECRET  飞书应用凭据（必须为只读权限）
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '../..');
process.env.COCOACAI_ENV = process.env.COCOACAI_ENV || 'production';
const lark = require(path.join(ROOT, 'server/lark.js'));
const data = require(path.join(ROOT, 'server/data.js'));
const { sendAlert } = require('./alert');

const BACKUP_DIR = process.env.BACKUP_DIR || '/var/backups/cocoacai/feishu';
const KEEP_DAYS = Number(process.env.BACKUP_KEEP_DAYS || 30);
const OSS_URI = String(process.env.OSS_URI || '').trim();
const OSSUTIL = process.env.OSSUTIL_BIN || 'ossutil';

const LABELS = {
  bonded: '保税仓入库', shanghai_in: '上海仓入库', shanghai_out: '上海仓出库', pickup: '保税仓出库/自提',
  supp_in: '补充仓入库', supp_out: '补充仓出库', dict: '字典', users: '用户与权限', audit: '操作日志',
  registrations: '注册申请', shipping: '发货与发样申请', notifications: '通知', reset_codes: '重置码',
  orders: '客户订单', sales: '销售明细', production: '生产', website_products: '官网产品',
  website_series: '官网系列', stock_status: '库存状态', crm_customers: '客户档案', crm_followups: '客户跟进',
  product_docs: '产品资料', shop_products: '商城商品', shop_prices: '商品价格', shop_customers: '商城客户',
  shop_orders: '商城订单', shop_items: '商城订单明细',
};
// 上线前置要求覆盖的业务域：缺一张就算备份不完整
const REQUIRED_KEYS = [
  'website_products', 'website_series', 'crm_customers', 'orders', 'shipping',
  'bonded', 'shanghai_in', 'shanghai_out', 'pickup', 'supp_in', 'supp_out',
  'users', 'dict',
];

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
function stamp() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().replace(/[-:T]/g, '').slice(0, 15).replace('.', '');
}
function collectAttachments(key, rows) {
  const out = [];
  for (const r of rows) {
    for (const [field, value] of Object.entries(r.fields || {})) {
      if (!Array.isArray(value)) continue;
      for (const item of value) {
        if (item && typeof item === 'object' && item.file_token) {
          out.push({
            table: key, record_id: r.record_id, field,
            file_token: item.file_token, name: item.name || '', size: item.size || 0,
            type: item.type || '',
          });
        }
      }
    }
  }
  return out;
}
function pruneOld(dir) {
  const keep = Math.max(1, KEEP_DAYS);
  const cutoff = Date.now() - keep * 24 * 3600 * 1000;
  let removed = 0;
  for (const name of fs.readdirSync(dir)) {
    if (!/^feishu-\d{8}-\d{6}$/.test(name)) continue;
    const full = path.join(dir, name);
    const st = fs.statSync(full);
    if (st.mtimeMs < cutoff) { fs.rmSync(full, { recursive: true, force: true }); removed += 1; }
  }
  return removed;
}

async function main() {
  const startedAt = new Date().toISOString();
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const lock = path.join(BACKUP_DIR, '.running');
  if (fs.existsSync(lock)) {
    const pid = Number(fs.readFileSync(lock, 'utf8').trim());
    if (pid && (() => { try { process.kill(pid, 0); return true; } catch (_) { return false; } })()) {
      throw new Error(`上一次备份仍在运行（pid=${pid}），本次跳过`);
    }
  }
  fs.writeFileSync(lock, String(process.pid));

  const snapDir = path.join(BACKUP_DIR, `feishu-${stamp()}`);
  fs.mkdirSync(snapDir, { recursive: true });
  const tables = [];
  const attachments = [];
  const missing = [];
  const errors = [];

  for (const key of Object.keys(data.TABLES)) {
    const tableId = String(data.TABLES[key] || '');
    if (!tableId) { missing.push(key); continue; }
    try {
      const rows = await lark.listRecordsRaw(tableId);
      const lines = rows.map((r) => JSON.stringify(r)).join('\n') + (rows.length ? '\n' : '');
      const buf = Buffer.from(lines, 'utf8');
      const file = `${key}.jsonl`;
      fs.writeFileSync(path.join(snapDir, file), buf);
      const ats = collectAttachments(key, rows);
      attachments.push(...ats);
      const fieldCount = (await lark.listFields(tableId)).length;
      tables.push({
        key, label: LABELS[key] || key, table_id: tableId,
        rows: rows.length, bytes: buf.length, sha256: sha256(buf),
        attachments: ats.length, field_count: fieldCount,
      });
    } catch (e) {
      errors.push({ key, table_id: tableId, error: e.message });
    }
  }

  if (attachments.length) {
    const buf = Buffer.from(attachments.map((a) => JSON.stringify(a)).join('\n') + '\n', 'utf8');
    fs.writeFileSync(path.join(snapDir, 'attachments.jsonl'), buf);
  }
  const requiredMissing = REQUIRED_KEYS.filter((k) => !tables.some((t) => t.key === k));
  const manifest = {
    version: 1,
    environment: lark.RUNTIME.environment,
    base_token_tail: String(process.env.LARK_BASE_TOKEN || '').slice(-6),
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    tables,
    totals: {
      tables: tables.length,
      rows: tables.reduce((s, t) => s + t.rows, 0),
      attachments: attachments.length,
    },
    missing_tables: missing,
    required_missing: requiredMissing,
    errors,
    oss_uri: OSS_URI || '',
  };
  fs.writeFileSync(path.join(snapDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  const removed = pruneOld(BACKUP_DIR);
  fs.rmSync(lock, { force: true });

  if (OSS_URI) {
    const r = spawnSync(OSSUTIL, ['cp', '-r', '-f', snapDir, OSS_URI], { encoding: 'utf8' });
    manifest.oss_upload = { ok: r.status === 0, status: r.status, stderr: String(r.stderr || '').slice(0, 300) };
    fs.writeFileSync(path.join(snapDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
    if (r.status !== 0) errors.push({ key: 'oss', error: manifest.oss_upload.stderr });
  }

  console.log(JSON.stringify({
    snapshot: snapDir, tables: tables.length, rows: manifest.totals.rows,
    attachments: attachments.length, required_missing: requiredMissing,
    errors: errors.length, pruned: removed, oss: manifest.oss_upload || null,
  }, null, 2));

  if (errors.length || requiredMissing.length) {
    await sendAlert('飞书备份失败', [
      `快照：${snapDir}`,
      `失败表：${errors.map((e) => `${e.key}(${e.error})`).join('；') || '无'}`,
      `必需表缺失：${requiredMissing.join('、') || '无'}`,
    ].join('\n'));
    process.exitCode = 1;
  }
}

main().catch(async (e) => {
  console.error('[backup] 失败：', e.message);
  try { fs.rmSync(path.join(BACKUP_DIR, '.running'), { force: true }); } catch (_) { /* ignore */ }
  await sendAlert('飞书备份异常中止', e.message).catch(() => {});
  process.exitCode = 1;
});
