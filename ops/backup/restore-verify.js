'use strict';
// 恢复演练（P0-5）：把某次备份快照导入测试表，对账记录数与关键字段，可自动建测试表并在演练后删除
// 安全边界：
//   1) 必须在 staging 环境执行（production 直接拒绝）
//   2) 必须显式 RESTORE_CONFIRM=1
//   3) 目标表必须与备份来源表不同：或用 --temp 新建「恢复演练_*」临时表，或用 RESTORE_TABLE_<KEY> 指定已有测试表
// 用法：
//   node ops/backup/restore-verify.js --from <快照目录> --temp [--keys orders,users]
//   RESTORE_TABLE_ORDERS=tblTestOrders node ops/backup/restore-verify.js --from <快照目录>
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const lark = require(path.join(ROOT, 'server', 'lark.js'));
const { sendAlert } = require('./alert');

const KEY_FIELD_CANDIDATES = ['订单号', '申请单号', '客户名称', '产品名称', '商品编号', '商品名称', '客户编号', '用户名', '记录ID'];
// 可原样建表的字段类型：文本/数字/单选/多选/日期/复选框/电话/超链接
// 公式、查找引用、双向关联、创建时间、修改时间、自动编号无法在新表里复制，建表时跳过
const COPYABLE_TYPES = new Set([1, 2, 3, 4, 5, 7, 13, 15]);
const RELATION_FIELDS = ['来源记录ID', '关联记录ID'];

function argOf(name) {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : '';
}
function hasFlag(name) { return process.argv.includes(name); }
function readJsonl(file) {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
function pickKeyField(rows, allowed) {
  for (const f of KEY_FIELD_CANDIDATES) {
    if (allowed && !allowed.has(f)) continue;
    if (rows.length && rows.every((r) => r.fields && r.fields[f] != null && r.fields[f] !== '')) return f;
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
function stamp() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().replace(/[-:T]/g, '').slice(0, 14);
}
// 按原表结构建临时测试表；无法复制的字段跳过，若一个都没剩下则退化为单文本字段
async function createTempTable(label, sourceTableId, ts) {
  const defs = await lark.listFieldDefs(sourceTableId);
  const copyable = defs
    .filter((d) => COPYABLE_TYPES.has(d.type))
    .map((d) => ({ field_name: d.field_name, type: d.type, ...(d.property ? { property: d.property } : {}) }));
  const skipped = defs.filter((d) => !COPYABLE_TYPES.has(d.type)).map((d) => d.field_name);
  const fields = copyable.length ? copyable : [{ field_name: '原文', type: 1 }];
  const name = `恢复演练_${label}_${ts}`;
  const res = await lark.createTable(name, fields);
  if (!res || !res.table_id) throw new Error(`建临时表失败：${name}`);
  return {
    tableId: res.table_id,
    name,
    fieldNames: new Set(fields.map((f) => f.field_name)),
    skipped,
  };
}
// 写入时只保留目标表存在的字段，避免因结构差异整批失败
function toWritable(rows, fieldNames) {
  const stripped = new Set();
  const payload = rows.map((r) => {
    const { kept, stripped: bin } = stripBinaryFields(r.fields);
    bin.forEach((f) => stripped.add(f));
    const out = {};
    for (const [k, v] of Object.entries(kept)) {
      if (fieldNames.has(k)) out[k] = v;
      else stripped.add(k);
    }
    return out;
  });
  return { payload, stripped: [...stripped] };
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
  const useTemp = hasFlag('--temp');
  const keysArg = argOf('--keys') || process.env.RESTORE_TEMP_KEYS || '';
  const onlyKeys = keysArg ? keysArg.split(',').map((s) => s.trim()).filter(Boolean) : [];

  const report = {
    snapshot: from, restored_at: new Date().toISOString(),
    mode: useTemp ? 'temp-tables' : 'existing-tables',
    tables: [], errors: [], id_maps: [], relinked_records: 0,
  };
  const idMap = new Map();
  const restored = [];
  const tempTables = [];
  const ts = stamp();

  for (const t of manifest.tables || []) {
    if (onlyKeys.length && !onlyKeys.includes(t.key)) continue;
    const snapshotFile = path.join(from, `${t.key}.jsonl`);
    const rows = readJsonl(snapshotFile);
    if (!rows.length) continue;

    let targetId = String(process.env[`RESTORE_TABLE_${t.key.toUpperCase()}`] || '').trim();
    let temp = null;
    if (!targetId && useTemp) {
      temp = await createTempTable(t.label || t.key, t.table_id, ts);
      targetId = temp.tableId;
      tempTables.push({ key: t.key, tableId: temp.tableId, name: temp.name });
    }
    if (!targetId) continue;
    if (targetId === t.table_id) {
      report.errors.push({ key: t.key, error: '目标表与备份来源表相同，拒绝覆盖生产表' });
      continue;
    }

    const fieldNames = temp ? temp.fieldNames : null;
    const { payload, stripped } = fieldNames
      ? toWritable(rows, fieldNames)
      : toWritable(rows, new Set(Object.keys(rows[0].fields || {})));

    const created = await lark.batchCreate(targetId, payload);
    const back = await lark.listRecordsRaw(targetId);
    const newIds = (created || []).map((r) => r && r.record_id);
    const map = rows.map((r, i) => ({ old: r.record_id, new: newIds[i] || '' }));
    map.forEach((m) => { if (m.new) idMap.set(m.old, m.new); });
    fs.writeFileSync(path.join(from, `id-map-${t.key}.json`), JSON.stringify(map, null, 2));
    report.id_maps.push(`id-map-${t.key}.json`);
    restored.push({ key: t.key, targetId, rows });

    const field = pickKeyField(rows, fieldNames || null);
    const before = signature(rows, field);
    const after = signature(back, field);
    const lost = [...before].filter((v) => v && !after.has(v));
    report.tables.push({
      key: t.key, label: t.label,
      target_table: temp ? temp.name : targetId,
      temp_table_id: temp ? temp.tableId : '',
      backup_rows: rows.length, restored_rows: back.length,
      match_rows: rows.length === back.length,
      key_field: field, key_values: before.size,
      missing_key_values: lost.slice(0, 10),
      match_key_values: lost.length === 0,
      skipped_fields: [...new Set([...stripped, ...((temp && temp.skipped) || [])])],
    });
    if (rows.length !== back.length || lost.length) {
      report.errors.push({ key: t.key, error: `对账不一致：备份 ${rows.length} 行 / 恢复 ${back.length} 行，缺关键值 ${lost.length} 个` });
    }
  }

  // 第二轮：关联字段按 old→new 重挂（只对已恢复的表有效，未恢复表的旧 id 保持原样）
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
      report.relinked_records += 1;
    }
  }

  // 演练完删除临时测试表；设置 RESTORE_KEEP_TEMP=1 可保留人工查看
  if (tempTables.length && process.env.RESTORE_KEEP_TEMP !== '1') {
    report.temp_tables_removed = [];
    for (const t of tempTables) {
      try {
        await lark.deleteTable(t.tableId);
        report.temp_tables_removed.push(t.name);
      } catch (e) {
        report.errors.push({ key: t.key, error: `临时表删除失败 ${t.name}：${e.message}` });
      }
    }
  }

  report.ok = report.errors.length === 0 && report.tables.length > 0;
  const out = path.join(from, 'restore-report.json');
  fs.writeFileSync(out, JSON.stringify(report, null, 2));
  console.log(JSON.stringify({
    report: out, ok: report.ok, mode: report.mode, relinked: report.relinked_records,
    tables: report.tables, temp_removed: report.temp_tables_removed || [], errors: report.errors,
  }, null, 2));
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
