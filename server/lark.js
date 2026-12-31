'use strict';
// 零依赖飞书多维表格客户端：tenant_access_token 缓存 + 记录 CRUD
const APP_TOKEN = process.env.LARK_BASE_TOKEN || '';
const APP_ID = process.env.LARK_APP_ID || '';
const APP_SECRET = process.env.LARK_APP_SECRET || '';
const API = 'https://open.feishu.cn/open-apis';
// 单次飞书请求超时（毫秒），避免慢响应把前端拖成“永久加载中”
const TIMEOUT_MS = Number(process.env.LARK_TIMEOUT_MS || 15000);
// 慢请求日志阈值：超过该耗时的飞书调用写入运行日志，便于定位性能瓶颈
const SLOW_MS = Number(process.env.LARK_SLOW_LOG_MS || 800);
const VALID_ENVIRONMENTS = new Set(['development', 'staging', 'production']);
const configuredEnvironment = String(process.env.COCOACAI_ENV || process.env.APP_ENV || '').trim().toLowerCase();
const runtimeEnvironment = configuredEnvironment || 'development';
const dataAccessMode = String(process.env.DATA_ACCESS_MODE || 'readonly').trim().toLowerCase();
const environmentMismatch = runtimeEnvironment === 'production' && process.env.NODE_ENV !== 'production';
const RUNTIME = Object.freeze({
  environment: VALID_ENVIRONMENTS.has(runtimeEnvironment) ? runtimeEnvironment : 'unknown',
  mode: dataAccessMode === 'readwrite' ? 'readwrite' : 'readonly',
  readOnly: !configuredEnvironment || !VALID_ENVIRONMENTS.has(runtimeEnvironment) || dataAccessMode !== 'readwrite' || environmentMismatch,
});

function assertWritable() {
  if (!RUNTIME.readOnly) return;
  const error = new Error(`当前环境为只读（${RUNTIME.environment}），禁止修改业务数据`);
  error.status = 403;
  error.code = 'READ_ONLY';
  throw error;
}

function shortPath(p) {
  const s = String(p).replace(/\/apps\/[^/]+\/tables\//, '/tables/');
  return s.length > 96 ? `${s.slice(0, 96)}…` : s;
}
function logSlow(method, path, ms, extra) {
  if (ms < SLOW_MS) return;
  console.log(`[lark] ${method} ${shortPath(path)} ${ms}ms${extra ? ` ${extra}` : ''}`);
}

function timeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  const ctrl = new AbortController();
  setTimeout(() => ctrl.abort(), ms);
  return ctrl.signal;
}
function isTimeout(e) {
  return e && (e.name === 'TimeoutError' || e.name === 'AbortError');
}

let tokenCache = { token: '', expiresAt: 0 };

async function getTenantToken(force = false) {
  const now = Date.now();
  if (!force && tokenCache.token && now < tokenCache.expiresAt - 60000) {
    return tokenCache.token;
  }
  let res;
  try {
    res = await fetch(`${API}/auth/v3/tenant_access_token/internal`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ app_id: APP_ID, app_secret: APP_SECRET }),
      signal: timeoutSignal(TIMEOUT_MS),
    });
  } catch (e) {
    throw new Error(isTimeout(e) ? '飞书鉴权超时，请稍后重试' : `飞书鉴权失败：${e.message}`);
  }
  const data = await res.json();
  if (!res.ok || data.code !== 0) {
    throw new Error(`获取 tenant_access_token 失败: ${JSON.stringify(data)}`);
  }
  tokenCache = {
    token: data.tenant_access_token,
    expiresAt: now + (data.expire || 7200) * 1000,
  };
  return tokenCache.token;
}

function normalizeCell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  if (typeof v === 'string') return v;
  if (Array.isArray(v)) {
    return v
      .map((seg) => {
        if (seg && typeof seg === 'object' && typeof seg.text === 'string') return seg.text;
        if (typeof seg === 'string') return seg;
        return '';
      })
      .join('');
  }
  if (typeof v === 'object') {
    if (typeof v.text === 'string') return v.text;
    try {
      return JSON.stringify(v);
    } catch (_) {
      return String(v);
    }
  }
  return String(v);
}

// 写入时：文本/数字直接透传；本项目所有业务字段都是 text 或 number
function toCell(v) {
  return v;
}

// 单次请求（不含重试），鉴权失效返回标记由外层统一处理
async function requestRaw(path, options = {}) {
  const token = await getTenantToken();
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
      signal: timeoutSignal(TIMEOUT_MS),
    });
  } catch (e) {
    throw new Error(isTimeout(e) ? '飞书接口响应超时，请稍后重试' : `飞书接口连接失败：${e.message}`);
  }
  const data = await res.json().catch(() => ({}));
  if (data.code === 99991663 || data.code === 99991664 || data.code === 99991668) {
    return { authExpired: true, data };
  }
  if (!res.ok || (data.code !== undefined && data.code !== 0)) {
    throw new Error(`飞书接口错误 ${path}: code=${data.code} msg=${data.msg || ''}`);
  }
  return { authExpired: false, data: data.data || {} };
}

async function request(path, options = {}, retried = false) {
  const t0 = Date.now();
  const r = await requestRaw(path, options);
  if (r.authExpired) {
    if (retried) throw new Error('飞书鉴权已失效，请稍后重试');
    await getTenantToken(true);
    return request(path, options, true);
  }
  logSlow(options.method || 'GET', path, Date.now() - t0);
  return r.data;
}

// 短期读缓存：连续浏览/切换菜单直接命中，避免每次操作都打飞书接口
const CACHE_TTL_MS = Number(process.env.LARK_CACHE_TTL_MS || 10000);
const listCache = new Map();
const inflight = new Map();

function clearCache(tableId) {
  // 传入表 ID 时只失效该表，避免任何一次写入把全部缓存清空
  if (!tableId) { listCache.clear(); inflight.clear(); return; }
  listCache.delete(tableId);
}

async function fetchAll(tableId) {
  const t0 = Date.now();
  const out = [];
  let pageToken = '';
  let pages = 0;
  for (;;) {
    const qs = new URLSearchParams({ page_size: '500' });
    if (pageToken) qs.set('page_token', pageToken);
    const data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/records?${qs.toString()}`);
    const items = data.items || [];
    pages += 1;
    for (const it of items) {
      const fields = {};
      for (const [k, v] of Object.entries(it.fields || {})) fields[k] = normalizeCell(v);
      out.push({ record_id: it.record_id, fields });
    }
    if (!data.has_more) break;
    pageToken = data.page_token;
  }
  logSlow('LIST', tableId, Date.now() - t0, `rows=${out.length} pages=${pages}`);
  return out;
}

async function listRecords(tableId, opts) {
  const useCache = !(opts && opts.noCache);
  if (!useCache) return fetchAll(tableId);
  const hit = listCache.get(tableId);
  // 直接复用已解析的行数组（不再每次 JSON.parse 大表），返回浅拷贝避免调用方排序污染缓存
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.rows.slice();
  // 并发去重：同一张表同时被多个接口请求时只发起一次飞书查询
  let running = inflight.get(tableId);
  if (!running) {
    running = fetchAll(tableId)
      .then((rows) => {
        listCache.set(tableId, { at: Date.now(), rows });
        return rows;
      })
      .finally(() => { inflight.delete(tableId); });
    inflight.set(tableId, running);
  }
  return (await running).slice();
}

// 原始记录（备份专用）：保留附件 file_token、多选原值、创建/更新时间，不做前端归一化
async function listRecordsRaw(tableId) {
  const out = [];
  let pageToken = '';
  for (;;) {
    const qs = new URLSearchParams({ page_size: '500' });
    if (pageToken) qs.set('page_token', pageToken);
    const data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/records?${qs.toString()}`);
    for (const it of data.items || []) {
      out.push({
        record_id: it.record_id,
        fields: it.fields || {},
        created_time: it.created_time || 0,
        last_modified_time: it.last_modified_time || 0,
      });
    }
    if (!data.has_more) break;
    pageToken = data.page_token;
  }
  return out;
}

// 字段定义（含类型），恢复演练按原表结构建测试表时使用
async function listFieldDefs(tableId) {
  const data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/fields?page_size=200`);
  return (data.items || []).map((f) => ({
    field_name: String(f.field_name || ''),
    type: Number(f.type) || 1,
    property: f.property || null,
  }));
}
// 删除数据表（恢复演练用的临时测试表演练完即删）
async function deleteTable(tableId) {
  assertWritable();
  const data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}`, { method: 'DELETE' });
  clearCache(tableId);
  return data;
}

// 列出数据表字段名（用于幂等新增字段）
async function listFields(tableId) {
  const data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/fields?page_size=200`);
  return (data.items || []).map((f) => String(f.field_name || ''));
}
// 新增字段（字段已存在时会返回错误，由调用方忽略）
async function createField(tableId, fieldName, type) {
  assertWritable();
  return request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/fields`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ field_name: fieldName, type }),
  });
}

// 新建数据表（仅用于首次初始化「生产记录」表，之后表 ID 会记入字典复用）
async function createTable(name, fields) {
  assertWritable();
  const data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ table: { name, default_view_name: '表格', fields } }),
  });
  return data;
}

// 按记录 ID 直接读取，不再为取一条记录而扫描整张表
async function getRecord(tableId, recordId) {
  const t0 = Date.now();
  let data;
  try {
    data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/records/${recordId}`);
  } catch (e) {
    // 记录不存在（含已被删除）时返回 null，由业务层给出友好提示
    if (/1254043|RecordIdNotFound|NOT_FOUND|404/.test(String(e.message))) return null;
    throw e;
  }
  logSlow('GET', `record ${recordId}`, Date.now() - t0);
  const rec = data.record || {};
  const fields = {};
  for (const [k, v] of Object.entries(rec.fields || {})) fields[k] = normalizeCell(v);
  return { record_id: rec.record_id || recordId, fields };
}

// 原始读取单条记录（附件字段专用）：附件值是对象数组，normalizeCell 会退化成空串，
// 需要 file_token 时走这里。返回的字段仅供服务端内部使用，禁止原样下发给前端。
async function getRawFields(tableId, recordId) {
  let data;
  try {
    data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/records/${recordId}`);
  } catch (e) {
    if (/1254043|RecordIdNotFound|NOT_FOUND|404/.test(String(e.message))) return null;
    throw e;
  }
  const rec = data.record || {};
  return { record_id: rec.record_id || recordId, fields: rec.fields || {} };
}

async function createRecord(tableId, fields) {
  assertWritable();
  const body = { fields };
  const data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/records`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  clearCache(tableId);
  const rec = data.record || {};
  const out = {};
  for (const [k, v] of Object.entries(rec.fields || {})) out[k] = normalizeCell(v);
  return { record_id: rec.record_id, fields: out };
}

async function updateRecord(tableId, recordId, fields) {
  assertWritable();
  const data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/records/${recordId}`, {
    method: 'PUT',
    body: JSON.stringify({ fields }),
  });
  clearCache(tableId);
  return data;
}

async function deleteRecord(tableId, recordId) {
  assertWritable();
  const data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/records/${recordId}`, {
    method: 'DELETE',
  });
  clearCache(tableId);
  return data;
}

// 批量创建：把 N 条串行写入合并为按 500 条分片的批量请求
async function batchCreate(tableId, fieldsList) {
  const list = fieldsList || [];
  if (!list.length) return [];
  assertWritable();
  const t0 = Date.now();
  const out = [];
  for (let i = 0; i < list.length; i += 500) {
    const chunk = list.slice(i, i + 500);
    // eslint-disable-next-line no-await-in-loop
    const data = await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/records/batch_create`, {
      method: 'POST',
      body: JSON.stringify({ records: chunk.map((fields) => ({ fields })) }),
    });
    for (const rec of data.records || []) {
      const fields = {};
      for (const [k, v] of Object.entries(rec.fields || {})) fields[k] = normalizeCell(v);
      out.push({ record_id: rec.record_id, fields });
    }
  }
  clearCache(tableId);
  logSlow('BATCH_CREATE', tableId, Date.now() - t0, `rows=${list.length}`);
  return out;
}

// 批量删除：按 500 条分片，避免逐条请求
async function batchDelete(tableId, recordIds) {
  const ids = recordIds || [];
  if (!ids.length) return { deleted: 0 };
  assertWritable();
  const t0 = Date.now();
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    // eslint-disable-next-line no-await-in-loop
    await request(`/bitable/v1/apps/${APP_TOKEN}/tables/${tableId}/records/batch_delete`, {
      method: 'POST',
      body: JSON.stringify({ records: chunk }),
    });
  }
  clearCache(tableId);
  logSlow('BATCH_DELETE', tableId, Date.now() - t0, `rows=${ids.length}`);
  return { deleted: ids.length };
}

// 上传附件到多维表格（销售协议等），返回 file_token
async function uploadMedia(fileName, buf, contentType) {
  assertWritable();
  const token = await getTenantToken();
  const form = new FormData();
  form.append('file_name', fileName);
  form.append('parent_type', 'bitable_file');
  form.append('parent_node', APP_TOKEN);
  form.append('size', String(buf.length));
  form.append('file', new Blob([buf], { type: contentType || 'application/octet-stream' }), fileName);
  const res = await fetch(`${API}/drive/v1/medias/upload_all`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
    signal: timeoutSignal(TIMEOUT_MS * 4),
  });
  const data = await res.json();
  if (!data || data.code !== 0) throw new Error(`附件上传失败：${(data && data.msg) || res.status}`);
  return data.data.file_token;
}

// 下载多维表格附件（付款水单等），返回原始字节
async function downloadMedia(fileToken) {
  const token = await getTenantToken();
  let res;
  try {
    res = await fetch(`${API}/drive/v1/medias/${encodeURIComponent(fileToken)}/download`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: timeoutSignal(TIMEOUT_MS * 4),
    });
  } catch (e) {
    throw new Error(isTimeout(e) ? '附件下载超时，请稍后重试' : `附件下载失败：${e.message}`);
  }
  if (!res.ok) throw new Error(`附件下载失败：${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

module.exports = {
  listRecords, listRecordsRaw, getRecord, getRawFields, createRecord, updateRecord, deleteRecord, createTable, listFields, listFieldDefs, deleteTable, createField,
  batchCreate, batchDelete, toCell, clearCache, uploadMedia, downloadMedia,
  RUNTIME, assertWritable,
};
