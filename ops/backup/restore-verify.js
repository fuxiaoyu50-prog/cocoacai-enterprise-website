'use strict';
// 恢复演练：把某次备份快照导入「测试表」，并对账记录数与关键字段（P0-5）
// 安全边界：
//   1) 必须在 staging 环境执行（production 直接拒绝）
//   2) 必须显式 RESTORE_CONFIRM=1
//   3) 目标表 ID 必须通过 RESTORE_TABLE_<KEY> 指定，且不得与备份来源表相同
// 用法：COCOACAI_ENV=staging DATA_ACCESS_MODE=readwrite RESTORE_CONFIRM=1 \
//        RESTORE_TABLE_ORDERS=tblTestOrders ... node ops/backup/restore-verify.js --from <快照目录>
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const lark = require(path.join(ROOT, 'server/lark.js'));
const { sendAlert } = require('./alert');

const KEY_FIELD_CANDIDATES = ['订单号', '申请单号', '客户名称', '产品名称', '商品编号', '商品名称', '客户编号', '用户名', '记录ID'];

function argOf(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : '';
}
function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
function pickKeyField(rows) {
  for (const f of KEY_FIELD_CANDIDATES) {
    if (rows.every((r) => r.fields && r.fields[f] != null && r.fields[f] !== '')) return f;
  }
  return '';
}
function signature(rows, field) {
  if (!field) return new Set();
  return new Set(rows.map((r) => String((r.fields || {})[field] == null ? '' : (r.fields || {})[field])));
}
function stripBinaryFields(fields) {
  const kept = {};
  const stripped = [];
  for (const [k, v] of Object.entries(fields || {})) {
    if (Array.isArray(v) && v.some((x) => x && typeof x === 'object' && x.file_token)) {
      stripped.push(k);
      continue;
    }
    kept[k] = v;
  }
  return { kept, stripped };
}

async function main() {
  if (process.env.RESTORE_CONFIRM !== '1') throw new Error('缺少 RESTORE_CONFIRM=1，已拒绝执行');
  if (lark.RUNTIME.environment !== 'staging') {
    throw new Error(`恢复演练只能在 staging 执行（当前 ${lark.RUNTIME.environment}）`);
  }
  if (lark.RUNTIME.readOnly) throw new Error('当前环境为只读，无法执行恢复演练（需 DATA_ACCESS_MODE=readwrite）');
  const from = argOf('--from');
  if (!from || !fs.existsSync(from)) throw new Error('请用 --from 指定存在的备份快照目录');
  const manifest = JSON.parse(fs.readFileSync(path.join(from, 'manifest.json'), 'utf8'));

  const report = { snapshot: from, restored_at: new Date().toISOString(), tables: [], errors: [] };
  // 恢复会重建记录、record_id 必然变化：记录 old→new 映射，供关联字段重挂与后续核对
  const idMap = new Map();
  const restored = [];
  for (const t of manifest.tables || []) {
    const targetId = String(process.env[`RESTORE_TABLE_${t.key.toUpperCase()}`] || '').trim();
    if (!targetId) continue;
    if (targetId === t.table_id) {
      report.errors.push({ key: t.key, error: '目标表与备份来源表相同，拒绝覆盖生产表' });
      continue;
    }
    const rows = readJsonl(path.join(from, `${t.key}.jsonl`));
    const strippedFields = new Set();
    const payload = rows.map((r) => {
      const { kept, stripped } = stripBinaryFields(r.fields);
      stripped.forEach((f) => strippedFields.add(f));
      return kept;
    });
    const created = await lark.batchCreate(targetId, payload);
    const back = await lark.listRecordsRaw(targetId);
    // 新 record_id 直接取批量创建的返回（顺序与入参一致），避免目标表已有数据时对不上号
    const newIds = (created || []).map((r) => r && r.record_id);
    const map = rows.map((r, i) => ({ old: r.record_id, new: newIds[i] || '' }));
    map.forEach((m) => { if (m.new) idMap.set(m.old, m.new); });
    fs.writeFileSync(path.join(from, `id-map-${t.key}.json`), JSON.stringify(map, null, 2));
    restored.push({ key: t.key, targetId, rows });
    const field = pickKeyField(rows);
    const before = signature(rows, field);
    const after = signature(back, field);
    const lost = [...before].filter((v) => v && !after.has(v));
    report.tables.push({
      key: t.key, label: t.label, backup_rows: rows.length, restored_rows: back.length,
      match_rows: rows.length === back.length,
      key_field: field,
      key_values: before.size,
      missing_key_values: lost.slice(0, 10),
      match_key_values: lost.length === 0,
      skipped_attachment_fields: [...strippedFields],
    });
    if (rows.length !== back.length || lost.length) {
      report.errors.push({ key: t.key, error: `对账不一致：备份 ${rows.length} 行 / 恢复 ${back.length} 行，缺关键值 ${lost.length} 个` });
    }
  }

  // 第二轮：把 record_id 关联字段按 old→new 映射重挂，否则恢复出来的记录之间关联会断
  const RELATION_FIELDS = ['来源记录ID', '关联记录ID'];
  let relinked = 0;
  for (const t of restored) {
    for (const r of t.rows) {
      const newId = idMap.get(r.record_id);
      if (!newId) continue;
      const patch = {};
      for (const f of RELATION_FIELDS) {
        const v = String((r.fields || {})[f] || '');
        if (v && idMap.has(v)) patch[f] = idMap.get(v);
      }
      if (!Object.keys(patch).length) continue;
      // eslint-disable-next-line no-await-in-loop
      await lark.updateRecord(t.targetId, newId, patch);
      relinked += 1;
    }
  }
  report.relinked_records = relinked;
  report.id_maps = restored.map((t) => `id-map-${t.key}.json`);

  report.ok = report.errors.length === 0 && report.tables.length > 0;
  const out = path.join(from, 'restore-report.json');
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ report: out, ok: report.ok, relinked: relinked, tables: report.tables, errors: report.errors }, null, 2));
  if (!report.ok) {
    await sendAlert('飞书备份恢复演练未通过', JSON.stringify(report.errors).slice(0, 800));
    process.exitCode = 1;
  }
}

main().catch(async (e) => {
  console.error('[restore] 失败：', e.message);
  await sendAlert('飞书备份恢复演练异常中止', e.message).catch(() => {});
  process.exitCode = 1;
});
