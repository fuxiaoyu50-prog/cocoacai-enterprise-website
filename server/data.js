'use strict';
const lark = require('./lark');
const security = require('./security');
const { hashPassword, verifyPassword } = require('./auth');
const smtp = require('./smtp');
const wx = require('./wx');
const catalogSeed = require('./catalog-seed');

// 数据环境标识（只来自服务端进程环境变量，客户端无法改写）
const IS_PROD_DATA = lark.RUNTIME.environment === 'production';

const TABLES = {
  bonded: process.env.TABLE_BONDED || '',
  shanghai_in: process.env.TABLE_SHANGHAI_IN || '',
  shanghai_out: process.env.TABLE_SHANGHAI_OUT || '',
  pickup: process.env.TABLE_PICKUP || '',
  supp_in: process.env.TABLE_SUPP_IN || '',
  supp_out: process.env.TABLE_SUPP_OUT || '',
  dict: process.env.TABLE_DICT || '',
  users: process.env.TABLE_USERS || '',
  audit: process.env.TABLE_AUDIT || '',
  registrations: process.env.TABLE_REGISTRATIONS || '',
  shipping: process.env.TABLE_SHIPPING || '',
  notifications: process.env.TABLE_NOTIFICATIONS || '',
  reset_codes: process.env.TABLE_RESET_CODES || '',
  orders: process.env.TABLE_ORDERS || '',
  sales: process.env.TABLE_SALES || '',
  production: process.env.TABLE_PRODUCTION || '',
  website_products: process.env.TABLE_WEBSITE_PRODUCTS || '',
  website_series: process.env.TABLE_WEBSITE_SERIES || '',
  stock_status: process.env.TABLE_STOCK_STATUS || '',
  // 客户档案与跟进记录（表 ID 首次使用时自动创建并记入字典「系统表ID」）
  crm_customers: process.env.TABLE_CRM_CUSTOMERS || '',
  crm_followups: process.env.TABLE_CRM_FOLLOWUPS || '',
  // 产品资料库（COA / 检测报告 / 报关单等，内部使用；表 ID 首次使用时自动创建并记入字典「系统表ID」）
  product_docs: process.env.TABLE_PRODUCT_DOCS || '',
  // 氧芙商城（表 ID 已在飞书创建；环境变量优先，便于换库）
  // 预置表 ID 只在 production 环境生效：非生产环境未显式配置时留空，
  // 由 ensureShopTable 走「字典找表 → 自动建表」，避免预览/测试环境误写生产商城表
  shop_products: process.env.TABLE_SHOP_PRODUCTS || (IS_PROD_DATA ? 'tblkgEfi6iDxsFFv' : ''),
  shop_prices: process.env.TABLE_SHOP_PRICES || (IS_PROD_DATA ? 'tbl86GGfs2KFEDWe' : ''),
  shop_customers: process.env.TABLE_SHOP_CUSTOMERS || (IS_PROD_DATA ? 'tblqTWhwh3qfKodW' : ''),
  shop_orders: process.env.TABLE_SHOP_ORDERS || (IS_PROD_DATA ? 'tblyK05FJ4tgrGII' : ''),
  shop_items: process.env.TABLE_SHOP_ITEMS || (IS_PROD_DATA ? 'tbl0mVDMSBm3x7Ak' : ''),
};

// ---------- 权限模型 ----------
// 权限点：group 用于「权限管理」按业务分组展示，desc 说明「勾上之后能做什么」，risk 标注越权风险
// 顺序即页面展示顺序；key 是唯一口径，前后端与用户表里存的都是 key
const PERM_GROUPS = ['销售明细', '样品明细', '客户与项目', '仓储与库存', '生产', '资料与内容', '数据与审计', '系统管理'];
const PERMISSIONS = [
  { key: 'sales', group: '销售明细', label: '销售明细记录与销售数据（查看/补填）', desc: '查看销售明细记录与销售数据，补填客户、合同金额、销售单价、付款方式；不会改动库存账。', risk: 'mid' },
  { key: 'ship_apply', group: '销售明细', label: '待处理发货需求（处理订单）', desc: '处理客户采购订单：登记销售信息、生成发货申请；新采购订单会通知到你。', risk: 'normal' },
  { key: 'ship_handle', group: '销售明细', label: '发货历史记录（处理发货）', desc: '处理销售发货、填写物流信息；新发货申请会通知到你。', risk: 'mid' },
  { key: 'sample', group: '样品明细', label: '样品管理（发样申请 / 发样历史 / 已发样品统计）', desc: '查看并处理索样申请、发样历史与已发样品统计；发样会按克重扣减库存，新索样会通知到你。', risk: 'mid' },
  { key: 'crm_view', group: '客户与项目', label: '客户与跟进（查看）', desc: '查看客户档案、跟进记录、项目详情与客户情况汇总。', risk: 'normal' },
  { key: 'crm_edit', group: '客户与项目', label: '客户与跟进（编辑）', desc: '新增或修改客户、跟进记录与项目。', risk: 'mid' },
  { key: 'stock_view', group: '仓储与库存', label: '库存与出入库（只读）', desc: '查看各仓现有库存与出入库记录，不能新增、修改、删除，也不会改动库存账。', risk: 'normal' },
  { key: 'bonded_edit', group: '仓储与库存', label: '保税仓数据（可增删改）', desc: '新增、修改、删除保税仓入库与出库记录，会直接改变库存账。', risk: 'high' },
  { key: 'shanghai_edit', group: '仓储与库存', label: '上海仓与其他仓数据（可增删改）', desc: '新增、修改、删除上海仓与补充仓的出入库记录，会直接改变库存账。', risk: 'high' },
  { key: 'pickup', group: '仓储与库存', label: '保税仓出库（自提/原提货）', desc: '保税仓出库与自提申请及记录，出库会扣减库存。', risk: 'high' },
  { key: 'stock_status', group: '仓储与库存', label: '库存状态标记（在售/下架/封存）', desc: '标记产品对外销售状态，不影响数量。', risk: 'normal' },
  { key: 'production', group: '生产', label: '生产使用明细', desc: '登记投料、合并生产单、记录产出与完成。', risk: 'mid' },
  { key: 'doc_view', group: '资料与内容', label: '产品资料（查看/下载）', desc: '查看并下载 COA、检测报告、报关单等资料。', risk: 'normal' },
  { key: 'doc_edit', group: '资料与内容', label: '产品资料（上传/作废）', desc: '上传与作废产品资料。', risk: 'mid' },
  { key: 'product_edit', group: '资料与内容', label: '官网产品中心（系列/产品）', desc: '维护官网展示的产品与系列内容。', risk: 'mid' },
  { key: 'shop', group: '资料与内容', label: '氧芙商城（商品/订单/客户）', desc: '维护商城商品、价格、订单与商城客户。', risk: 'mid' },
  { key: 'stats', group: '数据与审计', label: '汇总统计与流转核查（全公司）', desc: '查看全公司销售、库存、毛利与客户汇总，以及流转核查。', risk: 'high' },
  { key: 'audit', group: '数据与审计', label: '操作日志与系统维护', desc: '查看全系统操作日志，进入系统维护页。', risk: 'high' },
  { key: 'perm_admin', group: '系统管理', label: '权限管理', desc: '修改所有操作员的权限（超管除外）。', risk: 'high' },
  { key: 'user_admin', group: '系统管理', label: '用户管理', desc: '新增、编辑、删除账号，重置密码。', risk: 'high' },
  { key: 'approve', group: '系统管理', label: '注册审批', desc: '审批自助注册申请。', risk: 'mid' },
  { key: 'register', group: '系统管理', label: '代注册新操作员', desc: '替他人创建账号。', risk: 'high' },
];
const ALL_PERM_KEYS = PERMISSIONS.map((p) => p.key);
// 岗位标签（角色 key → 中文名），前端展示与下拉均以此为唯一口径
const ROLE_LABELS = {
  super: '超级管理员',
  admin: '内部管理员',
  sales: '销售',
  client_manager: '客户经理',
  designer: '设计师',
  warehouse: '库存管理',
  production_manager: '生产管理',
  bonded: '合作商操作员',
};
const ROLE_KEYS = Object.keys(ROLE_LABELS);
// 各岗位的默认权限（可在「权限管理」随时改；super 由「是否超管」标记，永远全权限）
// 原则：销售岗位默认只给「能干活的最小集合」——销售与发货、客户、资料、库存只读，
// 不给仓储增删改、不给全公司汇总、不给账号与权限管理，避免误改总账或他人数据
const DEFAULT_PERMS_BY_ROLE = {
  admin: ['bonded_edit', 'shanghai_edit', 'pickup', 'ship_apply', 'ship_handle', 'sample', 'audit', 'stats', 'register', 'sales', 'production', 'product_edit', 'stock_status', 'shop', 'crm_view', 'crm_edit', 'doc_view', 'doc_edit', 'stock_view'],
  sales: ['sales', 'ship_apply', 'ship_handle', 'crm_view', 'crm_edit', 'doc_view', 'stock_view'],
  client_manager: ['crm_view', 'crm_edit', 'sales', 'ship_apply', 'stats', 'doc_view', 'doc_edit', 'stock_view'],
  designer: ['product_edit', 'shop', 'stats', 'doc_view'],
  warehouse: ['bonded_edit', 'shanghai_edit', 'pickup', 'ship_apply', 'ship_handle', 'sample', 'stock_status', 'stats', 'doc_view', 'doc_edit'],
  production_manager: ['production', 'ship_apply', 'stats', 'doc_view', 'stock_view'],
  bonded: ['bonded_edit', 'ship_apply', 'stats', 'doc_view'],
  super: ALL_PERM_KEYS.slice(),
};
const SUPER_USERNAME = '傅小渝';

// 归属（注册表单显示名）→ 角色 key；超级管理员不开放自助注册，只能由用户管理指定
const AFFILIATION_ROLE = {
  销售: 'sales',
  客户经理: 'client_manager',
  设计师: 'designer',
  库存管理: 'warehouse',
  生产管理: 'production_manager',
  氧芙森林内部管理员: 'admin',
  合作商操作员: 'bonded',
};
function mapRole(affiliation) {
  return AFFILIATION_ROLE[String(affiliation || '').trim()] || '';
}

function isSuperUser(user) {
  // 超管只能由用户表中的明确标记或「超级管理员」岗位决定，禁止按用户名硬编码判断
  return !!user && (user.fields['是否超管'] === '是' || user.fields['角色'] === 'super');
}
function getPerms(user) {
  if (!user) return [];
  if (isSuperUser(user)) return ALL_PERM_KEYS.slice();
  const raw = user.fields['权限'];
  if (raw) {
    try {
      const a = JSON.parse(raw);
      if (Array.isArray(a)) return a.filter((k) => ALL_PERM_KEYS.includes(k));
    } catch (_) { /* fallthrough to role default */ }
  }
  return (DEFAULT_PERMS_BY_ROLE[user.fields['角色']] || DEFAULT_PERMS_BY_ROLE.bonded).slice();
}

// 审计详情脱敏：审计表是长期留存的数据，不能变成第二份客户 PII 副本
// 手机号 / 地址 / 收货信息 / 证件类字段只留头尾，其余字段原样保留便于追查
const AUDIT_SENSITIVE_FIELDS = ['联系电话', '手机号', '收货地址', '地址', '收货信息', '身份证', '密码哈希', '营业执照'];
function maskAuditValue(v) {
  const s = String(v == null ? '' : v);
  if (!s) return '';
  if (s.length <= 4) return '***';
  return `${s.slice(0, 2)}***${s.slice(-2)}`;
}
function auditDetail(fields) {
  if (!fields || typeof fields !== 'object') return String(fields == null ? '' : fields);
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = AUDIT_SENSITIVE_FIELDS.includes(k) ? maskAuditValue(v) : v;
  }
  return JSON.stringify(out);
}

// 表结构字段裁剪：飞书对「写入不存在的字段」会整批拒绝（1254005 Failed to parse the request），
// 一个被删掉/改名的列就能让整张出库表提交不了，因此写入前按真实表结构裁剪并记录跳过的字段。
const fieldSetCache = new Map();
const FIELD_SET_TTL = 60 * 1000;
async function existingFields(key) {
  const tableId = TABLES[key];
  if (!tableId) return null;
  // 未配置飞书应用凭据（本地/单测）时不做裁剪，也不去请求接口
  if (!process.env.LARK_APP_ID || !process.env.LARK_APP_SECRET) return null;
  const hit = fieldSetCache.get(key);
  if (hit && Date.now() - hit.at < FIELD_SET_TTL) return hit.set;
  const set = new Set(await lark.listFields(tableId));
  fieldSetCache.set(key, { at: Date.now(), set });
  return set;
}
function invalidateFieldSet(key) { fieldSetCache.delete(key); }
async function writableRows(key, rows) {
  let names = null;
  try {
    names = await existingFields(key);
  } catch (e) {
    fieldSetCache.set(key, { at: Date.now(), set: null });
    console.error(`[write] 读取 ${key} 字段失败，跳过裁剪：`, e.message);
    return rows;
  }
  if (!names || !names.size) return rows;
  const dropped = new Set();
  const out = rows.map((f) => {
    const o = {};
    for (const [k, v] of Object.entries(f || {})) {
      if (names.has(k)) o[k] = v;
      else dropped.add(k);
    }
    return o;
  });
  if (dropped.size) console.warn(`[write] ${key} 跳过表中不存在的字段：${Array.from(dropped).join('、')}`);
  return out;
}

// 所有写单条记录统一走这里：表里没有的字段先裁掉，避免联动写入（如出库自动生成提货记录）因缺列整条失败
async function createRecordSafe(tableId, fields) {
  const key = Object.keys(TABLES).find((k) => TABLES[k] && TABLES[k] === tableId);
  if (!key) return lark.createRecord(tableId, fields);
  const rows = await writableRows(key, [fields]);
  return lark.createRecord(tableId, rows[0]);
}
async function updateRecordSafe(tableId, recordId, fields) {
  const key = Object.keys(TABLES).find((k) => TABLES[k] && TABLES[k] === tableId);
  if (!key) return lark.updateRecord(tableId, recordId, fields);
  const rows = await writableRows(key, [fields]);
  return lark.updateRecord(tableId, recordId, rows[0]);
}

function stripHash(rows, key) {
  return rows.map((r) => {
    const fields = { ...r.fields };
    delete fields[key];
    return { record_id: r.record_id, fields };
  });
}
function nowISO() { return new Date().toISOString(); }
function todayStr() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}
// 聚合结果短缓存：同一瞬间的重复统计请求不再重复计算（写入时由 audit 统一清空）
const aggCache = new Map();
async function aggCached(key, ttl, fn) {
  const hit = aggCache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.val;
  const val = await fn();
  aggCache.set(key, { at: Date.now(), val });
  return val;
}
async function audit(actor, action, target, detail) {
  aggCache.clear();
  try {
    await createRecordSafe(TABLES.audit, {
      日志: `${action} @ ${target}`,
      操作人: actor || 'system',
      动作: action,
      对象: target,
      详情: detail || '',
      时间: nowISO(),
    });
  } catch (e) {
    console.error('audit write failed:', e.message);
  }
}

// ---------- 通用 CRUD ----------
async function listTable(key) { return lark.listRecords(TABLES[key]); }
async function createRow(key, fields, actor) {
  if (OUTBOUND_KEYS.includes(key) && fields && fields['生产单号']) await ensureOutboundOrderField(key);
  await ensureStorageExtraFields(key);
  if (OUTBOUND_KEYS.includes(key)) await assertOutboundStock(key, [fields]);
  const res = await lark.createRecord(TABLES[key], (await writableRows(key, [fields]))[0]);
  await autoAddSourceDict(fields, actor);
  await audit(actor, 'create', key, auditDetail(fields));
  await autoLinkInbound(key, fields, res.record_id);
  await autoLinkUpstream(key, fields);
  await createSalesFromOutbound(key, fields, res.record_id);
  await createProductionFromOutbound(key, fields, res.record_id);
  return res;
}
// ---------- 销售管理 ----------
// 规则：用途为「销售」的出库，出库即扣减库存（出库表本来就减库存），同时生成一条待处理销售事项
const OUTBOUND_KEYS = ['pickup', 'shanghai_out', 'supp_out'];
// 出库表「生产单号」字段：首次用到时自动补进表结构（幂等，进程内只尝试一次）
const outOrderFieldPromises = {};
function ensureOutboundOrderField(key) {
  const tableId = TABLES[key];
  if (!tableId) return Promise.resolve();
  if (!outOrderFieldPromises[key]) {
    outOrderFieldPromises[key] = (async () => {
      const existing = new Set(await lark.listFields(tableId));
      if (!existing.has('生产单号')) await lark.createField(tableId, '生产单号', 1);
    })().catch((e) => {
      delete outOrderFieldPromises[key];
      console.error(`ensure 生产单号 field failed (${key}):`, e.message);
    });
  }
  return outOrderFieldPromises[key];
}
// 仓储/销售扩展字段（均为选填，可后续补填）：入库成本单价、出库运输费、销售单价
// 首次读写时自动补进飞书表结构（幂等，进程内每张表只尝试一次）
const STORAGE_EXTRA_FIELDS = {
  bonded: ['成本单价'],
  shanghai_in: ['成本单价'],
  supp_in: ['成本单价'],
  pickup: ['运输费'],
  shanghai_out: ['运输费'],
  supp_out: ['运输费'],
  sales: ['销售单价'],
};
const storageExtraPromises = {};
const storageExtraAt = {};
const STORAGE_EXTRA_TTL = 10 * 60 * 1000;
function ensureStorageExtraFields(key) {
  const names = STORAGE_EXTRA_FIELDS[key] || [];
  const tableId = TABLES[key];
  if (!names.length || !tableId) return Promise.resolve();
  // 每次写入都会调用：缓存 10 分钟后重新核对一次，避免列被人删掉后进程内一直以为「已确保」
  if (storageExtraPromises[key] && Date.now() - (storageExtraAt[key] || 0) < STORAGE_EXTRA_TTL) {
    return storageExtraPromises[key];
  }
  storageExtraAt[key] = Date.now();
  storageExtraPromises[key] = (async () => {
    const existing = new Set(await lark.listFields(tableId));
    for (const name of names) {
      if (existing.has(name)) continue;
      try {
        await lark.createField(tableId, name, 2);
        invalidateFieldSet(key);
      } catch (e) { console.error(`ensure ${name} field failed (${key}):`, e.message); }
    }
  })().catch((e) => {
    delete storageExtraPromises[key];
    console.error(`ensure storage extra fields failed (${key}):`, e.message);
  });
  return storageExtraPromises[key];
}
// 入库成本单价（元/kg）：按「产品 + 供应商」取最近一次入库录入的成本
// 汇总统计核算毛利时优先用此实际成本，没有再回退到字典「产品成本」里的标准成本
async function getProductCosts() {
  const tables = [['bonded', '保税仓'], ['shanghai_in', '上海仓'], ['supp_in', '补充仓']];
  const best = new Map();
  for (const [key, label] of tables) {
    if (!TABLES[key]) continue;
    await ensureStorageExtraFields(key);
    let rows = [];
    try { rows = await lark.listRecords(TABLES[key]); } catch (e) { continue; }
    for (const r of rows) {
      const f = r.fields || {};
      const cost = Number(f['成本单价']) || 0;
      const name = String(f['产品名称'] || '').trim();
      if (!(cost > 0) || !name) continue;
      const ts = Date.parse(f['入库时间'] || '') || Date.parse(f['入库日期'] || '') || 0;
      const k = `${name}||${String(f['供应商'] || '').trim()}`;
      const prev = best.get(k);
      if (prev && prev.ts > ts) continue;
      best.set(k, {
        ts,
        产品名称: name,
        供应商: String(f['供应商'] || '').trim(),
        成本单价: Math.round(cost * 100) / 100,
        仓库: label,
        入库日期: String(f['入库日期'] || ''),
      });
    }
  }
  return Array.from(best.values())
    .map((x) => ({ 产品名称: x.产品名称, 供应商: x.供应商, 成本单价: x.成本单价, 仓库: x.仓库, 入库日期: x.入库日期 }))
    .sort((a, b) => a.产品名称.localeCompare(b.产品名称, 'zh') || a.供应商.localeCompare(b.供应商, 'zh'));
}
// 订单表「来源记录ID」字段：记录由哪条出库申请自动生成，便于出库取消时联动取消待处理发货需求
let orderSourceFieldPromise = null;
function ensureOrderSourceField() {
  const tableId = TABLES.orders;
  if (!tableId) return Promise.resolve(false);
  if (!orderSourceFieldPromise) {
    orderSourceFieldPromise = (async () => {
      const existing = new Set(await lark.listFields(tableId));
      if (!existing.has('来源记录ID')) await lark.createField(tableId, '来源记录ID', 1);
      return true;
    })().catch((e) => {
      orderSourceFieldPromise = null;
      console.error('ensure orders 来源记录ID field failed:', e.message);
      return false;
    });
  }
  return orderSourceFieldPromise;
}
async function createSalesFromOutbound(key, f, sourceId) {
  if (!TABLES.sales || !OUTBOUND_KEYS.includes(key)) return null;
  if (String(f['用途'] || '').trim() !== '销售') return null;
  const qty = Number(f['发货数量']) || 0;
  if (!qty) return null;
  const srcId = String(sourceId || '');
  if (srcId) {
    const exist = await lark.listRecords(TABLES.sales);
    if (exist.some((r) => String(r.fields['来源记录ID'] || '') === srcId)) return null;
  }
  const warehouse = key === 'pickup' ? '保税仓' : key === 'shanghai_out' ? '上海仓' : String(f['仓库'] || '');
  // 同步在「待处理发货需求」生成待处理订单，点「处理订单」即可进入发货申请
  const orderNo = genCustomerOrderNo();
  if (TABLES.orders) {
    const hasSrc = await ensureOrderSourceField();
    const orderFields = {
      订单号: orderNo,
      订单类型: '采购',
      品牌公司: String(f['收货方'] || f['收货人'] || '').trim(),
      收货人: '',
      联系电话: '',
      收货地址: String(f['收货信息'] || '').trim(),
      用途: '销售',
      产品名称: String(f['产品名称'] || ''),
      数量: qty,
      单位: String(f['数量单位'] || ''),
      样品说明: '',
      状态: ORDER_PENDING,
      提交时间: nowISO(),
      openid: '',
    };
    if (hasSrc && srcId) orderFields['来源记录ID'] = srcId;
    try {
      await createRecordSafe(TABLES.orders, orderFields);
    } catch (e) {
      if (orderFields['来源记录ID'] === undefined) throw e;
      // 新字段写入失败时退回不带来源ID创建，避免出库已写入却整体报错（取消时仍有字段兜底匹配）
      console.error('create order with 来源记录ID failed, retry without:', e.message);
      delete orderFields['来源记录ID'];
      await createRecordSafe(TABLES.orders, orderFields);
    }
  }
  return createRecordSafe(TABLES.sales, {
    客户名称: '',
    采购产品名称: String(f['产品名称'] || ''),
    采购数量: qty,
    数量单位: String(f['数量单位'] || ''),
    收货信息: String(f['收货信息'] || ''),
    合同金额: 0,
    付款方式: '',
    付款日期: '',
    协议文件名: '',
    状态: '待处理',
    仓库: warehouse,
    出库日期: String(f['出库日期'] || todayStr()),
    来源记录ID: srcId,
    创建时间: nowISO(),
    备注: String(f['备注'] || ''),
  });
}
async function listSales() {
  if (!TABLES.sales) return [];
  await ensureStorageExtraFields('sales');
  return lark.listRecords(TABLES.sales);
}
async function updateSales(recordId, body, actor) {
  if (!TABLES.sales) throw new Error('销售表未配置');
  await ensureStorageExtraFields('sales');
  const fields = {};
  for (const k of ['客户名称', '收货信息', '付款方式', '付款日期', '备注', '状态']) {
    if (body[k] !== undefined) fields[k] = String(body[k] || '').trim();
  }
  if (body['合同金额'] !== undefined) fields['合同金额'] = Number(body['合同金额']) || 0;
  if (body['销售单价'] !== undefined) {
    const price = Number(body['销售单价']);
    if (String(body['销售单价']).trim() === '' || !(price > 0)) fields['销售单价'] = 0;
    else fields['销售单价'] = Math.round(price * 100) / 100;
  }
  if (fields['付款方式'] && !['付款发货', '周期结算'].includes(fields['付款方式'])) throw new Error('付款方式只能选择 付款发货 或 周期结算');
  // 付款发货无需付款日期；周期结算允许暂不填付款日期（客户加急需先发货），后续补齐
  if (fields['付款方式'] === '付款发货') fields['付款日期'] = '';
  if (fields['客户名称'] && fields['付款方式']) fields['状态'] = '已登记';
  await updateRecordSafe(TABLES.sales, recordId, fields);
  await audit(actor, 'update', `sales:${recordId}`, auditDetail(fields));
  return { ok: true, fields };
}
// 上传采购销售协议（附件字段 + 文件名冗余存储便于列表展示）
async function uploadSalesAgreement(recordId, fileName, buf, contentType) {
  if (!TABLES.sales) throw new Error('销售表未配置');
  const fileToken = await lark.uploadMedia(fileName, buf, contentType);
  await updateRecordSafe(TABLES.sales, recordId, { 采购协议: [{ file_token: fileToken }], 协议文件名: fileName });
  return { fileName };
}

// ---------- 生产使用明细（用途=生产） ----------
const PROD_FIELDS = [
  ['代工厂名称', 1], ['加工工艺', 1], ['投料数量', 2], ['投料单位', 1],
  ['生产产品', 1], ['包装规格', 1], ['产出数量', 2], ['产出单位', 1],
  ['状态', 1], ['来源出库记录ID', 1], ['来源仓库', 1], ['仓库', 1],
  ['来源产品名称', 1], ['批次号', 1], ['出库日期', 1], ['完成时间', 1],
  ['产出入库记录ID', 1], ['操作人', 1], ['创建时间', 1], ['备注', 1],
];
let prodTablePromise = null;
// 生产记录表：优先用环境变量 TABLE_PRODUCTION；否则首次访问自动建表，表 ID 记入字典避免重复建表
function ensureProductionTable() {
  if (TABLES.production) return Promise.resolve(TABLES.production);
  if (!prodTablePromise) {
    prodTablePromise = (async () => {
      const saved = await listDict('系统表ID');
      const hit = (saved || []).find((v) => String(v).startsWith('production:'));
      if (hit) return String(hit).slice('production:'.length);
      const res = await lark.createTable('生产记录', PROD_FIELDS.map(([field_name, type]) => ({ field_name, type })));
      const id = res.table_id;
      if (!id) throw new Error('未返回 table_id');
      await addDict('系统表ID', `production:${id}`, 'system');
      return id;
    })().catch((e) => { prodTablePromise = null; throw new Error(`生产记录表初始化失败：${e.message}`); });
  }
  return prodTablePromise;
}
// 生产单扩展字段（多批次合并用）：首次访问自动补进生产记录表
const PROD_EXTRA_FIELDS = [['生产单号', 1], ['投料规格', 1], ['投料明细', 1], ['关联出库记录ID', 1], ['投料明细数', 2], ['生产完成日期', 1]];
let prodFieldsPromise = null;
function ensureProductionFields(tableId) {
  if (!prodFieldsPromise) {
    prodFieldsPromise = (async () => {
      const existing = new Set(await lark.listFields(tableId));
      for (const [name, type] of PROD_EXTRA_FIELDS) {
        if (existing.has(name)) continue;
        try { await lark.createField(tableId, name, type); } catch (e) { /* 字段已存在或无权限时忽略 */ }
      }
    })().catch(() => { prodFieldsPromise = null; });
  }
  return prodFieldsPromise;
}
function parseProdDetail(txt) {
  try { const a = JSON.parse(String(txt || '[]')); return Array.isArray(a) ? a : []; } catch (_) { return []; }
}
function formatProdDetail(list) {
  return JSON.stringify((list || []).map((d) => ({
    产品: d['产品'] || '', 批次号: d['批次号'] || '', 规格: d['规格'] || '', 数量: d['数量'] || 0, 单位: d['单位'] || '', kg: d['kg'] || 0,
  })));
}
function prodDetailText(list) {
  return (list || []).map((d) => `${d['产品'] || ''} 批次${d['批次号'] || '—'} ${d['规格'] || ''} ${d['数量']}${d['单位'] || ''}=${d['kg']}kg`).join('；');
}
function genProductionOrderNo(rows) {
  const d = new Date();
  const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const prefix = `PB-${day}-`;
  const used = rows.map((r) => String(r.fields['生产单号'] || '')).filter((v) => v.startsWith(prefix));
  return `${prefix}${String(used.length + 1).padStart(2, '0')}`;
}
// 多批次合并为一张生产单：一次投料数个批次，投料数量按 kg 合计
async function mergeProductionItems(recordIds, orderNo, actor) {
  const tableId = await ensureProductionTable();
  await ensureProductionFields(tableId);
  const ids = Array.from(new Set((recordIds || []).map((x) => String(x || '')).filter(Boolean)));
  if (!ids.length) throw new Error('请先勾选要合并的投料事项');
  const rows = await lark.listRecords(tableId);
  const items = rows.filter((r) => ids.includes(r.record_id) && !['已完成', '已归并', '已取消'].includes(String(r.fields['状态'] || '')));
  if (items.length !== ids.length) throw new Error('部分投料事项不存在、已合并或已完成，请刷新后重试');
  const detail = items.map((r) => {
    const f = r.fields || {};
    const qty = Number(f['投料数量']) || 0;
    const spec = String(f['投料规格'] || '');
    const kg = spec ? calcSubtotal(spec, qty) : (String(f['投料单位'] || '').toLowerCase().includes('kg') ? qty : 0);
    return { 产品: String(f['来源产品名称'] || ''), 批次号: String(f['批次号'] || ''), 规格: spec, 数量: qty, 单位: String(f['投料单位'] || ''), kg: round3(kg) };
  });
  const srcIds = items.map((r) => String(r.fields['来源出库记录ID'] || '')).filter(Boolean);
  let no = String(orderNo || '');
  const target = no ? rows.find((r) => String(r.fields['生产单号'] || '') === no && String(r.fields['状态'] || '') !== '已完成') : null;
  if (no && !target) throw new Error('指定的生产单不存在或已完成');
  let totalCount = detail.length;
  if (target) {
    const merged = parseProdDetail(target.fields['投料明细']).concat(detail);
    totalCount = merged.length;
    await updateRecordSafe(tableId, target.record_id, {
      投料数量: round3(merged.reduce((s, d) => s + (Number(d.kg) || 0), 0)),
      投料单位: 'kg',
      投料明细: formatProdDetail(merged),
      投料明细数: merged.length,
      关联出库记录ID: Array.from(new Set([...String(target.fields['关联出库记录ID'] || '').split(',').filter(Boolean), ...srcIds])).join(','),
      备注: prodDetailText(merged),
    });
  } else {
    no = genProductionOrderNo(rows);
    const first = items[0].fields || {};
    await createRecordSafe(tableId, {
      生产单号: no,
      状态: '待处理',
      投料数量: round3(detail.reduce((s, d) => s + (Number(d.kg) || 0), 0)),
      投料单位: 'kg',
      投料规格: '',
      投料明细: formatProdDetail(detail),
      投料明细数: detail.length,
      关联出库记录ID: srcIds.join(','),
      来源仓库: String(first['来源仓库'] || ''),
      仓库: String(first['仓库'] || first['来源仓库'] || ''),
      出库日期: String(first['出库日期'] || todayStr()),
      代工厂名称: '',
      加工工艺: '',
      生产产品: '',
      包装规格: '',
      产出数量: 0,
      产出单位: '',
      完成时间: '',
      产出入库记录ID: '',
      操作人: String(actor || ''),
      创建时间: nowISO(),
      备注: prodDetailText(detail),
    });
  }
  for (const r of items) {
    await updateRecordSafe(tableId, r.record_id, { 状态: '已归并', 备注: `已归并到生产单 ${no}` });
  }
  await audit(actor, 'production_merge', `production:${no}`, `${items.length} 个批次`);
  return { ok: true, 生产单号: no, 批次数: totalCount };
}
// 拆回：把合并进生产单的批次恢复为待处理
async function splitProductionOrder(recordId, actor) {
  const tableId = await ensureProductionTable();
  await ensureProductionFields(tableId);
  const rows = await lark.listRecords(tableId);
  const order = rows.find((r) => r.record_id === recordId);
  if (!order) throw new Error('生产单不存在');
  const no = String(order.fields['生产单号'] || '');
  if (!no) throw new Error('该记录不是合并后的生产单');
  if (String(order.fields['状态'] || '') === '已完成') throw new Error('已完成的生产单不能拆回');
  const children = rows.filter((r) => String(r.fields['备注'] || '').includes(`已归并到生产单 ${no}`));
  for (const c of children) {
    await updateRecordSafe(tableId, c.record_id, { 状态: '待处理', 备注: '' });
  }
  await updateRecordSafe(tableId, recordId, { 状态: '已取消', 备注: `已拆回（原生产单 ${no}）` });
  await audit(actor, 'production_split', `production:${no}`, `${children.length} 个批次`);
  return { ok: true, 批次数: children.length };
}
// 用途=生产 的出库 → 生成待处理生产事项（与待处理发货需求同思路：可先提交，缺项红字提醒，可反复补填）
async function createProductionFromOutbound(key, f, sourceId) {
  if (!OUTBOUND_KEYS.includes(key)) return null;
  if (String(f['用途'] || '').trim() !== '生产') return null;
  const qty = Number(f['发货数量']) || 0;
  if (!qty) return null;
  const tableId = await ensureProductionTable();
  await ensureProductionFields(tableId);
  const srcId = String(sourceId || '');
  if (srcId) {
    const rows = await lark.listRecords(tableId);
    if (rows.some((r) => String(r.fields['来源出库记录ID'] || '') === srcId)) return null;
  }
  const source = key === 'pickup' ? '保税仓' : key === 'shanghai_out' ? '上海仓' : String(f['仓库'] || '');
  const dest = String(f['收货方'] || f['收货人'] || '').trim();
  const whs = await warehouseNames();
  const warehouse = dest && whs.has(dest) ? dest : source;
  const created = await createRecordSafe(tableId, {
    代工厂名称: '',
    加工工艺: '',
    投料数量: qty,
    投料单位: String(f['数量单位'] || ''),
    投料规格: String(f['产品规格'] || ''),
    生产产品: '',
    包装规格: '',
    产出数量: 0,
    产出单位: '',
    状态: '待处理',
    来源出库记录ID: srcId,
    关联出库记录ID: srcId,
    投料明细数: 1,
    来源仓库: source,
    仓库: warehouse,
    来源产品名称: String(f['产品名称'] || ''),
    批次号: String(f['批次号'] || ''),
    出库日期: String(f['出库日期'] || todayStr()),
    完成时间: '',
    产出入库记录ID: '',
    操作人: '',
    创建时间: nowISO(),
    备注: String(f['备注'] || ''),
  });
  // 出库时已选生产单：直接把这条投料事项并入该生产单（并入失败不阻断出库本身）
  const orderNo = String(f['生产单号'] || '').trim();
  if (orderNo && created && created.record_id) {
    try {
      await mergeProductionItems([created.record_id], orderNo, '');
    } catch (e) {
      console.error('attach to production order failed:', e.message);
    }
  }
  return created;
}
async function listProduction() {
  const tableId = await ensureProductionTable();
  return lark.listRecords(tableId);
}
// 暂时保存：只落库已填内容，不改变「已完成」状态
async function updateProduction(recordId, body, actor) {
  const tableId = await ensureProductionTable();
  const fields = {};
  for (const k of ['代工厂名称', '加工工艺', '投料单位', '生产产品', '包装规格', '产出单位', '备注']) {
    if (body[k] !== undefined) fields[k] = String(body[k] || '').trim();
  }
  for (const k of ['投料数量', '产出数量']) {
    if (body[k] !== undefined) fields[k] = Number(body[k]) || 0;
  }
  const rows = await lark.listRecords(tableId);
  const rec = rows.find((r) => r.record_id === recordId);
  if (!rec) throw new Error('生产事项不存在');
  if (String(rec.fields['状态'] || '') !== '已完成') fields['状态'] = '暂时保存';
  fields['操作人'] = String(actor || '');
  await updateRecordSafe(tableId, recordId, fields);
  await audit(actor, 'production_save', `production:${recordId}`, auditDetail(fields));
  return { ok: true };
}
// 生产数据修改（生产记录明细）：覆盖本记录字段，并把已完成的产出出库/产出入库同步成新数据
async function updateProductionFull(recordId, body, actor) {
  const tableId = await ensureProductionTable();
  await ensureProductionFields(tableId);
  const rows = await lark.listRecords(tableId);
  const rec = rows.find((r) => r.record_id === recordId);
  if (!rec) throw new Error('生产记录不存在');
  const old = rec.fields || {};
  const isOrder = !!String(old['生产单号'] || '');
  const fields = {};
  for (const k of ['代工厂名称', '加工工艺', '投料单位', '生产产品', '包装规格', '产出单位', '仓库', '备注', '生产完成日期']) {
    if (body[k] !== undefined) fields[k] = String(body[k] || '').trim();
  }
  // 合并生产单的投料数量/单位由各批次汇总，不允许单点改动（否则与投料明细对不上）
  if (!isOrder) {
    if (body['投料数量'] !== undefined) fields['投料数量'] = Number(body['投料数量']) || 0;
    if (body['投料单位'] !== undefined) fields['投料单位'] = String(body['投料单位'] || '').trim();
  }
  if (body['产出数量'] !== undefined) fields['产出数量'] = Number(body['产出数量']) || 0;
  fields['操作人'] = String(actor || '');
  await updateRecordSafe(tableId, recordId, fields);
  const merged = { ...old, ...fields };
  // 已完成的生产：下游「产出入库（supp_in）」原地改成新数据，不新增记录；历史遗留的产出出库行直接清理
  const synced = { inbound: 0, cleanedOut: 0 };
  if (String(merged['状态'] || '') === '已完成') {
    const factory = String(merged['代工厂名称'] || '').trim() || '生产车间';
    const product = String(merged['生产产品'] || '').trim();
    const spec = String(merged['包装规格'] || '').trim();
    const unit = String(merged['产出单位'] || '').trim();
    const qty = Number(merged['产出数量']) || 0;
    const warehouse = String(merged['仓库'] || merged['来源仓库'] || '').trim();
    const batch = String(merged['批次号'] || '');
    const kg = calcSubtotal(spec, qty);
    const inTag = `生产产出（来源生产记录:${recordId}）`;
    synced.cleanedOut = await removeLegacyProduceOut(recordId);
    if (TABLES.supp_in) {
      const ins = await lark.listRecords(TABLES.supp_in);
      for (const r of ins.filter((x) => String(x.fields['备注'] || '').includes(inTag))) {
        // eslint-disable-next-line no-await-in-loop
        await updateRecordSafe(TABLES.supp_in, r.record_id, {
          仓库: warehouse,
          货物来源: factory,
          供应商: factory,
          产品名称: product,
          批次号: batch,
          产品规格: spec,
          规格单位: unit,
          到货数量: qty,
          数量单位: unit,
          '小计(kg)': kg,
        });
        synced.inbound += 1;
      }
    }
  }
  await audit(actor, 'production_edit', `production:${recordId}`, auditDetail(fields));
  return { ok: true, synced };
}
// 完成生产：产出物自动入库到来源仓库（补充仓储入库申请及记录），并标记事项完结
async function completeProduction(recordId, actor) {
  const tableId = await ensureProductionTable();
  await ensureProductionFields(tableId);
  const rows = await lark.listRecords(tableId);
  const rec = rows.find((r) => r.record_id === recordId);
  if (!rec) throw new Error('生产事项不存在');
  const f = rec.fields || {};
  if (String(f['状态'] || '') === '已完成' && String(f['产出入库记录ID'] || '')) {
    return { ok: true, already: true, inboundId: String(f['产出入库记录ID'] || '') };
  }
  const product = String(f['生产产品'] || '').trim();
  if (!product) throw new Error('请先填写「生产产品」再完成生产');
  const outQty = Number(f['产出数量']) || 0;
  if (!outQty) throw new Error('请先填写「产出数量」再完成生产');
  const warehouse = String(f['仓库'] || f['来源仓库'] || '').trim();
  if (!warehouse) throw new Error('缺少产出物入库仓库');
  const qtyUnit = String(f['产出单位'] || '').trim();
  const spec = String(f['包装规格'] || '').trim();
  const date = todayStr();
  const factory = String(f['代工厂名称'] || '').trim() || '生产车间';
  // 生产产出直接入库到「入库仓库」（补充仓储 · 入库申请及记录），不再额外生成一条代工厂出库
  const inRow = await createRecordSafe(TABLES.supp_in, {
    入库日期: date,
    仓库: warehouse,
    货柜号: '',
    货物来源: factory,
    供应商: factory,
    产品名称: product,
    批次号: String(f['批次号'] || ''),
    产品规格: spec,
    规格单位: qtyUnit,
    到货数量: outQty,
    数量单位: qtyUnit,
    '小计(kg)': calcSubtotal(spec, outQty),
    备注: `生产产出（来源生产记录:${recordId}）`,
    入库时间: nowISO(),
  });
  // 历史遗留：旧逻辑会先生成一条「生产产出出库」，现行规则不再需要，顺手清掉
  const cleanedOut = await removeLegacyProduceOut(recordId);
  await updateRecordSafe(tableId, recordId, {
    状态: '已完成',
    // 完成口径统一用「生产完成日期」（默认今天，可事后在「生产记录明细 → 编辑」里改成实际完成日期）
    生产完成日期: String(f['生产完成日期'] || date),
    产出入库记录ID: String(inRow.record_id || ''),
    操作人: String(actor || ''),
  });
  // 合并型生产单：把归并进来的各批次事项一并标记为已完成，避免残留在待处理列表
  const orderNo = String(f['生产单号'] || '');
  if (orderNo) {
    const children = rows.filter((r) => String(r.fields['备注'] || '').includes(`已归并到生产单 ${orderNo}`));
    for (const c of children) {
      // eslint-disable-next-line no-await-in-loop
      await updateRecordSafe(tableId, c.record_id, { 状态: '已完成' });
    }
  }
  await audit(actor, 'production_complete', `production:${recordId}`, `${product} ${outQty}${qtyUnit}：${factory} → ${warehouse}`);
  return {
    ok: true,
    inboundId: String(inRow.record_id || ''),
    cleanedOut,
    warehouse,
    factory,
    product,
    数量: outQty,
  };
}
// 清理历史遗留的「生产产出出库」行（旧逻辑：生产完成先生成一条代工厂出库，现行规则只入库）
async function removeLegacyProduceOut(recordId) {
  if (!TABLES.supp_out) return 0;
  const tag = `生产产出出库（来源生产记录:${String(recordId)}）`;
  const rows = await lark.listRecords(TABLES.supp_out);
  let n = 0;
  for (const r of rows) {
    if (!String(r.fields['备注'] || '').includes(tag)) continue;
    // eslint-disable-next-line no-await-in-loop
    await lark.deleteRecord(TABLES.supp_out, r.record_id);
    n += 1;
  }
  return n;
}
// 同一「产品+货柜+批次+规格+数量+日期」是否已存在对应流水（用于避免重复生成）
function flowSame(r, f, qtyField, qty, date, warehouse) {
  const same = String(r.fields['产品名称'] || '') === String(f['产品名称'] || '')
    && String(r.fields['货柜号'] || '') === String(f['货柜号'] || '')
    && String(r.fields['批次号'] || '') === String(f['批次号'] || '')
    && String(r.fields['产品规格'] || '') === String(f['产品规格'] || '')
    && Number(r.fields[qtyField] || 0) === Number(qty)
    && String(r.fields['出库日期'] || r.fields['入库日期'] || '') === String(date || '');
  if (!same) return false;
  if (!warehouse) return true;
  return String(r.fields['仓库'] || r.fields['收货方'] || r.fields['收货人'] || '') === warehouse;
}
// 上游仓库是否已有同一条出库流水
async function findOutbound(source, f, qty, date) {
  let rows = [];
  if (source === '保税仓') rows = await lark.listRecords(TABLES.pickup);
  else if (source === '上海仓') rows = await lark.listRecords(TABLES.shanghai_out);
  else rows = (await lark.listRecords(TABLES.supp_out)).filter((r) => String(r.fields['仓库'] || '') === source);
  return rows.find((r) => flowSame(r, f, '发货数量', qty, date, null)) || null;
}
// 下游仓库是否已有同一条入库流水
async function findInbound(target, f, qty, date) {
  let rows = [];
  if (target === '保税仓') rows = await lark.listRecords(TABLES.bonded);
  else if (target === '上海仓') rows = await lark.listRecords(TABLES.shanghai_in);
  else rows = (await lark.listRecords(TABLES.supp_in)).filter((r) => String(r.fields['仓库'] || '') === target);
  return rows.find((r) => flowSame(r, f, '到货数量', qty, date, null)) || null;
}
// 自动入库标记：备注里带上「来源出库:记录ID」，上游改日期/数量时可按此定位到同一条下游记录并同步
const AUTO_IN_TAG = '自动入库';
function autoInRemark(srcId, userRemark) {
  const tag = `${AUTO_IN_TAG}（来源出库:${srcId}）`;
  const u = String(userRemark || '').trim();
  return u ? `${tag} ${u}` : tag;
}
function inboundTableOf(name) {
  if (name === '上海仓') return TABLES.shanghai_in;
  if (name === '保税仓') return TABLES.bonded;
  return TABLES.supp_in;
}
// 按来源出库记录ID查找自动生成的下游入库记录
async function findAutoInbound(srcId) {
  if (!srcId) return null;
  const key = `来源出库:${srcId}`;
  const tables = [TABLES.shanghai_in, TABLES.bonded, TABLES.supp_in].filter(Boolean);
  for (const t of tables) {
    // eslint-disable-next-line no-await-in-loop
    const rows = await lark.listRecords(t);
    const hit = rows.find((r) => String((r.fields || {})['备注'] || '').includes(key));
    if (hit) return { table: t, record: hit };
  }
  return null;
}
// 按「仓库 + 产品+货柜+批次+规格+数量+日期」查找下游入库记录（兼容早期没有标记的历史数据）
async function findInboundRow(target, f, qty, date) {
  if (!target) return null;
  const t = inboundTableOf(target);
  if (!t) return null;
  const rows = await lark.listRecords(t);
  const hit = rows.find((r) => {
    const rf = r.fields || {};
    if (target !== '保税仓' && target !== '上海仓' && String(rf['仓库'] || '') !== target) return false;
    return flowSame(r, f, '到货数量', qty, date, null);
  });
  return hit ? { table: t, record: hit } : null;
}
// 上游出库记录变更时，把下游自动生成的入库记录改成一致（同一条记录，不新增）
async function updateInboundRow(found, key, f, qty, date) {
  const source = key === 'pickup' ? '保税仓' : key === 'shanghai_out' ? '上海仓' : String(f['仓库'] || '');
  const fields = {
    产品名称: f['产品名称'] || '',
    货物来源: source,
    供应商: f['供应商'] || '',
    原料原产地: f['原料原产地'] || '',
    货柜号: f['货柜号'] || '',
    批次号: f['批次号'] || '',
    产品规格: f['产品规格'] || '',
    规格单位: f['规格单位'] || '',
    数量单位: f['数量单位'] || '',
    '小计(kg)': calcSubtotal(f['产品规格'], qty),
    到货数量: qty,
    入库日期: date,
  };
  await lark.updateRecord(found.table, found.record.record_id, fields);
}
// 上游出库新增/修改后同步下游入库：同一条来源记录只对应一条下游入库，改日期改数量都同步过去
async function syncLinkedInbound(key, before, after, srcId) {
  if (!OUTBOUND_KEYS.includes(key) || !after) return null;
  const pick = (f) => String((key === 'shanghai_out' ? (f['收货人'] || f['收货方']) : (f['收货方'] || f['收货人'])) || '').trim();
  const oldName = before ? pick(before) : '';
  const newName = pick(after);
  const whs = await warehouseNames();
  const qty = Number(after['发货数量']) || 0;
  const date = after['出库日期'] || todayStr();
  const purpose = String(after['用途'] || '').trim();
  const keep = !!newName && newName !== '保税仓' && whs.has(newName) && qty > 0 && purpose !== '销售' && purpose !== '生产';

  let found = await findAutoInbound(srcId);
  if (!found && before) {
    // 兼容老数据：没有标记的入库，按旧字段（含旧日期）找一次
    const oldQty = Number(before['发货数量']) || 0;
    if (oldName && oldQty > 0) found = await findInboundRow(oldName, before, oldQty, before['出库日期'] || todayStr());
  }
  if (found) {
    if (!keep) {
      // 收货方不再是仓库：撤销此前自动生成的下游入库
      await lark.deleteRecord(found.table, found.record.record_id);
      return { removed: true };
    }
    if (oldName && oldName !== newName) {
      // 换成另一个仓库：删掉旧仓库的那条，再在新仓库生成
      await lark.deleteRecord(found.table, found.record.record_id);
      await autoLinkInbound(key, after, srcId);
      return { moved: true };
    }
    await updateInboundRow(found, key, after, qty, date);
    return { updated: true };
  }
  if (keep) {
    await autoLinkInbound(key, after, srcId);
    return { created: true };
  }
  return null;
}
// 新规则（2026-12）：下游录入入库时，上游不再自动生成出库流水
// 只有「上游出库」记录里收货方明确指向下游仓库时，才自动生成下游入库（见 autoLinkInbound）
async function autoLinkUpstream() {
  return null;
}
// 出库/发货类记录：收货方（或收货人）命中「货物来源」字典中的仓库词条时，自动生成该仓库的入库记录
async function autoLinkInbound(key, f, srcId) {
  if (!f) return;
  if (key === 'pickup') {
    // 保税仓出库明确指向下游仓库（如 上海仓 / 百利佳仓库）→ 自动生成下游入库
    await linkInbound({
      source: '保税仓',
      receiver: f['收货方'] || f['收货人'],
      fields: f,
      qty: Number(f['发货数量']) || 0,
      date: f['出库日期'],
      srcId,
    });
  } else if (key === 'shanghai_out') {
    await linkInbound({
      source: '上海仓',
      receiver: f['收货人'] || f['收货方'],
      fields: f,
      qty: Number(f['发货数量']) || 0,
      date: f['出库日期'],
      srcId,
    });
  } else if (key === 'supp_out') {
    await linkInbound({
      source: String(f['仓库'] || ''),
      receiver: f['收货方'] || f['收货人'],
      fields: f,
      qty: Number(f['发货数量']) || 0,
      date: f['出库日期'],
      srcId,
    });
  }
}
async function linkInbound({ source, receiver, fields, qty, date, srcId }) {
  const name = String(receiver || '').trim();
  if (!name || !qty) return null;
  // 销售出库：货物已售出，不属于我方库存；生产出库：原料送厂加工消耗，产出由「完成生产」单独生成产出入库
  // 两种情况即使收货方名称与仓库词条同名，也不生成下游入库（否则原料被重新入库，等于没扣）
  const purpose = String((fields || {})['用途'] || '').trim();
  if (purpose === '销售' || purpose === '生产') return null;
  // 保税仓货物均来自海外、补充仓/上海仓属境内仓，境内仓不可能发货到保税仓，故不自动生成保税仓入库
  if (name === '保税仓') return null;
  const whs = await warehouseNames();
  if (!whs.has(name)) return null; // 普通客户不进入仓库库存
  const f = fields || {};
  // 已有同一条入库流水则跳过，避免重复
  if (await findInbound(name, f, qty, date || todayStr())) return { skipped: true };
  const base = {
    产品名称: f['产品名称'] || '',
    货物来源: source || '',
    供应商: f['供应商'] || '',
    原料原产地: f['原料原产地'] || '',
    货柜号: f['货柜号'] || '',
    批次号: f['批次号'] || '',
    产品规格: f['产品规格'] || '',
    规格单位: f['规格单位'] || '',
    数量单位: f['数量单位'] || '',
    '小计(kg)': calcSubtotal(f['产品规格'], qty),
    备注: srcId ? autoInRemark(srcId, f['备注']) : (f['备注'] || ''),
  };
  if (name === '上海仓') {
    await createRecordSafe(TABLES.shanghai_in, {
      ...base,
      到货数量: qty,
      入库日期: date || todayStr(),
      入库时间: nowISO(),
      来源货柜: f['货柜号'] || '',
    });
  } else if (name === '保税仓') {
    await createRecordSafe(TABLES.bonded, {
      ...base,
      到货数量: qty,
      入库日期: date || todayStr(),
      入库时间: nowISO(),
      创建人: 'system',
    });
  } else {
    await createRecordSafe(TABLES.supp_in, {
      ...base,
      仓库: name,
      到货数量: qty,
      入库日期: date || todayStr(),
      入库时间: nowISO(),
      创建人: 'system',
    });
  }
  return name;
}
// 「货物来源」字典中的仓库词条（全局共享，任何表新增都会进入同一字典）
async function warehouseNames() {
  if (whCache.set && Date.now() - whCache.at < 60000) return whCache.set;
  const rows = await lark.listRecords(TABLES.dict);
  const set = new Set(
    rows
      .filter((r) => String(r.fields['类型'] || '') === '货物来源')
      .map((r) => String(r.fields['值'] || '').trim())
      .filter(Boolean)
  );
  whCache = { at: Date.now(), set };
  return set;
}
// 新录入的仓库 / 货物来源（以及仓库型收货方，如「南京康普仓库」）自动沉淀为「货物来源」词条，
// 这样新仓库会立即出现在各下拉选项里，并能被识别为仓库、自动生成下游入库与进入各类明细
function isWarehouseName(v) {
  return /仓|工厂|车间/.test(String(v || ''));
}
async function autoAddSourceDict(f, actor) {
  if (!f) return;
  const candidates = new Set();
  for (const k of ['货物来源', '仓库']) {
    const v = String(f[k] || '').trim();
    if (v) candidates.add(v);
  }
  for (const k of ['收货方', '收货人']) {
    const v = String(f[k] || '').trim();
    if (v && isWarehouseName(v)) candidates.add(v);
  }
  if (!candidates.size) return;
  try {
    const existing = new Set(await listDict('货物来源'));
    let changed = false;
    for (const v of candidates) {
      if (existing.has(v)) continue;
      // eslint-disable-next-line no-await-in-loop
      await addDict('货物来源', v, actor || 'system');
      existing.add(v);
      changed = true;
    }
    if (changed) whCache = { at: 0, set: null };
  } catch (e) {
    console.error('auto add source dict failed:', e.message);
  }
}
// 存量修复：把各表已出现的仓库名补进「货物来源」词条，并给指向仓库但缺少下游入库的历史出库补生成入库记录
async function repairSourceDictAndInbounds(actor) {
  try {
    const pairs = [
      [TABLES.bonded, ['货物来源']],
      [TABLES.shanghai_in, ['货物来源']],
      [TABLES.supp_in, ['仓库', '货物来源']],
      [TABLES.pickup, ['货物来源', '收货方', '收货人']],
      [TABLES.shanghai_out, ['货物来源', '收货方', '收货人']],
      [TABLES.supp_out, ['仓库', '货物来源', '收货方', '收货人']],
    ];
    const existing = new Set(await listDict('货物来源'));
    let added = 0;
    for (const [tableId, keys] of pairs) {
      if (!tableId) continue;
      // eslint-disable-next-line no-await-in-loop
      const rows = await lark.listRecords(tableId);
      for (const r of rows) {
        const f = r.fields || {};
        for (const k of keys) {
          const v = String(f[k] || '').trim();
          if (!v) continue;
          if ((k === '收货方' || k === '收货人') && !isWarehouseName(v)) continue;
          if (existing.has(v)) continue;
          // eslint-disable-next-line no-await-in-loop
          await addDict('货物来源', v, actor || 'system');
          existing.add(v);
          added += 1;
        }
      }
    }
    whCache = { at: 0, set: null };
    // 收集各出库表的用途，用于清理「销售出库」被误生成的下游入库以及阻止补生成
    const outPurpose = new Map();
    for (const key of OUTBOUND_KEYS) {
      if (!TABLES[key]) continue;
      // eslint-disable-next-line no-await-in-loop
      const rows = await lark.listRecords(TABLES[key]);
      for (const r of rows) outPurpose.set(String(r.record_id), String((r.fields || {})['用途'] || '').trim());
    }
    // 清理历史错误：销售/生产出库曾自动生成的下游入库记录（仅清理带「自动入库（来源出库:id）」标记且来源用途=销售或生产的）
    let removed = 0;
    for (const tableId of [TABLES.supp_in, TABLES.shanghai_in, TABLES.bonded]) {
      if (!tableId) continue;
      // eslint-disable-next-line no-await-in-loop
      const inRows = await lark.listRecords(tableId);
      for (const r of inRows) {
        const m = String((r.fields || {})['备注'] || '').match(/自动入库（来源出库:([^）]+)）/);
        if (!m) continue;
        const p = outPurpose.get(String(m[1]));
        if (p !== '销售' && p !== '生产') continue;
        // eslint-disable-next-line no-await-in-loop
        await lark.deleteRecord(tableId, r.record_id);
        removed += 1;
      }
    }
    const linked = [];
    for (const key of OUTBOUND_KEYS) {
      if (!TABLES[key]) continue;
      // eslint-disable-next-line no-await-in-loop
      const rows = await lark.listRecords(TABLES[key]);
      for (const r of rows) {
        const f = r.fields || {};
        if (!(Number(f['发货数量']) > 0)) continue;
        const p = String(f['用途'] || '').trim();
        if (p === '销售' || p === '生产') continue;
        // 已有自动入库的跳过，避免重复
        // eslint-disable-next-line no-await-in-loop
        if (await findAutoInbound(r.record_id)) continue;
        // eslint-disable-next-line no-await-in-loop
        const res = await autoLinkInbound(key, f, r.record_id);
        if (res) linked.push(`${key}:${r.record_id}→${res}`);
      }
    }
    if (added || linked.length || removed) {
      await audit(actor || 'system', 'repair_inbounds', 'system', `新增词条 ${added} 个，清理销售/生产误入库 ${removed} 条，补生成入库 ${linked.length} 条`);
    }
    return { added, removed, linked };
  } catch (e) {
    console.error('repairSourceDictAndInbounds failed:', e.message);
    return { added: 0, removed: 0, linked: [], error: e.message };
  }
}
// 存量修复：按统一换算规则重算各出入库表已存的「小计(kg)」（如 950g/瓶 过去按 950 计算，应为 0.95）
async function repairSubtotals(actor) {
  try {
    const pairs = [
      [TABLES.bonded, '到货数量'], [TABLES.shanghai_in, '到货数量'], [TABLES.supp_in, '到货数量'],
      [TABLES.shanghai_out, '发货数量'], [TABLES.supp_out, '发货数量'], [TABLES.pickup, '发货数量'],
    ];
    let fixed = 0;
    for (const [tableId, qtyField] of pairs) {
      if (!tableId) continue;
      // eslint-disable-next-line no-await-in-loop
      const rows = await lark.listRecords(tableId);
      for (const r of rows) {
        const f = r.fields || {};
        const correct = calcSubtotal(f['产品规格'], Number(f[qtyField]) || 0);
        const stored = Number(f['小计(kg)']) || 0;
        if (Math.abs(correct - stored) < 0.0005) continue;
        // eslint-disable-next-line no-await-in-loop
        await updateRecordSafe(tableId, r.record_id, { '小计(kg)': correct });
        fixed += 1;
      }
    }
    if (fixed) await audit(actor || 'system', 'repair_subtotals', 'system', `按统一换算重算小计(kg) ${fixed} 条`);
    return { fixed };
  } catch (e) {
    console.error('repairSubtotals failed:', e.message);
    return { fixed: 0, error: e.message };
  }
}
async function updateRow(key, recordId, fields, actor) {
  // 出库：先留一份修改前的记录，用于把下游自动入库同步成新数据
  let before = null;
  if (OUTBOUND_KEYS.includes(key)) {
    try {
      const b = await lark.getRecord(TABLES[key], recordId);
      before = (b && b.fields) || null;
    } catch (e) { before = null; }
  }
  if (OUTBOUND_KEYS.includes(key) && fields && fields['生产单号'] !== undefined) await ensureOutboundOrderField(key);
  await ensureStorageExtraFields(key);
  // 编辑出库记录时若改了批次/数量/仓库/规格等，同样按实时库存校验（排除本条自身），防止改错批次或超扣造成账实不符
  if (OUTBOUND_KEYS.includes(key) && before && fields) {
    const stockFields = ['产品名称', '批次号', '仓库', '产品规格', '发货数量', '货柜号', '数量单位'];
    const sv = (v) => (v == null ? '' : String(v));
    const changed = stockFields.some((k) => fields[k] !== undefined && sv(fields[k]) !== sv(before[k]));
    if (changed) await assertOutboundStock(key, [{ ...before, ...fields }], recordId);
  }
  await autoAddSourceDict(fields, actor);
  const res = await lark.updateRecord(TABLES[key], recordId, (await writableRows(key, [fields]))[0]);
  await audit(actor, 'update', `${key}:${recordId}`, auditDetail(fields));
  // 上游改了日期/数量/货柜等：同一条下游入库记录跟着改，不再新增记录
  if (OUTBOUND_KEYS.includes(key)) {
    try {
      const cur = await lark.getRecord(TABLES[key], recordId);
      const after = (cur && cur.fields) || fields;
      await syncLinkedInbound(key, before, after, recordId);
      await syncLinkedSales(key, recordId, after);
    } catch (e) { console.error('sync inbound on update failed:', e.message); }
  }
  return res;
}
// 上游出库改了日期等：关联销售记录的「出库日期」跟着改（销售日期最终以出库日期为准）
async function syncLinkedSales(key, srcId, after) {
  if (!TABLES.sales || !OUTBOUND_KEYS.includes(key) || !after) return null;
  const rows = await lark.listRecords(TABLES.sales);
  const hit = rows.find((r) => String((r.fields || {})['来源记录ID'] || '') === String(srcId));
  if (!hit) return null;
  const patch = {};
  const date = String(after['出库日期'] || '').slice(0, 10);
  if (date && String(hit.fields['出库日期'] || '').slice(0, 10) !== date) patch['出库日期'] = date;
  const warehouse = key === 'pickup' ? '保税仓' : key === 'shanghai_out' ? '上海仓' : String(after['仓库'] || '').trim();
  if (warehouse && String(hit.fields['仓库'] || '') !== warehouse) patch['仓库'] = warehouse;
  if (!Object.keys(patch).length) return null;
  try {
    await updateRecordSafe(TABLES.sales, hit.record_id, patch);
  } catch (e) {
    console.error('sync linked sales failed:', e.message);
    return null;
  }
  return patch;
}
async function deleteRow(key, recordId, actor) {
  // 出库记录删除（取消出库申请）前先取原记录，用于定位关联生成的待处理发货需求
  let before = null;
  if (OUTBOUND_KEYS.includes(key)) {
    try {
      const b = await lark.getRecord(TABLES[key], recordId);
      before = (b && b.fields) || null;
    } catch (e) { before = null; }
  }
  const res = await lark.deleteRecord(TABLES[key], recordId);
  await audit(actor, 'delete', `${key}:${recordId}`, '');
  let cascade = { orderCanceled: null, shipCanceled: null, removedSales: 0 };
  if (OUTBOUND_KEYS.includes(key) && before) {
    try {
      cascade = await cancelLinkedChain(recordId, before, actor);
    } catch (e) { console.error('cascade cancel on delete failed:', e.message); }
  }
  return { ...res, ...cascade };
}
// 出库申请取消（删除）后的下游联动（统一入口）：
// 销售出库会派生 订单(待处理发货需求) → 发货申请/发货记录(shipping) → 销售记录(sales)，
// 上游取消后下游必须一并取消/清除，避免「上游已取消、下游仍计入发货历史/已发货统计/销量」。
// 上游出库记录被删除后，清理由它自动派生的下游记录（不区分用途）：
// 1) 生产使用明细：按 来源出库记录ID / 关联出库记录ID 命中；仅删除「未完成、无产出、未生成产出入库」的，
//    已投产或已完成的不动，只计数返回，避免误删已发生的生产
// 2) 下游仓库入库：备注里带「来源出库:<id>」标记的自动入库记录
async function removeDownstreamAuto(srcId, f, actor) {
  const out = { removedProduction: 0, keptProduction: 0, removedInbound: 0 };
  const id = String(srcId || '');
  if (!id) return out;
  const prodTable = TABLES.production;
  if (prodTable) {
    try {
      const rows = await lark.listRecords(prodTable);
      const linked = rows.filter((r) => {
        const x = r.fields || {};
        return String(x['来源出库记录ID'] || '') === id || String(x['关联出库记录ID'] || '') === id;
      });
      const removable = linked.filter((r) => {
        const x = r.fields || {};
        if (String(x['状态'] || '') === '已完成') return false;
        if (Number(x['产出数量'] || 0) > 0) return false;
        if (String(x['产出入库记录ID'] || '').trim()) return false;
        return true;
      });
      if (removable.length) {
        await lark.batchDelete(prodTable, removable.map((r) => r.record_id));
        out.removedProduction = removable.length;
        await audit(actor, 'production_cascade_delete', `outbound:${id}`, `源出库记录已删除，自动清除 ${removable.length} 条生产使用明细`);
      }
      out.keptProduction = linked.length - removable.length;
    } catch (e) { console.error('cascade production cleanup failed:', e.message); }
  }
  const tag = `来源出库:${id}`;
  for (const k of ['shanghai_in', 'supp_in', 'bonded']) {
    const tableId = TABLES[k];
    if (!tableId) continue;
    try {
      const rows = await lark.listRecords(tableId);
      const linked = rows.filter((r) => String((r.fields || {})['备注'] || '').includes(tag));
      if (linked.length) {
        await lark.batchDelete(tableId, linked.map((r) => r.record_id));
        out.removedInbound += linked.length;
        await audit(actor, 'inbound_cascade_delete', `outbound:${id}`, `源出库记录已删除，自动清除 ${linked.length} 条下游入库`);
      }
    } catch (e) { console.error(`cascade inbound cleanup failed (${k}):`, e.message); }
  }
  return out;
}
async function cancelLinkedChain(srcId, f, actor) {
  const out = { orderCanceled: null, shipCanceled: null, removedSales: 0, removedProduction: 0, keptProduction: 0, removedInbound: 0 };
  // 不论用途是什么，上游出库记录被删除后，由它自动生成的下游记录都要一并清掉：
  // 生产使用明细（用途=生产）、下游仓库入库（收货方为仓库时自动生成）
  Object.assign(out, await removeDownstreamAuto(srcId, f, actor));
  if (String(f['用途'] || '').trim() !== '销售') return out;
  const hit = await findLinkedOrder(srcId, f);
  if (hit) {
    if (String(hit.fields['状态'] || '') !== ORDER_CANCELED) {
      await updateRecordSafe(TABLES.orders, hit.record_id, {
        状态: ORDER_CANCELED,
        处理人: String(actor || 'system'),
        处理时间: nowISO(),
        备注: '源出库申请已取消，自动取消',
      });
      await audit(actor, 'order_cancel', hit.fields['订单号'] || hit.record_id, '源出库申请已取消，自动取消');
      out.orderCanceled = hit.record_id;
    }
    const shipNo = String(hit.fields['发货单号'] || '').trim();
    if (shipNo) out.shipCanceled = await cancelShippingByNo(shipNo, actor, '源出库申请已取消，自动取消');
  }
  out.removedSales = await deleteSalesBySource(srcId, actor, '源出库申请已取消，自动清除销售记录');
  return out;
}
// 定位由出库申请生成的订单：优先按订单「来源记录ID」精确匹配；
// 历史订单（无来源记录ID）按 收货方/收货信息/产品/数量/单位 匹配，取提交时间最接近出库时间的一条；
// 已确认/已发货的历史订单必须与出库创建时间相差 10 分钟内（自动生成时几乎同一时刻），避免误伤其他订单。
async function findLinkedOrder(srcId, f) {
  if (!TABLES.orders) return null;
  const orders = await lark.listRecords(TABLES.orders);
  const id = String(srcId || '');
  const hit = orders.find((r) => id && String((r.fields || {})['来源记录ID'] || '') === id);
  if (hit) return hit;
  const company = String(f['收货方'] || f['收货人'] || '').trim();
  const address = String(f['收货信息'] || '').trim();
  const product = String(f['产品名称'] || '').trim();
  const unit = String(f['数量单位'] || '').trim();
  const qty = Number(f['发货数量']) || 0;
  const ref = Date.parse(f['出库时间'] || f['创建时间'] || '') || 0;
  const cands = orders.filter((r) => {
    const o = r.fields || {};
    if (String(o['来源记录ID'] || '').trim()) return false;
    if (String(o['订单类型'] || '') === '样品') return false;
    if (String(o['用途'] || '').trim() !== '销售') return false;
    if (String(o['品牌公司'] || '').trim() !== company) return false;
    if (String(o['收货地址'] || '').trim() !== address) return false;
    if (String(o['产品名称'] || '').trim() !== product) return false;
    if (String(o['单位'] || '').trim() !== unit) return false;
    if ((Number(o['数量']) || 0) !== qty) return false;
    const st = String(o['状态'] || '');
    if (st === ORDER_CANCELED) return false;
    if (st !== ORDER_PENDING && ref) {
      const t = Date.parse(o['提交时间'] || '') || 0;
      if (!t || Math.abs(t - ref) > 10 * 60 * 1000) return false;
    }
    return true;
  });
  if (!cands.length) return null;
  cands.sort((a, b) => {
    const ta = Date.parse(a.fields['提交时间'] || '') || 0;
    const tb = Date.parse(b.fields['提交时间'] || '') || 0;
    if (!ref) return ta - tb;
    return Math.abs(ta - ref) - Math.abs(tb - ref);
  });
  return cands[0];
}
// 按发货单号取消发货申请/发货记录：发货历史记录、已发货订单统计、月度发货统计只认「已完成」，取消后不再计入
async function cancelShippingByNo(shipNo, actor, reason) {
  if (!TABLES.shipping || !shipNo) return null;
  const ships = await lark.listRecords(TABLES.shipping);
  const s = ships.find((r) => String((r.fields || {})['申请单号'] || '') === String(shipNo));
  if (!s) return null;
  if (String(s.fields['状态'] || '') === '已取消') return null;
  await updateRecordSafe(TABLES.shipping, s.record_id, {
    状态: '已取消',
    处理人: String(actor || 'system'),
    备注: reason,
  });
  await audit(actor, 'ship_cancel', shipNo, reason);
  return s.record_id;
}
// 删除由出库申请自动生成的销售记录（按「来源记录ID」精确匹配；销售作废后不再计入销量统计）
async function deleteSalesBySource(srcId, actor, reason) {
  if (!TABLES.sales) return 0;
  const id = String(srcId || '');
  if (!id) return 0;
  const rows = await lark.listRecords(TABLES.sales);
  const hits = rows.filter((r) => String((r.fields || {})['来源记录ID'] || '') === id);
  let n = 0;
  for (const r of hits) {
    // eslint-disable-next-line no-await-in-loop
    await lark.deleteRecord(TABLES.sales, r.record_id);
    // eslint-disable-next-line no-await-in-loop
    await audit(actor, 'sales_del', `sales:${r.record_id}`, reason || `源出库申请 ${id} 已取消，自动清除销售记录`);
    n += 1;
  }
  return n;
}

// ---------- 表格批量录入 / 数据重置 ----------
// 类 Excel 网格批量新增：一次请求写入多行，避免逐条串行
async function batchCreateRows(key, rows, actor) {
  if (!TABLES[key]) throw new Error('数据表未配置');
  const list = (rows || []).filter((f) => f && typeof f === 'object' && Object.keys(f).length);
  if (!list.length) throw new Error('没有可提交的数据行');
  if (list.length > 500) throw new Error('单次最多提交 500 行，请分批提交');
  if (OUTBOUND_KEYS.includes(key) && list.some((f) => f['生产单号'] !== undefined)) await ensureOutboundOrderField(key);
  await ensureStorageExtraFields(key);
  // 出库提交前按统一批次规则校验库存：匹配不到或数量不足直接阻止，避免出现「出库了但库存没扣减」
  await assertOutboundStock(key, list);
  const createdRows = await lark.batchCreate(TABLES[key], await writableRows(key, list));
  await audit(actor, 'batch_create', key, `表格批量新增 ${list.length} 条`);
  let autoOut = 0, skipped = 0, sales = 0, prod = 0;
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    const srcId = createdRows[i] ? createdRows[i].record_id : '';
    // eslint-disable-next-line no-await-in-loop
    await autoAddSourceDict(f, actor);
    // eslint-disable-next-line no-await-in-loop
    await autoLinkInbound(key, f, srcId);
    // eslint-disable-next-line no-await-in-loop
    const r = await autoLinkUpstream(key, f);
    if (r && r.created) autoOut++;
    if (r && r.skipped) skipped++;
    // eslint-disable-next-line no-await-in-loop
    const s = await createSalesFromOutbound(key, f, srcId);
    if (s) sales++;
    // 用途=生产：自动生成投料事项（指定生产单号时直接并入该生产单）
    // eslint-disable-next-line no-await-in-loop
    const p = await createProductionFromOutbound(key, f, srcId);
    if (p) prod++;
  }
  return { created: list.length, autoOut, skipped, sales, prod };
}

// 清空整张业务表（返回清空条数）
async function clearTable(key, actor) {
  const rows = await listTable(key);
  if (!rows.length) return 0;
  await lark.batchDelete(TABLES[key], rows.map((r) => r.record_id));
  await audit(actor, 'clear', key, `清空 ${rows.length} 条`);
  return rows.length;
}

// 一键清空全部业务数据：库存明细 + 订单 + 发货/发样记录
// 用户账号、权限、操作日志、通知不在此列，避免把系统配置一起清掉
const BUSINESS_TABLES = ['bonded', 'shanghai_in', 'shanghai_out', 'supp_in', 'supp_out', 'pickup', 'orders', 'shipping'];
let whCache = { at: 0, set: null };
async function clearBusinessData(actor) {
  const tables = {};
  for (const key of BUSINESS_TABLES) {
    // eslint-disable-next-line no-await-in-loop
    tables[key] = await clearTable(key, actor);
  }
  const total = Object.values(tables).reduce((s, n) => s + n, 0);
  return { tables, total };
}

// ---------- 用户与鉴权 ----------
async function findUser(username) {
  const rows = await lark.listRecords(TABLES.users);
  return rows.find((r) => r.fields['用户名'] === username);
}
async function getAuthByUsername(username) {
  const u = await findUser(username);
  if (!u) return null;
  return {
    record_id: u.record_id,
    username: u.fields['用户名'],
    role: u.fields['角色'],
    display_name: u.fields['显示名'] || u.fields['用户名'],
    perms: getPerms(u),
    is_super: isSuperUser(u),
  };
}

async function seedUsers() {
  const rows = await lark.listRecords(TABLES.users);
  if (rows.length > 0) return;
  const isProd = process.env.NODE_ENV === 'production';
  const adminPwd = process.env.ADMIN_PWD || (isProd ? '' : 'ChangeMe@123');
  const bondedPwd = process.env.BONDED_PWD || (isProd ? '' : 'ChangeMe@123');
  if (!adminPwd || !bondedPwd) {
    throw new Error('首次初始化账号必须通过环境变量 ADMIN_PWD / BONDED_PWD 设置密码，生产环境禁止使用默认密码');
  }
  await createRecordSafe(TABLES.users, {
    用户名: SUPER_USERNAME,
    密码哈希: hashPassword(adminPwd),
    角色: 'admin',
    显示名: SUPER_USERNAME,
    是否超管: '是',
  });
  await createRecordSafe(TABLES.users, {
    用户名: 'bonded',
    密码哈希: hashPassword(bondedPwd),
    角色: 'bonded',
    显示名: '保税仓管理员',
  });
  await audit('system', 'seed', 'users', '初始化账号 傅小渝(超管) / bonded');
}

async function changePassword(username, oldPwd, newPwd, actor) {
  const user = await findUser(username);
  if (!user) throw new Error('用户不存在');
  if (actor && (actor.is_super || (actor.perms || []).includes('user_admin'))) {
    // 管理员可直接改任意账号密码
  } else if (actor && actor.username === username) {
    if (!oldPwd || !verifyPassword(oldPwd, user.fields['密码哈希'])) {
      throw new Error('原密码不正确');
    }
  } else {
    throw new Error('无权修改该账号密码');
  }
  if (!newPwd || newPwd.length < 6) throw new Error('新密码至少 6 位');
  await updateRecordSafe(TABLES.users, user.record_id, { 密码哈希: hashPassword(newPwd) });
  await audit(actor ? actor.username : 'system', 'change_password', username, '');
}

// ---------- 用户管理 / 权限管理 ----------
async function listUsers() {
  const rows = await lark.listRecords(TABLES.users);
  return rows.map((r) => ({
    record_id: r.record_id,
    fields: {
      用户名: r.fields['用户名'],
      显示名: r.fields['显示名'],
      角色: r.fields['角色'],
      邮箱: r.fields['邮箱'] || '',
    },
    perms: getPerms(r),
    is_super: isSuperUser(r),
  }));
}

async function createUser(payload, actor) {
  const username = String(payload['用户名'] || '').trim();
  const displayName = String(payload['显示名'] || username).trim();
  let role = String(payload['角色'] || '').trim();
  const email = String(payload['邮箱'] || '').trim();
  const pwd = String(payload['密码'] || '');
  if (!username) throw new Error('请填写用户名');
  if (!ROLE_KEYS.includes(role)) role = 'bonded';
  if (!pwd || pwd.length < 6) throw new Error('密码至少 6 位');
  const users = await lark.listRecords(TABLES.users);
  if (users.some((r) => r.fields['用户名'] === username)) throw new Error('用户名已存在');
  const rec = await createRecordSafe(TABLES.users, {
    用户名: username,
    密码哈希: hashPassword(pwd),
    角色: role,
    显示名: displayName,
    邮箱: email,
  });
  await audit(actor ? actor.username : 'system', 'create_user', username, `角色=${role}`);
  return rec;
}

async function updateUser(recordId, payload, actor) {
  const users = await lark.listRecords(TABLES.users);
  const rec = users.find((r) => r.record_id === recordId);
  if (!rec) throw new Error('用户不存在');
  const superTarget = isSuperUser(rec);
  const fields = {};
  if (payload['用户名'] !== undefined) {
    if (superTarget) throw new Error('不能修改超级管理员的用户名');
    const u = String(payload['用户名']).trim();
    if (!u) throw new Error('用户名不能为空');
    if (users.some((r) => r.record_id !== recordId && r.fields['用户名'] === u)) throw new Error('用户名已存在');
    fields['用户名'] = u;
  }
  if (payload['显示名'] !== undefined) fields['显示名'] = String(payload['显示名']).trim();
  if (payload['角色'] !== undefined) {
    if (superTarget) throw new Error('不能修改超级管理员的角色');
    const r = String(payload['角色']).trim();
    if (!ROLE_KEYS.includes(r)) throw new Error('角色非法');
    fields['角色'] = r;
  }
  if (payload['邮箱'] !== undefined) fields['邮箱'] = String(payload['邮箱']).trim();
  if (payload['密码'] !== undefined && payload['密码'] !== '') {
    const p = String(payload['密码']);
    if (p.length < 6) throw new Error('新密码至少 6 位');
    fields['密码哈希'] = hashPassword(p);
  }
  if (Object.keys(fields).length === 0) return { ok: true, unchanged: true };
  await updateRecordSafe(TABLES.users, recordId, fields);
  await audit(actor ? actor.username : 'system', 'update_user', rec.fields['用户名'], JSON.stringify(Object.keys(fields)));
  return { ok: true };
}

async function updateUserPerms(recordId, perms, actor) {
  const users = await lark.listRecords(TABLES.users);
  const rec = users.find((r) => r.record_id === recordId);
  if (!rec) throw new Error('用户不存在');
  if (isSuperUser(rec)) throw new Error('超级管理员拥有全部权限，无需修改');
  if (!Array.isArray(perms)) throw new Error('权限格式错误');
  const clean = perms.filter((k) => ALL_PERM_KEYS.includes(k));
  await updateRecordSafe(TABLES.users, recordId, { 权限: JSON.stringify(clean) });
  await audit(actor ? actor.username : 'system', 'update_perms', rec.fields['用户名'], clean.join(','));
  return { ok: true, perms: clean };
}

async function deleteUser(recordId, actor) {
  const users = await lark.listRecords(TABLES.users);
  const rec = users.find((r) => r.record_id === recordId);
  if (!rec) throw new Error('用户不存在');
  if (isSuperUser(rec)) throw new Error('不能删除超级管理员');
  if (actor && rec.fields['用户名'] === actor.username) throw new Error('不能删除当前登录账号');
  // 删除前先把该账号名下客户转交给当前管理员，避免客户变成无人可见的孤儿数据
  const moved = await handoverCrmCustomers(rec.fields['用户名'], actor);
  await lark.deleteRecord(TABLES.users, recordId);
  await audit(actor ? actor.username : 'system', 'delete_user', rec.fields['用户名'], moved ? `转交客户 ${moved} 个` : '');
  return { ok: true, customersMoved: moved };
}

// 账号删除前的客户交接：把该账号名下的客户建档人改为接收人（默认执行删除的管理员）
// 只改「建档人/建档人姓名」并追加备注，不动负责人（负责人是业务归属，人工再调整）
async function handoverCrmCustomers(fromUsername, toUser) {
  const from = String(fromUsername || '').trim();
  if (!from || !toUser || !toUser.username) return 0;
  await ensureCrmCustomerTable();
  const rows = await lark.listRecords(TABLES.crm_customers);
  const mine = rows.filter((r) => String((r.fields || {})['建档人'] || '').trim() === from);
  if (!mine.length) return 0;
  const toName = String(toUser.display_name || toUser.username);
  const now = nowISO();
  for (const r of mine) {
    const f = r.fields || {};
    const oldName = String(f['建档人姓名'] || from);
    const note = String(f['备注'] || '');
    const append = `原建档人 ${oldName} 账号已删除，客户转交 ${toName}`;
    await updateRecordSafe(TABLES.crm_customers, r.record_id, {
      建档人: toUser.username,
      建档人姓名: toName,
      备注: (note ? `${note}；${append}` : append).slice(0, 500),
      最后编辑人: toUser.username,
      最后编辑时间: now,
      更新时间: now,
    });
  }
  return mine.length;
}

// ---------- 注册审批 ----------
async function listRegistrations() {
  const rows = await lark.listRecords(TABLES.registrations);
  return stripHash(rows, '密码哈希');
}
async function createRegistration(payload) {
  const unit = String(payload['操作单位'] || '').trim();
  const name = String(payload['操作人姓名'] || '').trim();
  const phone = String(payload['联系电话'] || '').trim();
  const email = String(payload['邮箱'] || '').trim();
  const pwd = String(payload['密码'] || '');
  const affiliation = String(payload['归属'] || '').trim();
  if (!unit) throw new Error('请填写操作单位');
  if (!name) throw new Error('请填写操作人姓名');
  if (!phone) throw new Error('请填写联系电话');
  // 邮箱选填：可先注册，之后再在用户管理里补填；未绑定邮箱的账号不能用邮箱自助找回密码
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('邮箱格式不正确（也可以留空，之后再补）');
  if (!pwd || pwd.length < 6) throw new Error('登录密码至少 6 位');
  const role = mapRole(affiliation);
  if (!role) throw new Error(`归属只能是：${Object.keys(AFFILIATION_ROLE).join(' / ')}`);

  const users = await lark.listRecords(TABLES.users);
  if (users.some((r) => r.fields['用户名'] === phone)) throw new Error('该联系电话已注册为账号，请直接登录或更换号码');
  const regs = await lark.listRecords(TABLES.registrations);
  if (regs.some((r) => r.fields['联系电话'] === phone && r.fields['状态'] !== '已拒绝')) {
    throw new Error('该联系电话已有申请在处理中，请等待管理员审批');
  }
  const rec = await createRecordSafe(TABLES.registrations, {
    操作单位: unit,
    操作人姓名: name,
    联系电话: phone,
    邮箱: email,
    密码哈希: hashPassword(pwd),
    归属: affiliation,
    状态: '待审批',
    申请时间: nowISO(),
  });
  return { record_id: rec.record_id, 状态: '待审批', 联系电话: phone };
}
async function approveRegistration(recordId, approver) {
  const rows = await lark.listRecords(TABLES.registrations);
  const rec = rows.find((r) => r.record_id === recordId);
  if (!rec) throw new Error('申请记录不存在');
  if (rec.fields['状态'] !== '待审批') throw new Error('该申请已处理，无法重复审批');
  const phone = rec.fields['联系电话'];
  const name = rec.fields['操作人姓名'] || phone;
  const role = mapRole(rec.fields['归属']);
  if (!role) throw new Error('归属信息无效，无法通过');
  const users = await lark.listRecords(TABLES.users);
  if (users.some((r) => r.fields['用户名'] === phone)) throw new Error('该联系电话已存在账号，无法通过');
  await createRecordSafe(TABLES.users, {
    用户名: phone,
    密码哈希: rec.fields['密码哈希'],
    角色: role,
    显示名: name,
    邮箱: rec.fields['邮箱'] || '',
  });
  const who = approver ? approver.display_name || approver.username : 'admin';
  await updateRecordSafe(TABLES.registrations, recordId, { 状态: '已通过', 审批人: who, 审批时间: nowISO() });
  await audit(approver ? approver.username : 'system', 'approve_registration', phone, `归属=${rec.fields['归属']}`);
  return { ok: true, username: phone, role, display_name: name };
}
async function rejectRegistration(recordId, approver, note) {
  const rows = await lark.listRecords(TABLES.registrations);
  const rec = rows.find((r) => r.record_id === recordId);
  if (!rec) throw new Error('申请记录不存在');
  if (rec.fields['状态'] !== '待审批') throw new Error('该申请已处理，无法重复审批');
  const who = approver ? approver.display_name || approver.username : 'admin';
  await updateRecordSafe(TABLES.registrations, recordId, { 状态: '已拒绝', 审批人: who, 审批时间: nowISO(), 备注: note || '' });
  await audit(approver ? approver.username : 'system', 'reject_registration', rec.fields['联系电话'] || recordId, note || '');
  return { ok: true };
}

// ---------- 忘记密码（邮箱验证码） ----------
function findUserByAccount(users, account) {
  return users.find((r) => r.fields['用户名'] === account || (r.fields['邮箱'] && r.fields['邮箱'] === account));
}
async function requestPasswordReset(payload) {
  const account = String(payload.account || '').trim();
  if (!account) throw new Error('请输入用户名或邮箱');
  const users = await lark.listRecords(TABLES.users);
  const user = findUserByAccount(users, account);
  if (!user) return { ok: true, hint: '若账号存在，验证码已发送至其绑定邮箱' };
  const email = user.fields['邮箱'];
  if (!email) throw new Error('该账号未绑定邮箱，请联系管理员在「用户管理」补填邮箱，或由管理员重置密码');
  const username = user.fields['用户名'];

  // 限流：60 秒内只能发一次
  const codes = await lark.listRecords(TABLES.reset_codes);
  const now = Date.now();
  const recent = codes.find((c) => c.fields['账号'] === username && now - new Date(c.fields['创建时间']).getTime() < 60000);
  if (recent) throw new Error('验证码已发送，请 1 分钟后再试');

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const expire = new Date(now + 10 * 60000).toISOString();
  await createRecordSafe(TABLES.reset_codes, {
    账号: username,
    邮箱: email,
    验证码: code,
    过期时间: expire,
    已使用: '否',
    创建时间: new Date(now).toISOString(),
  });
  await smtp.sendViaEnv({
    to: email,
    subject: '【氧芙森林】密码找回验证码',
    text: `您正在找回氧芙森林工作台账号（${username}）的密码。\n\n验证码：${code}\n\n验证码 10 分钟内有效，请勿泄露给他人。如非本人操作，请忽略本邮件。`,
  });
  await audit(username, 'request_reset', username, '发送找回验证码');
  return { ok: true, hint: '验证码已发送至绑定邮箱，10 分钟内有效' };
}
async function confirmPasswordReset(payload) {
  const account = String(payload.account || '').trim();
  const code = String(payload.code || '').trim();
  const newPwd = String(payload.new_password || '');
  if (!account || !code) throw new Error('请输入账号和验证码');
  if (!newPwd || newPwd.length < 6) throw new Error('新密码至少 6 位');
  const users = await lark.listRecords(TABLES.users);
  const user = findUserByAccount(users, account);
  if (!user) throw new Error('账号不存在');
  const username = user.fields['用户名'];
  const codes = await lark.listRecords(TABLES.reset_codes);
  const now = Date.now();
  const valid = codes
    .filter((c) => c.fields['账号'] === username && c.fields['已使用'] !== '是' && new Date(c.fields['过期时间']).getTime() > now)
    .sort((a, b) => new Date(b.fields['创建时间']) - new Date(a.fields['创建时间']))[0];
  if (!valid || valid.fields['验证码'] !== code) throw new Error('验证码错误或已过期');
  await updateRecordSafe(TABLES.users, user.record_id, { 密码哈希: hashPassword(newPwd) });
  await updateRecordSafe(TABLES.reset_codes, valid.record_id, { 已使用: '是' });
  await audit(username, 'reset_password', username, '通过邮箱验证码重置密码');
  return { ok: true, username };
}

// ---------- 通知 ----------
// 测试/验证产生的单据不写正式通知：避免验证账号、验证单据在正式通知栏留下痕迹
// 规则：接收人是验证账号（qa*/test* 等前缀），或标题/内容/关联单号带【验证】【测试】标记
const TEST_USER_PREFIX = /^(qa|qacheck|test|shipcheck|crmcheck|shipcheck)/i;
function isTestNotice(username, payload) {
  if (TEST_USER_PREFIX.test(String(username || '').trim())) return true;
  const text = `${(payload && payload['标题']) || ''}${(payload && payload['内容']) || ''}${(payload && payload['关联单号']) || ''}`;
  return /【验证】|【测试】/.test(text);
}
async function createNotification(username, payload) {
  if (isTestNotice(username, payload)) return null;
  return createRecordSafe(TABLES.notifications, {
    接收人: username,
    类型: payload['类型'] || '通用',
    标题: payload['标题'] || '',
    内容: payload['内容'] || '',
    关联单号: payload['关联单号'] || '',
    关联记录ID: payload['关联记录ID'] || '',
    已读: '否',
    创建时间: nowISO(),
  });
}
async function notifyUsersWithPerm(permKey, payload) {
  const users = await lark.listRecords(TABLES.users);
  const targets = users.filter((u) => getPerms(u).includes(permKey));
  if (!targets.length) return;
  // 测试单据不进入正式通知栏
  if (isTestNotice('', payload)) return;
  const now = nowISO();
  // 一次批量写入替代逐个用户串行创建，减少飞书往返次数
  await lark.batchCreate(TABLES.notifications, targets.map((u) => ({
    接收人: u.fields['用户名'],
    类型: payload['类型'] || '通用',
    标题: payload['标题'] || '',
    内容: payload['内容'] || '',
    关联单号: payload['关联单号'] || '',
    关联记录ID: payload['关联记录ID'] || '',
    已读: '否',
    创建时间: now,
  })));
}
async function listNotifications(actor) {
  const rows = await lark.listRecords(TABLES.notifications);
  return rows
    .filter((r) => r.fields['接收人'] === actor.username)
    .sort((a, b) => String(b.fields['创建时间']).localeCompare(String(a.fields['创建时间'])));
}
async function markNotificationRead(actor, recordId) {
  const rec = await lark.getRecord(TABLES.notifications, recordId);
  if (!rec || rec.fields['接收人'] !== actor.username) throw new Error('通知不存在');
  await updateRecordSafe(TABLES.notifications, recordId, { 已读: '是' });
  return { ok: true };
}
function notificationCategory(rec) {
  const type = rec.fields['类型'] || '';
  const title = rec.fields['标题'] || '';
  if (type === '发样申请' || (type === '客户订单' && title.includes('新样品订单'))) return 'sample';
  if (type === '发货申请' || (type === '客户订单' && title.includes('新采购订单'))) return 'shipping';
  return '';
}
async function clearNotifications(actor, category) {
  if (category && category !== 'sample' && category !== 'shipping' && category !== 'other') throw new Error('通知分类不正确');
  const rows = await listNotifications(actor);
  // other = 除发货 / 发样申请之外的其他通知（这两类提醒已移到各自栏目，不能在这里被误清）
  const targets = category
    ? rows.filter((r) => (category === 'other'
      ? !['sample', 'shipping'].includes(notificationCategory(r))
      : notificationCategory(r) === category))
    : rows;
  if (targets.length) {
    // 批量删除：不再按条串行请求
    await lark.batchDelete(TABLES.notifications, targets.map((r) => r.record_id));
  }
  await audit(actor.username, 'notifications_clear', category || 'all', `清空 ${targets.length} 条通知`);
  return { ok: true, count: targets.length };
}

// ---------- 库存扣减（供发货） ----------
// 保税仓发货不再改动入库记录，改为写一条出库记录（库存由出入库记录实时相减得出）
async function deductBonded(productName, qty, info) {
  const stock = await getBondedStock();
  const items = stock
    .filter((x) => x.fields['产品名称'] === productName && x.qty > 0)
    .sort((a, b) => a.ts - b.ts);
  const total = round3(items.reduce((s, x) => s + x.qty, 0));
  if (total < qty) throw new Error(`保税仓「${productName}」库存不足（现存 ${total}，需 ${qty}）`);
  let remaining = qty;
  for (const x of items) {
    if (remaining <= 0) break;
    const take = Math.min(x.qty, remaining);
    const f = x.fields;
    // eslint-disable-next-line no-await-in-loop
    await createRecordSafe(TABLES.pickup, {
      产品名称: f['产品名称'] || '',
      货物来源: f['货物来源'] || '',
      货柜号: f['货柜号'] || '',
      批次号: f['批次号'] || '',
      产品规格: f['产品规格'] || '',
      规格单位: f['规格单位'] || '',
      数量单位: f['数量单位'] || '',
      '小计(kg)': calcSubtotal(f['产品规格'], take),
      发货数量: take,
      收货方: (info && info['客户名称']) || '',
      用途: (info && info['用途']) || '',
      收货信息: (info && info['收货信息']) || '',
      备注: '发货扣减',
      出库日期: todayStr(),
      出库时间: nowISO(),
      操作人: 'system',
    });
    remaining -= take;
  }
  return { warehouse: '保税仓', deducted: qty };
}
async function shanghaiAvailable(rows_in, rows_out, productName) {
  const inn = rows_in.filter((r) => r.fields['产品名称'] === productName).reduce((s, r) => s + (Number(r.fields['到货数量']) || 0), 0);
  const out = rows_out.filter((r) => r.fields['产品名称'] === productName).reduce((s, r) => s + (Number(r.fields['发货数量']) || 0), 0);
  return inn - out;
}
async function deductShanghai(productName, qty, info) {
  const rows_in = await lark.listRecords(TABLES.shanghai_in);
  const rows_out = await lark.listRecords(TABLES.shanghai_out);
  const avail = await shanghaiAvailable(rows_in, rows_out, productName);
  if (avail < qty) throw new Error(`上海仓「${productName}」库存不足（现存 ${avail}，需 ${qty}）`);
  await createRecordSafe(TABLES.shanghai_out, {
    产品名称: productName,
    批次号: '',
    出库日期: todayStr(),
    产品规格: info.单位 || '',
    发货数量: qty,
    用途: info.用途 || '',
    收货人: info.客户名称 || '',
    收货信息: info.收货信息 || '',
    出库时间: nowISO(),
  });
  return { warehouse: '上海仓库', deducted: qty };
}

// 发货对应的销售记录（「用途=销售」的出库会自动生成，带来源记录ID）
// 存在即说明该批货在录入出库记录时已经扣减过库存，发货环节不能再扣一次
async function findSalesForShip(product, qty, unit) {
  if (!TABLES.sales) return null;
  const key = (n, q, u) => `${String(n || '').trim()}|${Number(q) || 0}|${String(u || '').trim()}`;
  const k = key(product, qty, unit);
  const rows = await lark.listRecords(TABLES.sales);
  return rows.find((r) => key(r.fields['采购产品名称'], r.fields['采购数量'], r.fields['数量单位']) === k
    && String(r.fields['来源记录ID'] || '').trim()) || null;
}

// ---------- 发货申请 / 处理 ----------
// 发货表扩展字段：运费金额（发样/发货处理后统计样品运费）；首次使用时自动补进表结构（幂等）
let shipFieldsPromise = null;
function ensureShippingFields() {
  if (!TABLES.shipping) return Promise.resolve();
  if (!shipFieldsPromise) {
    shipFieldsPromise = (async () => {
      const existing = new Set(await lark.listFields(TABLES.shipping));
      if (!existing.has('运费金额')) await lark.createField(TABLES.shipping, '运费金额', 2);
      // 发样按克重扣减库存后留下的痕迹：折算 kg、扣减批次、对应出库记录
      if (!existing.has('折算kg')) await lark.createField(TABLES.shipping, '折算kg', 2);
      if (!existing.has('扣减批次')) await lark.createField(TABLES.shipping, '扣减批次', 1);
      if (!existing.has('扣减出库')) await lark.createField(TABLES.shipping, '扣减出库', 1);
    })().catch((e) => {
      shipFieldsPromise = null;
      console.error('ensure 运费金额 field failed:', e.message);
    });
  }
  return shipFieldsPromise;
}
async function createShipRequest(actor, payload) {
  const product = String(payload['产品名称'] || '').trim();
  const qty = Number(payload['数量']);
  const unit = String(payload['单位'] || '').trim();
  const customer = String(payload['客户名称'] || '').trim();
  const purpose = String(payload['用途'] || '').trim();
  const receive = String(payload['收货信息'] || '').trim();
  // 申请类型：发样 / 采购发货 / 手动（默认手动）。用于区分发样明细与统计，发样不扣主库存。
  const applyType = String(payload['申请类型'] || '手动').trim() || '手动';
  if (!product) throw new Error('请选择产品名称');
  if (!qty || qty <= 0) throw new Error('数量必须大于 0');
  if (!unit) throw new Error('请填写单位');
  if (!customer) throw new Error('请填写客户名称');
  if (!purpose) throw new Error('请填写用途');
  if (!receive) throw new Error('请填写收货信息');
  const orderNo = 'FH' + Date.now();
  const rec = await createRecordSafe(TABLES.shipping, {
    申请单号: orderNo,
    产品名称: product,
    数量: qty,
    单位: unit,
    客户名称: customer,
    用途: purpose,
    收货信息: receive,
    申请人: actor.username,
    申请时间: nowISO(),
    状态: '待处理',
    申请类型: applyType,
  });
  const isSample = applyType === '发样';
  // 按岗位推送：发样申请通知给「样品管理」权限，销售发货申请通知给「发货历史记录」权限
  await notifyUsersWithPerm(isSample ? 'sample' : 'ship_handle', {
    类型: isSample ? '发样申请' : '发货申请',
    标题: `${isSample ? '新发样申请' : '新发货申请'} ${orderNo}`,
    内容: `${actor.display_name} ${isSample ? '申请发样' : '申请发货'}：${product} ${qty}${unit}，客户：${customer}。请及时处理。`,
    关联单号: orderNo,
    关联记录ID: rec.record_id,
  });
  await audit(actor.username, 'ship_apply', orderNo, `${product} ${qty}${unit}（${applyType}）`);
  return { ok: true, record_id: rec.record_id, 申请单号: orderNo, record: rec };
}

async function listShipRequests(actor) {
  const rows = await lark.listRecords(TABLES.shipping);
  const canHandle = actor.is_super || actor.perms.includes('ship_handle') || actor.perms.includes('sample');
  const list = canHandle ? rows : rows.filter((r) => r.fields['申请人'] === actor.username);
  return list.sort((a, b) => String(b.fields['申请时间']).localeCompare(String(a.fields['申请时间'])));
}

// 发样克重 → kg（保留 3 位，20g → 0.02kg）
function sampleGramsToKg(grams) {
  return Math.round(((Number(grams) || 0) / 1000) * 1000) / 1000;
}
// 发样扣减：按克重折算 kg，从发出地点对应仓库的库存里按批次先进先出扣减。
// 支持拆零：10kg/袋 取 20g 后，该批次剩余按 kg 记（9.98kg），下次发样继续从余量扣。
async function deductSampleByKg(actor, opts) {
  const place = String((opts && opts.place) || '').trim();
  const product = String((opts && opts.product) || '').trim();
  const kg = sampleGramsToKg(opts && opts.grams);
  if (!product) throw new Error('请选择发样产品');
  if (!(kg > 0)) throw new Error('发样克重必须大于 0');
  if (!place) throw new Error('请先选择发出地点');
  // 发出地点 → 对应仓库的出库表
  const key = /保税/.test(place) ? 'pickup' : /上海/.test(place) ? 'shanghai_out' : 'supp_out';
  const stock = key === 'pickup' ? await getBondedStock()
    : key === 'shanghai_out' ? await getShanghaiStock() : await getSuppStock();
  const rows = stock
    .filter((x) => String((x.fields || {})['产品名称'] || '').trim() === product)
    .filter((x) => key !== 'supp_out' || String((x.fields || {})['仓库'] || '').trim() === place)
    .map((x) => ({ row: x, kg: x.kg != null ? Number(x.kg) : calcSubtotal((x.fields || {})['产品规格'], x.qty) }))
    .filter((x) => x.kg > 0)
    .sort((a, b) => (a.row.ts || 0) - (b.row.ts || 0));
  const availKg = round3(rows.reduce((s, x) => s + x.kg, 0));
  const where = key === 'pickup' ? '保税仓' : key === 'shanghai_out' ? '上海仓' : `「${place}」`;
  if (!rows.length) throw new Error(`${where}没有「${product}」的现存库存，无法扣减发样`);
  if (availKg + 1e-6 < kg) throw new Error(`${where}「${product}」现存不足：需 ${kg}kg，可用 ${availKg}kg`);
  const cols = new Set(await lark.listFields(TABLES[key]));
  const created = [];
  let left = kg;
  for (const { row, kg: rowKg } of rows) {
    if (left <= 1e-9) break;
    const rf = row.fields || {};
    const takeKg = round3(Math.min(left, rowKg));
    const spec = String(rf['产品规格'] || '');
    const kpu = specKgPerUnit(spec);
    const outQty = kpu > 0 ? Math.round((takeKg / kpu) * 1e6) / 1e6 : takeKg;
    const base = {
      出库日期: todayStr(),
      货柜号: rf['货柜号'] || '',
      货物来源: rf['货物来源'] || place,
      供应商: rf['供应商'] || '',
      产品名称: product,
      批次号: rf['批次号'] || '',
      产品规格: kpu > 0 ? spec : '1kg',
      规格单位: kpu > 0 ? String(rf['规格单位'] || '') : 'kg',
      发货数量: outQty,
      数量单位: kpu > 0 ? String(rf['数量单位'] || rf['规格单位'] || '') : 'kg',
      收货人: (opts && opts.receiver) || '样品',
      用途: '样品',
      收货信息: (opts && opts.receiver) || '样品',
      备注: `发样扣减 ${(opts && opts.shipNo) || ''}（${Math.round(takeKg * 1000)}g）`.trim(),
    };
    if (key === 'supp_out') base['仓库'] = place;
    // 只写目标表里真实存在的列，避免飞书因未知字段整条写入失败
    const fields = {};
    for (const [k, v] of Object.entries(base)) {
      if (v !== '' && v !== undefined && cols.has(k)) fields[k] = v;
    }
    const rec = await createRow(key, fields, actor && actor.username);
    created.push({
      record_id: rec && rec.record_id,
      kg: takeKg,
      batch: `${fields['货柜号'] || '—'}/${fields['批次号'] || '无'}`,
      spec: fields['产品规格'] || '',
    });
    left = round3(left - takeKg);
  }
  await audit(actor && actor.username, 'sample_deduct', product, `${place} 扣减 ${kg}kg（${opts && opts.grams}g）`);
  return { kg, records: created, batches: created.map((c) => c.batch).join('；') };
}

async function handleShipRequest(actor, recordId, payload, ctx) {
  // 按记录 ID 直读；调用方持有完整记录时直接复用，避免重复查询
  const pre = ctx && ctx.shipRecord;
  const usable = pre && pre.fields && pre.fields['申请单号']
    && pre.fields['产品名称'] && pre.fields['数量'] !== undefined;
  const rec = usable ? pre : await lark.getRecord(TABLES.shipping, recordId);
  if (!rec) throw new Error('发货申请不存在');
  // 「样品管理」权限只能处理发样申请，销售发货申请仍需「发货历史记录」权限
  if (actor && !actor.is_super && actor.perms.includes('sample') && !actor.perms.includes('ship_handle')
    && String(rec.fields['申请类型'] || '') !== '发样') {
    throw new Error('无权限处理销售发货申请');
  }
  if (rec.fields['状态'] === '已完成') throw new Error('该申请已完成发货');
  const method = String(payload['处理方式'] || '').trim();
  const carrier = String(payload['承运公司'] || '').trim();
  const origin = String(payload['发出地点'] || '').trim();
  const tracking = String(payload['运单号'] || '').trim();
  const note = String(payload['备注'] || '').trim();
  // 信息可先留空提交：缺口由前端红字标注（「待完善」），之后在发货历史记录里补充填写，故此处不做必填校验

  const f = rec.fields;
  let qty = Number(f['数量']);
  let product = f['产品名称'];
  let unitNow = String(f['单位'] || '');
  let customerNow = String(f['客户名称'] || '');
  const isSample = f['申请类型'] === '发样';
  // 发样：手动填写客户、收货信息与实际发出的样品（不涉及库存，可安全覆盖）；
  // 采购发货的客户/产品/数量来自订单与销售记录，不允许在此改动，避免与库存扣减脱节
  let samplePatch = null;
  if (isSample) {
    samplePatch = {};
    const pProd = String(payload['产品名称'] || '').trim();
    const pQty = Number(payload['数量']);
    const pUnit = String(payload['单位'] || '').trim();
    const pCust = String(payload['客户名称'] || '').trim();
    const pRecv = String(payload['收货信息'] || '').trim();
    if (pProd) { samplePatch['产品名称'] = pProd; product = pProd; }
    if (pQty > 0) { samplePatch['数量'] = pQty; qty = pQty; }
    if (pUnit) { samplePatch['单位'] = pUnit; unitNow = pUnit; }
    if (pCust) { samplePatch['客户名称'] = pCust; customerNow = pCust; }
    if (pRecv) samplePatch['收货信息'] = pRecv;
  }
  // 运费金额（选填）：发样/发货处理后计入样品运费统计
  if (payload['运费金额'] !== undefined && String(payload['运费金额']).trim() !== '') {
    const fr = Number(payload['运费金额']);
    if (Number.isFinite(fr) && fr >= 0) {
      await ensureShippingFields();
      if (!samplePatch) samplePatch = {};
      samplePatch['运费金额'] = Math.round(fr * 100) / 100;
    }
  }
  // 上游订单已取消时禁止继续发货（防止上游取消后下游仍生成发货/销售记录）
  let linked = (ctx && ctx.orderRecord) || null;
  if (!linked) {
    const orders = await lark.listRecords(TABLES.orders);
    linked = orders.find((o) => o.fields['发货单号'] === f['申请单号']) || null;
  }
  if (linked && String(linked.fields['状态'] || '') === ORDER_CANCELED) throw new Error('该订单已取消，无法发货');
  // 发样：按克重折算 kg，从所选发出地点的库存按批次先进先出扣减（支持拆零）；
  // 临时样（库存外）勾选「不扣库存」时不扣减，仅留档
  if (isSample) {
    const skipDeduct = String(payload['不扣库存'] || '') === '1';
    const unitLc = String(unitNow || '').trim().toLowerCase();
    const grams = /^(g|克)$/.test(unitLc) ? Number(qty)
      : /^(kg|公斤|千克)$/.test(unitLc) ? Number(qty) * 1000 : Number(qty);
    if (!skipDeduct && !(Number(f['折算kg']) > 0) && product && grams > 0) {
      if (!origin) throw new Error('请先选择发出地点，发样会按该地点库存扣减重量');
      const ded = await deductSampleByKg(actor, {
        place: origin,
        product,
        grams,
        shipNo: f['申请单号'],
        receiver: customerNow || '样品',
      });
      await ensureShippingFields();
      samplePatch = samplePatch || {};
      samplePatch['折算kg'] = ded.kg;
      samplePatch['扣减批次'] = ded.batches;
      samplePatch['扣减出库'] = ded.records.map((r) => r.record_id).join(',');
      // 先落扣减痕迹再完成：若本次请求超时后被重试，凭「折算kg」判定已扣过，避免重复扣库存
      await updateRecordSafe(TABLES.shipping, recordId, {
        折算kg: ded.kg,
        扣减批次: ded.batches,
        扣减出库: samplePatch['扣减出库'],
      });
    }
  } else {
    // 销售出库（用途=销售）在录入出库记录时已扣减库存，并自动生成销售记录；
    // 这类订单发货只是物流动作，不再二次扣减，发出地点可取任意仓库（如 百利佳仓库）
    const linkedSales = await findSalesForShip(product, qty, f['单位']);
    if (linkedSales) {
      // 已在出库时扣减，跳过库存扣减
    } else if (origin === '保税仓') {
      await deductBonded(product, qty, { 客户名称: f['客户名称'], 用途: f['用途'], 收货信息: f['收货信息'] });
    } else if (origin === '上海仓库' || origin === '上海仓') {
      await deductShanghai(product, qty, { 单位: f['单位'], 用途: f['用途'], 客户名称: f['客户名称'], 收货信息: f['收货信息'] });
    } else if (!origin) {
      throw new Error('该订单没有对应的销售出库记录，须填写发出地点后才能扣减库存');
    } else {
      throw new Error(`发出地点「${origin}」暂未接入库存扣减，请联系管理员`);
    }
  }

  await updateRecordSafe(TABLES.shipping, recordId, {
    状态: '已完成',
    处理人: actor.username,
    处理方式: method,
    承运公司: carrier,
    发出地点: origin,
    运单号: tracking,
    备注: note,
    完成时间: nowISO(),
    ...(samplePatch || {}),
  });
  // 客户订单状态与完成通知互不依赖，并行写入减少一次串行往返
  const orderUpdateTask = (linked && linked.fields['状态'] !== ORDER_SHIPPED)
    ? updateRecordSafe(TABLES.orders, linked.record_id, {
      状态: ORDER_SHIPPED,
      处理人: actor.display_name,
      处理时间: nowISO(),
    })
    : Promise.resolve();
  const notifyTask = createNotification(f['申请人'], {
    类型: isSample ? '发样完成' : '发货完成',
    标题: `${isSample ? '发样已完成' : '发货已完成'} ${f['申请单号']}`,
    内容: `您的${isSample ? '发样' : '发货'}申请 ${f['申请单号']}（${product} ${qty}${unitNow}）已由 ${actor.display_name} 完成${isSample ? '发样' : '发货'}。承运：${carrier}，运单号：${tracking}，发出地点：${origin}。${isSample && customerNow ? `收件人：${customerNow}。` : ''}`,
    关联单号: f['申请单号'],
    关联记录ID: recordId,
  });
  await Promise.all([orderUpdateTask, notifyTask]);
  // 微信订阅通知：取关联客户订单的 openid 推送给客户。
  // 未配置模板/无 openid/发送失败均静默跳过，不阻断发货主流程。
  try {
    if (linked) {
      await wx.notifyShipDone(linked.fields, {
        申请单号: f['申请单号'],
        承运公司: carrier,
        运单号: tracking,
        发出地点: origin,
        完成时间: nowISO(),
      });
    }
  } catch (e) { /* 微信通知失败不阻断发货主流程 */ }
  await audit(actor.username, 'ship_done', f['申请单号'], `${product} ${qty} 从${origin}发出，运单 ${tracking}`);
  // 直接处理发货申请（非订单入口）且请求带了销售信息时，同样保存到关联销售记录（发样不涉及销售记录）
  if (!(ctx && ctx.orderRecord) && linked && !isSample && String(linked.fields['订单类型'] || '') !== '样品') {
    try {
      await applySalesFromPayload(linked.fields, payload, actor.username);
    } catch (e) { console.error('apply sales on ship failed:', e.message); }
  }
  return { ok: true };
}

// 已发货记录的物流信息补充 / 修改（承运公司、发出地点、运单号等可后续补填）
// 撤销／恢复发样扣减产生的出库记录（按 id 在三张出库表里找）
async function takeOutboundRecords(ids) {
  const removed = [];
  for (const id of ids) {
    for (const key of ['pickup', 'shanghai_out', 'supp_out']) {
      try {
        const r = await lark.getRecord(TABLES[key], id);
        if (!r) continue;
        await lark.deleteRecord(TABLES[key], id);
        removed.push({ key, fields: r.fields });
        break;
      } catch (e) { /* 不在这张表，继续找 */ }
    }
  }
  return removed;
}
async function putBackOutboundRecords(removed) {
  const ids = [];
  for (const x of removed) {
    try {
      const r = await createRecordSafe(TABLES[x.key], x.fields);
      if (r && r.record_id) ids.push(r.record_id);
    } catch (e) { console.error('restore outbound failed:', e.message); }
  }
  return ids;
}

// 已发出样品的二次修改：改产品/克重/地点时撤销原扣减并按新值重扣，保证库存与记录一致
async function reviseSampleDeduction(actor, rec, next) {
  const f = rec.fields || {};
  const oldIds = String(f['扣减出库'] || '').split(',').filter(Boolean);
  const removed = await takeOutboundRecords(oldIds);
  try {
    if (next.skipDeduct || !(next.grams > 0)) {
      return { 折算kg: 0, 扣减批次: '', 扣减出库: '' };
    }
    const ded = await deductSampleByKg(actor, {
      place: next.place,
      product: next.product,
      grams: next.grams,
      shipNo: f['申请单号'],
      receiver: next.receiver || f['客户名称'] || '样品',
    });
    return { 折算kg: ded.kg, 扣减批次: ded.batches, 扣减出库: ded.records.map((r) => r.record_id).join(',') };
  } catch (e) {
    // 新值扣不动：把原出库原样恢复，记录保持修改前状态
    const back = await putBackOutboundRecords(removed);
    if (back.length) {
      try { await updateRecordSafe(TABLES.shipping, rec.record_id, { 扣减出库: back.join(',') }); } catch (e2) { /* 忽略 */ }
    }
    throw new Error(`库存调整失败，记录未改动：${e.message}`);
  }
}

async function updateShipFields(actor, recordId, body) {
  const rec = await lark.getRecord(TABLES.shipping, recordId);
  if (!rec) throw new Error('发货记录不存在');
  if (actor && !actor.is_super && actor.perms.includes('sample') && !actor.perms.includes('ship_handle')
    && String(rec.fields['申请类型'] || '') !== '发样') {
    throw new Error('无权限修改销售发货记录');
  }
  const f = {};
  for (const k of ['处理方式', '承运公司', '发出地点', '运单号', '备注']) {
    if (body[k] !== undefined) f[k] = String(body[k] || '').trim();
  }
  // 发样记录：允许二次修改客户、收货信息与实际发出的样品（采购发货的客户与数量来自订单，不在此改动）
  let sampleNext = null;
  if (rec.fields['申请类型'] === '发样') {
    for (const k of ['客户名称', '收货信息', '产品名称', '单位']) {
      if (body[k] !== undefined) f[k] = String(body[k] || '').trim();
    }
    if (body['数量'] !== undefined && Number(body['数量']) > 0) f['数量'] = Number(body['数量']);
    if (rec.fields['状态'] === '已完成' && body['修改样品'] === '1') {
      const old = rec.fields;
      const unitLc = String(f['单位'] || old['单位'] || 'g').trim().toLowerCase();
      const qtyNow = Number(f['数量'] !== undefined ? f['数量'] : old['数量']) || 0;
      sampleNext = {
        product: String(f['产品名称'] || old['产品名称'] || '').trim(),
        place: String(f['发出地点'] !== undefined ? f['发出地点'] : old['发出地点'] || '').trim(),
        grams: /^(kg|公斤|千克)$/.test(unitLc) ? qtyNow * 1000 : qtyNow,
        skipDeduct: String(body['不扣库存'] || '') === '1',
        receiver: String(f['客户名称'] || old['客户名称'] || '').trim(),
      };
      if (!sampleNext.skipDeduct) {
        if (!sampleNext.product) throw new Error('请选择发样产品');
        if (!(sampleNext.grams > 0)) throw new Error('发样克重必须大于 0');
        if (!sampleNext.place) throw new Error('请选择发出地点');
      }
      const dedFields = await reviseSampleDeduction(actor, rec, sampleNext);
      await ensureShippingFields();
      Object.assign(f, dedFields);
    }
  }
  // 运费金额（选填）：写入后自动计入样品运费统计
  if (body['运费金额'] !== undefined && String(body['运费金额']).trim() !== '') {
    const fr = Number(body['运费金额']);
    if (Number.isFinite(fr) && fr >= 0) {
      await ensureShippingFields();
      f['运费金额'] = Math.round(fr * 100) / 100;
    }
  }
  if (!Object.keys(f).length) throw new Error('没有需要更新的内容');
  await updateRecordSafe(TABLES.shipping, recordId, f);
  await audit(actor.username, 'ship_edit', rec.fields['申请单号'] || recordId, auditDetail(f));
  return { ok: true, fields: f };
}

// ---------- 汇总统计（实时计算） ----------
// 保留 3 位小数，避免浮点累加误差
function round3(n) {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

async function getStats() {
  const [bonded, rows_in, rows_out, rows_pick] = await Promise.all([
    lark.listRecords(TABLES.bonded),
    lark.listRecords(TABLES.shanghai_in),
    lark.listRecords(TABLES.shanghai_out),
    lark.listRecords(TABLES.pickup),
  ]);
  const map = {};
  function ensure(name) {
    if (!map[name]) map[name] = { 产品名称: name, 保税仓现存: 0, 上海仓入库: 0, 上海仓出库: 0, 上海仓现存: 0, 合计现存: 0, 保税仓现存kg: 0, 上海仓入库kg: 0, 上海仓出库kg: 0, 上海仓现存kg: 0, 合计现存kg: 0 };
    return map[name];
  }
  for (const r of bonded) {
    const name = r.fields['产品名称'];
    if (!name) continue;
    const qty = Number(r.fields['到货数量']) || 0;
    const it = ensure(name);
    it.保税仓现存 += qty;
    it.保税仓现存kg += calcSubtotal(r.fields['产品规格'], qty);
  }
  // 保税仓出库：按出库记录做减法（出库名称写法不同时按批次归回入库产品）
  const pickName = makeProductNameResolver(bonded, false);
  for (const r of rows_pick) {
    const name = pickName(r.fields);
    if (!name) continue;
    const qty = Number(r.fields['发货数量']) || 0;
    const it = ensure(name);
    it.保税仓现存 -= qty;
    it.保税仓现存kg -= calcSubtotal(r.fields['产品规格'], qty);
  }
  for (const r of rows_in) {
    const name = r.fields['产品名称'];
    if (!name) continue;
    const qty = Number(r.fields['到货数量']) || 0;
    const it = ensure(name);
    it.上海仓入库 += qty;
    it.上海仓入库kg += calcSubtotal(r.fields['产品规格'], qty);
  }
  const sOutName = makeProductNameResolver(rows_in, false);
  for (const r of rows_out) {
    const name = sOutName(r.fields);
    if (!name) continue;
    const qty = Number(r.fields['发货数量']) || 0;
    const it = ensure(name);
    it.上海仓出库 += qty;
    it.上海仓出库kg += calcSubtotal(r.fields['产品规格'], qty);
  }
  const list = Object.values(map);
  for (const it of list) {
    // 消除浮点累加误差（如 95.89999999999999）；已出库清空或超出的负数一律视为 0（不展示负库存）
    it.保税仓现存 = Math.max(0, round3(it.保税仓现存));
    it.上海仓入库 = round3(it.上海仓入库);
    it.上海仓出库 = round3(it.上海仓出库);
    it.上海仓现存 = Math.max(0, round3(it.上海仓入库 - it.上海仓出库));
    it.合计现存 = round3(it.保税仓现存 + it.上海仓现存);
    it.保税仓现存kg = Math.max(0, round3(it.保税仓现存kg));
    it.上海仓入库kg = round3(it.上海仓入库kg);
    it.上海仓出库kg = round3(it.上海仓出库kg);
    it.上海仓现存kg = Math.max(0, round3(it.上海仓入库kg - it.上海仓出库kg));
    it.合计现存kg = round3(it.保税仓现存kg + it.上海仓现存kg);
  }
  return list.sort((a, b) => a.产品名称.localeCompare(b.产品名称, 'zh'));
}

// 获取产品名称下拉（来自现有库存 + 发货历史）
async function listProductNames() {
  const stats = await getStats();
  return stats.map((s) => s.产品名称);
}

// ---------- 销量统计（按月，北京时间） ----------
function monthRange(month) {
  const now = new Date();
  let y = now.getFullYear();
  let m = now.getMonth() + 1;
  if (month && /^\d{4}-\d{1,2}$/.test(month)) {
    const parts = month.split('-');
    y = Number(parts[0]);
    m = Number(parts[1]);
  }
  const offset = 8 * 3600 * 1000; // 北京时间 = UTC+8
  const start = new Date(Date.UTC(y, m - 1, 1) - offset);
  const end = new Date(Date.UTC(y, m, 1) - offset);
  return { start, end, label: `${y}年${m}月`, key: `${y}-${String(m).padStart(2, '0')}` };
}
// 统计区间：按月（YYYY-MM）/ 按年（YYYY）/ 全部数据（all）
function salesRange(month) {
  const raw = String(month || '').trim();
  const offset = 8 * 3600 * 1000;
  if (raw === 'all') {
    return { start: new Date(Date.UTC(1970, 0, 1) - offset), end: new Date(Date.UTC(2999, 0, 1) - offset), label: '全部时间', key: 'all' };
  }
  if (/^\d{4}$/.test(raw)) {
    const y = Number(raw);
    return { start: new Date(Date.UTC(y, 0, 1) - offset), end: new Date(Date.UTC(y + 1, 0, 1) - offset), label: `${y}年`, key: raw };
  }
  return monthRange(raw);
}

function monthShipments(rows, start, end) {
  return rows.filter((r) => {
    if (r.fields['状态'] !== '已完成') return false;
    const raw = r.fields['完成时间'] || r.fields['申请时间'] || '';
    const t = raw ? new Date(raw) : null;
    if (!t || isNaN(t.getTime())) return false;
    return t >= start && t < end;
  });
}

// 销售记录对应的出库来源字段（用于取 产品规格/规格单位/供应商）
async function outboundFieldMap() {
  const [pk, so, uo] = await Promise.all([
    lark.listRecords(TABLES.pickup),
    lark.listRecords(TABLES.shanghai_out),
    lark.listRecords(TABLES.supp_out),
  ]);
  const map = new Map();
  for (const r of [...pk, ...so, ...uo]) map.set(String(r.record_id || ''), r.fields || {});
  return map;
}
// 规格与规格单位合并展示，如 170kg/桶
function specUnitText(f) {
  const spec = String((f && f['产品规格']) || '').trim();
  const su = String((f && f['规格单位']) || '').trim();
  if (!spec) return su;
  if (!su) return spec;
  return spec.includes(su) ? spec : spec + su;
}
// 销售金额口径：合同金额优先；未填合同金额时按「销售单价 × 折合kg」估算
// （售价只能在单个产品内部比较，跨产品一律按金额汇总）
function salesAmountOf(f, kg) {
  const amt = Number((f || {})['合同金额']) || 0;
  if (amt > 0) return amt;
  const price = Number((f || {})['销售单价']) || 0;
  return price > 0 && kg > 0 ? Math.round(price * kg * 100) / 100 : 0;
}
// 销售日期以「出库日期」为准：仅按出库日期归月（不再用创建时间兜底）
function salesInMonth(rows, start, end) {
  return rows.filter((r) => {
    const f = r.fields || {};
    const d = String(f['出库日期'] || '').slice(0, 10);
    const t = d ? new Date(`${d}T00:00:00+08:00`) : null;
    if (!t || isNaN(t.getTime())) return false;
    return t >= start && t < end;
  });
}

// 当月销量：客户名称取销售订单，按客户汇总 + 按产品（含规格）占比
async function getSalesSummary(month) {
  return aggCached(`sales-summary:${String(month || '')}`, 5000, () => getSalesSummaryRaw(month));
}
async function getSalesSummaryRaw(month) {
  const { start, end, label, key } = salesRange(month);
  const [rows, srcMap] = await Promise.all([listSales(), outboundFieldMap()]);
  // 销量统计只计入已填写客户名称的销售记录；尚未补全客户的「待处理」事项不计入任何统计
  const done = salesInMonth(rows, start, end).filter((r) => String(((r.fields || {})['客户名称']) || '').trim());
  const custMap = {};
  const prodMap = {};
  let totalQty = 0;
  let totalKg = 0;

  for (const r of done) {
    const f = r.fields || {};
    const cust = String(f['客户名称'] || '').trim();
    const prod = String(f['采购产品名称'] || '').trim() || '未填写产品';
    const unit = String(f['数量单位'] || '');
    const qty = Number(f['采购数量']) || 0;
    const src = srcMap.get(String(f['来源记录ID'] || '')) || {};
    const spec = specUnitText(src);
    // 供应商：不同供应商的同名产品视为不同产品，优先取销售记录本身，缺失时回落到来源出库记录
    const sup = String(f['供应商'] || '').trim() || String(src['供应商'] || '').trim();
    // 统一按 kg 汇总：整袋与拆零包（40.8kg/袋 vs 1.02kg/包）按重量折算后再相加，件数按包装分别保留
    const kg = src['产品规格'] ? calcSubtotal(src['产品规格'], qty) : 0;
    // 运输费：出库行录入的运输费整笔归属该行生成的销售记录，作为该产品的毛利成本一起核算
    const freight = Math.max(0, Number(src['运输费']) || 0);

    if (!custMap[cust]) custMap[cust] = { 客户名称: cust, 总数量: 0, 总kg: 0, 金额: 0, 单数: 0, _prod: {} };
    const c = custMap[cust];
    c.总数量 = round3(c.总数量 + qty);
    c.总kg = round3(c.总kg + kg);
    c.金额 = round3(c.金额 + salesAmountOf(f, kg));
    c.单数 += 1;
    // 聚合键加入供应商：同名不同供应商的产品分别统计，不合并
    const pk = `${prod}||${sup}||${spec}||${unit}`;
    if (!c._prod[pk]) c._prod[pk] = { 产品名称: prod, 供应商: sup, 规格: spec, 数量: 0, 单位: unit, kg: 0 };
    c._prod[pk].数量 = round3(c._prod[pk].数量 + qty);
    c._prod[pk].kg = round3(c._prod[pk].kg + kg);

    if (!prodMap[pk]) prodMap[pk] = { 产品名称: prod, 供应商: sup, 规格: spec, 数量: 0, 单位: unit, kg: 0, 金额: 0, 单数: 0, 运费: 0 };
    prodMap[pk].数量 = round3(prodMap[pk].数量 + qty);
    prodMap[pk].kg = round3(prodMap[pk].kg + kg);
    // 产品维度金额与单数：用于「按产品看销量与收入增长」
    prodMap[pk].金额 = round3(prodMap[pk].金额 + salesAmountOf(f, kg));
    prodMap[pk].单数 += 1;
    prodMap[pk].运费 = round3(prodMap[pk].运费 + freight);
    totalQty = round3(totalQty + qty);
    totalKg = round3(totalKg + kg);
  }

  const customers = Object.values(custMap)
    .map((c) => ({ 客户名称: c.客户名称, 总数量: c.总数量, 总kg: c.总kg, 金额: c.金额, 单数: c.单数, 产品列表: Object.values(c._prod) }))
    .sort((a, b) => b.总kg - a.总kg || b.总数量 - a.总数量);
  // 采购金额前十客户（同范围）：取金额降序，产品取该客户采购量（按 kg）最大的产品
  const topCustomers = customers.slice()
    .sort((a, b) => b.金额 - a.金额 || b.总kg - a.总kg)
    .slice(0, 10)
    .map((c) => {
      const main = (c.产品列表 || []).slice().sort((a, b) => b.kg - a.kg || b.数量 - a.数量)[0] || { 产品名称: '', 规格: '', 数量: 0, 单位: '', kg: 0 };
      return { 客户名称: c.客户名称, 金额: c.金额, 产品名称: main.产品名称, 规格: main.规格, 数量: main.数量, 单位: main.单位, kg: main.kg };
    });
  const products = Object.values(prodMap)
    .map((p) => ({ ...p, 占比: totalKg > 0 ? round3((p.kg / totalKg) * 100) : 0 }))
    .sort((a, b) => b.kg - a.kg);

  // 本年度 1-12 月销售金额（固定口径，不随统计范围变化），供汇总统计右侧柱状图使用
  const year = new Date(Date.now() + 8 * 3600 * 1000).getUTCFullYear();
  const monthly = new Array(12).fill(0);
  for (const r of rows) {
    const f = r.fields || {};
    // 与销量统计同口径：未填写客户的待处理销售事项不计入金额统计
    if (!String(f['客户名称'] || '').trim()) continue;
    const d = String(f['出库日期'] || '').slice(0, 10);
    if (d.slice(0, 4) !== String(year)) continue;
    const m = Number(d.slice(5, 7));
    if (m >= 1 && m <= 12) {
      const src = srcMap.get(String(f['来源记录ID'] || '')) || {};
      const kg = src['产品规格'] ? calcSubtotal(src['产品规格'], Number(f['采购数量']) || 0) : 0;
      monthly[m - 1] = round3(monthly[m - 1] + salesAmountOf(f, kg));
    }
  }

  return {
    月份: label,
    月份键: key,
    总数量: totalQty,
    总kg: totalKg,
    总单数: done.length,
    // 订单数：同一客户同一天的多条产品行属于同一单，按「客户 + 出库日期」去重
    // 客单价必须用这个口径，否则多产品拆行会把单均金额算小
    订单数: new Set(done.map((r) => `${String((r.fields || {})['客户名称'] || '').trim()}||${String((r.fields || {})['出库日期'] || '').slice(0, 10)}`)).size,
    总行数: done.length,
    客户: customers,
    产品占比: products,
    前十客户: topCustomers,
    月度金额: { 年份: year, 金额: monthly },
  };
}

// 某客户当月销售明细（客户名称取销售订单，按出库日期归月）
async function getCustomerShipments(customer, month) {
  const { start, end, label } = salesRange(month);
  const [rows, srcMap] = await Promise.all([listSales(), outboundFieldMap()]);
  const list = salesInMonth(rows, start, end)
    .filter((r) => String(r.fields['客户名称'] || '').trim() === customer && customer !== '未填写客户')
    .map((r) => {
      const f = r.fields || {};
      const src = srcMap.get(String(f['来源记录ID'] || '')) || {};
      const qty = Number(f['采购数量']) || 0;
      const kg = src['产品规格'] ? calcSubtotal(src['产品规格'], qty) : 0;
      return {
        出库日期: String(f['出库日期'] || ''),
        产品名称: f['采购产品名称'] || '',
        规格: specUnitText(src),
        数量: qty,
        kg,
        单位: f['数量单位'] || '',
        仓库: f['仓库'] || '',
        收货信息: f['收货信息'] || '',
        合同金额: salesAmountOf(f, kg),
        销售单价: Number(f['销售单价']) || 0,
        付款方式: f['付款方式'] || '',
        付款日期: f['付款日期'] || '',
        协议文件名: f['协议文件名'] || '',
      };
    })
    .sort((a, b) => String(b.出库日期).localeCompare(String(a.出库日期)));
  return { 客户名称: customer, 月份: label, 记录数: list.length, 明细: list };
}

// ---------- 提货：保税仓做减法，上海仓做加法，并写一条提货台账 ----------
// 提货台账只用于记录移库的收货人/用途/收货信息，不重复计入上海仓入库汇总与销量，避免重复统计
function calcSubtotal(spec, qty) {
  const kg = specKgPerUnit(spec);
  if (!kg) return 0;
  return round3(kg * (Number(qty) || 0));
}
// 收货方为「上海仓」时：保税仓出库同时进入上海仓库存（新增入库记录，产品已存在则累加数量）
const SHANGHAI_RECEIVER = '上海仓';
// 库存维度：货柜号+产品名称+批次号+产品规格+规格单位
// 不含货物来源：出库按规则填「当前所在仓库」，入库填上游/原产地，两者必然不同，不能参与比对
function stockKeyOf(f) {
  return ['货柜号', '产品名称', '批次号', '产品规格', '规格单位'].map((k) => String((f && f[k]) || '')).join('||');
}
// 保税仓实时库存 = 入库申请及记录（到货数量）− 出库申请及记录（发货数量）
// ---------- 库存换算规则（底层） ----------
// 规格里的每包装 kg（所有录入/库存/统计换算统一走这里）：
// 1.02kg/包 → 1.02、40.8kg/袋 → 40.8、20.4kg/箱 → 20.4、950g/瓶 → 0.95、500克/袋 → 0.5、2吨/车 → 2000
// 重量单位统一使用 g/克、kg/公斤、吨/T（不使用斤）；带重量单位时按单位换算成 kg，无重量单位时取规格里第一个数值
function specKgPerUnit(spec) {
  const s = String(spec || '');
  const m = s.match(/(\d+(?:\.\d+)?)\s*(kg|千克|公斤|g|克|吨|t)/i);
  if (m) {
    const n = Number(m[1]);
    const u = m[2].toLowerCase();
    if (u === 'g' || u === '克') return Math.round((n / 1000) * 1e6) / 1e6;
    if (u === '吨' || u === 't') return Math.round(n * 1000 * 1e6) / 1e6;
    return n;
  }
  const m2 = s.match(/\d+(?:\.\d+)?/);
  return m2 ? Number(m2[0]) : 0;
}
// ---------- 出入库批次精确关联（统一规则，库存/校验/统计共用） ----------
// 文本归一：「无」「-」「—」「/」与空值等价，避免同一批次因写法不同识别不到
function normBatchText(v) {
  const s = String(v == null ? '' : v).trim();
  return /^(无|-|—|–|\/|\\|无批次|暂无)$/.test(s) ? '' : s;
}
// 规格按单包装 kg 归一：0.95、0.95kg/瓶、950g/瓶 → "0.95"
function specKgKey(f) {
  const kg = round3(specKgPerUnit(f && f['产品规格']));
  return kg > 0 ? String(kg) : `raw:${String((f && f['产品规格']) || '').trim()}`;
}
// 批次精确键：仓库(补充仓) + 货柜号 + 产品名称 + 批次号 + 供应商
// 规格：不同供应商生产的同名产品视为不同产品，供应商参与批次键 → 库存/扣减/统计各自独立，不互相通用
function batchExactKey(f, withWarehouse) {
  const parts = [];
  if (withWarehouse) parts.push(normBatchText(f['仓库']));
  parts.push(normBatchText(f['货柜号']));
  parts.push(String(f['产品名称'] || '').trim());
  parts.push(normBatchText(f['批次号']));
  parts.push(String(f['供应商'] || '').trim());
  return parts.join('||');
}
// 批次模糊键（产品名称写法不同时兜底关联，如「巴西莓浆」vs「巴西莓浆14%」）：仓库 + 货柜号 + 批次号 + 单包装 kg
function batchFuzzyKey(f, withWarehouse) {
  const parts = [];
  if (withWarehouse) parts.push(normBatchText(f['仓库']));
  parts.push(normBatchText(f['货柜号']));
  parts.push(normBatchText(f['批次号']));
  parts.push(specKgKey(f));
  return parts.join('||');
}
// 出库行 → 对应入库批次键：精确匹配优先；否则按模糊键唯一命中时归入该入库批次
function makeOutBatchResolver(entries, withWarehouse) {
  const exact = new Set();
  const fuzzy = new Map();
  const byContainerBatch = new Map();
  const byBatchNo = new Map();
  const add = (map, k, bk) => {
    if (!map.has(k)) map.set(k, new Set());
    map.get(k).add(bk);
  };
  for (const e of entries) {
    const f = e.fields || {};
    const bk = e.batchKey || batchExactKey(f, withWarehouse);
    exact.add(bk);
    add(fuzzy, batchFuzzyKey(f, withWarehouse), bk);
    const wh = withWarehouse ? `${normBatchText(f['仓库'])}||` : '';
    const batchNo = normBatchText(f['批次号']);
    const container = normBatchText(f['货柜号']);
    if (batchNo) {
      add(byBatchNo, `${wh}${batchNo}`, bk);
      if (container) add(byContainerBatch, `${wh}${container}||${batchNo}`, bk);
    }
  }
  return (f) => {
    const e = batchExactKey(f, withWarehouse);
    if (exact.has(e)) return e;
    const cand = fuzzy.get(batchFuzzyKey(f, withWarehouse));
    if (cand && cand.size === 1) return Array.from(cand)[0];
    // 兜底：出库行未填/填错货柜号（或拆零规格与库存展示规格不同）时，
    // 按「货柜号+批次号」或「批次号」在库存中唯一命中即归入该入库批次
    const wh = withWarehouse ? `${normBatchText(f['仓库'])}||` : '';
    const batchNo = normBatchText(f['批次号']);
    const container = normBatchText(f['货柜号']);
    if (batchNo) {
      if (container) {
        const c1 = byContainerBatch.get(`${wh}${container}||${batchNo}`);
        if (c1 && c1.size === 1) return Array.from(c1)[0];
      }
      const c2 = byBatchNo.get(`${wh}${batchNo}`);
      if (c2 && c2.size === 1) return Array.from(c2)[0];
    }
    return e;
  };
}
// 出库记录归属到对应入库批次的某个字段（产品名称 / 供应商），容忍出库时写法不一致
function makeInboundFieldResolver(inRows, withWarehouse, field) {
  const entries = (inRows || [])
    .filter((r) => ((r.fields || {})['产品名称']))
    .map((r) => ({ fields: r.fields, batchKey: batchExactKey(r.fields, withWarehouse) }));
  const resolveOut = makeOutBatchResolver(entries, withWarehouse);
  const valueOf = new Map();
  for (const e of entries) {
    const v = String(e.fields[field] == null ? '' : e.fields[field]).trim();
    const specK = `${e.batchKey}||${specKgKey(e.fields)}`;
    if (!valueOf.has(specK)) valueOf.set(specK, v);
    if (!valueOf.has(e.batchKey)) valueOf.set(e.batchKey, v);
  }
  return (f) => {
    const bk = resolveOut(f);
    const hit = valueOf.get(`${bk}||${specKgKey(f)}`) || valueOf.get(bk);
    return hit !== undefined && hit !== '' ? hit : String(f[field] == null ? '' : f[field]).trim();
  };
}
function makeProductNameResolver(inRows, withWarehouse) {
  const resolve = makeInboundFieldResolver(inRows, withWarehouse, '产品名称');
  return (f) => resolve(f) || String(f['产品名称'] || '');
}
function makeSupplierResolver(inRows, withWarehouse) {
  return makeInboundFieldResolver(inRows, withWarehouse, '供应商');
}
// ---------- 产品包装层级（自动识别，出库选包装/库存展示/统计换算共用） ----------
// 同一产品出现过的规格中，大包装 kg ÷ 最小包装 kg 为整数（2~100 倍）即视为可拆零：
// 巴西莓浆14% → 1.02kg/包（最小包装）、20.4kg/箱=20包、40.8kg/袋=40包；170kg/桶、0.95kg/瓶 不满足整数倍，独立不拆
function isPackMultiple(big, small) {
  if (!(big > small && small > 0)) return false;
  const q = big / small;
  return q >= 2 - 1e-9 && q <= 100 + 1e-9 && Math.abs(q - Math.round(q)) < 1e-6;
}
function buildPackagingMap(rowsByTable) {
  const prodSpecs = new Map(); // product → Map(kg → { 产品规格, 规格单位, 数量单位, kgPerUnit, inbound })
  for (const { rows, inbound } of rowsByTable) {
    for (const r of rows || []) {
      const f = (r && r.fields) || {};
      const prod = String(f['产品名称'] || '').trim();
      const kg = round3(specKgPerUnit(f['产品规格']));
      if (!prod || !(kg > 0)) continue;
      if (!prodSpecs.has(prod)) prodSpecs.set(prod, new Map());
      const specs = prodSpecs.get(prod);
      const key = String(kg);
      const item = {
        产品规格: String(f['产品规格'] || '').trim(),
        规格单位: String(f['规格单位'] || '').trim(),
        数量单位: String(f['数量单位'] || '').trim(),
        kgPerUnit: kg,
        inbound: !!inbound,
      };
      const cur = specs.get(key);
      if (!cur) { specs.set(key, item); continue; }
      // 展示口径：优先入库记录，其次单位信息更完整的记录
      const betterUnit = (!cur.规格单位 && item.规格单位) || (!cur.数量单位 && item.数量单位);
      if ((item.inbound && !cur.inbound) || betterUnit) specs.set(key, { ...cur, ...item, inbound: cur.inbound || item.inbound });
    }
  }
  const out = {};
  for (const [prod, specs] of prodSpecs) {
    const list = Array.from(specs.values()).map(({ inbound, ...rest }) => rest).sort((a, b) => b.kgPerUnit - a.kgPerUnit);
    // 最小包装：能与更大包装形成整数倍关系（2~100）的最小规格
    const asc = list.slice().sort((a, b) => a.kgPerUnit - b.kgPerUnit);
    let baseKg = 0;
    for (const s of asc) {
      if (asc.some((b) => isPackMultiple(b.kgPerUnit, s.kgPerUnit))) { baseKg = s.kgPerUnit; break; }
    }
    out[prod] = list.map((s) => {
      const inFamily = baseKg > 0 && isPackMultiple(s.kgPerUnit, baseKg);
      return {
        ...s,
        族: String(inFamily ? baseKg : s.kgPerUnit),
        每大包装含: inFamily && s.kgPerUnit > baseKg ? Math.round(s.kgPerUnit / baseKg) : 1,
        可拆零: inFamily && s.kgPerUnit > baseKg,
      };
    });
  }
  return out;
}
async function getPackaging() {
  return aggCached('packaging-map', 5000, async () => {
    const defs = [
      [TABLES.bonded, true], [TABLES.shanghai_in, true], [TABLES.supp_in, true],
      [TABLES.pickup, false], [TABLES.shanghai_out, false], [TABLES.supp_out, false],
    ];
    const rowsByTable = [];
    for (const [tableId, inbound] of defs) {
      if (!tableId) continue;
      // eslint-disable-next-line no-await-in-loop
      const rows = await lark.listRecords(tableId);
      rowsByTable.push({ rows, inbound });
    }
    return buildPackagingMap(rowsByTable);
  });
}
// 同一批次内做包装换算后计算现存：
// 1) 按「货柜号+产品名称+批次号(+仓库)」归为一个批次（出库行名称/规格写法不同时按模糊键归回入库批次），
//    同批次内按「单包装 kg」归并规格（0.95 与 0.95kg/瓶、950g/瓶 视为同一规格）并按 每包装kg 从小到大排序；
// 2) 某一规格出库超出自身入库（例如按包发货、按包零散出货）时，负余额按 kg 折算扣减同批次更大的包装
//    （40.8kg/袋 = 40×1.02kg/包，20.4kg/箱 = 20×1.02kg/包），保证零散发货直接从对应批次库存扣除；
// 3) 任何规格余额 ≤ 0 一律视为已消耗完，不产出负数库存行。
function buildBatchStock(inRows, outRows, withWarehouse, packagingMap) {
  const inEntries = (inRows || [])
    .filter((r) => ((r.fields || {})['产品名称']))
    .map((r) => ({ fields: r.fields || {}, batchKey: batchExactKey(r.fields || {}, withWarehouse) }));
  const resolveOut = makeOutBatchResolver(inEntries, withWarehouse);
  // 供应商维度：同一批次键下若有不同供应商，剩余数量必须按供应商分别计算（不同供应商的同名产品不合并）。
  // 出库行无法归属到具体供应商时（未填且该批次有多个供应商），整批退回合并口径，避免出现来路不明的负数库存。
  const supOf = (f) => String((f || {})['供应商'] || '').trim();
  const inSups = new Map();
  for (const e of inEntries) {
    const bk = e.batchKey;
    if (!inSups.has(bk)) inSups.set(bk, new Set());
    inSups.get(bk).add(supOf(e.fields));
  }
  const outPairs = [];
  for (const r of outRows || []) {
    const f = r.fields || {};
    if (!f['产品名称']) continue;
    outPairs.push({ f, bk: resolveOut(f), sup: supOf(f) });
  }
  const splitCache = new Map();
  const canSplit = (bk) => {
    if (!splitCache.has(bk)) {
      const set = inSups.get(bk) || new Set();
      splitCache.set(bk, set.size > 1);
    }
    return splitCache.get(bk);
  };
  for (const p of outPairs) {
    if (!canSplit(p.bk)) continue;
    if (!p.sup || !inSups.get(p.bk).has(p.sup)) splitCache.set(p.bk, false);
  }
  const batches = new Map();
  const push = (f, bk, sign, displayKey, sup) => {
    if (!f['产品名称']) return;
    if (!batches.has(displayKey)) batches.set(displayKey, new Map());
    const specs = batches.get(displayKey);
    const sk = specKgKey(f);
    if (!specs.has(sk)) {
      const fields = Object.assign({}, f);
      if (sup) fields['供应商'] = sup;
      specs.set(sk, {
        fields,
        kgPerUnit: specKgPerUnit(f['产品规格']),
        inKg: 0,
        outKg: 0,
        ts: Date.parse(f['创建时间'] || f['入库时间'] || f['出库时间'] || '') || 0,
        batchKey: bk,
        supplierKey: displayKey,
        supplier: sup || '',
      });
    }
    const it = specs.get(sk);
    const qtyField = sign > 0 ? '到货数量' : '发货数量';
    const kg = calcSubtotal(f['产品规格'], Number(f[qtyField]) || 0);
    if (sign > 0) it.inKg += kg; else it.outKg += kg;
    const t = Date.parse(f['创建时间'] || f['入库时间'] || f['出库时间'] || '') || 0;
    if (!it.ts || (t && t < it.ts)) it.ts = t;
  };
  for (const e of inEntries) {
    const sup = supOf(e.fields);
    const displayKey = canSplit(e.batchKey) ? `${e.batchKey}||${sup}` : e.batchKey;
    push(e.fields, e.batchKey, 1, displayKey, canSplit(e.batchKey) ? sup : '');
  }
  for (const p of outPairs) {
    const split = canSplit(p.bk);
    push(p.f, p.bk, -1, split ? `${p.bk}||${p.sup}` : p.bk, split ? p.sup : '');
  }
  const out = [];
  for (const specs of batches.values()) {
    const list = Array.from(specs.values())
      .map((x) => ({ ...x, netKg: round3(x.inKg - x.outKg) }))
      .sort((a, b) => (a.kgPerUnit || Number.MAX_SAFE_INTEGER) - (b.kgPerUnit || Number.MAX_SAFE_INTEGER));
    // 小包装的负数按 kg 转嫁给更大的包装（零散发货直接从批次库存扣除）
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].netKg >= 0) continue;
      let deficit = -list[i].netKg;
      list[i].netKg = 0;
      for (let j = i + 1; j < list.length && deficit > 0; j += 1) {
        if (list[j].netKg <= 0) continue;
        const take = Math.min(list[j].netKg, deficit);
        list[j].netKg = round3(list[j].netKg - take);
        deficit = round3(deficit - take);
      }
    }
    // 批次可用总量（kg）：同批次所有规格合计，供前端按所选包装换算「剩余数量」
    const batchKg = round3(list.reduce((s, x) => s + Math.max(0, x.netKg), 0));
    if (batchKg <= 0) continue;
    for (const it of list) {
      if (it.netKg <= 0) continue;
      let outFields = it.fields;
      let kgPerUnit = it.kgPerUnit;
      let qty;
      const wholeBig = kgPerUnit > 0 && Math.abs(it.netKg / kgPerUnit - Math.round(it.netKg / kgPerUnit)) < 1e-6;
      // 展示包装：够整大包装按原包装显示（10 袋）；拆零后不足整袋时按产品最小包装显示（37 包 / 37.74kg），不出现分数袋
      const packList = (packagingMap && packagingMap[String(it.fields['产品名称'] || '').trim()]) || [];
      const pack = packList.find((p) => Math.abs(p.kgPerUnit - kgPerUnit) < 1e-6);
      const baseKg = pack ? Number(pack.族 || 0) : 0;
      const basePack = baseKg > 0 && baseKg < kgPerUnit ? packList.find((p) => Math.abs(p.kgPerUnit - baseKg) < 1e-6) : null;
      if (!wholeBig && basePack) {
        outFields = {
          ...it.fields,
          产品规格: basePack.产品规格,
          规格单位: basePack.规格单位,
          数量单位: basePack.数量单位,
        };
        kgPerUnit = basePack.kgPerUnit;
        qty = kgPerUnit > 0 ? round3(it.netKg / kgPerUnit) : round3(it.netKg);
      } else {
        qty = kgPerUnit > 0 ? round3(it.netKg / kgPerUnit) : round3(it.netKg);
      }
      if (qty <= 0) continue;
      // kg：批次该规格的精确现存量（克级发样扣减后不会被包装取整吞掉），校验与扣减以此为准
      out.push({ fields: outFields, qty, kg: round3(it.netKg), ts: it.ts, batchKey: it.batchKey, batchKg, supplierKey: it.supplierKey, 供应商: it.supplier || '' });
    }
  }
  return out;
}
// 出库前库存校验：出库行必须能用统一批次规则匹配到现存库存且数量足够，匹配不到直接阻止提交并提示可用库存
async function assertOutboundStock(key, list, excludeOutId) {
  if (!OUTBOUND_KEYS.includes(key)) return;
  const withWarehouse = key === 'supp_out';
  const stock = key === 'pickup' ? await getBondedStock(excludeOutId)
    : key === 'shanghai_out' ? await getShanghaiStock(excludeOutId)
      : await getSuppStock(excludeOutId);
  const resolveOut = makeOutBatchResolver(stock, withWarehouse);
  const avail = new Map();
  for (const x of stock) {
    const rowKg = x.kg != null ? Number(x.kg) : calcSubtotal(x.fields['产品规格'], x.qty);
    avail.set(x.batchKey, round3((avail.get(x.batchKey) || 0) + rowKg));
  }
  const used = new Map();
  const locName = key === 'pickup' ? '保税仓' : key === 'shanghai_out' ? '上海仓' : '';
  // 产品 → 该仓库现存库存里的供应商集合（不同供应商的同名产品视为不同产品，出库必须指明供应商）
  const supByProduct = new Map();
  for (const x of stock) {
    const p = String((x.fields || {})['产品名称'] || '').trim();
    if (!p) continue;
    const sup = String((x.fields || {})['供应商'] || '').trim();
    if (!supByProduct.has(p)) supByProduct.set(p, new Set());
    supByProduct.get(p).add(sup);
  }
  for (const f of list) {
    const qty = Number(f['发货数量']) || 0;
    if (!(qty > 0)) throw new Error(`「${f['产品名称'] || ''}」发货数量必须大于 0`);
    const product = String(f['产品名称'] || '').trim();
    const sups = supByProduct.get(product);
    if (!String(f['供应商'] || '').trim() && sups && sups.size > 1) {
      const names = Array.from(sups).map((s) => s || '未填供应商');
      throw new Error(`「${product}」在${withWarehouse ? `「${String(f['仓库'] || '')}」` : locName}有多个供应商（${names.join('、')}），请在「供应商」栏选择对应供应商后再提交`);
    }
    const needKg = calcSubtotal(f['产品规格'], qty);
    if (needKg <= 0) {
      throw new Error(`「${f['产品名称'] || ''}」的产品规格「${f['产品规格'] || ''}」无法换算重量，请填写正确的规格（如 170kg/桶、950g/瓶）`);
    }
    const bk = resolveOut(f);
    const base = avail.get(bk) || 0;
    const done = used.get(bk) || 0;
    if (needKg + done > base + 1e-6) {
      const where = withWarehouse ? `「${String(f['仓库'] || '')}」` : locName;
      if (base <= 0) {
        const tips = Array.from(new Set(stock.map((x) => `${x.fields['产品名称'] || ''}/批次${x.fields['批次号'] || '无'}/${x.fields['产品规格'] || ''}`))).slice(0, 8);
        throw new Error(`${where}没有匹配到「${f['产品名称'] || ''}」（批次 ${f['批次号'] || '无'}，规格 ${f['产品规格'] || ''}）的现存库存，无法扣减，已阻止提交。${tips.length ? `当前库存：${tips.join('；')}` : '该仓库当前无库存'}`);
      }
      throw new Error(`${where}「${f['产品名称'] || ''}」批次「${f['批次号'] || '无'}」库存不足（可用 ${round3(base - done)}kg，需 ${round3(needKg)}kg）`);
    }
    used.set(bk, round3(done + needKg));
  }
}
async function getBondedStock(excludeOutId) {
  const [inRows, outRows, pack] = await Promise.all([lark.listRecords(TABLES.bonded), lark.listRecords(TABLES.pickup), getPackaging()]);
  const outs = excludeOutId ? outRows.filter((r) => r.record_id !== excludeOutId) : outRows;
  // 批次维度：货柜号 + 产品名称 + 批次号（同批次内允许包/箱/袋换算扣减）
  return buildBatchStock(inRows, outs, false, pack);
}
// 补充仓储实时库存 = 补充仓储入库 − 补充仓储出库（维度含仓库）
async function getSuppStock(excludeOutId) {
  const [inRows, outRows, pack] = await Promise.all([lark.listRecords(TABLES.supp_in), lark.listRecords(TABLES.supp_out), getPackaging()]);
  const outs = excludeOutId ? outRows.filter((r) => r.record_id !== excludeOutId) : outRows;
  // 批次维度：仓库 + 货柜号 + 产品名称 + 批次号（同批次内允许包/箱/袋换算扣减）
  return buildBatchStock(inRows, outs, true, pack);
}
// 上海仓实时库存 = 上海仓入库 − 上海仓出库（维度同保税仓）
async function getShanghaiStock(excludeOutId) {
  const [inRows, outRows, pack] = await Promise.all([lark.listRecords(TABLES.shanghai_in), lark.listRecords(TABLES.shanghai_out), getPackaging()]);
  const outs = excludeOutId ? outRows.filter((r) => r.record_id !== excludeOutId) : outRows;
  return buildBatchStock(inRows, outs, false, pack);
}
// 汇总统计（按仓储位置）：保税仓库 / 上海仓库 / 各补充仓仓库
async function getStatsByLocation() {
  return aggCached('stats-location', 5000, getStatsByLocationRaw);
}
async function getStatsByLocationRaw() {
  const [bonded, picks, sIn, sOut, pIn, pOut] = await Promise.all([
    lark.listRecords(TABLES.bonded),
    lark.listRecords(TABLES.pickup),
    lark.listRecords(TABLES.shanghai_in),
    lark.listRecords(TABLES.shanghai_out),
    lark.listRecords(TABLES.supp_in),
    lark.listRecords(TABLES.supp_out),
  ]);
  return aggregateStockByLocation({ bonded, picks, sIn, sOut, pIn, pOut });
}
// 汇总计算（纯函数，便于单测）：入参为各表记录数组
function aggregateStockByLocation({ bonded = [], picks = [], sIn = [], sOut = [], pIn = [], pOut = [] } = {}) {
  const map = new Map();
  // 汇总按「仓储位置 + 产品名称 + 供应商」归并：不同供应商生产的同类型产品分别展示，不直接合并
  const ensure = (loc, name, supplier) => {
    const sup = String(supplier == null ? '' : supplier).trim();
    const k = `${loc}||${name}||${sup}`;
    if (!map.has(k)) map.set(k, { 仓储位置: loc, 产品名称: name, 供应商: sup, 入库kg: 0, 出库kg: 0, 现存kg: 0 });
    return map.get(k);
  };
  const add = (loc, rows, field, sign, nameFn, supplierFn) => {
    for (const r of rows) {
      const f = r.fields;
      const name = nameFn ? nameFn(f) : f['产品名称'];
      if (!name) continue;
      const kg = calcSubtotal(f['产品规格'], Number(f[field]) || 0);
      const it = ensure(loc, name, supplierFn ? supplierFn(f) : f['供应商']);
      if (sign > 0) it.入库kg += kg; else it.出库kg += kg;
    }
  };
  add('保税仓库', bonded, '到货数量', 1);
  add('保税仓库', picks, '发货数量', -1, makeProductNameResolver(bonded, false), makeSupplierResolver(bonded, false));
  add('上海仓库', sIn, '到货数量', 1);
  add('上海仓库', sOut, '发货数量', -1, makeProductNameResolver(sIn, false), makeSupplierResolver(sIn, false));
  for (const r of pIn) {
    const f = r.fields;
    if (!f['产品名称']) continue;
    const loc = String(f['仓库'] || '补充仓');
    const it = ensure(loc, f['产品名称'], f['供应商']);
    it.入库kg += calcSubtotal(f['产品规格'], Number(f['到货数量']) || 0);
  }
  // 补充仓出库按批次归回对应入库的产品名称与供应商（出库写法不同也能正确抵减同一条库存）
  const pOutName = makeProductNameResolver(pIn, true);
  const pOutSupplier = makeSupplierResolver(pIn, true);
  for (const r of pOut) {
    const f = r.fields;
    if (!f['产品名称']) continue;
    const loc = String(f['仓库'] || '补充仓');
    const it = ensure(loc, pOutName(f), pOutSupplier(f));
    it.出库kg += calcSubtotal(f['产品规格'], Number(f['发货数量']) || 0);
  }
  // 现存为 0 或负数视为「没有」，不进入任何统计
  return Array.from(map.values())
    .map((it) => ({
      ...it,
      入库kg: round3(it.入库kg),
      出库kg: round3(it.出库kg),
      现存kg: round3(it.入库kg - it.出库kg),
    }))
    .filter((it) => it.现存kg > 0);
}
// 保税仓出库（表格批量提交）：逐行校验实时库存后写入，并自动生成收货仓库入库记录
async function createPickupRows(rows, actor) {
  const list = (rows || []).filter((f) => f && typeof f === 'object' && Object.keys(f).length);
  if (!list.length) throw new Error('没有可提交的数据行');
  if (list.length > 500) throw new Error('单次最多提交 500 行，请分批提交');
  if (list.some((f) => f['生产单号'] !== undefined)) await ensureOutboundOrderField('pickup');
  // 统一批次规则校验库存（支持包/箱/袋零散换算扣减），匹配不到直接阻止提交
  await assertOutboundStock('pickup', list);
  let sales = 0;
  for (const f of list) {
    const qty = Number(f['发货数量']) || 0;
    const date = f['出库日期'] || todayStr();
    // eslint-disable-next-line no-await-in-loop
    const createdRec = await createRecordSafe(TABLES.pickup, {
      ...f,
      '小计(kg)': calcSubtotal(f['产品规格'], qty),
      出库日期: date,
      出库时间: f['出库时间'] || nowISO(),
      操作人: actor || '',
    });
    // eslint-disable-next-line no-await-in-loop
    await autoAddSourceDict(f, actor);
    // eslint-disable-next-line no-await-in-loop
    await linkInbound({ source: '保税仓', receiver: f['收货方'], fields: f, qty, date, srcId: createdRec && createdRec.record_id });
    // eslint-disable-next-line no-await-in-loop
    const s = await createSalesFromOutbound('pickup', f, createdRec && createdRec.record_id);
    if (s) sales++;
    // 用途=生产：自动生成投料事项（指定生产单号时直接并入该生产单）
    // eslint-disable-next-line no-await-in-loop
    await createProductionFromOutbound('pickup', f, createdRec && createdRec.record_id);
  }
  await audit(actor, 'batch_create', 'pickup', `保税仓出库 ${list.length} 条`);
  return { created: list.length, sales };
}
// 流转核查：找出各出入库表中重复的流水（同 产品+货柜+批次+规格+数量+日期）
async function getFlowCheck() {
  const defs = [
    ['保税仓入库', TABLES.bonded, '到货数量', '入库日期'],
    ['上海仓入库', TABLES.shanghai_in, '到货数量', '入库日期'],
    ['补充仓入库', TABLES.supp_in, '到货数量', '入库日期'],
    ['保税仓出库', TABLES.pickup, '发货数量', '出库日期'],
    ['上海仓出库', TABLES.shanghai_out, '发货数量', '出库日期'],
    ['补充仓出库', TABLES.supp_out, '发货数量', '出库日期'],
  ];
  const out = [];
  for (const [label, tid, qf, df] of defs) {
    // eslint-disable-next-line no-await-in-loop
    const rows = await lark.listRecords(tid);
    const map = new Map();
    for (const r of rows) {
      const f = r.fields;
      if (!f['产品名称']) continue;
      const k = [String(f['仓库'] || ''), String(f['产品名称'] || ''), String(f['货柜号'] || ''), String(f['批次号'] || ''), String(f['产品规格'] || ''), Number(f[qf]) || 0, String(f[df] || '')].join('||');
      if (!map.has(k)) map.set(k, { count: 0, sample: f });
      map.get(k).count++;
    }
    for (const v of map.values()) {
      if (v.count < 2) continue;
      out.push({
        表: label,
        重复次数: v.count,
        仓库: String(v.sample['仓库'] || ''),
        产品名称: String(v.sample['产品名称'] || ''),
        货柜号: String(v.sample['货柜号'] || ''),
        批次号: String(v.sample['批次号'] || ''),
        数量: Number(v.sample[qf]) || 0,
        日期: String(v.sample[df] || ''),
        备注: String(v.sample['备注'] || ''),
      });
    }
  }
  // 疑似：同一条上游出库被改日期后重复生成的下游入库（产品/货柜/批次/规格相同、日期不同、且为自动生成）
  const inDefs = [
    ['保税仓入库', TABLES.bonded, '入库日期'],
    ['上海仓入库', TABLES.shanghai_in, '入库日期'],
    ['补充仓入库', TABLES.supp_in, '入库日期'],
  ];
  for (const [label, tid, df] of inDefs) {
    // eslint-disable-next-line no-await-in-loop
    const rows = await lark.listRecords(tid);
    const map = new Map();
    for (const r of rows) {
      const f = r.fields || {};
      if (!f['产品名称']) continue;
      const remark = String(f['备注'] || '');
      const auto = remark.includes(AUTO_IN_TAG) || remark.includes('自动生成') || String(f['创建人'] || '') === 'system';
      if (!auto) continue;
      const k = [String(f['仓库'] || ''), String(f['产品名称'] || ''), String(f['货柜号'] || ''), String(f['批次号'] || ''), String(f['产品规格'] || ''), String(f['规格单位'] || '')].join('||');
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(f);
    }
    for (const list of map.values()) {
      const dates = new Set(list.map((f) => String(f[df] || '')));
      if (list.length < 2 || dates.size < 2) continue;
      out.push({
        表: label,
        重复次数: list.length,
        仓库: String(list[0]['仓库'] || ''),
        产品名称: String(list[0]['产品名称'] || ''),
        货柜号: String(list[0]['货柜号'] || ''),
        批次号: String(list[0]['批次号'] || ''),
        数量: list.reduce((s, f) => s + (Number(f['到货数量']) || 0), 0),
        日期: Array.from(dates).sort().join(' / '),
        备注: '疑似同一条上游出库改日期后重复生成，请核对后删除多余记录',
      });
    }
  }
  return out;
}
async function pickup(actor, payload) {
  const recordId = payload.bonded_record_id;
  const qty = Number(payload.qty);
  const receiver = String(payload.receiver || '').trim();
  if (!recordId) throw new Error('缺少保税仓记录');
  if (!qty || qty <= 0) throw new Error('发货数量必须大于 0');
  const rows = await lark.listRecords(TABLES.bonded);
  const rec = rows.find((r) => r.record_id === recordId);
  if (!rec) throw new Error('保税仓记录不存在');
  const f = rec.fields;
  const stock = await getBondedStock();
  // 按统一批次规则（容忍「无」与空值、规格写法差异）以 kg 核算可用量，支持零散发货从批次库存扣除
  const resolveOut = makeOutBatchResolver(stock, false);
  const bk = resolveOut(f);
  const availableKg = stock.filter((x) => x.batchKey === bk)
    .reduce((s, x) => s + calcSubtotal(x.fields['产品规格'], x.qty), 0);
  const needKg = calcSubtotal(f['产品规格'], qty);
  if (needKg > availableKg + 1e-6) {
    throw new Error(`可用数量不足（批次现存 ${round3(availableKg)}kg，需 ${round3(needKg)}kg）`);
  }
  const remain = round3(availableKg - needKg);
  const subtotal = calcSubtotal(f['产品规格'], qty);
  const base = {
    产品名称: f['产品名称'] || '',
    货物来源: f['货物来源'] || '',
    供应商: f['供应商'] || '',
    货柜号: f['货柜号'] || '',
    批次号: f['批次号'] || '',
    产品规格: f['产品规格'] || '',
    规格单位: f['规格单位'] || '',
    数量单位: f['数量单位'] || '',
    '小计(kg)': subtotal,
  };
  if (receiver === SHANGHAI_RECEIVER || (await warehouseNames()).has(receiver)) {
    // 收货方为仓库词条：自动生成该仓库的入库记录（上海仓 → 上海仓入库，其他仓库 → 补充仓储入库）
    await linkInbound({
      source: '保税仓',
      receiver,
      fields: { ...base, 备注: payload.note || '' },
      qty,
      date: payload.inbound_date || todayStr(),
    });
  }
  // 出库申请及记录（收货方非上海仓时即为直接对外出库）
  const createdPickup = await createRecordSafe(TABLES.pickup, {
    ...base,
    发货数量: qty,
    收货方: receiver,
    用途: payload.purpose || '',
    收货信息: payload.receive_info || '',
    备注: payload.note || '',
    出库日期: payload.outbound_date || todayStr(),
    出库时间: nowISO(),
    操作人: (actor && (actor.display_name || actor.username)) || '',
  });
  await createSalesFromOutbound('pickup', {
    ...base,
    发货数量: qty,
    用途: payload.purpose || '',
    收货信息: payload.receive_info || '',
    出库日期: payload.outbound_date || todayStr(),
    备注: payload.note || '',
  }, createdPickup && createdPickup.record_id);
  await audit(actor && actor.username, 'pickup', `bonded:${recordId}`, `出库 ${qty} → ${receiver || '未填收货方'}，剩余 ${remain}，货柜 ${f['货柜号'] || ''}`);
  return { ok: true, remain, toShanghai: receiver === SHANGHAI_RECEIVER };
}

// ---------- 基础字典（货物来源等可维护选项） ----------
async function listDict(type) {
  const rows = await lark.listRecords(TABLES.dict);
  const t = String(type || '').trim();
  const seen = new Set();
  const out = [];
  for (const r of rows) {
    if (String(r.fields['类型'] || '').trim() !== t) continue;
    const v = String(r.fields['值'] || '').trim();
    if (v && !seen.has(v)) { seen.add(v); out.push(v); }
  }
  return out.sort((a, b) => a.localeCompare(b, 'zh'));
}
async function addDict(type, value, actor) {
  const t = String(type || '').trim();
  const v = String(value || '').trim();
  if (!t) throw new Error('缺少字典类型');
  if (!v) throw new Error('字典值不能为空');
  const rows = await lark.listRecords(TABLES.dict);
  const exists = rows.some((r) => String(r.fields['类型'] || '').trim() === t && String(r.fields['值'] || '').trim() === v);
  if (!exists) {
    await createRecordSafe(TABLES.dict, { 类型: t, 值: v, 创建时间: nowISO(), 创建人: actor || '' });
    await audit(actor, 'dict_add', `${t}:${v}`, '');
  }
  return { ok: true, values: await listDict(t) };
}
async function removeDict(type, value, actor) {
  const t = String(type || '').trim();
  const v = String(value || '').trim();
  if (!t || !v) throw new Error('缺少字典类型或值');
  const rows = await lark.listRecords(TABLES.dict);
  const targets = rows.filter((r) => String(r.fields['类型'] || '').trim() === t && String(r.fields['值'] || '').trim() === v);
  if (targets.length) {
    await lark.batchDelete(TABLES.dict, targets.map((r) => r.record_id));
    await audit(actor, 'dict_del', `${t}:${v}`, '');
  }
  return { ok: true, values: await listDict(t) };
}

// ---------- 客户订单（微信端自助下单） ----------
const ORDER_PENDING = '待处理';
const ORDER_CONFIRMED = '已确认';
const ORDER_SHIPPED = '已发货';
const ORDER_CANCELED = '已取消';

function genCustomerOrderNo() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const stamp = d.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  return `KH${stamp}${String(Math.floor(Math.random() * 900) + 100)}`;
}

// 客户订单扩展字段：服务销售经理（H5 索样时填写，便于跟进）；首次使用时自动补进表结构（幂等）
let orderExtraFieldsPromise = null;
function ensureOrderExtraFields() {
  if (!TABLES.orders) return Promise.resolve();
  if (!orderExtraFieldsPromise) {
    orderExtraFieldsPromise = (async () => {
      const existing = new Set(await lark.listFields(TABLES.orders));
      // 服务销售经理：H5/小程序索样时填写，便于跟进
      // 请求ID：客户端幂等键，重复提交按它返回原订单
      // 通知状态：通知失败时记「待补发」，可后台补发
      if (!existing.has('服务销售经理')) await lark.createField(TABLES.orders, '服务销售经理', 1);
      if (!existing.has('请求ID')) await lark.createField(TABLES.orders, '请求ID', 1);
      if (!existing.has('通知状态')) await lark.createField(TABLES.orders, '通知状态', 1);
    })().catch((e) => {
      orderExtraFieldsPromise = null;
      throw e;
    });
  }
  return orderExtraFieldsPromise;
}

// ---------- 下单幂等（P0-3） ----------
// 客户端每次提交带唯一 request_id；同一个 id 重复提交只返回第一次的订单号，不再建单。
// 单进程下用 pending Map 合并并发重复提交，成功后用内存缓存 + 订单表「请求ID」双重去重，
// 进程重启后仍能靠表内字段命中（不再依赖前端禁用按钮）。
const REQUEST_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const orderRequestCache = new Map();
const orderRequestPending = new Map();
// 幂等缓存必须有上限：长期运行时只增不减会缓慢涨内存（表内「请求ID」仍是最终兜底）
const REQUEST_CACHE_MAX = 2000;
function rememberRequest(cache, key, value) {
  cache.set(key, value);
  while (cache.size > REQUEST_CACHE_MAX) {
    const oldest = cache.keys().next();
    if (oldest.done) break;
    cache.delete(oldest.value);
  }
}
function normalizeRequestId(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (!REQUEST_ID_RE.test(s)) throw new Error('提交标识不正确，请刷新页面后重新提交');
  return s;
}
async function findOrderByRequestId(requestId) {
  if (!requestId || !TABLES.orders) return null;
  const cached = orderRequestCache.get(requestId);
  if (cached) return cached;
  const rows = await lark.listRecords(TABLES.orders);
  const rec = rows.find((r) => String((r.fields || {})['请求ID'] || '').trim() === requestId);
  if (!rec) return null;
  const hit = { 订单号: String(rec.fields['订单号'] || ''), record_id: rec.record_id };
  rememberRequest(orderRequestCache, requestId, hit);
  return hit;
}

// identity 只来自后端验证过的登录身份（小程序 Token / 公众号 Code 换取），
// 一律不再读请求 Body 里的 openid
async function createCustomerOrder(payload, identity) {
  const body = payload || {};
  const type = String(body['订单类型'] || '').trim();
  if (type !== '采购' && type !== '样品') throw new Error('请选择订单类型');
  const company = String(body['品牌公司'] || '').trim();
  const receiver = String(body['收货人'] || '').trim();
  const phone = String(body['联系电话'] || '').trim();
  const address = String(body['收货地址'] || '').trim();
  const purpose = String(body['用途'] || '').trim();
  const product = String(body['产品名称'] || '').trim();
  const unit = String(body['单位'] || '').trim();
  const sampleNote = String(body['样品说明'] || '').trim();
  const salesManager = String(body['服务销售经理'] || '').trim();
  const qty = Number(body['数量']) || 0;
  const requestId = normalizeRequestId(body.request_id || body['请求ID'] || '');
  const openid = String((identity && identity.openid) || '').trim();

  if (!company) throw new Error('请填写品牌/公司名称');
  if (!receiver) throw new Error('请填写收货人姓名');
  if (!/^1[3-9]\d{9}$/.test(phone)) throw new Error('请填写正确的 11 位手机号码');
  if (address.length < 5) throw new Error('请填写完整的收货地址');
  if (!purpose) throw new Error('请填写用途');
  if (type === '采购') {
    if (!product) throw new Error('请选择产品名称');
    if (!qty || qty <= 0) throw new Error('请填写正确的数量');
    if (!unit) throw new Error('请填写单位');
  } else if (!sampleNote && !product) {
    throw new Error('请填写需求概述');
  }

  const create = async () => {
    if (requestId) {
      const dup = await findOrderByRequestId(requestId);
      if (dup) {
        return { ok: true, 订单号: dup['订单号'], record_id: dup.record_id, duplicated: true, crmCreated: false };
      }
    }
    const orderNo = genCustomerOrderNo();
    const fields = {
      订单号: orderNo,
      订单类型: type,
      品牌公司: company,
      收货人: receiver,
      联系电话: phone,
      收货地址: address,
      用途: purpose,
      产品名称: product,
      数量: qty || 0,
      单位: unit,
      样品说明: sampleNote,
      状态: ORDER_PENDING,
      提交时间: nowISO(),
      openid,
    };
    // 扩展字段先确保存在；字段不可用时不影响下单主流程
    try {
      await ensureOrderExtraFields();
      if (salesManager) fields['服务销售经理'] = salesManager;
      if (requestId) fields['请求ID'] = requestId;
    } catch (e) { console.error('ensure order extra fields failed:', e.message); }
    const rec = await createRecordSafe(TABLES.orders, fields);
    if (requestId) rememberRequest(orderRequestCache, requestId, { 订单号: orderNo, record_id: rec.record_id });
    const summary = type === '采购' ? `${product} ${qty}${unit}` : (sampleNote || product || '样品需求');
    // 订单已落库：通知失败只能记录（通知状态=待补发），绝不能把成功创建说成提交失败
    let notified = true;
    try {
      await notifyUsersWithPerm(type === '样品' ? 'sample' : 'ship_apply', {
        类型: '客户订单',
        标题: `新${type}订单 ${orderNo}`,
        内容: `${company} 提交${type}：${summary}，联系人 ${receiver} ${phone}，收货地址 ${String(address).slice(0, 80)}${salesManager ? `，服务销售经理 ${salesManager}` : ''}。请及时处理。`,
        关联单号: orderNo,
        关联记录ID: rec.record_id,
      });
    } catch (e) {
      notified = false;
      console.error(`order notify failed (${orderNo}):`, e.message);
    }
    try {
      await updateRecordSafe(TABLES.orders, rec.record_id, { 通知状态: notified ? '已通知' : '待补发' });
    } catch (e) { console.error(`order notify status write failed (${orderNo}):`, e.message); }
    await audit('客户下单', 'customer_order', orderNo, `${type} ${company}${notified ? '' : '（通知失败待补发）'}`);
    // 填写了「服务销售经理」的索样订单：自动进入客户档案并关联该销售（失败不影响下单主流程）
    let crmCreated = false;
    if (type === '样品' && salesManager) {
      try {
        const r = await autoCreateCrmFromSampleOrder(company, body, orderNo);
        crmCreated = !!r.created;
      } catch (e) { console.error('auto crm from sample failed:', e.message); }
    }
    return {
      ok: true,
      订单号: orderNo,
      record_id: rec.record_id,
      crmCreated,
      notified,
      identity_bound: !!openid,
    };
  };

  if (!requestId) return create();
  const running = orderRequestPending.get(requestId);
  if (running) return running;
  const task = create().finally(() => { orderRequestPending.delete(requestId); });
  orderRequestPending.set(requestId, task);
  return task;
}

// 通知补发：订单创建成功但通知失败时，由后台手动补发（保留原始订单号，不重复建单）
async function resendOrderNotification(actor, recordId) {
  const rec = await lark.getRecord(TABLES.orders, recordId);
  if (!rec) throw new Error('订单不存在');
  const f = rec.fields || {};
  const orderNo = String(f['订单号'] || '');
  const isSample = String(f['订单类型'] || '') === '样品';
  const summary = isSample ? (f['样品说明'] || f['产品名称'] || '样品需求') : `${f['产品名称'] || ''} ${f['数量'] || 0}${f['单位'] || ''}`;
  await notifyUsersWithPerm(isSample ? 'sample' : 'ship_apply', {
    类型: '客户订单',
    标题: `新${isSample ? '样品' : '采购'}订单 ${orderNo}`,
    内容: `${f['品牌公司'] || ''} 提交${isSample ? '样品' : '采购'}：${summary}，联系人 ${f['收货人'] || ''} ${f['联系电话'] || ''}，收货地址 ${String(f['收货地址'] || '').slice(0, 80)}。请及时处理。（补发通知）`,
    关联单号: orderNo,
    关联记录ID: recordId,
  });
  await updateRecordSafe(TABLES.orders, recordId, { 通知状态: '已补发' });
  await audit(actor && actor.username, 'order_notify_resend', orderNo || recordId, '');
  return { ok: true };
}

// 索样申请自动建档：填了「服务销售经理」的样品订单自动进入客户档案，并与该销售关联
// 规则：
// 1) 客户名称或联系电话已存在 → 不重复建档，只补空缺字段（负责人/联系人/电话/地址/来源）
// 2) 新建时建档人留空（= 共享客户，全公司可见），负责人 = 服务销售经理，来源 = 官网索样
// 3) 未填服务销售经理 → 不建档，由「发样申请」页面提示，人工补填或手工建档
async function autoCreateCrmFromSampleOrder(company, payload, orderNo) {
  const manager = String((payload || {})['服务销售经理'] || '').trim();
  const name = String(company || '').trim();
  if (!manager || !name) return { created: false, reason: !name ? 'no_name' : 'no_manager' };
  await ensureCrmCustomerExtraFields();
  const phone = String((payload || {})['联系电话'] || '').trim();
  const contact = String((payload || {})['收货人'] || '').trim();
  const address = String((payload || {})['收货地址'] || '').trim();
  const now = nowISO();
  const norm = (v) => String(v == null ? '' : v).trim();
  const rows = await lark.listRecords(TABLES.crm_customers);
  // 30 天内同手机号已自动建档：视为重复提交，不再新建，也不改写已有客户（防止竞对反复刷）
  const recent = phone ? rows.find((r) => {
    const f = r.fields || {};
    if (norm(f['联系电话']) !== phone) return false;
    if (norm(f['客户来源']) !== '官网索样') return false;
    const t = Date.parse(f['创建时间'] || '') || 0;
    return t > 0 && Date.now() - t < 30 * 24 * 3600 * 1000;
  }) : null;
  if (recent) return { created: false, reason: 'recent', matched: recent.record_id };
  // 服务销售经理是否对应内部账号（匹配显示名或用户名）：匹配到就把客户归到该账号名下
  let matchedUser = null;
  try {
    if (TABLES.users) {
      const users = await lark.listRecords(TABLES.users);
      matchedUser = users.find((u) => {
        const f = u.fields || {};
        return norm(f['显示名']) === manager || norm(f['用户名']) === manager;
      }) || null;
    }
  } catch (e) { /* 用户表读取失败按未匹配处理，不影响建档 */ }
  const managerMatched = !!matchedUser;
  const creatorUsername = matchedUser ? norm(matchedUser.fields['用户名']) : '';
  const creatorName = matchedUser ? (norm(matchedUser.fields['显示名']) || norm(matchedUser.fields['用户名'])) : '索样自动建档';
  const hit = rows.find((r) => norm(r.fields['客户名称']) === name)
    || (phone ? rows.find((r) => norm(r.fields['联系电话']) === phone) : null);
  if (hit) {
    const patch = {};
    if (!norm(hit.fields['负责人'])) patch['负责人'] = manager;
    if (!norm(hit.fields['联系人']) && contact) patch['联系人'] = contact;
    if (!norm(hit.fields['联系电话']) && phone) patch['联系电话'] = phone;
    if (!norm(hit.fields['地址']) && address) patch['地址'] = address;
    if (!norm(hit.fields['客户来源'])) patch['客户来源'] = '官网索样';
    if (!Object.keys(patch).length) return { created: false, matched: hit.record_id };
    patch['最后编辑人'] = '索样自动建档';
    patch['最后编辑时间'] = now;
    patch['更新时间'] = now;
    await updateRecordSafe(TABLES.crm_customers, hit.record_id, patch);
    await audit('sample_auto', 'crm_customer_update', name, `索样自动补全：${Object.keys(patch).join('、')}`);
    return { created: false, matched: hit.record_id };
  }
  const created = await createRecordSafe(TABLES.crm_customers, {
    客户名称: name,
    联系人: contact,
    联系电话: phone,
    客户来源: '官网索样',
    状态: '潜在',
    负责人: manager,
    地址: address,
    备注: `索样申请自动建档（${orderNo || '无单号'}），服务销售经理 ${manager}${managerMatched ? '' : '（未匹配到系统账号，请核实）'}`.slice(0, 500),
    建档人: creatorUsername,
    建档人姓名: creatorName,
    最后编辑人: '索样自动建档',
    最后编辑时间: now,
    创建时间: now,
    更新时间: now,
  });
  await audit('sample_auto', 'crm_customer_create', name, `索样自动建档：${orderNo || ''}，销售经理 ${manager}`);
  return { created: true, id: created && created.record_id, managerMatched };
}

// 索样自动建档的客户（待核实）：来源=官网索样且由系统自动建档，带跟进次数，便于定期清理
async function listSampleAutoCustomers() {
  await ensureCrmCustomerExtraFields();
  await ensureCrmFollowupTable();
  const rows = await lark.listRecords(TABLES.crm_customers);
  const follows = await lark.listRecords(TABLES.crm_followups);
  const count = new Map();
  follows.forEach((r) => {
    const n = String((r.fields || {})['客户名称'] || '').trim();
    if (n) count.set(n, (count.get(n) || 0) + 1);
  });
  return rows.filter((r) => {
    const f = r.fields || {};
    return String(f['客户来源'] || '').trim() === '官网索样'
      && /索样申请自动建档/.test(String(f['备注'] || ''));
  }).map((r) => {
    const f = r.fields || {};
    const name = String(f['客户名称'] || '').trim();
    return {
      id: r.record_id,
      name,
      contact: String(f['联系人'] || ''),
      phone: String(f['联系电话'] || ''),
      owner: String(f['负责人'] || ''),
      creator: String(f['建档人'] || ''),
      creatorName: String(f['建档人姓名'] || ''),
      status: String(f['状态'] || ''),
      createdAt: String(f['创建时间'] || ''),
      note: String(f['备注'] || ''),
      followCount: count.get(name) || 0,
      unmatched: /未匹配到系统账号/.test(String(f['备注'] || '')),
    };
  }).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}
// 把历史自动建档客户归属到负责人名下：负责人能对上账号、且建档人还空着的，补上建档人
// 补上之后该客户只会出现在这个负责人的「客户档案」里（超管仍可见）
async function assignSampleAutoCustomers(actor) {
  const list = await listSampleAutoCustomers();
  const targets = list.filter((x) => !x.creator && x.owner);
  if (!targets.length) return { updated: 0, unmatched: 0 };
  const norm = (v) => String(v == null ? '' : v).trim();
  let users = [];
  try { users = TABLES.users ? await lark.listRecords(TABLES.users) : []; } catch (e) { users = []; }
  const byName = new Map();
  users.forEach((u) => {
    const f = u.fields || {};
    const username = norm(f['用户名']);
    if (!username) return;
    const entry = { username, name: norm(f['显示名']) || username };
    if (norm(f['显示名'])) byName.set(norm(f['显示名']), entry);
    byName.set(username, entry);
  });
  const now = nowISO();
  let updated = 0;
  let unmatched = 0;
  for (const x of targets) {
    const hit = byName.get(norm(x.owner));
    if (!hit) { unmatched += 1; continue; }
    await updateRecordSafe(TABLES.crm_customers, x.id, {
      建档人: hit.username,
      建档人姓名: hit.name,
      最后编辑人: actor && actor.username,
      最后编辑时间: now,
      更新时间: now,
    });
    updated += 1;
  }
  await audit(actor && actor.username, 'crm_sample_auto_assign', 'sample_auto', `归属 ${updated} 条，未匹配 ${unmatched} 条`);
  return { updated, unmatched };
}
// 清理：只删除「自动建档且没有任何跟进记录」的客户；已跟进的真实客户一律保留
async function cleanupSampleAutoCustomers(actor) {
  const list = await listSampleAutoCustomers();
  const removable = list.filter((x) => x.followCount === 0);
  for (const x of removable) await lark.deleteRecord(TABLES.crm_customers, x.id);
  await audit(actor && actor.username, 'crm_sample_auto_cleanup', 'sample_auto', `清理 ${removable.length} 条，保留 ${list.length - removable.length} 条`);
  return { removed: removable.length, kept: list.length - removable.length };
}

async function listCustomerOrders() {
  // 写入时会精确失效订单表缓存，这里可直接使用短缓存，减少重复整表读取
  const rows = await lark.listRecords(TABLES.orders);
  return rows.sort((a, b) => String(b.fields['提交时间']).localeCompare(String(a.fields['提交时间'])));
}

async function confirmCustomerOrder(actor, recordId) {
  const rec = await lark.getRecord(TABLES.orders, recordId);
  if (!rec) throw new Error('订单不存在');
  return confirmOrderRecord(actor, rec);
}

// 确认订单并生成发货申请（调用方已持有订单记录时复用，避免重复读取）
async function confirmOrderRecord(actor, rec) {
  const f = rec.fields;
  if (f['状态'] !== ORDER_PENDING) throw new Error('该订单已处理，无法重复确认');
  const isSample = f['订单类型'] === '样品';
  const receive = [f['收货人'], f['联系电话'], f['收货地址']].filter(Boolean).join(' ');
  const ship = await createShipRequest(actor, {
    产品名称: f['产品名称'] || (isSample ? '样品' : ''),
    数量: Number(f['数量']) > 0 ? Number(f['数量']) : (isSample ? 1 : 0),
    单位: f['单位'] || (isSample ? '份' : ''),
    客户名称: f['品牌公司'] || '',
    用途: isSample && f['样品说明'] ? `${f['用途'] || ''}（${f['样品说明']}）` : (f['用途'] || ''),
    收货信息: receive,
    申请类型: isSample ? '发样' : '采购发货',
  });
  await updateRecordSafe(TABLES.orders, rec.record_id, {
    状态: ORDER_CONFIRMED,
    处理人: actor.display_name,
    处理时间: nowISO(),
    发货单号: ship['申请单号'],
  });
  await audit(actor.username, 'order_confirm', f['订单号'] || rec.record_id, `转发货申请 ${ship['申请单号']}`);
  return ship;
}

async function completeCustomerOrder(actor, recordId, payload) {
  const rec = await lark.getRecord(TABLES.orders, recordId);
  if (!rec) throw new Error('订单不存在');
  const f = rec.fields;
  // 「样品管理」权限只能处理样品订单，销售订单仍需发货相关权限
  if (actor && !actor.is_super && actor.perms.includes('sample') && !actor.perms.includes('ship_handle')
    && !actor.perms.includes('ship_apply') && String(f['订单类型'] || '') !== '样品') {
    throw new Error('无权限处理销售订单');
  }
  if (f['状态'] === ORDER_SHIPPED) throw new Error('该订单已完成发货');
  if (f['状态'] === ORDER_CANCELED) throw new Error('已取消订单无法发货');
  let ship;
  if (f['状态'] === ORDER_PENDING) {
    ship = await confirmOrderRecord(actor, rec);
  } else if (f['状态'] === ORDER_CONFIRMED && f['发货单号']) {
    const ships = await lark.listRecords(TABLES.shipping);
    const found = ships.find((r) => r.fields['申请单号'] === f['发货单号']);
    if (!found) throw new Error('关联的发货申请不存在');
    ship = { record_id: found.record_id, 申请单号: f['发货单号'] };
  } else {
    throw new Error('订单状态异常，无法发货');
  }
  // 复用已读取的订单记录与刚创建的发货记录，避免发货处理里重复查询
  await handleShipRequest(actor, ship.record_id, payload, { orderRecord: rec, shipRecord: ship.record });
  // 一并保存销售信息（客户/合同金额/付款方式等）：不再依赖前端第二次请求，避免提交超时导致销售信息丢失
  // 发样不涉及销售记录，跳过
  if (f['订单类型'] !== '样品') {
    try {
      await applySalesFromPayload(f, payload, actor.username);
    } catch (e) { console.error('apply sales on complete failed:', e.message); }
  }
  return { ok: true, record_id: ship.record_id, 申请单号: ship['申请单号'] };
}
// 把订单/发货提交里的销售信息（客户名称/合同金额/收货信息/付款方式/付款日期）保存到关联销售记录。
// 关联方式：订单「来源记录ID」→ 销售记录「来源记录ID」；历史订单按 产品+数量+单位+收货地址 匹配未登记记录。
async function applySalesFromPayload(orderFields, payload, actor) {
  if (!TABLES.sales || !payload) return null;
  const keys = ['客户名称', '合同金额', '销售单价', '收货信息', '付款方式', '付款日期'];
  if (!keys.some((k) => payload[k] !== undefined)) return null;
  const o = orderFields || {};
  const rows = await lark.listRecords(TABLES.sales);
  let salesId = '';
  const srcId = String(o['来源记录ID'] || '').trim();
  if (srcId) {
    const hit = rows.find((r) => String((r.fields || {})['来源记录ID'] || '') === srcId);
    if (hit) salesId = hit.record_id;
  }
  if (!salesId) {
    const product = String(o['产品名称'] || '').trim();
    const unit = String(o['单位'] || '').trim();
    const qty = Number(o['数量']) || 0;
    const address = String(o['收货地址'] || '').trim();
    const cands = rows.filter((r) => {
      const s = r.fields || {};
      if (String(s['状态'] || '') === '已登记') return false;
      if (String(s['采购产品名称'] || '').trim() !== product) return false;
      if (String(s['数量单位'] || '').trim() !== unit) return false;
      if ((Number(s['采购数量']) || 0) !== qty) return false;
      if (String(s['收货信息'] || '').trim() !== address) return false;
      return true;
    });
    if (cands.length) salesId = cands[0].record_id;
  }
  if (!salesId) return null;
  const body = {};
  for (const k of keys) if (payload[k] !== undefined) body[k] = payload[k];
  await updateSales(salesId, body, actor);
  return salesId;
}

async function cancelCustomerOrder(actor, recordId, note) {
  const rec = await lark.getRecord(TABLES.orders, recordId);
  if (!rec) throw new Error('订单不存在');
  const f = rec.fields;
  if (f['状态'] === ORDER_SHIPPED) throw new Error('已发货订单无法取消');
  await updateRecordSafe(TABLES.orders, recordId, {
    状态: ORDER_CANCELED,
    处理人: actor.display_name,
    处理时间: nowISO(),
    备注: String(note || ''),
  });
  await audit(actor.username, 'order_cancel', f['订单号'] || recordId, String(note || ''));
  // 上游订单取消 → 下游联动：已生成的发货申请一并取消；由出库自动生成的销售记录一并清除
  let shipCanceled = null;
  let removedSales = 0;
  const shipNo = String(f['发货单号'] || '').trim();
  if (shipNo) {
    try {
      shipCanceled = await cancelShippingByNo(shipNo, actor.username, '源订单已取消，自动取消');
    } catch (e) { console.error('cancel linked shipping on order cancel failed:', e.message); }
  }
  try {
    const srcId = String(f['来源记录ID'] || '').trim();
    if (srcId) {
      removedSales = await deleteSalesBySource(srcId, actor.username, '源订单已取消，自动清除销售记录');
    } else {
      // 历史订单（无来源记录ID）：按 产品+数量+单位+收货地址 匹配尚未填写客户的待处理销售记录
      const rows = await lark.listRecords(TABLES.sales);
      const product = String(f['产品名称'] || '').trim();
      const unit = String(f['单位'] || '').trim();
      const qty = Number(f['数量']) || 0;
      const address = String(f['收货地址'] || '').trim();
      const cands = rows.filter((r) => {
        const s = r.fields || {};
        if (String(s['状态'] || '') === '已登记') return false;
        if (String(s['客户名称'] || '').trim()) return false;
        if (String(s['采购产品名称'] || '').trim() !== product) return false;
        if (String(s['数量单位'] || '').trim() !== unit) return false;
        if ((Number(s['采购数量']) || 0) !== qty) return false;
        if (String(s['收货信息'] || '').trim() !== address) return false;
        return true;
      });
      for (const r of cands) {
        // eslint-disable-next-line no-await-in-loop
        await lark.deleteRecord(TABLES.sales, r.record_id);
        // eslint-disable-next-line no-await-in-loop
        await audit(actor.username, 'sales_del', `sales:${r.record_id}`, '源订单已取消，自动清除待处理销售记录');
        removedSales += 1;
      }
    }
  } catch (e) { console.error('remove linked sales on order cancel failed:', e.message); }
  return { ok: true, shipCanceled, removedSales };
}

// 预留：客户凭订单号 + 手机号查询进度
// 两个条件都必须是完整编码与完整手机号（精确匹配），返回前做脱敏，不返回收货地址
async function queryCustomerOrder(orderNo, phone) {
  const no = normOrderCode(orderNo);
  const p = String(phone == null ? '' : phone).trim();
  if (!no || !p) return null;
  const rows = await lark.listRecords(TABLES.orders);
  const rec = rows.find((r) => normOrderCode((r.fields || {})['订单号']) === no
    && String((r.fields || {})['联系电话'] || '').trim() === p);
  if (!rec) return null;
  const f = rec.fields;
  const out = {
    订单号: f['订单号'],
    订单类型: f['订单类型'],
    状态: f['状态'],
    产品名称: f['产品名称'],
    数量: f['数量'],
    单位: f['单位'],
    收货人: maskCustomerName(f['收货人']),
    提交时间: f['提交时间'],
    发货单号: f['发货单号'] || '',
  };
  // 已生成发货单时，带出承运与物流信息
  if (out.发货单号) {
    try {
      const ships = await lark.listRecords(TABLES.shipping);
      const s = ships.find((x) => x.fields['申请单号'] === out.发货单号);
      if (s) {
        out['承运公司'] = s.fields['承运公司'] || '';
        out['运单号'] = s.fields['运单号'] || '';
        out['发出地点'] = s.fields['发出地点'] || '';
        out['发货时间'] = s.fields['处理时间'] || '';
        out['发货状态'] = s.fields['状态'] || '';
      }
    } catch (e) { /* 物流信息读取失败不影响主流程 */ }
  }
  return out;
}

// 客户自助查询（T1-P1 P0-1：修复订单枚举）
// 口径：
// 1) 只认「完整订单编码」精确匹配（KH/FH + 时间戳），不再用 includes() 做任意子串匹配，
//    输入 KH、FH、日期片段等公共前缀一律查不到订单
// 2) 尾号查询（≥4 位）只在同时提供下单手机号、或已验证的小程序登录身份时允许，
//    且只在「本人订单」范围内做后缀匹配，绝不会匹配到其他客户的记录
// 3) 发货表里的 FH 发样单号同样必须带身份校验（收货信息命中手机号，或该单由本人提交）
// 4) 结果不含收货地址与完整联系电话，收货人一律脱敏
// 5) 查不到统一返回空结果，不暴露订单是否存在；异常查询写入内存记录 + 审计（限频）
function maskCustomerName(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (s.length <= 1) return s;
  return `${s[0]}${'*'.repeat(Math.min(3, s.length - 1))}`;
}
// 异常查询记录的输入一律脱敏，避免日志里再落一份手机号/单号原文
function maskQueryInput(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (/^1[3-9]\d{9}$/.test(s)) return `${s.slice(0, 3)}****${s.slice(-4)}`;
  if (s.length <= 6) return `${s.slice(0, 1)}***`;
  return `${s.slice(0, 3)}***${s.slice(-2)}(${s.length})`;
}
function normOrderCode(v) {
  return String(v == null ? '' : v).replace(/\s+/g, '').toUpperCase();
}
const CUSTOMER_QUERY_LIMIT = 20;
// 编码片段最小长度：低于这个长度视为无效输入（KH / FH / 日期片段都被挡住）
const ORDER_CODE_TAIL_MIN = 4;
const ABNORMAL_QUERY_KEEP = 200;
const abnormalQueries = [];
let abnormalAuditAt = 0;
function listAbnormalQueries() { return abnormalQueries.slice(); }
function recordAbnormalQuery(info) {
  const i = info || {};
  const entry = {
    时间: nowISO(),
    类型: String(i.kind || 'unknown').slice(0, 40),
    来源: String(i.source || '').slice(0, 30),
    IP: String(i.ip || '').slice(0, 64),
    输入: maskQueryInput(i.input),
  };
  abnormalQueries.push(entry);
  if (abnormalQueries.length > ABNORMAL_QUERY_KEEP) {
    abnormalQueries.splice(0, abnormalQueries.length - ABNORMAL_QUERY_KEEP);
  }
  console.warn(`[query-abnormal] ${entry.类型} ${entry.来源} ${entry.IP} ${entry.输入}`);
  // 落审计表：最多每 10 秒一条，避免被刷查询放大写入；只读环境由 lark 层拦截
  if (Date.now() - abnormalAuditAt < 10000) return;
  abnormalAuditAt = Date.now();
  Promise.resolve()
    .then(() => audit('public_query', 'abnormal_query', entry.类型, `${entry.来源} ${entry.IP} ${entry.输入}`))
    .catch(() => {});
}
async function queryCustomerOrders(opts) {
  const o = opts || {};
  const p = String(o.phone == null ? '' : o.phone).trim();
  const q = normOrderCode(o.orderNo);
  // openid 只允许由后端从签名 Token 中取出后传入，客户端直接提交的 openid 不算身份
  const oid = String(o.openid == null ? '' : o.openid).trim();
  const ip = String(o.ip || '');
  const source = String(o.source || '');
  if (!p && !q && !oid) throw new Error('请输入订单号或下单手机号');
  if (p && !/^1[3-9]\d{9}$/.test(p)) {
    recordAbnormalQuery({ kind: 'invalid_phone', input: p, ip, source });
    throw new Error('请输入正确的 11 位手机号');
  }
  if (q && q.length < ORDER_CODE_TAIL_MIN) {
    recordAbnormalQuery({ kind: 'short_code', input: q, ip, source });
    throw new Error('请输入完整订单编码，或同时填写下单手机号');
  }
  const rows = await lark.listRecords(TABLES.orders);
  // 身份过滤：手机号 / 已验证 openid 都是「本人范围」，后续任何匹配都不会越界
  let base = rows;
  if (oid) base = base.filter((r) => String((r.fields || {})['openid'] || '').trim() === oid);
  if (p) base = base.filter((r) => String((r.fields || {})['联系电话'] || '').trim() === p);
  const hasIdentity = !!(p || oid);
  let mine = base;
  if (q) {
    const eq = (v) => normOrderCode(v);
    // 完整编码：只在本人范围内做精确匹配（订单号 / 发货单号）
    mine = base.filter((r) => {
      const f = r.fields || {};
      return eq(f['订单号']) === q || eq(f['发货单号']) === q;
    });
    // 尾号：必须带身份（手机号或已验证登录），且只在本人范围内后缀匹配
    if (!mine.length && hasIdentity) {
      mine = base.filter((r) => {
        const f = r.fields || {};
        const on = eq(f['订单号']);
        const sn = eq(f['发货单号']);
        return (on && on.endsWith(q)) || (sn && sn.endsWith(q));
      });
    }
    if (!mine.length) {
      // 后台「发样历史 / 已发货订单」展示的是发货申请单号（FH 编码），与订单号不同。
      // 这条直查分支同样要求身份校验：手机号命中收货信息，或该单由本人小程序提交
      try {
        const ships = await lark.listRecords(TABLES.shipping);
        const eqNo = (v) => normOrderCode(v);
        let hits = ships.filter((s) => eqNo((s.fields || {})['申请单号']) === q);
        if (!hits.length && hasIdentity) {
          hits = ships.filter((s) => {
            const sn = eqNo((s.fields || {})['申请单号']);
            return sn && sn.endsWith(q);
          });
        }
        const rawHits = hits.length;
        const mineShipNos = oid
          ? new Set(rows.filter((r) => String((r.fields || {})['openid'] || '').trim() === oid)
            .map((r) => String((r.fields || {})['发货单号'] || '').trim()).filter(Boolean))
          : new Set();
        hits = hits.filter((s) => {
          const f = s.fields || {};
          if (p && String(f['收货信息'] || '').includes(p)) return true;
          if (oid && mineShipNos.has(String(f['申请单号'] || '').trim())) return true;
          return false;
        });
        if (hits.length) {
          const list = hits.map((s) => {
            const f = s.fields || {};
            const isSample = String(f['申请类型'] || '').includes('发样');
            return {
              订单号: String(f['申请单号'] || ''),
              订单类型: isSample ? '样品' : (String(f['申请类型'] || '') || '发货'),
              状态: String(f['状态'] || ''),
              品牌公司: String(f['客户名称'] || ''),
              // 发货表没有独立的收货人字段，收货信息含完整地址与电话，一律不返回
              收货人: '',
              产品名称: String(f['产品名称'] || ''),
              样品说明: String(f['备注'] || ''),
              数量: f['数量'] != null && Number(f['数量']) > 0 ? Number(f['数量']) : '',
              单位: String(f['单位'] || ''),
              提交时间: String(f['申请时间'] || ''),
              承运公司: String(f['承运公司'] || ''),
              运单号: String(f['运单号'] || ''),
              发出地点: String(f['发出地点'] || ''),
              发货时间: String(f['完成时间'] || f['处理时间'] || ''),
            };
          }).sort((a, b) => String(b.提交时间).localeCompare(String(a.提交时间)));
          return { orders: list.slice(0, CUSTOMER_QUERY_LIMIT), count: list.length };
        }
        if (rawHits && !hasIdentity) {
          recordAbnormalQuery({ kind: 'identity_required', input: q, ip, source });
          throw new Error('该编码需要同时填写下单手机号才能查询');
        }
      } catch (e) {
        if (/需要同时填写下单手机号/.test(e.message)) throw e;
        // 发货表读取失败按未找到处理
      }
    }
  }
  if (!mine.length) {
    recordAbnormalQuery({ kind: 'not_found', input: q || p, ip, source });
    return { orders: [], count: 0 };
  }
  const shipNos = new Set(mine.map((r) => String(r.fields['发货单号'] || '').trim()).filter(Boolean));
  const byNo = new Map();
  if (shipNos.size) {
    try {
      const ships = await lark.listRecords(TABLES.shipping);
      ships.forEach((s) => {
        const no = String((s.fields || {})['申请单号'] || '').trim();
        if (no && shipNos.has(no)) byNo.set(no, s.fields || {});
      });
    } catch (e) { /* 物流信息读取失败不影响订单本身 */ }
  }
  const orders = mine.map((r) => {
    const f = r.fields || {};
    const s = byNo.get(String(f['发货单号'] || '').trim()) || {};
    return {
      订单号: String(f['订单号'] || ''),
      订单类型: String(f['订单类型'] || ''),
      状态: String(f['状态'] || ''),
      品牌公司: String(f['品牌公司'] || ''),
      收货人: maskCustomerName(f['收货人']),
      产品名称: String(f['产品名称'] || ''),
      样品说明: String(f['样品说明'] || ''),
      数量: f['数量'] != null && Number(f['数量']) > 0 ? Number(f['数量']) : '',
      单位: String(f['单位'] || ''),
      提交时间: String(f['提交时间'] || ''),
      承运公司: String(s['承运公司'] || ''),
      运单号: String(s['运单号'] || ''),
      发出地点: String(s['发出地点'] || ''),
      发货时间: String(s['完成时间'] || s['处理时间'] || ''),
    };
  }).sort((a, b) => String(b.提交时间).localeCompare(String(a.提交时间)));
  return { orders: orders.slice(0, CUSTOMER_QUERY_LIMIT), count: orders.length };
}
// 兼容旧调用：只按手机号查询
async function queryCustomerOrdersByPhone(phone) {
  return queryCustomerOrders({ phone });
}

// ================= 氧芙商城（B2B 原料商城） =================
// 表结构（飞书已创建，字段名与这里保持一致；新增字段需同步两端）
const SHOP_PRODUCT_FIELDS = [
  ['商品编号', 1], ['商品名称', 1], ['分类', 1], ['主图', 1], ['图集', 1], ['简介', 1], ['卖点', 1],
  ['规格', 1], ['包装', 1], ['数量单位', 1], ['起订量', 2], ['排序', 2], ['上架状态', 1], ['库存显示', 1],
  ['创建时间', 1], ['更新时间', 1],
];
const SHOP_PRICE_FIELDS = [['商品编号', 1], ['起订量下限', 2], ['单价', 2], ['客户等级', 1]];
const SHOP_CUSTOMER_FIELDS = [
  ['客户编号', 1], ['手机号', 1], ['密码哈希', 1], ['公司名称', 1], ['联系人', 1], ['营业执照', 1],
  ['审核状态', 1], ['客户等级', 1], ['注册时间', 1], ['审核人', 1], ['审核时间', 1], ['备注', 1], ['地址簿', 1],
];
const SHOP_ORDER_FIELDS = [
  ['订单号', 1], ['客户编号', 1], ['公司名称', 1], ['联系人', 1], ['联系电话', 1], ['收货地址', 1],
  ['商品摘要', 1], ['商品总额', 2], ['状态', 1], ['备注', 1], ['付款水单', 1], ['水单文件名', 1],
  ['付款时间', 1], ['发货单号', 1], ['创建时间', 1], ['更新时间', 1],
  // 幂等键与通知状态：同 request_id 重复提交返回原订单；通知失败不影响已创建订单
  ['请求ID', 1], ['通知状态', 1],
];
const SHOP_ITEM_FIELDS = [['订单号', 1], ['商品编号', 1], ['商品名称', 1], ['规格', 1], ['数量', 2], ['单位', 1], ['单价', 2], ['小计', 2]];

const SHOP_TABLE_META = {
  shop_products: { name: '商城商品', fields: SHOP_PRODUCT_FIELDS },
  shop_prices: { name: '商品价格', fields: SHOP_PRICE_FIELDS },
  shop_customers: { name: '商城客户', fields: SHOP_CUSTOMER_FIELDS },
  shop_orders: { name: '商城订单', fields: SHOP_ORDER_FIELDS },
  shop_items: { name: '商城订单明细', fields: SHOP_ITEM_FIELDS },
};
// 订单状态：待付款 → 待确认收款 → 已付款 → 已发货 → 已完成 / 已取消
const SHOP_UNPAID = '待付款';
const SHOP_PROOF = '待确认收款';
const SHOP_PAID = '已付款';
const SHOP_SHIPPED = '已发货';
const SHOP_DONE = '已完成';
const SHOP_CANCELED = '已取消';
const SHOP_CUSTOMER_PENDING = '待审核';
const SHOP_CUSTOMER_OK = '已通过';
const SHOP_CUSTOMER_REJECT = '已驳回';
const SHOP_CUSTOMER_LEVELS = ['普通', 'VIP', '战略客户'];

const shopTablePromises = {};
// 商城数据表：环境变量优先；缺省时按字典里记录的表 ID 复用，首次访问自动建表（幂等）
function ensureShopTable(key) {
  if (TABLES[key]) return Promise.resolve(TABLES[key]);
  if (!shopTablePromises[key]) {
    shopTablePromises[key] = (async () => {
      const meta = SHOP_TABLE_META[key];
      const saved = TABLES.dict ? await listDict('系统表ID').catch(() => []) : [];
      const hit = (saved || []).find((v) => String(v).startsWith(`${key}:`));
      if (hit) {
        TABLES[key] = String(hit).slice(key.length + 1);
        return TABLES[key];
      }
      const res = await lark.createTable(meta.name, meta.fields.map(([field_name, type]) => ({ field_name, type })));
      if (!res.table_id) throw new Error('未返回 table_id');
      TABLES[key] = res.table_id;
      if (TABLES.dict) await addDict('系统表ID', `${key}:${res.table_id}`, 'system').catch(() => {});
      return TABLES[key];
    })().catch((e) => {
      shopTablePromises[key] = null;
      throw new Error(`商城数据表初始化失败（${SHOP_TABLE_META[key].name}）：${e.message}`);
    });
  }
  return shopTablePromises[key];
}
async function ensureShopTables() {
  await Promise.all(Object.keys(SHOP_TABLE_META).map((k) => ensureShopTable(k)));
}
// 商城订单扩展字段（请求ID / 通知状态）：老表首次下单时自动补齐，失败不影响下单主流程
let shopOrderExtraPromise = null;
function ensureShopOrderExtraFields() {
  if (!TABLES.shop_orders) return Promise.resolve();
  if (!shopOrderExtraPromise) {
    shopOrderExtraPromise = (async () => {
      const existing = new Set(await lark.listFields(TABLES.shop_orders));
      if (!existing.has('请求ID')) await lark.createField(TABLES.shop_orders, '请求ID', 1);
      if (!existing.has('通知状态')) await lark.createField(TABLES.shop_orders, '通知状态', 1);
    })().catch((e) => {
      shopOrderExtraPromise = null;
      throw e;
    });
  }
  return shopOrderExtraPromise;
}

function round2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function genShopOrderNo() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const stamp = d.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  return `SM${stamp}${String(Math.floor(Math.random() * 900) + 100)}`;
}
function genShopCustomerNo() {
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  const stamp = d.toISOString().replace(/[-:TZ.]/g, '').slice(2, 8);
  return `C${stamp}${String(Math.floor(Math.random() * 900) + 100)}`;
}
function genShopProductNo(rows) {
  const used = (rows || []).map((r) => String(r.fields['商品编号'] || '')).filter((v) => /^SP\d+$/.test(v));
  const max = used.reduce((m, v) => Math.max(m, Number(v.slice(2)) || 0), 0);
  return `SP${String(max + 1).padStart(4, '0')}`;
}
// 多值文本（卖点/图集/地址簿）统一用 JSON 存，手工在飞书里编辑时也支持换行/逗号分隔
function parseShopList(v) {
  // 前端有时直接提交数组（地址簿/卖点），此时原样保留，避免数组被当成字符串拆坏
  if (Array.isArray(v)) return v.map((x) => String(x)).filter(Boolean);
  const s = String(v || '').trim();
  if (!s) return [];
  if (s.startsWith('[')) {
    try {
      const a = JSON.parse(s);
      return Array.isArray(a) ? a.map((x) => String(x)).filter(Boolean) : [];
    } catch (_) { return []; }
  }
  return s.split(/[\n,，;；]+/).map((x) => x.trim()).filter(Boolean);
}
function shopTiersOfLevel(tiers, level) {
  const lv = String(level || '').trim();
  const list = (tiers || []).filter((t) => !t.level || t.level === lv);
  return (list.length ? list : (tiers || []).filter((t) => !t.level)).slice().sort((a, b) => a.min - b.min);
}
// 阶梯价：取「起订量下限 ≤ 购买量」中最高的那一档；不足最小档时用最小档
function shopTierPrice(tiers, qty, level) {
  const list = shopTiersOfLevel(tiers, level);
  let hit = null;
  for (const t of list) if (qty >= t.min) hit = t;
  return hit || list[0] || null;
}
function shopProductOfRow(r, tiers) {
  const f = r.fields || {};
  return {
    id: r.record_id,
    code: String(f['商品编号'] || ''),
    name: String(f['商品名称'] || ''),
    category: String(f['分类'] || ''),
    image: String(f['主图'] || ''),
    gallery: parseShopList(f['图集']),
    intro: String(f['简介'] || ''),
    selling: parseShopList(f['卖点']),
    spec: String(f['规格'] || ''),
    pack: String(f['包装'] || ''),
    unit: String(f['数量单位'] || ''),
    minQty: Number(f['起订量']) || 1,
    sort: Number(f['排序']) || 0,
    status: String(f['上架状态'] || '上架'),
    stockMode: String(f['库存显示'] || '自动'),
    tiers: tiers || [],
    createdAt: String(f['创建时间'] || ''),
    updatedAt: String(f['更新时间'] || ''),
  };
}
// 商品目录（含阶梯价）：价格按客户等级过滤后再给前端
async function loadShopCatalog() {
  await ensureShopTables();
  const [pRows, priceRows] = await Promise.all([
    lark.listRecords(TABLES.shop_products),
    lark.listRecords(TABLES.shop_prices),
  ]);
  const tierMap = new Map();
  for (const r of priceRows) {
    const f = r.fields || {};
    const code = String(f['商品编号'] || '').trim();
    const price = Number(f['单价']) || 0;
    if (!code || !(price > 0)) continue;
    const tier = { min: Number(f['起订量下限']) || 1, price: round2(price), level: String(f['客户等级'] || '').trim() };
    if (!tierMap.has(code)) tierMap.set(code, []);
    tierMap.get(code).push(tier);
  }
  for (const arr of tierMap.values()) arr.sort((a, b) => a.min - b.min);
  return pRows
    .map((r) => shopProductOfRow(r, tierMap.get(String(r.fields['商品编号'] || '').trim()) || []))
    .filter((p) => p.code || p.name);
}
// 现货判断：用现有库存聚合（保税仓+上海仓+补充仓 同产品现存 kg>0）
async function shopStockMap() {
  try {
    const stats = await getStatsByLocation();
    const m = new Map();
    for (const s of stats) {
      const name = String(s['产品名称'] || '').trim();
      if (!name) continue;
      m.set(name, round3((m.get(name) || 0) + (Number(s['现存kg']) || 0)));
    }
    return m;
  } catch (e) {
    console.error('shop stock map failed:', e.message);
    return new Map();
  }
}
// 对外商品结构：未登录（withPrice=false）不返回任何价格信息
function shopProductOut(p, opts) {
  const withPrice = !!(opts && opts.withPrice);
  const stock = (opts && opts.stock) || new Map();
  const inStock = p.stockMode && p.stockMode !== '自动' ? /现货/.test(p.stockMode) : (stock.get(p.name) || 0) > 0;
  const out = {
    id: p.id,
    code: p.code,
    name: p.name,
    category: p.category,
    image: p.image,
    gallery: p.gallery,
    intro: p.intro,
    selling: p.selling,
    spec: p.spec,
    pack: p.pack,
    unit: p.unit,
    minQty: p.minQty,
    sort: p.sort,
    status: p.status,
    inStock,
    stockText: p.stockMode && p.stockMode !== '自动' ? p.stockMode : (inStock ? '现货' : '预订'),
    priceVisible: withPrice,
    priceFrom: withPrice && p.tiers.length ? p.tiers[0].price : null,
    tiers: withPrice ? shopTiersOfLevel(p.tiers, opts.level) : [],
  };
  return out;
}
async function listShopProducts(opts) {
  const catalog = await loadShopCatalog();
  const list = catalog.filter((p) => p.status !== '下架');
  const stock = await shopStockMap();
  const out = list.map((p) => shopProductOut(p, { withPrice: opts && opts.withPrice, level: opts && opts.level, stock }));
  return out.sort((a, b) => (a.sort - b.sort) || String(a.name).localeCompare(String(b.name), 'zh'));
}
async function getShopProduct(id, opts) {
  const catalog = await loadShopCatalog();
  const p = catalog.find((x) => x.id === String(id || ''));
  if (!p || p.status === '下架') return null;
  const stock = await shopStockMap();
  return shopProductOut(p, { withPrice: opts && opts.withPrice, level: opts && opts.level, stock });
}

// ---------- 商城客户（注册 / 登录 / 资料） ----------
function shopCustomerOut(rec) {
  const f = rec.fields || {};
  return {
    id: rec.record_id,
    code: String(f['客户编号'] || ''),
    phone: String(f['手机号'] || ''),
    company: String(f['公司名称'] || ''),
    contact: String(f['联系人'] || ''),
    license: String(f['营业执照'] || ''),
    status: String(f['审核状态'] || ''),
    level: String(f['客户等级'] || '普通'),
    note: String(f['备注'] || ''),
    createdAt: String(f['注册时间'] || ''),
    addresses: parseShopList(f['地址簿']),
  };
}
// 商城客户密码规则（2026-12-26 负责人确认）：至少 8 位，且同时含字母和数字
function assertShopPassword(pwd, label) {
  const p = String(pwd || '');
  if (p.length < 8) throw new Error((label || '密码') + '至少 8 位');
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) throw new Error((label || '密码') + '需同时包含字母和数字');
}
async function shopRegister(payload) {
  await ensureShopTables();
  const phone = String(payload['手机号'] || '').trim();
  const password = String(payload['密码'] || '');
  const company = String(payload['公司名称'] || '').trim();
  const contact = String(payload['联系人'] || '').trim();
  const license = String(payload['营业执照'] || '').trim();
  if (!/^1[3-9]\d{9}$/.test(phone)) throw new Error('请填写正确的 11 位手机号码');
  assertShopPassword(password);
  if (company.length < 2) throw new Error('请填写公司名称');
  if (!contact) throw new Error('请填写联系人');
  const rows = await lark.listRecords(TABLES.shop_customers);
  if (rows.some((r) => String(r.fields['手机号'] || '').trim() === phone)) {
    throw new Error('该手机号已注册，请直接登录');
  }
  const rec = await createRecordSafe(TABLES.shop_customers, {
    客户编号: genShopCustomerNo(),
    手机号: phone,
    密码哈希: hashPassword(password),
    公司名称: company,
    联系人: contact,
    营业执照: license,
    审核状态: SHOP_CUSTOMER_PENDING,
    客户等级: '普通',
    注册时间: nowISO(),
    地址簿: '[]',
  });
  await Promise.all([
    notifyUsersWithPerm('shop', {
      类型: '商城客户',
      标题: `新客户注册 ${company}`,
      内容: `${company}（联系人 ${contact}，手机 ${phone}）提交了商城注册申请，请审核。`,
      关联单号: phone,
      关联记录ID: rec.record_id,
    }),
    audit('shop_register', 'shop_customer', phone, company),
  ]);
  return { ok: true, 客户编号: rec.fields['客户编号'], 状态: SHOP_CUSTOMER_PENDING };
}
async function shopLogin(phone, password) {
  await ensureShopTables();
  const p = String(phone || '').trim();
  const rows = await lark.listRecords(TABLES.shop_customers);
  const rec = rows.find((r) => String(r.fields['手机号'] || '').trim() === p);
  if (!rec || !verifyPassword(String(password || ''), rec.fields['密码哈希'])) {
    throw new Error('手机号或密码错误');
  }
  const status = String(rec.fields['审核状态'] || '');
  if (status === SHOP_CUSTOMER_PENDING) throw new Error('账号正在审核中，通过后即可登录');
  if (status === SHOP_CUSTOMER_REJECT) throw new Error('注册申请未通过审核，请联系业务经理');
  return shopCustomerOut(rec);
}
async function getShopCustomer(recordId) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_customers, recordId);
  if (!rec) return null;
  return shopCustomerOut(rec);
}
async function updateShopProfile(recordId, body) {
  await ensureShopTables();
  const fields = {};
  if (body['公司名称'] !== undefined) {
    const v = String(body['公司名称'] || '').trim();
    if (v.length < 2) throw new Error('请填写公司名称');
    fields['公司名称'] = v;
  }
  if (body['联系人'] !== undefined) fields['联系人'] = String(body['联系人'] || '').trim();
  if (body['营业执照'] !== undefined) fields['营业执照'] = String(body['营业执照'] || '').trim();
  if (body['地址簿'] !== undefined) fields['地址簿'] = JSON.stringify(parseShopList(body['地址簿']));
  if (!Object.keys(fields).length) return { ok: true };
  await updateRecordSafe(TABLES.shop_customers, recordId, fields);
  return { ok: true };
}
async function changeShopPassword(recordId, oldPwd, newPwd) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_customers, recordId);
  if (!rec) throw new Error('账号不存在');
  if (!verifyPassword(String(oldPwd || ''), rec.fields['密码哈希'])) throw new Error('原密码不正确');
  assertShopPassword(newPwd, '新密码');
  await updateRecordSafe(TABLES.shop_customers, recordId, { 密码哈希: hashPassword(String(newPwd)) });
  return { ok: true };
}

// ---------- 商城订单（客户侧） ----------
async function listShopOrders(customerCode) {
  await ensureShopTables();
  const rows = await lark.listRecords(TABLES.shop_orders);
  return rows
    .filter((r) => String(r.fields['客户编号'] || '') === String(customerCode || ''))
    .sort((a, b) => String(b.fields['创建时间']).localeCompare(String(a.fields['创建时间'])));
}
async function listShopItems(orderNos, separateOrders) {
  await ensureShopTables();
  const rows = await lark.listRecords(TABLES.shop_items);
  const need = new Set((orderNos || []).map(String));
  const items = rows.filter((r) => (separateOrders ? need.has(String(r.fields['订单号'] || '')) : true));
  const map = new Map();
  for (const r of items) {
    const f = r.fields || {};
    const no = String(f['订单号'] || '');
    if (!map.has(no)) map.set(no, []);
    map.get(no).push({
      id: r.record_id,
      code: String(f['商品编号'] || ''),
      name: String(f['商品名称'] || ''),
      spec: String(f['规格'] || ''),
      qty: Number(f['数量']) || 0,
      unit: String(f['单位'] || ''),
      price: Number(f['单价']) || 0,
      subtotal: Number(f['小计']) || 0,
    });
  }
  return map;
}
function shopOrderOut(rec, items) {
  const f = rec.fields || {};
  return {
    id: rec.record_id,
    no: String(f['订单号'] || ''),
    customerCode: String(f['客户编号'] || ''),
    company: String(f['公司名称'] || ''),
    contact: String(f['联系人'] || ''),
    phone: String(f['联系电话'] || ''),
    address: String(f['收货地址'] || ''),
    summary: String(f['商品摘要'] || ''),
    total: round2(f['商品总额']),
    status: String(f['状态'] || ''),
    note: String(f['备注'] || ''),
    hasProof: !!String(f['付款水单'] || ''),
    proofFileName: String(f['水单文件名'] || ''),
    paidAt: String(f['付款时间'] || ''),
    shipNo: String(f['发货单号'] || ''),
    createdAt: String(f['创建时间'] || ''),
    updatedAt: String(f['更新时间'] || ''),
    items: items || [],
  };
}
async function getShopOrder(orderId, customerCode) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_orders, orderId);
  if (!rec) return null;
  if (customerCode !== undefined && String(rec.fields['客户编号'] || '') !== String(customerCode)) return null;
  const map = await listShopItems([rec.fields['订单号']], true);
  return shopOrderOut(rec, map.get(String(rec.fields['订单号'] || '')) || []);
}
// 我的订单列表（带商品明细）
async function shopOrdersWithItems(customerCode) {
  const rows = await listShopOrders(customerCode);
  const map = await listShopItems(rows.map((r) => r.fields['订单号']), true);
  return rows.map((r) => shopOrderOut(r, map.get(String(r.fields['订单号'] || '')) || []));
}
// 读取付款水单文件（客户只能读自己的订单）
async function readShopProof(orderId, customerCode) {
  const order = await getShopOrder(orderId, customerCode);
  if (!order || !order.hasProof) return null;
  const info = await getShopProof(orderId);
  if (!info) return null;
  const buf = await lark.downloadMedia(info.token);
  return { name: info.name, buf };
}
// 商城订单幂等：同 request_id 重复提交返回原订单号（与客户订单同一套规则）
const shopRequestCache = new Map();
const shopRequestPending = new Map();
async function findShopOrderByRequestId(requestId) {
  if (!requestId || !TABLES.shop_orders) return null;
  const cached = shopRequestCache.get(requestId);
  if (cached) return cached;
  const rows = await lark.listRecords(TABLES.shop_orders);
  const rec = rows.find((r) => String((r.fields || {})['请求ID'] || '').trim() === requestId);
  if (!rec) return null;
  const hit = { 订单号: String(rec.fields['订单号'] || ''), record_id: rec.record_id, 金额: Number(rec.fields['商品总额']) || 0 };
  rememberRequest(shopRequestCache, requestId, hit);
  return hit;
}
async function createShopOrder(customer, payload) {
  await ensureShopTables();
  if (String(customer.status || '') !== SHOP_CUSTOMER_OK) throw new Error('账号尚未通过审核，暂不能下单');
  const receiver = String(payload['收货人'] || '').trim();
  const phone = String(payload['联系电话'] || '').trim();
  const address = String(payload['收货地址'] || '').trim();
  const note = String(payload['备注'] || '').trim();
  const requestId = normalizeRequestId(payload.request_id || payload['请求ID'] || '');
  if (!receiver) throw new Error('请填写收货人');
  if (!/^1[3-9]\d{9}$/.test(phone)) throw new Error('请填写正确的 11 位手机号码');
  if (address.length < 5) throw new Error('请填写完整的收货地址');
  const items = Array.isArray(payload.items) ? payload.items : [];
  if (!items.length) throw new Error('购物车是空的，请先选择商品');

  const create = async () => {
    if (requestId) {
      const dup = await findShopOrderByRequestId(requestId);
      if (dup) {
        return { ok: true, id: dup.record_id, 订单号: dup['订单号'], 金额: dup.金额, duplicated: true };
      }
    }
    const catalog = await loadShopCatalog();
    const level = String(customer.level || '');
    const lines = [];
    for (const it of items) {
      const p = catalog.find((x) => x.id === String(it.id || '') || (it.code && x.code === String(it.code)));
      if (!p || p.status === '下架') throw new Error('商品已下架或不存在，请刷新后重试');
      const qty = Math.floor(Number(it.qty) || 0);
      if (qty <= 0) throw new Error(`「${p.name}」数量不正确`);
      if (qty < p.minQty) throw new Error(`「${p.name}」起订量为 ${p.minQty}${p.unit}`);
      const tier = shopTierPrice(p.tiers, qty, level);
      if (!tier || !(tier.price > 0)) throw new Error(`「${p.name}」暂未开放价格，请联系业务经理`);
      lines.push({
        订单号: '',
        商品编号: p.code,
        商品名称: p.name,
        规格: p.spec,
        数量: qty,
        单位: p.unit,
        单价: tier.price,
        小计: round2(tier.price * qty),
      });
    }
    const total = round2(lines.reduce((s, l) => s + l.小计, 0));
    const orderNo = genShopOrderNo();
    const summary = lines.map((l) => `${l.商品名称}×${l.数量}${l.单位}`).join('；');
    try { await ensureShopOrderExtraFields(); } catch (e) { console.error('ensure shop order extra fields failed:', e.message); }
    const fields = {
      订单号: orderNo,
      客户编号: String(customer.code || ''),
      公司名称: String(customer.company || ''),
      联系人: receiver,
      联系电话: phone,
      收货地址: address,
      商品摘要: summary,
      商品总额: total,
      状态: SHOP_UNPAID,
      备注: note,
      创建时间: nowISO(),
      更新时间: nowISO(),
    };
    if (requestId) fields['请求ID'] = requestId;
    const rec = await createRecordSafe(TABLES.shop_orders, fields);
    if (requestId) rememberRequest(shopRequestCache, requestId, { 订单号: orderNo, record_id: rec.record_id, 金额: total });
    // 明细必须写入（缺行就是错账）；通知与日志失败不能反过来说「下单失败」
    await lark.batchCreate(TABLES.shop_items, lines.map((l) => ({ ...l, 订单号: orderNo })));
    let notified = true;
    try {
      await notifyUsersWithPerm('shop', {
        类型: '商城订单',
        标题: `新商城订单 ${orderNo}`,
        内容: `${customer.company || ''} 下单：${summary}，合计 ¥${total}，联系人 ${receiver} ${phone}。`,
        关联单号: orderNo,
        关联记录ID: rec.record_id,
      });
    } catch (e) {
      notified = false;
      console.error(`shop order notify failed (${orderNo}):`, e.message);
    }
    try {
      await updateRecordSafe(TABLES.shop_orders, rec.record_id, { 通知状态: notified ? '已通知' : '待补发' });
    } catch (e) { console.error(`shop order notify status write failed (${orderNo}):`, e.message); }
    try {
      await audit('shop_customer', 'shop_order', orderNo, `${customer.company || ''} ¥${total}${notified ? '' : '（通知失败待补发）'}`);
    } catch (e) { console.error('shop order audit failed:', e.message); }
    return { ok: true, id: rec.record_id, 订单号: orderNo, 金额: total, notified };
  };

  if (!requestId) return create();
  const running = shopRequestPending.get(requestId);
  if (running) return running;
  const task = create().finally(() => { shopRequestPending.delete(requestId); });
  shopRequestPending.set(requestId, task);
  return task;
}
// 客户上传付款水单（原始文件字节流）
async function uploadShopProof(customerCode, orderId, fileName, buf, contentType) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_orders, orderId);
  if (!rec) throw new Error('订单不存在');
  if (String(rec.fields['客户编号'] || '') !== String(customerCode)) throw new Error('订单不存在');
  const status = String(rec.fields['状态'] || '');
  if (status !== SHOP_UNPAID && status !== SHOP_PROOF) throw new Error('该订单当前状态无需上传付款凭证');
  const fileToken = await lark.uploadMedia(fileName, buf, contentType);
  await updateRecordSafe(TABLES.shop_orders, orderId, {
    付款水单: fileToken,
    水单文件名: fileName,
    状态: SHOP_PROOF,
    更新时间: nowISO(),
  });
  await Promise.all([
    notifyUsersWithPerm('shop', {
      类型: '商城订单',
      标题: `客户已上传水单 ${rec.fields['订单号'] || ''}`,
      内容: `${rec.fields['公司名称'] || ''} 已上传付款水单，请核对到账后确认收款。`,
      关联单号: String(rec.fields['订单号'] || ''),
      关联记录ID: orderId,
    }),
    audit('shop_customer', 'shop_proof', String(rec.fields['订单号'] || orderId), fileName),
  ]);
  return { ok: true };
}
async function getShopProof(orderId) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_orders, orderId);
  if (!rec) return null;
  const token = String(rec.fields['付款水单'] || '');
  if (!token) return null;
  return { token, name: String(rec.fields['水单文件名'] || '付款水单'), orderNo: String(rec.fields['订单号'] || '') };
}
async function cancelShopOrderByCustomer(customerCode, orderId) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_orders, orderId);
  if (!rec) throw new Error('订单不存在');
  if (String(rec.fields['客户编号'] || '') !== String(customerCode)) throw new Error('订单不存在');
  const status = String(rec.fields['状态'] || '');
  if (status !== SHOP_UNPAID && status !== SHOP_PROOF) throw new Error('已进入发货流程的订单无法自行取消，请联系业务经理');
  await updateRecordSafe(TABLES.shop_orders, orderId, { 状态: SHOP_CANCELED, 更新时间: nowISO() });
  await audit('shop_customer', 'shop_order_cancel', String(rec.fields['订单号'] || orderId), '');
  return { ok: true };
}

// ---------- 商城后台（商品 / 订单 / 客户） ----------
async function adminListShopProducts() {
  const catalog = await loadShopCatalog();
  const stock = await shopStockMap();
  const out = catalog.map((p) => ({
    ...shopProductOut(p, { withPrice: true, stock }),
    tiers: p.tiers,
    stockMode: p.stockMode,
  }));
  return out.sort((a, b) => (a.sort - b.sort) || String(a.name).localeCompare(String(b.name), 'zh'));
}
function shopProductFields(body) {
  const fields = {};
  const textKeys = ['商品名称', '分类', '主图', '简介', '规格', '包装', '数量单位', '上架状态', '库存显示'];
  for (const k of textKeys) if (body[k] !== undefined) fields[k] = String(body[k] || '').trim();
  if (body['图集'] !== undefined) fields['图集'] = JSON.stringify(parseShopList(body['图集']));
  if (body['卖点'] !== undefined) fields['卖点'] = JSON.stringify(parseShopList(body['卖点']));
  if (body['起订量'] !== undefined) fields['起订量'] = Math.max(1, Number(body['起订量']) || 1);
  if (body['排序'] !== undefined) fields['排序'] = Number(body['排序']) || 0;
  if (fields['商品名称'] !== undefined && !fields['商品名称']) throw new Error('请填写商品名称');
  if (fields['数量单位'] !== undefined && !fields['数量单位']) throw new Error('请填写数量单位（如 袋/包/箱）');
  return fields;
}
// 阶梯价：先删掉该商品旧价格再批量写入，保证编辑后价格表只留当前档位
async function saveShopPrices(code, tiers) {
  if (!Array.isArray(tiers)) return;
  const rows = await lark.listRecords(TABLES.shop_prices);
  const old = rows.filter((r) => String(r.fields['商品编号'] || '').trim() === String(code));
  if (old.length) await lark.batchDelete(TABLES.shop_prices, old.map((r) => r.record_id));
  const list = tiers
    .map((t) => ({ min: Math.max(1, Number(t.min) || 1), price: round2(Number(t.price) || 0), level: String(t.level || '').trim() }))
    .filter((t) => t.price > 0);
  if (list.length) {
    await lark.batchCreate(TABLES.shop_prices, list.map((t) => ({
      商品编号: code, 起订量下限: t.min, 单价: t.price, 客户等级: t.level,
    })));
  }
}
async function adminSaveShopProduct(actor, id, body) {
  await ensureShopTables();
  const fields = shopProductFields(body || {});
  if (id) {
    fields['更新时间'] = nowISO();
    await updateRecordSafe(TABLES.shop_products, id, fields);
    const rec = await lark.getRecord(TABLES.shop_products, id);
    if (body && body['价格'] !== undefined) await saveShopPrices(String(rec.fields['商品编号'] || ''), body['价格']);
    await audit(actor.username, 'shop_product_update', String(rec.fields['商品名称'] || id), '');
    return { ok: true, id };
  }
  if (!fields['商品名称']) throw new Error('请填写商品名称');
  if (!fields['数量单位']) throw new Error('请填写数量单位（如 袋/包/箱）');
  const rows = await lark.listRecords(TABLES.shop_products);
  fields['商品编号'] = genShopProductNo(rows);
  fields['上架状态'] = fields['上架状态'] || '上架';
  fields['库存显示'] = fields['库存显示'] || '自动';
  fields['创建时间'] = nowISO();
  fields['更新时间'] = nowISO();
  const rec = await createRecordSafe(TABLES.shop_products, fields);
  if (body && body['价格'] !== undefined) await saveShopPrices(fields['商品编号'], body['价格']);
  await audit(actor.username, 'shop_product_create', fields['商品名称'], fields['商品编号']);
  return { ok: true, id: rec.record_id, 商品编号: fields['商品编号'] };
}
async function adminDeleteShopProduct(actor, id) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_products, id);
  if (!rec) throw new Error('商品不存在');
  const code = String(rec.fields['商品编号'] || '');
  await lark.deleteRecord(TABLES.shop_products, id);
  if (code) await saveShopPrices(code, []);
  await audit(actor.username, 'shop_product_delete', String(rec.fields['商品名称'] || id), code);
  return { ok: true };
}
async function adminListShopOrders() {
  await ensureShopTables();
  const rows = await lark.listRecords(TABLES.shop_orders);
  const map = await listShopItems(rows.map((r) => r.fields['订单号']), true);
  return rows
    .sort((a, b) => String(b.fields['创建时间']).localeCompare(String(a.fields['创建时间'])))
    .map((r) => shopOrderOut(r, map.get(String(r.fields['订单号'] || '')) || []));
}
async function adminConfirmShopPayment(actor, orderId) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_orders, orderId);
  if (!rec) throw new Error('订单不存在');
  const status = String(rec.fields['状态'] || '');
  if (status !== SHOP_PROOF && status !== SHOP_UNPAID) throw new Error('该订单当前状态无法确认收款');
  await updateRecordSafe(TABLES.shop_orders, orderId, { 状态: SHOP_PAID, 付款时间: nowISO(), 更新时间: nowISO() });
  await audit(actor.username, 'shop_confirm_payment', String(rec.fields['订单号'] || orderId), `¥${round2(rec.fields['商品总额'])}`);
  return { ok: true };
}
// 转发货：逐条明细生成发货申请（复用现有发货链路：待处理发货需求 → 发货 → 出库扣库存）
async function adminShipShopOrder(actor, orderId) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_orders, orderId);
  if (!rec) throw new Error('订单不存在');
  const status = String(rec.fields['状态'] || '');
  if (status !== SHOP_PAID) throw new Error('只有「已付款」的订单可以转发货');
  const f = rec.fields;
  const map = await listShopItems([f['订单号']], true);
  const items = map.get(String(f['订单号'] || '')) || [];
  if (!items.length) throw new Error('订单没有商品明细，无法转发货');
  const receive = [f['联系人'], f['联系电话'], f['收货地址']].filter(Boolean).join(' ');
  // 多商品订单：各商品发货申请并行创建，避免逐条串行拖慢后台操作
  const ships = await Promise.all(items.map((it) => createShipRequest(actor, {
    产品名称: it.name,
    数量: it.qty,
    单位: it.unit,
    客户名称: f['公司名称'] || '',
    用途: '销售',
    收货信息: receive,
    申请类型: '采购发货',
  })));
  const shipNos = ships.map((s) => s['申请单号']);
  await updateRecordSafe(TABLES.shop_orders, orderId, { 状态: SHOP_SHIPPED, 发货单号: shipNos.join(','), 更新时间: nowISO() });
  await audit(actor.username, 'shop_ship', String(f['订单号'] || orderId), shipNos.join(','));
  return { ok: true, 发货单号: shipNos.join(',') };
}
async function adminFinishShopOrder(actor, orderId) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_orders, orderId);
  if (!rec) throw new Error('订单不存在');
  if (String(rec.fields['状态'] || '') !== SHOP_SHIPPED) throw new Error('只有「已发货」的订单可以标记完成');
  await updateRecordSafe(TABLES.shop_orders, orderId, { 状态: SHOP_DONE, 更新时间: nowISO() });
  await audit(actor.username, 'shop_order_done', String(rec.fields['订单号'] || orderId), '');
  return { ok: true };
}
async function adminCancelShopOrder(actor, orderId, note) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_orders, orderId);
  if (!rec) throw new Error('订单不存在');
  const status = String(rec.fields['状态'] || '');
  if (status === SHOP_SHIPPED || status === SHOP_DONE) throw new Error('已发货/已完成的订单无法取消');
  await updateRecordSafe(TABLES.shop_orders, orderId, {
    状态: SHOP_CANCELED,
    备注: String(note || rec.fields['备注'] || ''),
    更新时间: nowISO(),
  });
  await audit(actor.username, 'shop_order_cancel', String(rec.fields['订单号'] || orderId), String(note || ''));
  return { ok: true };
}
async function adminListShopCustomers() {
  await ensureShopTables();
  const rows = await lark.listRecords(TABLES.shop_customers);
  return rows
    .sort((a, b) => String(b.fields['注册时间']).localeCompare(String(a.fields['注册时间'])))
    .map(shopCustomerOut);
}
async function adminReviewShopCustomer(actor, id, approve, note) {
  await ensureShopTables();
  const rec = await lark.getRecord(TABLES.shop_customers, id);
  if (!rec) throw new Error('客户不存在');
  const fields = {
    审核状态: approve ? SHOP_CUSTOMER_OK : SHOP_CUSTOMER_REJECT,
    审核人: actor.display_name || actor.username,
    审核时间: nowISO(),
  };
  if (note !== undefined) fields['备注'] = String(note || '');
  await updateRecordSafe(TABLES.shop_customers, id, fields);
  await audit(actor.username, approve ? 'shop_customer_approve' : 'shop_customer_reject', String(rec.fields['公司名称'] || id), String(rec.fields['手机号'] || ''));
  return { ok: true };
}
async function adminUpdateShopCustomer(actor, id, body) {
  await ensureShopTables();
  const fields = {};
  if (body['客户等级'] !== undefined) fields['客户等级'] = String(body['客户等级'] || '普通');
  if (body['备注'] !== undefined) fields['备注'] = String(body['备注'] || '');
  if (body['新密码'] !== undefined && String(body['新密码'] || '')) {
    assertShopPassword(body['新密码'], '新密码');
    fields['密码哈希'] = hashPassword(String(body['新密码']));
  }
  if (!Object.keys(fields).length) return { ok: true };
  await updateRecordSafe(TABLES.shop_customers, id, fields);
  await audit(actor.username, 'shop_customer_update', id, Object.keys(fields).join(','));
  return { ok: true };
}

// ---------- 官网产品中心（系列 / 产品） ----------
const WEBSITE_PRODUCT_FIELDS = [
  ['产品编码', 1], ['系列编码', 1], ['中文名称', 1], ['英文名称', 1], ['中文标签', 1], ['英文标签', 1],
  ['中文储运', 1], ['英文储运', 1], ['主图', 1], ['图片文件', 1], ['图片附件', 17], ['主色', 1], ['辅色', 1],
  ['中文规格', 1], ['英文规格', 1], ['中文配料', 1], ['英文配料', 1], ['中文贮存', 1], ['英文贮存', 1],
  ['中文观感', 1], ['英文观感', 1], ['中文风味', 1], ['英文风味', 1], ['应用方向', 1],
  ['排序', 2], ['上架状态', 1], ['创建时间', 1], ['更新时间', 1],
];
const WEBSITE_SERIES_FIELDS = [
  ['系列编码', 1], ['中文名称', 1], ['英文名称', 1], ['英文标题', 1], ['中文描述', 1], ['英文描述', 1],
  ['主色', 1], ['辅色', 1], ['排序', 2], ['上架状态', 1], ['创建时间', 1], ['更新时间', 1],
];
const WEBSITE_TABLE_META = {
  website_products: { name: '官网产品', fields: WEBSITE_PRODUCT_FIELDS },
  website_series: { name: '官网产品系列', fields: WEBSITE_SERIES_FIELDS },
};
const websiteTablePromises = {};

function localizedField(zh, en) { return { zh: String(zh || ''), en: String(en || '') }; }
function normalizeCatalogColor(value, fallback) {
  const color = String(value || '').trim();
  if (!color) return fallback;
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('颜色请使用 6 位十六进制值，如 #4C1050');
  return color.toUpperCase();
}
function normalizeCatalogImage(value) {
  const image = String(value || '').trim();
  if (!image) return '';
  if (/^https:\/\/[^\s<>]+$/i.test(image)) return image;
  const rel = image.replace(/^\//, '');
  if (rel.includes('..') || rel.includes('\\') || !/^assets\/[^?#<>]+\.(?:jpe?g|png|webp)$/i.test(rel)) {
    throw new Error('图片请选择素材库文件，或填写 https:// 图片地址');
  }
  return `/${rel}`;
}
function parseCatalogApps(value) {
  if (value === undefined || value === null) return [];
  let list = value;
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) return [];
    if (text.startsWith('[')) {
      try { list = JSON.parse(text); } catch (_) { throw new Error('应用方向格式不正确'); }
    } else list = text.split(/\n+/);
  }
  if (!Array.isArray(list)) throw new Error('应用方向格式不正确');
  return list.map((item) => {
    if (item && typeof item === 'object') return { zh: String(item.zh || '').trim(), en: String(item.en || '').trim() };
    const parts = String(item || '').split('|');
    return { zh: String(parts[0] || '').trim(), en: String(parts.slice(1).join('|') || '').trim() };
  }).filter((item) => item.zh || item.en).slice(0, 30);
}
function normalizeCatalogStatus(value) {
  const status = String(value || '').trim();
  if (status !== '上架' && status !== '下架') throw new Error('上架状态只能选择上架或下架');
  return status;
}
function websiteProductFields(body) {
  const fields = {};
  const textKeys = [
    '系列编码', '中文名称', '英文名称', '中文标签', '英文标签', '中文储运', '英文储运',
    '中文规格', '英文规格', '中文配料', '英文配料', '中文贮存', '英文贮存',
    '中文观感', '英文观感', '中文风味', '英文风味',
  ];
  for (const key of textKeys) {
    if (body[key] === undefined) continue;
    const value = String(body[key] || '').trim();
    if (value.length > 10000) throw new Error(`${key}内容过长`);
    fields[key] = value;
  }
  if (body['主图'] !== undefined) fields['主图'] = normalizeCatalogImage(body['主图']);
  if (body['主色'] !== undefined) fields['主色'] = normalizeCatalogColor(body['主色'], '#4C1050');
  if (body['辅色'] !== undefined) fields['辅色'] = normalizeCatalogColor(body['辅色'], '#2A0726');
  if (body['应用方向'] !== undefined) fields['应用方向'] = JSON.stringify(parseCatalogApps(body['应用方向']));
  if (body['排序'] !== undefined) {
    const sort = Number(body['排序']);
    if (!Number.isFinite(sort)) throw new Error('排序必须是数字');
    fields['排序'] = Math.max(-999999, Math.min(999999, sort));
  }
  if (body['上架状态'] !== undefined) fields['上架状态'] = normalizeCatalogStatus(body['上架状态']);
  if (fields['中文名称'] !== undefined && !fields['中文名称']) throw new Error('请填写产品中文名称');
  if (fields['系列编码'] !== undefined && !fields['系列编码']) throw new Error('请选择所属系列');
  return fields;
}
function websiteSeriesFields(body) {
  const fields = {};
  const textKeys = ['系列编码', '中文名称', '英文名称', '英文标题', '中文描述', '英文描述'];
  for (const key of textKeys) {
    if (body[key] === undefined) continue;
    const value = String(body[key] || '').trim();
    if (value.length > 10000) throw new Error(`${key}内容过长`);
    fields[key] = value;
  }
  if (fields['系列编码'] !== undefined && !/^[a-z0-9][a-z0-9_-]{0,31}$/.test(fields['系列编码'])) {
    throw new Error('系列编码需为 1-32 位小写字母、数字、连字符或下划线');
  }
  if (fields['中文名称'] !== undefined && !fields['中文名称']) throw new Error('请填写系列中文名称');
  if (body['主色'] !== undefined) fields['主色'] = normalizeCatalogColor(body['主色'], '#2E5B32');
  if (body['辅色'] !== undefined) fields['辅色'] = normalizeCatalogColor(body['辅色'], '#17301A');
  if (body['排序'] !== undefined) {
    const sort = Number(body['排序']);
    if (!Number.isFinite(sort)) throw new Error('排序必须是数字');
    fields['排序'] = Math.max(-999999, Math.min(999999, sort));
  }
  if (body['上架状态'] !== undefined) fields['上架状态'] = normalizeCatalogStatus(body['上架状态']);
  return fields;
}
function websiteProductImageUrl(recordId, token) {
  const v = String(token || '').slice(-8).replace(/[^a-zA-Z0-9]/g, '');
  return `/api/public/product-image/${encodeURIComponent(recordId)}${v ? `?v=${v}` : ''}`;
}
function websiteProductOfRow(row) {
  const f = row.fields || {};
  const imageToken = String(f['图片文件'] || '');
  return {
    id: row.record_id,
    code: String(f['产品编码'] || ''),
    series: String(f['系列编码'] || ''),
    name: localizedField(f['中文名称'], f['英文名称']),
    label: localizedField(f['中文标签'], f['英文标签']),
    temp: localizedField(f['中文储运'], f['英文储运']),
    colors: [String(f['主色'] || '#4C1050'), String(f['辅色'] || '#2A0726')],
    spec: localizedField(f['中文规格'], f['英文规格']),
    ing: localizedField(f['中文配料'], f['英文配料']),
    store: localizedField(f['中文贮存'], f['英文贮存']),
    look: localizedField(f['中文观感'], f['英文观感']),
    flavor: localizedField(f['中文风味'], f['英文风味']),
    apps: parseCatalogApps(f['应用方向']),
    img: imageToken ? websiteProductImageUrl(row.record_id, imageToken) : String(f['主图'] || ''),
    sort: Number(f['排序']) || 0,
    status: String(f['上架状态'] || '上架'),
    updatedAt: String(f['更新时间'] || ''),
  };
}
function websiteSeriesOfRow(row) {
  const f = row.fields || {};
  return {
    id: String(f['系列编码'] || ''),
    recordId: row.record_id,
    name: localizedField(f['中文名称'], f['英文名称']),
    eyebrow: String(f['英文标题'] || ''),
    desc: localizedField(f['中文描述'], f['英文描述']),
    colors: [String(f['主色'] || '#2E5B32'), String(f['辅色'] || '#17301A')],
    sort: Number(f['排序']) || 0,
    status: String(f['上架状态'] || '上架'),
    updatedAt: String(f['更新时间'] || ''),
  };
}
function websiteProductSeedFields(product, index) {
  const pairKeys = { name: '名称', label: '标签', temp: '储运', spec: '规格', ing: '配料', store: '贮存', look: '观感', flavor: '风味' };
  const fields = {
    产品编码: `WP${String(index + 1).padStart(4, '0')}`,
    系列编码: product.series,
    主图: product.img || '',
    主色: product.colors[0],
    辅色: product.colors[1],
    应用方向: JSON.stringify(product.apps || []),
    排序: product.sort,
    上架状态: '上架',
    创建时间: nowISO(),
    更新时间: nowISO(),
  };
  for (const [key, label] of Object.entries(pairKeys)) {
    fields[`中文${label}`] = String((product[key] && product[key].zh) || '');
    fields[`英文${label}`] = String((product[key] && product[key].en) || '');
  }
  return fields;
}
function websiteSeriesSeedFields(series) {
  return {
    系列编码: series.id,
    中文名称: series.name.zh,
    英文名称: series.name.en,
    英文标题: series.eyebrow,
    中文描述: series.desc.zh,
    英文描述: series.desc.en,
    主色: series.colors[0],
    辅色: series.colors[1],
    排序: series.sort,
    上架状态: '上架',
    创建时间: nowISO(),
    更新时间: nowISO(),
  };
}
function ensureWebsiteTable(key) {
  if (TABLES[key]) return Promise.resolve(TABLES[key]);
  if (!websiteTablePromises[key]) {
    websiteTablePromises[key] = (async () => {
      const meta = WEBSITE_TABLE_META[key];
      const saved = TABLES.dict ? await listDict('系统表ID').catch(() => []) : [];
      const hit = (saved || []).find((value) => String(value).startsWith(`${key}:`));
      if (hit) {
        TABLES[key] = String(hit).slice(key.length + 1);
        return TABLES[key];
      }
      if (process.env.ALLOW_TABLE_AUTO_CREATE !== '1') {
        throw new Error(`缺少 ${key} 表配置；自动建表未显式开启`);
      }
      const res = await lark.createTable(meta.name, meta.fields.map(([field_name, type]) => ({ field_name, type })));
      if (!res.table_id) throw new Error('未返回 table_id');
      TABLES[key] = res.table_id;
      if (TABLES.dict) await addDict('系统表ID', `${key}:${res.table_id}`, 'system').catch(() => {});
      const seedFields = key === 'website_products'
        ? catalogSeed.PRODUCTS.map(websiteProductSeedFields)
        : catalogSeed.SERIES.map(websiteSeriesSeedFields);
      await lark.batchCreate(res.table_id, seedFields);
      return res.table_id;
    })().catch((error) => {
      websiteTablePromises[key] = null;
      throw new Error(`官网内容表初始化失败（${WEBSITE_TABLE_META[key].name}）：${error.message}`);
    });
  }
  return websiteTablePromises[key];
}
async function ensureWebsiteTables() {
  await Promise.all(Object.keys(WEBSITE_TABLE_META).map(ensureWebsiteTable));
}
// ---------- 官网产品图片：本地上传，存飞书附件后由公开只读地址访问 ----------
// 说明：产品图片是公开营销素材，不走 T4 敏感附件开关（UPLOADS_ENABLED）；
// 但仍强制 JPG / PNG / WebP、5MB 上限与真实文件签名校验，并由上传并发闸门兜住内存峰值。
const PRODUCT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const PRODUCT_IMAGE_EXTS = ['.jpg', '.jpeg', '.png', '.webp'];
function assertProductImage(fileName, contentType, buf) {
  const name = String(fileName || '');
  const ext = (name.match(/\.[^.]+$/) || [''])[0].toLowerCase();
  if (!PRODUCT_IMAGE_EXTS.includes(ext)) throw new Error('产品图片仅支持 JPG / PNG / WebP');
  if (!buf || !buf.length) throw new Error('请选择要上传的图片文件');
  if (buf.length > PRODUCT_IMAGE_MAX_BYTES) throw new Error('产品图片不能超过 5MB');
  security.assertUpload(name, contentType, buf.length, buf);
  if (security.sniffType(buf) === 'pdf') throw new Error('产品图片仅支持 JPG / PNG / WebP');
}
const websiteImageFieldPromises = {};
function ensureWebsiteProductImageFields() {
  if (!websiteImageFieldPromises.img) {
    websiteImageFieldPromises.img = (async () => {
      await ensureWebsiteTable('website_products');
      const existing = new Set(await lark.listFields(TABLES.website_products));
      if (!existing.has('图片文件')) await lark.createField(TABLES.website_products, '图片文件', 1);
      if (!existing.has('图片附件')) await lark.createField(TABLES.website_products, '图片附件', 17);
    })().catch((error) => {
      websiteImageFieldPromises.img = null;
      throw new Error(`产品图片字段初始化失败：${error.message}`);
    });
  }
  return websiteImageFieldPromises.img;
}
async function saveWebsiteProductImage(actor, id, fileName, contentType, buf) {
  assertProductImage(fileName, contentType, buf);
  await ensureWebsiteProductImageFields();
  const rec = await lark.getRecord(TABLES.website_products, id);
  if (!rec) throw new Error('产品不存在');
  const mime = security.sniffType(buf) === 'png' ? 'image/png'
    : security.sniffType(buf) === 'webp' ? 'image/webp' : 'image/jpeg';
  const token = await lark.uploadMedia(fileName, buf, mime);
  const img = websiteProductImageUrl(id, token);
  await updateRecordSafe(TABLES.website_products, id, {
    图片文件: token,
    图片附件: [{ file_token: token }],
    主图: img,
    更新时间: nowISO(),
  });
  await audit(actor.username, 'website_product_image', String(rec.fields['中文名称'] || id), fileName);
  return { ok: true, img };
}
// 公开图片读取：按记录 ID 取附件 token（短缓存），字节流按 token 缓存，避免每次回源飞书
const productImageIdCache = new Map();
const productImageCache = new Map();
const PRODUCT_IMAGE_CACHE_MAX = 80;
const PRODUCT_IMAGE_CACHE_MAX_BYTES = 32 * 1024 * 1024;
let productImageCacheBytes = 0;
function deleteProductImageCache(token) {
  const entry = productImageCache.get(token);
  if (!entry) return;
  productImageCacheBytes = Math.max(0, productImageCacheBytes - entry.buf.length);
  productImageCache.delete(token);
}
async function readWebsiteProductImage(id) {
  const key = String(id || '');
  if (!key) return null;
  const idHit = productImageIdCache.get(key);
  let token = idHit && Date.now() - idHit.at < 60000 ? idHit.token : '';
  if (!token) {
    const rec = await lark.getRecord(TABLES.website_products, key);
    if (!rec) return null;
    token = String(rec.fields['图片文件'] || '');
    if (!token) return null;
    productImageIdCache.set(key, { token, at: Date.now() });
  }
  const hit = productImageCache.get(token);
  if (hit && Date.now() - hit.at < 3600000) return hit;
  const buf = await lark.downloadMedia(token);
  const type = security.sniffType(buf);
  const mime = type === 'png' ? 'image/png' : type === 'webp' ? 'image/webp' : type === 'jpg' ? 'image/jpeg' : '';
  if (!mime) throw new Error('产品图片格式无法识别');
  const entry = { buf, type: mime, at: Date.now() };
  deleteProductImageCache(token);
  productImageCache.set(token, entry);
  productImageCacheBytes += buf.length;
  while (productImageCache.size > PRODUCT_IMAGE_CACHE_MAX || productImageCacheBytes > PRODUCT_IMAGE_CACHE_MAX_BYTES) {
    deleteProductImageCache(productImageCache.keys().next().value);
  }
  return entry;
}
function sortCatalogSeries(list) {
  return list.slice().sort((a, b) => (a.sort - b.sort) || String(a.name.zh).localeCompare(String(b.name.zh), 'zh'));
}
function sortCatalogProducts(list) {
  return list.slice().sort((a, b) => (a.sort - b.sort) || String(a.name.zh).localeCompare(String(b.name.zh), 'zh'));
}
function publicWebsiteCatalog(series, products) {
  const activeSeries = sortCatalogSeries(series.filter((item) => item.status !== '下架'));
  const activeIds = new Set(activeSeries.map((item) => item.id));
  const activeProducts = sortCatalogProducts(products.filter((item) => item.status === '上架' && activeIds.has(item.series)));
  return {
    series: activeSeries.map((item, index) => ({ ...item, no: String(index + 1).padStart(2, '0'), recordId: undefined })),
    products: activeProducts,
  };
}
async function adminListWebsiteCatalog() {
  await ensureWebsiteTables();
  const [seriesRows, productRows] = await Promise.all([
    lark.listRecords(TABLES.website_series),
    lark.listRecords(TABLES.website_products),
  ]);
  return {
    series: sortCatalogSeries(seriesRows.map(websiteSeriesOfRow)),
    products: sortCatalogProducts(productRows.map(websiteProductOfRow)),
  };
}
async function listPublicWebsiteCatalog() {
  const catalog = await adminListWebsiteCatalog();
  return publicWebsiteCatalog(catalog.series, catalog.products);
}
async function adminSaveWebsiteProduct(actor, id, body) {
  await ensureWebsiteTables();
  const fields = websiteProductFields(body || {});
  if (id) {
    const rec = await lark.getRecord(TABLES.website_products, id);
    if (!rec) throw new Error('产品不存在');
    if (fields['系列编码']) {
      const series = await lark.listRecords(TABLES.website_series);
      if (!series.some((row) => String(row.fields['系列编码'] || '') === fields['系列编码'])) throw new Error('所属系列不存在');
    }
    fields['更新时间'] = nowISO();
    await updateRecordSafe(TABLES.website_products, id, fields);
    await audit(actor.username, 'website_product_update', String(rec.fields['中文名称'] || id), Object.keys(fields).join(','));
    return { ok: true, id };
  }
  if (!fields['中文名称']) throw new Error('请填写产品中文名称');
  if (!fields['系列编码']) throw new Error('请选择所属系列');
  const [rows, series] = await Promise.all([
    lark.listRecords(TABLES.website_products),
    lark.listRecords(TABLES.website_series),
  ]);
  if (!series.some((row) => String(row.fields['系列编码'] || '') === fields['系列编码'])) throw new Error('所属系列不存在');
  const maxCode = rows.reduce((max, row) => {
    const match = String(row.fields['产品编码'] || '').match(/^WP(\d+)$/);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  fields['产品编码'] = `WP${String(maxCode + 1).padStart(4, '0')}`;
  fields['上架状态'] = fields['上架状态'] || '上架';
  fields['创建时间'] = nowISO();
  fields['更新时间'] = nowISO();
  const rec = await createRecordSafe(TABLES.website_products, fields);
  await audit(actor.username, 'website_product_create', fields['中文名称'], fields['产品编码']);
  return { ok: true, id: rec.record_id, code: fields['产品编码'] };
}
async function adminDeleteWebsiteProduct(actor, id) {
  await ensureWebsiteTables();
  const rec = await lark.getRecord(TABLES.website_products, id);
  if (!rec) throw new Error('产品不存在');
  await lark.deleteRecord(TABLES.website_products, id);
  await audit(actor.username, 'website_product_delete', String(rec.fields['中文名称'] || id), String(rec.fields['产品编码'] || ''));
  return { ok: true };
}
async function adminSaveWebsiteSeries(actor, recordId, body) {
  await ensureWebsiteTables();
  const fields = websiteSeriesFields(body || {});
  if (recordId) {
    const rec = await lark.getRecord(TABLES.website_series, recordId);
    if (!rec) throw new Error('系列不存在');
    delete fields['系列编码'];
    fields['更新时间'] = nowISO();
    await updateRecordSafe(TABLES.website_series, recordId, fields);
    await audit(actor.username, 'website_series_update', String(rec.fields['中文名称'] || recordId), Object.keys(fields).join(','));
    return { ok: true, id: String(rec.fields['系列编码'] || '') };
  }
  if (!fields['系列编码']) throw new Error('请填写系列编码');
  if (!fields['中文名称']) throw new Error('请填写系列中文名称');
  const rows = await lark.listRecords(TABLES.website_series);
  if (rows.some((row) => String(row.fields['系列编码'] || '') === fields['系列编码'])) throw new Error('系列编码已存在');
  fields['上架状态'] = fields['上架状态'] || '上架';
  fields['创建时间'] = nowISO();
  fields['更新时间'] = nowISO();
  const rec = await createRecordSafe(TABLES.website_series, fields);
  await audit(actor.username, 'website_series_create', fields['中文名称'], fields['系列编码']);
  return { ok: true, id: fields['系列编码'], recordId: rec.record_id };
}
async function adminDeleteWebsiteSeries(actor, recordId) {
  await ensureWebsiteTables();
  const rec = await lark.getRecord(TABLES.website_series, recordId);
  if (!rec) throw new Error('系列不存在');
  const code = String(rec.fields['系列编码'] || '');
  const products = await lark.listRecords(TABLES.website_products);
  if (products.some((row) => String(row.fields['系列编码'] || '') === code)) throw new Error('该系列仍有产品，请先移动或删除产品');
  await lark.deleteRecord(TABLES.website_series, recordId);
  await audit(actor.username, 'website_series_delete', String(rec.fields['中文名称'] || recordId), code);
  return { ok: true };
}

// ---------- 库存状态（在售 / 下架 / 封存） ----------
// 库存明细由出入库实时计算，没有独立行；状态按「产品名称 + 供应商」维度单独存表，
// 规格：不同供应商生产的同名产品视为不同产品，状态与备注各自独立，互不影响。
const STOCK_STATUS_VALUES = ['在售', '下架', '封存'];
const STOCK_STATUS_FIELDS = [['产品名称', 1], ['供应商', 1], ['状态', 1], ['备注', 1], ['更新时间', 1]];
let stockStatusTablePromise = null;
function ensureStockStatusTable() {
  if (TABLES.stock_status) return Promise.resolve(TABLES.stock_status);
  if (!stockStatusTablePromise) {
    stockStatusTablePromise = (async () => {
      const saved = TABLES.dict ? await listDict('系统表ID').catch(() => []) : [];
      const hit = (saved || []).find((v) => String(v).startsWith('stock_status:'));
      if (hit) {
        TABLES.stock_status = String(hit).slice('stock_status:'.length);
        return TABLES.stock_status;
      }
      const res = await lark.createTable('库存状态', STOCK_STATUS_FIELDS.map(([field_name, type]) => ({ field_name, type })));
      if (!res.table_id) throw new Error('未返回 table_id');
      TABLES.stock_status = res.table_id;
      if (TABLES.dict) await addDict('系统表ID', `stock_status:${res.table_id}`, 'system').catch(() => {});
      return TABLES.stock_status;
    })().catch((e) => {
      stockStatusTablePromise = null;
      throw new Error(`库存状态表初始化失败：${e.message}`);
    });
  }
  return stockStatusTablePromise;
}
function normalizeStockStatus(value) {
  const status = String(value || '').trim() || '在售';
  if (!STOCK_STATUS_VALUES.includes(status)) throw new Error('状态只能选择：在售 / 下架 / 封存');
  return status;
}
async function listStockStatus() {
  await ensureStockStatusTable();
  await ensureStockStatusSupplierField();
  const rows = await lark.listRecords(TABLES.stock_status);
  return rows.map((r) => ({
    id: r.record_id,
    name: String(r.fields['产品名称'] || '').trim(),
    supplier: String(r.fields['供应商'] || '').trim(),
    status: normalizeStockStatus(r.fields['状态']),
    note: String(r.fields['备注'] || ''),
    updatedAt: String(r.fields['更新时间'] || ''),
  })).filter((x) => x.name);
}
// 老表没有「供应商」列时自动补上（幂等，进程内只尝试一次）
let stockSupplierFieldPromise = null;
function ensureStockStatusSupplierField() {
  if (!TABLES.stock_status) return Promise.resolve();
  if (!stockSupplierFieldPromise) {
    stockSupplierFieldPromise = (async () => {
      const existing = new Set(await lark.listFields(TABLES.stock_status));
      if (!existing.has('供应商')) await lark.createField(TABLES.stock_status, '供应商', 1);
    })().catch((e) => {
      stockSupplierFieldPromise = null;
      console.error('ensure stock_status 供应商 field failed:', e.message);
    });
  }
  return stockSupplierFieldPromise;
}
async function saveStockStatus(actor, name, supplier, status, note) {
  const product = String(name || '').trim();
  if (!product) throw new Error('请指定产品名称');
  const sup = String(supplier === undefined || supplier === null ? '' : supplier).trim();
  const value = normalizeStockStatus(status);
  const remark = String(note === undefined || note === null ? '' : note).slice(0, 500);
  await ensureStockStatusTable();
  await ensureStockStatusSupplierField();
  const rows = await lark.listRecords(TABLES.stock_status);
  // 同名不同供应商分别记录：只有产品名称与供应商都一致才算同一条
  const hit = rows.find((r) => String(r.fields['产品名称'] || '').trim() === product
    && String(r.fields['供应商'] || '').trim() === sup);
  if (hit) {
    await updateRecordSafe(TABLES.stock_status, hit.record_id, {
      状态: value,
      备注: remark,
      更新时间: nowISO(),
    });
  } else {
    await createRecordSafe(TABLES.stock_status, {
      产品名称: product,
      供应商: sup,
      状态: value,
      备注: remark,
      更新时间: nowISO(),
    });
  }
  await audit(actor.username, 'stock_status', `${product}${sup ? ` / ${sup}` : ''}`, `${value}${remark ? ' / ' + remark : ''}`);
  return { ok: true, name: product, supplier: sup, status: value, note: remark };
}

// ---------- 客户档案与跟进记录 ----------
// 客户是主档（按客户名称唯一），跟进记录按客户名称归集，待跟进提醒取每个客户最近一次跟进的下次跟进日期。
const CRM_CUSTOMER_STATUS = ['潜在', '跟进中', '已成交', '暂停'];
const CRM_CUSTOMER_LEVELS = ['A', 'B', 'C'];
// 省级行政区简称（客户分布地图用；与前端地图省界名称一一对应）
const CRM_PROVINCES = [
  '北京', '天津', '河北', '山西', '内蒙古', '辽宁', '吉林', '黑龙江', '上海', '江苏',
  '浙江', '安徽', '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '广西',
  '海南', '重庆', '四川', '贵州', '云南', '西藏', '陕西', '甘肃', '青海', '宁夏',
  '新疆', '台湾', '香港', '澳门',
];
// 从客户地址识别省份：出现位置最靠前者优先，同一位置取更长的名称
// （避免「上海南汇」被识别成海南、「河北区」（天津）被误判等）
function crmProvinceOf(address) {
  const s = String(address == null ? '' : address);
  if (!s.trim()) return '';
  let hit = null;
  for (const key of CRM_PROVINCES) {
    const idx = s.indexOf(key);
    if (idx < 0) continue;
    if (!hit || idx < hit.idx || (idx === hit.idx && key.length > hit.key.length)) hit = { idx, key };
  }
  return hit ? hit.key : '';
}
const CRM_FOLLOWUP_WAYS = ['电话', '微信', '邮件', '拜访', '其他'];
const CRM_CUSTOMER_FIELDS = [
  ['客户名称', 1], ['客户类型', 1], ['联系人', 1], ['联系电话', 1], ['邮箱', 1],
  ['客户来源', 1], ['客户等级', 1], ['负责人', 1], ['状态', 1], ['地址', 1],
  // 所在省份：表单勾选后直接决定客户分布地图的落点（优先于地址识别）
  ['所在省份', 1],
  ['备注', 1], ['创建时间', 1], ['更新时间', 1],
  // 归属：建档人（客户跟着建档人走，建档者视为项目发起人）+ 最后编辑人（多人协作留痕）
  ['建档人', 1], ['建档人姓名', 1], ['最后编辑人', 1], ['最后编辑时间', 1],
];
const CRM_FOLLOWUP_FIELDS = [
  ['客户名称', 1], ['跟进日期', 1], ['跟进方式', 1], ['跟进内容', 1],
  ['下一步', 1], ['下次跟进日期', 1], ['负责人', 1], ['创建时间', 1],
];
const crmTablePromises = {};
// 与库存状态表一致：优先环境变量，其次字典「系统表ID」缓存，最后才建表
function ensureCrmTable(key, tableName, fieldDefs) {
  if (TABLES[key]) return Promise.resolve(TABLES[key]);
  if (!crmTablePromises[key]) {
    crmTablePromises[key] = (async () => {
      const saved = TABLES.dict ? await listDict('系统表ID').catch(() => []) : [];
      const hit = (saved || []).find((v) => String(v).startsWith(`${key}:`));
      if (hit) {
        TABLES[key] = String(hit).slice(key.length + 1);
        return TABLES[key];
      }
      const res = await lark.createTable(tableName, fieldDefs.map(([field_name, type]) => ({ field_name, type })));
      if (!res.table_id) throw new Error('未返回 table_id');
      TABLES[key] = res.table_id;
      if (TABLES.dict) await addDict('系统表ID', `${key}:${res.table_id}`, 'system').catch(() => {});
      return TABLES[key];
    })().catch((e) => {
      crmTablePromises[key] = null;
      throw new Error(`${tableName}初始化失败：${e.message}`);
    });
  }
  return crmTablePromises[key];
}
function ensureCrmCustomerTable() { return ensureCrmTable('crm_customers', '客户档案', CRM_CUSTOMER_FIELDS); }
// 客户表可能早于「建档人/最后编辑人」字段创建，这里幂等补齐缺失列（进程内只尝试一次）
let crmCustomerFieldPromise = null;
function ensureCrmCustomerExtraFields() {
  if (!crmCustomerFieldPromise) {
    crmCustomerFieldPromise = (async () => {
      const tableId = await ensureCrmCustomerTable();
      if (!tableId) return false;
      const existing = new Set(await lark.listFields(tableId));
      for (const [name] of CRM_CUSTOMER_FIELDS) {
        if (!existing.has(name)) await lark.createField(tableId, name, 1);
      }
      return true;
    })().catch((e) => {
      crmCustomerFieldPromise = null;
      throw new Error(`客户档案字段初始化失败：${e.message}`);
    });
  }
  return crmCustomerFieldPromise;
}
function ensureCrmFollowupTable() { return ensureCrmTable('crm_followups', '客户跟进记录', CRM_FOLLOWUP_FIELDS); }
function isDateStr(v) {
  const s = String(v == null ? '' : v).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
// 客户字段校验与归一（纯函数，便于单测）
function normalizeCrmCustomer(input) {
  const f = input || {};
  const name = String(f['客户名称'] || '').trim();
  if (!name) throw new Error('请填写客户名称');
  if (name.length > 60) throw new Error('客户名称不能超过 60 个字');
  const phone = String(f['联系电话'] || '').trim();
  if (phone && !/^[0-9+\-()\s]{5,25}$/.test(phone)) throw new Error('联系电话只能包含数字、空格与 + - ( )');
  const email = String(f['邮箱'] || '').trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('邮箱格式不正确');
  const status = String(f['状态'] || '').trim() || '潜在';
  if (!CRM_CUSTOMER_STATUS.includes(status)) throw new Error(`客户状态只能选择：${CRM_CUSTOMER_STATUS.join(' / ')}`);
  const level = String(f['客户等级'] || '').trim();
  if (level && !CRM_CUSTOMER_LEVELS.includes(level)) throw new Error(`客户等级只能选择：${CRM_CUSTOMER_LEVELS.join(' / ')}`);
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const provinceRaw = String(f['所在省份'] || '').trim();
  const province = CRM_PROVINCES.includes(provinceRaw) ? provinceRaw : '';
  return {
    客户名称: name,
    客户类型: cut(f['客户类型'], 40),
    联系人: cut(f['联系人'], 40),
    联系电话: phone,
    邮箱: email,
    客户来源: cut(f['客户来源'], 40),
    客户等级: level,
    负责人: cut(f['负责人'], 40),
    状态: status,
    地址: cut(f['地址'], 200),
    所在省份: province,
    备注: cut(f['备注'], 500),
  };
}
// 跟进字段校验与归一（纯函数，便于单测）
function normalizeCrmFollowup(input) {
  const f = input || {};
  const customer = String(f['客户名称'] || '').trim();
  if (!customer) throw new Error('请选择客户');
  const date = String(f['跟进日期'] || '').trim();
  if (date && !isDateStr(date)) throw new Error('跟进日期格式应为 YYYY-MM-DD');
  const next = String(f['下次跟进日期'] || '').trim();
  if (next && !isDateStr(next)) throw new Error('下次跟进日期格式应为 YYYY-MM-DD');
  const way = String(f['跟进方式'] || '').trim() || '电话';
  if (!CRM_FOLLOWUP_WAYS.includes(way)) throw new Error(`跟进方式只能选择：${CRM_FOLLOWUP_WAYS.join(' / ')}`);
  const content = String(f['跟进内容'] || '').trim();
  if (!content) throw new Error('请填写跟进内容');
  const today = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10);
  return {
    客户名称: customer,
    跟进日期: date || today,
    跟进方式: way,
    跟进内容: content.slice(0, 1000),
    下一步: String(f['下一步'] || '').trim().slice(0, 300),
    下次跟进日期: next,
    负责人: String(f['负责人'] || '').trim().slice(0, 40),
  };
}
// viewer 传入时按归属过滤：客户跟着建档人走，只有建档人（与超级管理员）能在「客户档案」看到；
// 不传 viewer 表示全量（「客户情况汇总」与待跟进提醒用，多人协作场景）
async function listCrmCustomers(viewer) {
  await ensureCrmCustomerExtraFields();
  const rows = await lark.listRecords(TABLES.crm_customers);
  const list = rows.map((r) => ({
    id: r.record_id,
    name: String(r.fields['客户名称'] || '').trim(),
    type: String(r.fields['客户类型'] || ''),
    contact: String(r.fields['联系人'] || ''),
    phone: String(r.fields['联系电话'] || ''),
    email: String(r.fields['邮箱'] || ''),
    source: String(r.fields['客户来源'] || ''),
    level: String(r.fields['客户等级'] || ''),
    owner: String(r.fields['负责人'] || ''),
    status: String(r.fields['状态'] || '潜在'),
    address: String(r.fields['地址'] || ''),
    province: String(r.fields['所在省份'] || ''),
    note: String(r.fields['备注'] || ''),
    creator: String(r.fields['建档人'] || ''),
    creatorName: String(r.fields['建档人姓名'] || ''),
    editor: String(r.fields['最后编辑人'] || ''),
    editedAt: String(r.fields['最后编辑时间'] || ''),
    createdAt: String(r.fields['创建时间'] || ''),
    updatedAt: String(r.fields['更新时间'] || ''),
  })).filter((x) => x.name);
  if (!viewer || viewer.is_super) return list;
  // 早期没有建档人的老数据视为共享客户，避免误伤
  return list.filter((x) => !x.creator || x.creator === viewer.username);
}
async function listCrmCustomersAll() {
  return listCrmCustomers(null);
}
async function saveCrmCustomer(actor, recordId, input) {
  const fields = normalizeCrmCustomer(input);
  await ensureCrmCustomerExtraFields();
  const rows = await lark.listRecords(TABLES.crm_customers);
  const dup = rows.find((r) => r.record_id !== recordId && String(r.fields['客户名称'] || '').trim() === fields['客户名称']);
  if (dup) throw new Error(`客户「${fields['客户名称']}」已存在`);
  const who = (actor && (actor.display_name || actor.username)) || 'system';
  if (recordId) {
    const hit = rows.find((r) => r.record_id === recordId);
    if (!hit) throw new Error('客户不存在');
    await updateRecordSafe(TABLES.crm_customers, recordId, { ...fields, 最后编辑人: who, 最后编辑时间: nowISO(), 更新时间: nowISO() });
    await audit(actor && actor.username, 'crm_customer_update', fields['客户名称'], auditDetail(fields));
    return { ok: true, id: recordId, editor: who };
  }
  const created = await createRecordSafe(TABLES.crm_customers, {
    ...fields,
    建档人: (actor && actor.username) || 'system',
    建档人姓名: who,
    最后编辑人: who,
    最后编辑时间: nowISO(),
    创建时间: nowISO(),
    更新时间: nowISO(),
  });
  await audit(actor && actor.username, 'crm_customer_create', fields['客户名称'], auditDetail(fields));
  return { ok: true, id: created && created.record_id, creator: who };
}
async function deleteCrmCustomer(actor, recordId) {
  await ensureCrmCustomerTable();
  await ensureCrmFollowupTable();
  const rows = await lark.listRecords(TABLES.crm_customers);
  const hit = rows.find((r) => r.record_id === recordId);
  if (!hit) throw new Error('客户不存在');
  const name = String(hit.fields['客户名称'] || '').trim();
  const follows = await lark.listRecords(TABLES.crm_followups);
  const owned = follows.filter((r) => String(r.fields['客户名称'] || '').trim() === name);
  if (owned.length) throw new Error(`该客户还有 ${owned.length} 条跟进记录，请先删除跟进记录再删除客户`);
  await lark.deleteRecord(TABLES.crm_customers, recordId);
  await audit(actor.username, 'crm_customer_delete', name, '');
  return { ok: true };
}
async function listCrmFollowups() {
  await ensureCrmFollowupTable();
  const rows = await lark.listRecords(TABLES.crm_followups);
  return rows.map((r) => ({
    id: r.record_id,
    customer: String(r.fields['客户名称'] || '').trim(),
    date: String(r.fields['跟进日期'] || '').slice(0, 10),
    way: String(r.fields['跟进方式'] || ''),
    content: String(r.fields['跟进内容'] || ''),
    next: String(r.fields['下次跟进日期'] || '').slice(0, 10),
    nextStep: String(r.fields['下一步'] || ''),
    owner: String(r.fields['负责人'] || ''),
    createdAt: String(r.fields['创建时间'] || ''),
  })).filter((x) => x.customer);
}
async function saveCrmFollowup(actor, recordId, input) {
  const fields = normalizeCrmFollowup(input);
  await ensureCrmCustomerTable();
  await ensureCrmFollowupTable();
  const customers = await lark.listRecords(TABLES.crm_customers);
  const exists = customers.some((r) => String(r.fields['客户名称'] || '').trim() === fields['客户名称']);
  if (!exists) throw new Error(`客户「${fields['客户名称']}」不在客户档案中，请先建档`);
  if (recordId) {
    await updateRecordSafe(TABLES.crm_followups, recordId, fields);
    await audit(actor.username, 'crm_followup_update', fields['客户名称'], String(fields['跟进日期']));
    return { ok: true, id: recordId };
  }
  const created = await createRecordSafe(TABLES.crm_followups, { ...fields, 创建时间: nowISO() });
  await audit(actor.username, 'crm_followup_create', fields['客户名称'], String(fields['跟进日期']));
  return { ok: true, id: created && created.record_id };
}
async function deleteCrmFollowup(actor, recordId) {
  await ensureCrmFollowupTable();
  await lark.deleteRecord(TABLES.crm_followups, recordId);
  await audit(actor.username, 'crm_followup_delete', String(recordId), '');
  return { ok: true };
}
// ---------- 项目商机与阶段推进 ----------
// 一个客户可挂多个项目；阶段固定七档，推进/退回只改当前阶段并记录阶段变更时间，历史留在操作审计里。
const CRM_PROJECT_STAGES = ['初次接触', '需求确认', '报价中', '打样中', '谈判中', '已成交', '已搁置'];
const CRM_PROJECT_CURRENCIES = ['CNY', 'USD', 'EUR'];
const CRM_PROJECT_FIELDS = [
  ['项目名称', 1], ['客户名称', 1], ['阶段', 1], ['预计金额', 2], ['币种', 1],
  ['预计成交日期', 1], ['负责人', 1], ['备注', 1], ['阶段变更时间', 1], ['创建时间', 1], ['更新时间', 1],
];
function ensureCrmProjectTable() { return ensureCrmTable('crm_projects', '项目商机', CRM_PROJECT_FIELDS); }
// 项目字段校验与归一（纯函数，便于单测）
function normalizeCrmProject(input) {
  const f = input || {};
  const name = String(f['项目名称'] || '').trim();
  if (!name) throw new Error('请填写项目名称');
  if (name.length > 80) throw new Error('项目名称不能超过 80 个字');
  const customer = String(f['客户名称'] || '').trim();
  if (!customer) throw new Error('请选择所属客户');
  const stage = String(f['阶段'] || '').trim() || '初次接触';
  if (!CRM_PROJECT_STAGES.includes(stage)) throw new Error(`阶段只能选择：${CRM_PROJECT_STAGES.join(' / ')}`);
  const currency = String(f['币种'] || '').trim().toUpperCase() || 'CNY';
  if (!CRM_PROJECT_CURRENCIES.includes(currency)) throw new Error(`币种只能选择：${CRM_PROJECT_CURRENCIES.join(' / ')}`);
  const rawAmount = f['预计金额'];
  let amount = 0;
  if (rawAmount !== undefined && rawAmount !== null && String(rawAmount).trim() !== '') {
    const cleaned = String(rawAmount).trim().replace(/[^\d.\-]/g, '');
    if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) throw new Error('预计金额必须是数字');
    amount = Number(cleaned);
    if (!Number.isFinite(amount)) throw new Error('预计金额必须是数字');
    if (amount < 0) throw new Error('预计金额不能为负数');
    if (amount > 1000000000) throw new Error('预计金额过大');
    amount = Math.round(amount * 100) / 100;
  }
  const date = String(f['预计成交日期'] || '').trim();
  if (date && !isDateStr(date)) throw new Error('预计成交日期格式应为 YYYY-MM-DD');
  return {
    项目名称: name,
    客户名称: customer,
    阶段: stage,
    预计金额: amount,
    币种: currency,
    预计成交日期: date,
    负责人: String(f['负责人'] || '').trim().slice(0, 40),
    备注: String(f['备注'] || '').trim().slice(0, 500),
  };
}
async function listCrmProjects() {
  await ensureCrmProjectTable();
  const rows = await lark.listRecords(TABLES.crm_projects);
  return rows.map((r) => ({
    id: r.record_id,
    name: String(r.fields['项目名称'] || '').trim(),
    customer: String(r.fields['客户名称'] || '').trim(),
    stage: String(r.fields['阶段'] || '初次接触'),
    amount: Number(r.fields['预计金额']) || 0,
    currency: String(r.fields['币种'] || 'CNY'),
    expectDate: String(r.fields['预计成交日期'] || '').slice(0, 10),
    owner: String(r.fields['负责人'] || ''),
    note: String(r.fields['备注'] || ''),
    stageAt: String(r.fields['阶段变更时间'] || ''),
    createdAt: String(r.fields['创建时间'] || ''),
    updatedAt: String(r.fields['更新时间'] || ''),
  })).filter((x) => x.name);
}
async function saveCrmProject(actor, recordId, input) {
  const fields = normalizeCrmProject(input);
  await ensureCrmCustomerTable();
  await ensureCrmProjectTable();
  const customers = await lark.listRecords(TABLES.crm_customers);
  if (!customers.some((r) => String(r.fields['客户名称'] || '').trim() === fields['客户名称'])) {
    throw new Error(`客户「${fields['客户名称']}」不在客户档案中，请先建档`);
  }
  if (recordId) {
    const rows = await lark.listRecords(TABLES.crm_projects);
    const hit = rows.find((r) => r.record_id === recordId);
    if (!hit) throw new Error('项目不存在');
    const stageChanged = String(hit.fields['阶段'] || '') !== fields['阶段'];
    const patch = { ...fields, 更新时间: nowISO() };
    if (stageChanged) patch['阶段变更时间'] = nowISO();
    await updateRecordSafe(TABLES.crm_projects, recordId, patch);
    await audit(actor.username, 'crm_project_update', fields['项目名称'], stageChanged ? `阶段 ${hit.fields['阶段'] || ''} → ${fields['阶段']}` : auditDetail(fields));
    return { ok: true, id: recordId, stage: fields['阶段'] };
  }
  const created = await createRecordSafe(TABLES.crm_projects, { ...fields, 阶段变更时间: nowISO(), 创建时间: nowISO(), 更新时间: nowISO() });
  await audit(actor.username, 'crm_project_create', fields['项目名称'], `${fields['客户名称']} / ${fields['阶段']}`);
  return { ok: true, id: created && created.record_id, stage: fields['阶段'] };
}
// 阶段推进：direction=next 前进一档，prev 退回一档；已到两端时拒绝
async function advanceCrmProject(actor, recordId, direction) {
  await ensureCrmProjectTable();
  const rows = await lark.listRecords(TABLES.crm_projects);
  const hit = rows.find((r) => r.record_id === recordId);
  if (!hit) throw new Error('项目不存在');
  const current = String(hit.fields['阶段'] || '初次接触');
  const idx = CRM_PROJECT_STAGES.indexOf(current);
  if (idx < 0) throw new Error(`当前阶段「${current}」不在可选范围内，请先编辑项目`);
  const step = direction === 'prev' ? -1 : 1;
  const nextIdx = idx + step;
  if (nextIdx < 0) throw new Error(`「${current}」已是最前阶段`);
  if (nextIdx >= CRM_PROJECT_STAGES.length) throw new Error(`「${current}」已是最后阶段`);
  const next = CRM_PROJECT_STAGES[nextIdx];
  await updateRecordSafe(TABLES.crm_projects, recordId, { 阶段: next, 阶段变更时间: nowISO(), 更新时间: nowISO() });
  await audit(actor.username, 'crm_project_stage', String(hit.fields['项目名称'] || recordId), `${current} → ${next}`);
  return { ok: true, from: current, stage: next };
}
async function deleteCrmProject(actor, recordId) {
  await ensureCrmProjectTable();
  await lark.deleteRecord(TABLES.crm_projects, recordId);
  await audit(actor.username, 'crm_project_delete', String(recordId), '');
  return { ok: true };
}

// 待跟进提醒：每个客户取最近一次跟进，若其下次跟进日期已到或已过则列入提醒
async function crmSummary() {
  const [customers, follows] = await Promise.all([listCrmCustomersAll(), listCrmFollowups()]);
  // 项目表读取失败不应影响客户与跟进页，这里降级为空
  const projects = await listCrmProjects().catch(() => []);
  const today = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10);
  const latest = new Map();
  for (const r of follows) {
    const cur = latest.get(r.customer);
    if (!cur || String(r.date) > String(cur.date)) latest.set(r.customer, r);
  }
  const due = [];
  for (const [name, r] of latest) {
    if (!r.next) continue;
    if (r.next > today) continue;
    const customer = customers.find((x) => x.name === name);
    due.push({
      customer: name,
      next: r.next,
      overdue: r.next < today,
      content: r.content,
      nextStep: r.nextStep,
      owner: r.owner || (customer && customer.owner) || '',
      level: (customer && customer.level) || '',
    });
  }
  due.sort((a, b) => a.next.localeCompare(b.next));
  const byStatus = {};
  CRM_CUSTOMER_STATUS.forEach((s) => { byStatus[s] = 0; });
  customers.forEach((x) => { if (byStatus[x.status] === undefined) byStatus[x.status] = 0; byStatus[x.status] += 1; });
  const stageCounts = {};
  CRM_PROJECT_STAGES.forEach((s) => { stageCounts[s] = 0; });
  let amountCny = 0;
  projects.forEach((p) => {
    stageCounts[p.stage] = (stageCounts[p.stage] || 0) + 1;
    if (p.currency === 'CNY') amountCny += p.amount;
  });
  return {
    today,
    due,
    counts: {
      customers: customers.length,
      followups: follows.length,
      due: due.length,
      overdue: due.filter((d) => d.overdue).length,
      byStatus,
    },
    projects: {
      total: projects.length,
      stageCounts,
      amountCny: Math.round(amountCny * 100) / 100,
    },
  };
}

// 客户情况汇总：全量客户 + 建档人 + 最后编辑人 + 项目数/当前阶段 + 最近与下次跟进
// 供多人协作：任何人都能在这里二次编辑（编辑后写入最后编辑人），被编辑内容可追溯到人
async function crmOverview() {
  const [customers, follows] = await Promise.all([listCrmCustomersAll(), listCrmFollowups()]);
  const projects = await listCrmProjects().catch(() => []);
  const today = typeof todayStr === 'function' ? todayStr() : new Date().toISOString().slice(0, 10);
  const latest = new Map();
  for (const r of follows) {
    const cur = latest.get(r.customer);
    if (!cur || String(r.date) > String(cur.date)) latest.set(r.customer, r);
  }
  const byCustomer = new Map();
  for (const p of projects) {
    if (!byCustomer.has(p.customer)) byCustomer.set(p.customer, []);
    byCustomer.get(p.customer).push(p);
  }
  const rows = customers.map((x) => {
    const ps = byCustomer.get(x.name) || [];
    let stage = '';
    let best = -1;
    for (const p of ps) {
      if (p.stage === '已搁置') continue;
      const i = CRM_PROJECT_STAGES.indexOf(p.stage);
      if (i > best) { best = i; stage = p.stage; }
    }
    if (!stage && ps.length) stage = '已搁置';
    const last = latest.get(x.name);
    return {
      id: x.id,
      name: x.name,
      status: x.status,
      level: x.level,
      owner: x.owner,
      type: x.type,
      contact: x.contact,
      phone: x.phone,
      email: x.email,
      source: x.source,
      address: x.address,
      note: x.note,
      // 客户分布地图：优先用表单勾选的「所在省份」，未勾选时再从地址里识别，识别不出归「未标注」
      province: x.province || crmProvinceOf(x.address),
      creator: x.creator,
      creatorName: x.creatorName || x.creator,
      editor: x.editor,
      editedAt: x.editedAt,
      createdAt: x.createdAt,
      projectCount: ps.length,
      stage,
      lastFollow: last ? last.date : '',
      nextFollow: last ? last.next : '',
      nextStep: last ? last.nextStep : '',
      due: !!(last && last.next && last.next <= today),
      overdue: !!(last && last.next && last.next < today),
    };
  });
  rows.sort((a, b) => {
    if (a.due !== b.due) return a.due ? -1 : 1;
    if (a.nextFollow !== b.nextFollow) return String(a.nextFollow || '9999').localeCompare(String(b.nextFollow || '9999'));
    return String(a.name).localeCompare(String(b.name));
  });
  const byStatus = {};
  CRM_CUSTOMER_STATUS.forEach((s) => { byStatus[s] = 0; });
  rows.forEach((x) => { byStatus[x.status] = (byStatus[x.status] || 0) + 1; });
  return {
    today,
    rows,
    counts: {
      customers: rows.length,
      projects: projects.length,
      due: rows.filter((x) => x.due).length,
      overdue: rows.filter((x) => x.overdue).length,
      byStatus,
    },
  };
}

// ---------- 产品资料库（内部使用：COA / 检测报告 / 报关单等） ----------
// 资料与产品的绑定精度：产品名称 + 供应商（同名不同供应商视为不同产品，供应商必填）。
// 文件本体存飞书附件字段；file_token 只在服务端使用，任何响应 JSON 都不下发前端。
const DOC_TYPES = ['COA', '检测报告', '报关单', 'MSDS', '规格书', '生产许可', '其他'];
const DOC_ALLOWED_EXTS = ['pdf', 'jpg', 'jpeg', 'png', 'xlsx', 'xls', 'doc', 'docx'];
const DOC_MAX_BYTES = 20 * 1024 * 1024;
const DOC_FIELDS = [
  ['资料名称', 1], ['资料类型', 1], ['产品名称', 1], ['供应商', 1], ['批次号', 1],
  ['货柜号', 1], ['签发日期', 1], ['有效期至', 1], ['文件', 17], ['文件名', 1],
  ['大小KB', 2], ['可见范围', 1], ['备注', 1], ['上传人', 1], ['上传时间', 1], ['作废', 1],
];
// 扩展名白名单（大小写不敏感；无扩展名一律拒绝）
function isAllowedDocFile(name) {
  const m = String(name == null ? '' : name).trim().match(/\.([A-Za-z0-9]+)$/);
  if (!m) return false;
  return DOC_ALLOWED_EXTS.includes(m[1].toLowerCase());
}
// 纯函数：按关键词 / 类型 / 产品 / 供应商过滤，默认排除已作废资料（便于单测）
function filterDocs(list, opt) {
  const o = opt || {};
  const q = String(o.q == null ? '' : o.q).trim().toLowerCase();
  const type = String(o.type == null ? '' : o.type).trim();
  const product = String(o.product == null ? '' : o.product).trim().toLowerCase();
  const supplier = String(o.supplier == null ? '' : o.supplier).trim().toLowerCase();
  return (Array.isArray(list) ? list : []).filter((d) => {
    if (!d) return false;
    const voided = d.voided === true || String(d['作废'] == null ? '' : d['作废']).trim() === '是';
    if (!o.includeVoided && voided) return false;
    if (type && String(d.type || '') !== type) return false;
    if (product && String(d.product || '').toLowerCase() !== product) return false;
    if (supplier && String(d.supplier || '').toLowerCase() !== supplier) return false;
    if (q) {
      const hay = [d.name, d.product, d.batch, d.container, d.note]
        .map((v) => String(v == null ? '' : v).toLowerCase()).join('\n');
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
// 资料库表：与客户档案表共用同一套「环境变量 → 字典缓存 → 首次建表」机制
function ensureProductDocsTable() {
  return ensureCrmTable('product_docs', '产品资料库', DOC_FIELDS);
}
// 记录 → 前端可见字段（不含 file_token）
function docOfRow(rec) {
  const f = (rec && rec.fields) || {};
  return {
    id: rec.record_id,
    name: String(f['资料名称'] || ''),
    type: String(f['资料类型'] || ''),
    product: String(f['产品名称'] || ''),
    supplier: String(f['供应商'] || ''),
    batch: String(f['批次号'] || ''),
    container: String(f['货柜号'] || ''),
    issuedAt: String(f['签发日期'] || ''),
    expiresAt: String(f['有效期至'] || ''),
    fileName: String(f['文件名'] || ''),
    sizeKB: Number(f['大小KB']) || 0,
    scope: String(f['可见范围'] || '内部'),
    note: String(f['备注'] || ''),
    uploader: String(f['上传人'] || ''),
    uploadedAt: String(f['上传时间'] || ''),
    voided: String(f['作废'] || '') === '是',
  };
}
// 从附件字段值里取 file_token（兼容附件数组 / 纯 token 文本）
function docFileTokenOf(v) {
  if (!v) return '';
  const list = Array.isArray(v) ? v : [v];
  for (const it of list) {
    if (typeof it === 'string' && it) return it.trim();
    if (it && typeof it === 'object') {
      const tok = it.file_token || it.fileToken || it.token;
      if (tok) return String(tok);
    }
  }
  return '';
}
// 表单字段校验与归一（纯函数，便于单测）
function normalizeDocFields(input) {
  const f = input || {};
  const cut = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
  const product = cut(f['产品名称'], 80);
  if (!product) throw new Error('请填写产品名称');
  const supplier = cut(f['供应商'], 80);
  if (!supplier) throw new Error('请填写供应商');
  const type = cut(f['资料类型'], 20) || '其他';
  if (!DOC_TYPES.includes(type)) throw new Error(`资料类型只能选择：${DOC_TYPES.join(' / ')}`);
  const issuedAt = cut(f['签发日期'], 10);
  if (issuedAt && !isDateStr(issuedAt)) throw new Error('签发日期格式应为 YYYY-MM-DD');
  const expiresAt = cut(f['有效期至'], 10);
  if (expiresAt && !isDateStr(expiresAt)) throw new Error('有效期至格式应为 YYYY-MM-DD');
  const name = cut(f['资料名称'], 80) || `${product} ${type}`;
  return {
    资料名称: name,
    资料类型: type,
    产品名称: product,
    供应商: supplier,
    批次号: cut(f['批次号'], 60),
    货柜号: cut(f['货柜号'], 60),
    签发日期: issuedAt,
    有效期至: expiresAt,
    可见范围: '内部',
    备注: cut(f['备注'], 500),
  };
}
// 资料列表：按上传时间倒序，支持关键词 / 类型 / 产品 / 供应商过滤
async function listDocs(opt) {
  await ensureProductDocsTable();
  const rows = await lark.listRecords(TABLES.product_docs);
  const list = rows.map(docOfRow).filter((d) => d.name || d.product);
  list.sort((a, b) => String(b.uploadedAt || '').localeCompare(String(a.uploadedAt || '')));
  return filterDocs(list, opt);
}
// 上传资料：校验 + 传飞书附件 + 写记录 + 留痕
async function saveDoc(user, fields, file) {
  const actor = (user && user.username) || 'system';
  const norm = normalizeDocFields(fields);
  const fileName = String((file && file.name) || '').trim();
  if (!fileName) throw new Error('请选择要上传的文件');
  if (!isAllowedDocFile(fileName)) {
    throw new Error(`文件类型不支持，仅支持 ${DOC_ALLOWED_EXTS.map((x) => x.toUpperCase()).join(' / ')}`);
  }
  const buf = file && file.buf;
  if (!buf || !buf.length) throw new Error('文件内容为空，请重新选择文件');
  if (buf.length > DOC_MAX_BYTES) throw new Error(`文件不能超过 ${Math.floor(DOC_MAX_BYTES / 1024 / 1024)}MB`);
  await ensureProductDocsTable();
  let token = '';
  try {
    token = await lark.uploadMedia(fileName, buf, (file && file.type) || '');
  } catch (e) {
    throw new Error(`附件上传失败，请稍后重试：${e.message}`);
  }
  if (!token) throw new Error('附件上传失败：未返回文件标识');
  const uploader = actor;
  const uploadedAt = nowISO();
  const sizeKB = Math.max(1, Math.round(buf.length / 1024));
  const rec = await createRecordSafe(TABLES.product_docs, {
    ...norm,
    文件: [{ file_token: token }],
    文件名: fileName,
    大小KB: sizeKB,
    上传人: uploader,
    上传时间: uploadedAt,
    作废: '',
  });
  await audit(actor, 'doc_upload', `${norm['产品名称']} / ${norm['供应商']}`, `${norm['资料名称']}（${fileName}）`);
  return docOfRow({
    record_id: (rec && rec.record_id) || '',
    fields: { ...norm, 文件名: fileName, 大小KB: sizeKB, 上传人: uploader, 上传时间: uploadedAt, 作废: '' },
  });
}
// 下载资料：服务端取附件 file_token 后回传字节流
async function getDocFile(user, recordId) {
  await ensureProductDocsTable();
  const id = String(recordId == null ? '' : recordId).trim();
  if (!id) throw new Error('缺少资料记录 ID');
  // 附件字段经 normalizeCell 会退化成空串，这里读原始记录才能拿到 file_token
  const rec = await lark.getRawFields(TABLES.product_docs, id);
  if (!rec) throw new Error('资料不存在或已被删除');
  const token = docFileTokenOf(rec.fields['文件']);
  if (!token) throw new Error('该资料没有可下载的文件');
  const fileName = String(rec.fields['文件名'] || '').trim() || '产品资料';
  const buf = await lark.downloadMedia(token);
  await audit(
    (user && user.username) || 'system',
    'doc_download',
    `${String(rec.fields['产品名称'] || '')} / ${String(rec.fields['供应商'] || '')}`,
    fileName,
  );
  return { buf, fileName };
}
// 作废资料：只打标记 + 备注原因，不做物理删除
async function voidDoc(user, recordId, reason) {
  await ensureProductDocsTable();
  const id = String(recordId == null ? '' : recordId).trim();
  if (!id) throw new Error('缺少资料记录 ID');
  const actor = (user && user.username) || 'system';
  const rec = await lark.getRecord(TABLES.product_docs, id);
  if (!rec) throw new Error('资料不存在或已被删除');
  if (String(rec.fields['作废'] || '') === '是') throw new Error('该资料已作废');
  const why = String(reason == null ? '' : reason).trim().slice(0, 200);
  const oldNote = String(rec.fields['备注'] || '');
  const stamp = todayStr();
  const note = `${oldNote ? `${oldNote}；` : ''}【已作废】${why || '未填写原因'}（${actor} ${stamp}）`.slice(0, 500);
  await updateRecordSafe(TABLES.product_docs, id, { 作废: '是', 备注: note });
  await audit(actor, 'doc_void', `${String(rec.fields['产品名称'] || '')} / ${String(rec.fields['供应商'] || '')}`, `${String(rec.fields['资料名称'] || id)}：${why || '未填写原因'}`);
  return { ok: true, id };
}

module.exports = {
  TABLES,
  PERMISSIONS,
  PERM_GROUPS,
  ALL_PERM_KEYS,
  ROLE_LABELS,
  ROLE_KEYS,
  AFFILIATION_ROLE,
  DEFAULT_PERMS_BY_ROLE,
  SUPER_USERNAME,
  listTable,
  createRow,
  listSales,
  updateSales,
  uploadSalesAgreement,
  listProduction,
  updateProduction,
  updateProductionFull,
  completeProduction,
  mergeProductionItems,
  splitProductionOrder,
  updateRow,
  deleteRow,
  batchCreateRows,
  clearTable,
  clearBusinessData,
  findUser,
  getAuthByUsername,
  getPerms,
  isSuperUser,
  assertShopPassword,
  seedUsers,
  changePassword,
  pickup,
  createPickupRows,
  getBondedStock,
  getShanghaiStock,
  getSuppStock,
  getStatsByLocation,
  aggregateStockByLocation,
  buildBatchStock,
  getPackaging,
  getFlowCheck,
  listDict,
  addDict,
  removeDict,
  repairSourceDictAndInbounds,
  repairSubtotals,
  audit,
  listRegistrations,
  createRegistration,
  approveRegistration,
  rejectRegistration,
  listUsers,
  createUser,
  updateUser,
  updateUserPerms,
  deleteUser,
  requestPasswordReset,
  confirmPasswordReset,
  createNotification,
  listNotifications,
  markNotificationRead,
  clearNotifications,
  createShipRequest,
  listShipRequests,
  handleShipRequest,
  updateShipFields,
  sampleGramsToKg,
  deductSampleByKg,
  getStats,
  getProductCosts,
  salesAmountOf,
  listProductNames,
  getSalesSummary,
  getCustomerShipments,
  createCustomerOrder,
  resendOrderNotification,
  listCustomerOrders,
  confirmCustomerOrder,
  completeCustomerOrder,
  cancelCustomerOrder,
  queryCustomerOrder,
  queryCustomerOrdersByPhone,
  queryCustomerOrders,
  maskCustomerName,
  auditDetail,
  rememberRequest,
  writableRows,
  invalidateFieldSet,
  recordAbnormalQuery,
  listAbnormalQueries,
  // 官网产品中心
  websiteProductFields,
  websiteSeriesFields,
  websiteProductOfRow,
  assertProductImage,
  saveWebsiteProductImage,
  readWebsiteProductImage,
  PRODUCT_IMAGE_MAX_BYTES,
  STOCK_STATUS_VALUES,
  listStockStatus,
  saveStockStatus,
  // 客户档案与跟进记录
  CRM_CUSTOMER_STATUS,
  CRM_CUSTOMER_LEVELS,
  CRM_FOLLOWUP_WAYS,
  CRM_PROVINCES,
  crmProvinceOf,
  normalizeCrmCustomer,
  normalizeCrmFollowup,
  listCrmCustomers,
  listCrmCustomersAll,
  saveCrmCustomer,
  autoCreateCrmFromSampleOrder,
  listSampleAutoCustomers,
  assignSampleAutoCustomers,
  cleanupSampleAutoCustomers,
  deleteCrmCustomer,
  listCrmFollowups,
  saveCrmFollowup,
  deleteCrmFollowup,
  crmSummary,
  crmOverview,
  // 项目商机与阶段推进
  CRM_PROJECT_STAGES,
  CRM_PROJECT_CURRENCIES,
  normalizeCrmProject,
  listCrmProjects,
  saveCrmProject,
  advanceCrmProject,
  deleteCrmProject,
  // 产品资料库
  DOC_TYPES,
  DOC_ALLOWED_EXTS,
  DOC_MAX_BYTES,
  isAllowedDocFile,
  filterDocs,
  normalizeDocFields,
  docOfRow,
  listDocs,
  saveDoc,
  getDocFile,
  voidDoc,
  publicWebsiteCatalog,
  adminListWebsiteCatalog,
  listPublicWebsiteCatalog,
  adminSaveWebsiteProduct,
  adminDeleteWebsiteProduct,
  adminSaveWebsiteSeries,
  adminDeleteWebsiteSeries,
  // 氧芙商城
  ensureShopTables,
  listShopProducts,
  getShopProduct,
  shopRegister,
  shopLogin,
  getShopCustomer,
  updateShopProfile,
  changeShopPassword,
  listShopOrders,
  getShopOrder,
  shopOrdersWithItems,
  readShopProof,
  createShopOrder,
  uploadShopProof,
  getShopProof,
  cancelShopOrderByCustomer,
  adminListShopProducts,
  adminSaveShopProduct,
  adminDeleteShopProduct,
  adminListShopOrders,
  adminConfirmShopPayment,
  adminShipShopOrder,
  adminFinishShopOrder,
  adminCancelShopOrder,
  adminListShopCustomers,
  adminReviewShopCustomer,
  adminUpdateShopCustomer,
};
