'use strict';

const state = {
  token: localStorage.getItem('inv_token') || '',
  user: null, // {username, role, display_name, perms:[], is_super}
  view: '',
  editing: {},
  userEditing: null,
  unread: 0,
  productNames: [], // 产品名称联想词（跨表格累积，存 localStorage）
  dictMap: {}, // 字典类型 → 词条数组（货物来源、供应商等）
  shipPlaces: [], // 发出地点候选词条（字典 + 历史发货记录）
  stockByPlace: {}, // 发出地点 → 该地点现有库存产品列表（发样时快速选择样品）
  stockDetailByPlace: {}, // 发出地点 → 产品 → { units: 单位数组, qty: 现有数量 }（发样时自动带出单位）
  packaging: {}, // 产品名称 → 包装规格列表（含拆零关系，来自 /api/packaging）
  docsFilter: { q: '', type: '' }, // 产品资料：搜索关键词与类型筛选
};

// 权限点（与 server/data.js 的 PERMISSIONS 保持一致）：group 分组、desc 说明、risk 风险级别
// risk=high 表示会影响总账/他人数据/账号安全，勾选时在界面上明确提示
const PERM_GROUPS = ['销售明细', '样品明细', '客户与项目', '仓储与库存', '生产', '资料与内容', '数据与审计', '系统管理'];
const PERMISSIONS = [
  { key: 'sales', group: '销售明细', label: '销售明细记录与销售数据（查看/补填）', desc: '查看销售明细与销售数据，补填客户、合同金额、销售单价、付款方式；不改库存账。', risk: 'mid' },
  { key: 'ship_apply', group: '销售明细', label: '待处理发货需求（处理订单）', desc: '处理客户采购订单：登记销售信息、生成发货申请；新采购订单会通知到你。', risk: 'normal' },
  { key: 'ship_handle', group: '销售明细', label: '发货历史记录（处理发货）', desc: '处理销售发货、填写物流信息；新发货申请会通知到你。', risk: 'mid' },
  { key: 'sample', group: '样品明细', label: '样品管理（发样申请 / 发样历史 / 已发样品统计）', desc: '查看并处理索样申请、发样历史与已发样品统计；发样会按克重扣减库存，新索样会通知到你。', risk: 'mid' },
  { key: 'crm_view', group: '客户与项目', label: '客户与跟进（查看）', desc: '查看客户档案、跟进记录、项目详情与客户情况汇总。', risk: 'normal' },
  { key: 'crm_edit', group: '客户与项目', label: '客户与跟进（编辑）', desc: '新增或修改客户、跟进记录与项目。', risk: 'mid' },
  { key: 'stock_view', group: '仓储与库存', label: '库存与出入库（只读）', desc: '查看各仓库存与出入库记录，不能新增、修改、删除。', risk: 'normal' },
  { key: 'bonded_edit', group: '仓储与库存', label: '保税仓数据（可增删改）', desc: '新增、修改、删除保税仓出入库记录，会直接改变库存账。', risk: 'high' },
  { key: 'shanghai_edit', group: '仓储与库存', label: '上海仓与其他仓数据（可增删改）', desc: '新增、修改、删除上海仓与补充仓出入库记录，会直接改变库存账。', risk: 'high' },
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
const PERM_TEMPLATES = [
  { key: 'sales', label: '销售（标准）', perms: ['sales', 'ship_apply', 'ship_handle', 'crm_view', 'crm_edit', 'doc_view', 'stock_view'], note: '能处理销售与发货、看客户与库存；不能改库存账、不看全公司汇总' },
  { key: 'client_manager', label: '客户经理', perms: ['crm_view', 'crm_edit', 'sales', 'ship_apply', 'stats', 'doc_view', 'doc_edit', 'stock_view'], note: '客户为主，含全公司汇总' },
  { key: 'warehouse', label: '库存管理', perms: ['bonded_edit', 'shanghai_edit', 'pickup', 'ship_apply', 'ship_handle', 'sample', 'stock_status', 'stats', 'doc_view', 'doc_edit'], note: '各仓出入库、发货与发样处理' },
  { key: 'production_manager', label: '生产管理', perms: ['production', 'ship_apply', 'stats', 'doc_view', 'stock_view'], note: '生产使用明细与发货申请' },
  { key: 'designer', label: '设计师', perms: ['product_edit', 'shop', 'stats', 'doc_view'], note: '官网与商城内容维护' },
  { key: 'bonded', label: '合作商操作员', perms: ['bonded_edit', 'ship_apply', 'stats', 'doc_view'], note: '只能操作保税仓数据' },
];

// 每包装折合 kg：带重量单位的规格先换算成 kg 再取数（950g/瓶 → 0.95、500克/袋 → 0.5、1.02kg/包 → 1.02、2吨/车 → 2000）
// 重量单位统一使用 g/克、kg/公斤、吨/T（不使用斤）；无重量单位时沿用旧规则取规格里第一个数值（如 170 桶、40.8 袋）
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
// 产品规格中的每包装 kg × 数量 = 小计(kg)
function specQty(spec, qty) {
  const n = specKgPerUnit(spec) * (Number(qty) || 0);
  return Math.round(n * 1000) / 1000;
}
function round3kg(n) { return Math.round((Number(n) || 0) * 1000) / 1000; }
// 批次字段归一（与后端一致）：「无」「-」「—」「/」与空值等价
function normBatchVal(v) {
  const s = String(v == null ? '' : v).trim();
  return /^(无|-|—|–|\/|\\|无批次|暂无)$/.test(s) ? '' : s;
}
// 批次精确键：仓库(补充仓) + 货柜号 + 产品名称 + 批次号（与后端 batchExactKey 一致）
// 批次精确键：仓库(补充仓) + 货柜号 + 产品名称 + 批次号 + 供应商（与后端一致）
// 不同供应商的同名产品视为不同产品：供应商不同 → 批次键不同 → 剩余数量各自独立
function outBatchKey(f, withWarehouse) {
  const parts = [];
  if (withWarehouse) parts.push(normBatchVal(f['仓库']));
  parts.push(normBatchVal(f['货柜号']));
  parts.push(String(f['产品名称'] || '').trim());
  parts.push(normBatchVal(f['批次号']));
  parts.push(String(f['供应商'] || '').trim());
  return parts.join('||');
}
// 产品包装列表：优先精确产品名，其次前缀匹配（巴西莓浆 ↔ 巴西莓浆14%）
function packagingListOf(product) {
  const map = state.packaging || {};
  const n = String(product || '').trim();
  if (!n) return [];
  if (map[n]) return map[n];
  const hit = Object.keys(map).find((k) => k && (k.startsWith(n) || n.startsWith(k)));
  return hit ? map[hit] : [];
}
// 判断收货方名称是否像一个仓库（含「仓/工厂/车间」或是「货物来源」里的仓库词条）
function isWarehouseLike(v) {
  const s = String(v || '').trim();
  if (!s) return false;
  if (/仓|工厂|车间/.test(s)) return true;
  return ((state.dictMap || {})['货物来源'] || []).includes(s);
}
// 剩余量（kg）：按批次汇总，供列表「剩余数量」按所选包装单位换算展示
function remainKgOfRow(f, ctx) {
  if (!ctx) return 0;
  const bk = outBatchKey(f, ctx.withWarehouse);
  if (ctx.byBatch[bk] != null) return ctx.byBatch[bk];
  const loose = `${normBatchVal(f['仓库'])}||${normBatchVal(f['货柜号'])}||${normBatchVal(f['批次号'])}`;
  const hit = ctx.byLoose[loose];
  if (hit && hit.keys.size === 1) return hit.kg;
  return 0;
}
function remainTextOfRow(f, ctx) {
  const kg = remainKgOfRow(f, ctx);
  const unit = String(f['数量单位'] || '').trim();
  const kpu = specKgPerUnit(f['产品规格']);
  if (kg <= 0) return qtyWithUnit(0, unit);
  if (kpu > 0) {
    const q = kg / kpu;
    if (Math.abs(q - Math.round(q)) < 1e-6) return qtyWithUnit(Math.round(q), unit);
  }
  // 不足整包装：按产品最小包装显示（如 37包（37.74kg））
  const list = packagingListOf(f['产品名称']);
  const min = list.filter((p) => p.kgPerUnit > 0).sort((a, b) => a.kgPerUnit - b.kgPerUnit)[0];
  if (min && kpu > 0 && min.kgPerUnit < kpu) {
    const q2 = kg / min.kgPerUnit;
    if (Math.abs(q2 - Math.round(q2)) < 1e-6) return `${fmtNum(Math.round(q2))}${min.数量单位 || ''}（${fmtNum(kg)}kg）`;
  }
  return `${fmtNum(kg)}kg`;
}
// 行排序：同一货柜号优先聚在一起（组顺序＝该货柜最早录入时间），组内按录入时间升序
function recordTimeMs(r, timeField) {
  const f = (r && r.fields) || {};
  for (const k of [timeField, '创建时间', '入库时间', '出库时间', '提货时间']) {
    if (!k) continue;
    const t = Date.parse(f[k]);
    if (!isNaN(t)) return t;
  }
  return 0;
}
// 出入库记录列表排序：按日期从近到远（自下而上时间递减）；同一天内再由近到远按时间排
function sortRowsByDateDesc(rows, cfg) {
  const dateField = (cfg && cfg.dateField) || '';
  const timeField = (cfg && cfg.timeField) || '';
  const meta = rows.map((r, i) => ({
    r, i,
    d: dateField ? bjDateFromValue(((r && r.fields) || {})[dateField]) : '',
    t: recordTimeMs(r, timeField),
  }));
  meta.sort((a, b) => {
    if (a.d !== b.d) return String(b.d).localeCompare(String(a.d));
    return (b.t - a.t) || (b.i - a.i);
  });
  return meta.map((x) => x.r);
}
function sortModuleRows(rows, cfg) {
  const timeField = (cfg && cfg.timeField) || '';
  const meta = rows.map((r, i) => ({
    r, i,
    t: recordTimeMs(r, timeField),
    c: String((r.fields && r.fields['货柜号']) || ''),
  }));
  meta.sort((a, b) => (a.t - b.t) || (a.i - b.i));
  const order = new Map();
  meta.forEach((x, i) => { if (!order.has(x.c)) order.set(x.c, i); });
  meta.sort((a, b) => ((order.get(a.c) - order.get(b.c)) || (a.t - b.t) || (a.i - b.i)));
  return meta.map((x) => x.r);
}
// 统计格标注单位：取一组记录中统一的数量单位，单位不唯一时留空
function commonUnit(list, getUnit) {
  const s = new Set();
  for (const x of list) { const u = String(getUnit(x) || '').trim(); if (u) s.add(u); }
  return s.size === 1 ? Array.from(s)[0] : '';
}
function qtyWithUnit(n, unit) { return fmtNum(n) + (unit ? String(unit) : ''); }
// 大表分页渲染：默认先渲染 200 行，点「显示更多」再追加 200 行，避免一次性渲染上千行造成卡顿
const rowLimitState = {};
function takeRows(key, rows, size = 200) {
  const limit = rowLimitState[key] || size;
  const list = rows.slice(0, limit);
  const rest = rows.length - list.length;
  const moreHtml = rest > 0
    ? `<div style="margin-top:8px"><button type="button" class="btn btn-ghost" data-more-rows="${key}">显示更多（剩余 ${rest} 条）</button></div>`
    : '';
  return { list, moreHtml };
}
function bindMoreRows(box, key, rerender) {
  const btn = box.querySelector(`[data-more-rows="${key}"]`);
  if (btn) btn.onclick = () => { rowLimitState[key] = (rowLimitState[key] || 200) + 200; rerender(); };
}
function resetRowLimit(key) { rowLimitState[key] = 200; }
// 库存行唯一键：货柜号+产品名称+批次号+产品规格+规格单位
// 不含货物来源（入库填原产地/上游仓，出库填当前所在仓库，两者本就不同）
// 不同规格/批次的货物绝不合并相加（数量单位不同不能混算）
function stockKeyOf(f) {
  return ['货柜号', '产品名称', '批次号', '产品规格', '规格单位']
    .map((k) => String((f || {})[k] || '')).join('||');
}
// 出库时可从现有库存滑动选择的维度（也是自动推理的匹配条件；不含货物来源，出库的货物来源是当前仓库）
const STOCK_PICK_KEYS = ['仓库', '货柜号', '供应商', '产品名称', '批次号'];
// 通用字段集：货柜号、货物来源、产品名称、批次号、产品规格、单位(规格)、数量、单位(数量)、小计、备注
// pick=true 时出库表可从现有库存中滑动选择 货柜号/产品名称/批次号
function baseFields(qtyKey, qtyLabel, withOrigin, pick) {
  const head = [
    { key: '货柜号', label: '货柜号', type: 'text', pick: !!pick },
  ];
  if (withOrigin) head.push({ key: '原料原产地', label: '原料原产地', type: 'text' });
  head.push({ key: '货物来源', label: '货物来源', type: 'dict', dictType: '货物来源' });
  head.push({ key: '供应商', label: '供应商', type: 'dict', dictType: '供应商', pick: !!pick });
  head.push(
    { key: '产品名称', label: '产品名称', type: 'text', dictType: '产品名称', pick: !!pick },
    { key: '批次号', label: '批次号', type: 'text', pick: !!pick },
    { key: '产品规格', label: '产品规格', type: 'text' },
    { key: '规格单位', label: '单位', type: 'text' },
    { key: qtyKey, label: qtyLabel, type: 'number' },
    { key: '数量单位', label: '单位', type: 'text' },
    { key: '小计(kg)', label: '小计(kg)', type: 'calc' },
  );
  return head;
}
const MODULES = {
  bonded: {
    title: '入库申请及记录',
    api: '/api/bonded',
    writePerm: 'bonded_edit',
    merge: ['货柜号'],
    remain: 'product',
    remainApi: '/api/bonded-stock',
    dateField: '入库日期',
    timeField: '入库时间',
    qtyField: '到货数量',
    fields: [
      { key: '入库日期', label: '入库日期', type: 'date', def: () => dfEnsure(state.view).selectedDate || todayStr() },
      ...baseFields('到货数量', '到货数量'),
      { key: '成本单价', label: '成本单价(元/kg)', type: 'number' },
      { key: '备注', label: '备注', type: 'text' },
    ],
    autoFields: () => ({ 入库日期: dfEnsure(state.view).selectedDate || todayStr() }),
    stamp: () => ({ 入库时间: new Date().toISOString() }),
  },
  shanghai_in: {
    title: '入库申请及记录',
    api: '/api/shanghai-in',
    writePerm: 'shanghai_edit',
    remain: 'product',
    remainApi: '/api/shanghai-stock',
    dateField: '入库日期',
    timeField: '入库时间',
    qtyField: '到货数量',
    fields: [
      { key: '入库日期', label: '入库日期', type: 'date', def: () => dfEnsure(state.view).selectedDate || todayStr() },
      ...baseFields('到货数量', '到货数量', true),
      { key: '成本单价', label: '成本单价(元/kg)', type: 'number' },
      { key: '备注', label: '备注', type: 'text' },
    ],
    autoFields: () => ({ 入库日期: dfEnsure(state.view).selectedDate || todayStr() }),
    stamp: () => ({ 入库时间: new Date().toISOString() }),
  },
  shanghai_out: {
    title: '出库申请及记录',
    api: '/api/shanghai-out',
    writePerm: 'shanghai_edit',
    remain: 'product',
    remainApi: '/api/shanghai-stock',
    dateField: '出库日期',
    timeField: '出库时间',
    qtyField: '发货数量',
    stockApi: '/api/shanghai-stock',
    fields: [
      { key: '出库日期', label: '出库日期', type: 'date', def: () => dfEnsure(state.view).selectedDate || todayStr() },
      ...baseFields('发货数量', '发货数量', true, true),
      { key: '收货人', label: '收货人', type: 'dictfree' },
      { key: '用途', label: '用途', type: 'combo', options: ['销售', '生产', '样品'] },
      { key: '收货信息', label: '收货信息', type: 'text' },
      { key: '运输费', label: '运输费(元)', type: 'number' },
      { key: '备注', label: '备注', type: 'text' },
    ],
    autoFields: () => ({ 出库日期: dfEnsure(state.view).selectedDate || todayStr(), 货物来源: '上海仓' }),
    stamp: () => ({ 出库时间: new Date().toISOString() }),
  },
  supp_in: {
    title: '入库申请及记录',
    api: '/api/supp-in',
    writePerm: 'shanghai_edit',
    remain: 'product',
    remainApi: '/api/supp-stock',
    dateField: '入库日期',
    timeField: '入库时间',
    qtyField: '到货数量',
    fields: [
      { key: '入库日期', label: '入库日期', type: 'date', def: () => dfEnsure(state.view).selectedDate || todayStr() },
      { key: '仓库', label: '仓库', type: 'text' },
      ...baseFields('到货数量', '到货数量', true),
      { key: '成本单价', label: '成本单价(元/kg)', type: 'number' },
      { key: '备注', label: '备注', type: 'text' },
    ],
    autoFields: () => ({ 入库日期: dfEnsure(state.view).selectedDate || todayStr() }),
    stamp: () => ({ 入库时间: new Date().toISOString() }),
  },
  supp_out: {
    title: '出库申请及记录',
    api: '/api/supp-out',
    writePerm: 'shanghai_edit',
    remain: 'product',
    remainApi: '/api/supp-stock',
    dateField: '出库日期',
    timeField: '出库时间',
    qtyField: '发货数量',
    stockApi: '/api/supp-stock',
    fields: [
      { key: '出库日期', label: '出库日期', type: 'date', def: () => dfEnsure(state.view).selectedDate || todayStr() },
      // 出库日期旁的「发货仓库」：货物调出时实际发货的仓库（不是货物现存仓库），从「货物来源」词条选择/输入
      { key: '仓库', label: '发货仓库', type: 'text', dictType: '货物来源' },
      ...baseFields('发货数量', '发货数量', true, true),
      { key: '收货方', label: '收货方', type: 'dictfree' },
      { key: '用途', label: '用途', type: 'combo', options: ['销售', '生产', '样品'] },
      { key: '收货信息', label: '收货信息', type: 'text' },
      { key: '运输费', label: '运输费(元)', type: 'number' },
      { key: '备注', label: '备注', type: 'text' },
    ],
    autoFields: () => ({ 出库日期: dfEnsure(state.view).selectedDate || todayStr() }),
    stamp: () => ({ 出库时间: new Date().toISOString() }),
  },
};

// 侧边栏结构：group 对应一级栏目（可含 subs 二级栏目），item.key 与 renderContent 的 view 对应，改名只改 label
const NAV = [
  { key: 'notify', label: '通知', perm: null },
  { key: 'stats', label: '汇总统计', perm: 'stats' },
  // 产品资料库：内部使用，按产品 + 供应商归档 COA / 检测报告 / 报关单等（不对外公开）
  { key: 'docs', label: '产品资料', perm: 'doc_view' },
  {
    group: '库存明细',
    collapsed: true,
    subs: [
      {
        label: '保税仓储明细',
        permAny: ['bonded_edit', 'stock_view'],
        items: [
          { key: 'bonded_stock', label: '仓库库存明细' },
          { key: 'bonded', label: '入库申请及记录', writePerm: 'bonded_edit' },
          { key: 'pickup', label: '出库申请及记录', permAny: ['pickup', 'stock_view'], writePerm: 'pickup' },
        ],
      },
      {
        label: '上海仓储明细',
        permAny: ['shanghai_edit', 'stock_view'],
        items: [
          { key: 'shanghai_stock', label: '仓库库存明细' },
          { key: 'shanghai_in', label: '入库申请及记录', writePerm: 'shanghai_edit' },
          { key: 'shanghai_out', label: '出库申请及记录', writePerm: 'shanghai_edit' },
        ],
      },
      {
        label: '其他仓库仓储明细',
        permAny: ['shanghai_edit', 'stock_view'],
        items: [
          { key: 'supp_stock', label: '仓库库存明细' },
          { key: 'supp_in', label: '入库申请及记录', writePerm: 'shanghai_edit' },
          { key: 'supp_out', label: '出库申请及记录', writePerm: 'shanghai_edit' },
        ],
      },
    ],
  },
  {
    group: '生产明细',
    collapsed: true,
    perm: 'production',
    items: [
      { key: 'production_feed', label: '生产使用明细' },
      { key: 'production_records', label: '生产数据记录' },
      { key: 'production_out', label: '生产出库记录' },
    ],
  },
  {
    group: '销售明细',
    collapsed: true,
    items: [
      // 销售发货管理
      { key: 'sales_stats', label: '销售明细记录', perm: 'sales' },
      { key: 'sales_records', label: '销售数据及记录', perm: 'sales' },
      { key: 'ship_apply', label: '待处理发货需求', permAny: ['ship_apply', 'ship_handle'] },
      { key: 'ship_handle', label: '发货历史记录', perm: 'ship_handle' },
    ],
  },
  {
    group: '样品明细',
    collapsed: true,
    items: [
      { key: 'sample_stats', label: '已发样品统计数据', perm: 'sample' },
      { key: 'sample_detail', label: '发样历史记录', perm: 'sample' },
      { key: 'sample_apply', label: '发样申请', perm: 'sample' },
    ],
  },
  {
    group: '客户与项目管理',
    collapsed: true,
    items: [
      { key: 'crm_overview', label: '客户情况汇总', permAny: ['crm_view', 'crm_edit'] },
      { key: 'crm_customers', label: '客户档案', permAny: ['crm_view', 'crm_edit'] },
      { key: 'crm_followups', label: '跟进记录', permAny: ['crm_view', 'crm_edit'] },
      { key: 'crm_projects', label: '项目详情', permAny: ['crm_view', 'crm_edit'] },
    ],
  },
  {
    group: '视觉与设计',
    collapsed: true,
    subs: [
      {
        label: '官网内容管理',
        perm: 'product_edit',
        items: [
          { key: 'catalog_products', label: '产品中心' },
          { key: 'catalog_series', label: '系列管理' },
        ],
      },
      {
        label: '官网商城管理',
        perm: 'shop',
        items: [
          { key: 'shop_products', label: '商城商品' },
          { key: 'shop_orders', label: '商城订单' },
          { key: 'shop_customers', label: '商城客户' },
        ],
      },
    ],
  },
  {
    group: '系统设置',
    collapsed: true,
    items: [
      { key: 'users', label: '用户管理', perm: 'user_admin' },
      { key: 'perms', label: '权限管理', perm: 'perm_admin' },
      { key: 'register', label: '代注册新操作员', perm: 'register' },
      { key: 'registrations', label: '注册审批', perm: 'approve' },
      { key: 'flow_check', label: '流转核查', perm: 'stats' },
      { key: 'system', label: '系统', perm: 'audit' },
    ],
  },
];

// 分组展开状态（undefined 表示按默认值）
const groupOpen = {};

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
// 飞书里时间存的是 UTC ISO 字符串，用户在北京时间（UTC+8），分组/显示/默认「今天」都按北京时间换算
const BJ_OFFSET = 8 * 3600 * 1000;
function toBeijing(d) { return new Date(d.getTime() + BJ_OFFSET); }
function bjTodayStr() {
  const d = toBeijing(new Date());
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
// 解析任意时间字符串为 Date，失败返回 null
function parseTime(v) {
  if (!v) return null;
  const t = Date.parse(v);
  return isNaN(t) ? null : new Date(t);
}
// ISO / 任意时间值 → 北京时间 datetime-local 输入值（YYYY-MM-DDTHH:mm:ss）
function toLocalInput(v) {
  const d = parseTime(v);
  if (!d) return '';
  const b = toBeijing(d);
  return `${bjDateStr(d)}T${String(b.getUTCHours()).padStart(2, '0')}:${String(b.getUTCMinutes()).padStart(2, '0')}:${String(b.getUTCSeconds()).padStart(2, '0')}`;
}
// datetime-local 输入值（按北京时间）→ ISO 字符串
function fromLocalInput(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  const t = Date.parse(`${s}+08:00`);
  return isNaN(t) ? s : new Date(t).toISOString();
}
function bjDateStr(d) {
  const b = toBeijing(d);
  return `${b.getUTCFullYear()}-${String(b.getUTCMonth() + 1).padStart(2, '0')}-${String(b.getUTCDate()).padStart(2, '0')}`;
}
function bjTimeStr(d) {
  const b = toBeijing(d);
  return `${String(b.getUTCHours()).padStart(2, '0')}:${String(b.getUTCMinutes()).padStart(2, '0')}:${String(b.getUTCSeconds()).padStart(2, '0')}`;
}

// ---------- 通用：按日期筛选 + 按日分组折叠（各统计/明细栏目共用同一套操作流程） ----------
// 每个视图独立保存「选中日期」与「展开的日期集合」；selectedDate='' 表示展示全部数据（默认），
// expanded 默认含今天，保证全部模式下「今日默认展开、其余折叠」
const dfState = {};
function dfEnsure(view) {
  if (!dfState[view]) dfState[view] = { selectedDate: bjTodayStr(), expanded: new Set([bjTodayStr()]) };
  return dfState[view];
}
// 从任意时间值（ISO 字符串 / YYYY-MM-DD）解析出北京时间的日期；失败返回 ''
function bjDateFromValue(v) {
  if (!v) return '';
  const s = String(v);
  // 已经是 YYYY-MM-DD 形式直接用（飞书日期字段存的就是本地日期字符串）
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m && !/[Tt]/.test(s)) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = parseTime(s);
  return d ? bjDateStr(d) : '';
}
function dateFilterBarHtml(ids, withObject) {
  // 出入库记录：日期筛选左侧增加「查看对象」框（文字输入 + 下拉滑动选择），日期只统计该对象在所选时段的记录
  const objHtml = withObject
    ? `<label class="audit-date-label">查看对象<input type="search" id="${ids.obj}" class="obj-input" list="${ids.objList}" placeholder="输入或选择：产品 / 批次 / 货柜号 / 供应商 / 收货方" autocomplete="off" /></label>
      <datalist id="${ids.objList}"></datalist>
      <select id="${ids.objSelect}" title="滑动选择查看对象"><option value="">全部对象</option></select>`
    : '';
  return `<div class="audit-filter">
    ${objHtml}
    <label class="audit-date-label">按日期查看<input type="date" id="${ids.date}" /></label>
    <button type="button" class="btn btn-ghost" id="${ids.today}">今天</button>
    <button type="button" class="btn btn-ghost" id="${ids.all}">显示全部</button>
    <span class="muted" id="${ids.summary}"></span>
  </div>`;
}
function bindDateFilter(ids, onChange) {
  const di = document.getElementById(ids.date);
  if (di) di.addEventListener('change', () => onChange(di.value));
  const tb = document.getElementById(ids.today);
  if (tb) tb.onclick = () => onChange(bjTodayStr());
  const ab = document.getElementById(ids.all);
  if (ab) ab.onclick = () => onChange('');
}
// 按北京时间日期分组；getDate(item)->'YYYY-MM-DD'|''，空值归入「未知日期」
function groupByDate(items, getDate) {
  const groups = new Map();
  for (const it of items) {
    const d = getDate(it) || '未知日期';
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d).push(it);
  }
  const dates = [...groups.keys()].sort().reverse();
  return { groups, dates };
}
// 渲染按日分组的可折叠列表
// opts: groups, dates, today, selectedDate, expanded(Set), headExtra(date,list)->html,
//       bodyHtml(date,list)->html, summaryEl, onToggle(date,isOpen)
function renderDayGroups(box, opts) {
  const { groups, dates, today, selectedDate, expanded, headExtra, bodyHtml, summaryEl } = opts;
  if (!dates.length) {
    box.innerHTML = '<div class="empty">暂无数据</div>';
    if (summaryEl) summaryEl.textContent = '';
    return;
  }
  let showDates = selectedDate ? [selectedDate] : dates;
  if (selectedDate && !groups.has(selectedDate)) showDates = [];
  if (!showDates.length) {
    box.innerHTML = `<div class="empty">${esc(selectedDate)} 暂无数据<br/><span class="muted">点击「显示全部」可按日浏览</span></div>`;
    if (summaryEl) summaryEl.textContent = '';
    return;
  }
  let html = '';
  let totalShown = 0;
  for (const dt of showDates) {
    const list = groups.get(dt) || [];
    totalShown += list.length;
    const forceOpen = !!selectedDate;
    const isOpen = forceOpen || expanded.has(dt) || !selectedDate;
    const isToday = dt === today;
    const extra = headExtra ? headExtra(dt, list) : '';
    html += `<div class="day-group">
      <div class="day-head" data-day="${esc(dt)}">
        <span class="day-toggle">${isOpen ? '▾' : '▸'}</span>
        <strong class="day-date">${esc(dt)}</strong>
        ${isToday ? '<span class="badge badge-today">今天</span>' : ''}
        <span class="muted">共 ${list.length} 条</span>
        ${extra ? `<span class="day-stats">${extra}</span>` : ''}
      </div>
      <div class="day-body ${isOpen ? '' : 'hidden'}">${bodyHtml(dt, list)}</div>
    </div>`;
  }
  box.innerHTML = html;
  if (summaryEl) {
    summaryEl.textContent = selectedDate
      ? `已筛选 ${selectedDate}，显示 ${totalShown} 条`
      : `共 ${dates.length} 天 / ${totalShown} 条记录（已全部展开）`;
  }
  // 点击日期标题即按该日期查看（在日期筛选框之间跳转）
  box.querySelectorAll('.day-date').forEach((el) => {
    el.style.cursor = 'pointer';
    el.title = '点击按该日期查看';
    el.onclick = (e) => {
      e.stopPropagation();
      const card = box.closest('.card');
      const di = card && card.querySelector('input[type="date"]');
      if (!di) return;
      di.value = el.textContent.trim();
      di.dispatchEvent(new Event('change'));
    };
  });
  box.querySelectorAll('.day-head').forEach((h) => {
    h.onclick = () => {
      const dt = h.dataset.day;
      const body = h.nextElementSibling;
      const tog = h.querySelector('.day-toggle');
      const isHidden = body.classList.toggle('hidden');
      if (isHidden) expanded.delete(dt); else expanded.add(dt);
      if (tog) tog.textContent = isHidden ? '▸' : '▾';
      if (opts.onToggle) opts.onToggle(dt, !isHidden);
    };
  });
}
function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
// 数字格式化：最多保留 3 位小数，去掉浮点尾差（如 95.89999999999999 -> 95.9）
function fmtNum(v) {
  const n = Number(v);
  if (!isFinite(n)) return esc(v);
  return String(Math.round(n * 1000) / 1000);
}
function toast(msg, isErr) {
  // 提交/保存成功统一用居中确认弹窗（点击或 2.2 秒后自动关闭），避免操作员漏看右上角小提示
  if (!isErr) {
    const mask = document.createElement('div');
    mask.className = 'toast-modal-mask';
    mask.innerHTML = `<div class="toast-modal"><div class="toast-modal-icon">✓</div><div class="toast-modal-text">${esc(msg)}</div><div class="toast-modal-tip">点击任意位置关闭</div></div>`;
    const close = () => mask.remove();
    mask.onclick = close;
    document.body.appendChild(mask);
    setTimeout(close, 2200);
    return;
  }
  const t = document.createElement('div');
  t.className = 'toast err';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}
function hasPerm(key) { return !!state.user && (state.user.is_super || (state.user.perms || []).includes(key)); }

// 前端 GET 短缓存 + 同接口并发去重：反复切菜单/视图时直接命中，避免重复请求与飞书查询
const apiGetCache = new Map();
const apiInflight = new Map();
const API_GET_TTL = 4000;
function invalidateApiCache() { apiGetCache.clear(); apiInflight.clear(); }

// ---------- 防重复提交 ----------
// 管理端每次写操作带 request_id（按「接口 + 提交内容」生成，同一分钟内相同内容视为同一次提交），
// 配合并发去重：卡顿连点或多标签重复点击只会真正执行一次。
const apiWriteInflight = new Map();
function stableStringify(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
}
function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}
function requestFingerprint(method, path, body) {
  const rest = { ...body };
  delete rest.request_id;
  return 'r' + hashStr(`${method} ${path} ${stableStringify(rest)}`) + '-' + Math.floor(Date.now() / 60000).toString(36);
}
async function api(path, opts = {}) {
  const method = (opts.method || 'GET').toUpperCase();
  if (method !== 'GET' && opts.body && typeof opts.body === 'object' && opts.idempotent !== false) {
    const body = { ...opts.body };
    if (!body.request_id) body.request_id = requestFingerprint(method, path, body);
    const inKey = `${method} ${path} ${body.request_id}`;
    const running = apiWriteInflight.get(inKey);
    if (running) return running;
    invalidateApiCache();
    const nextOpts = { ...opts, body };
    const task = apiRaw(path, nextOpts, method).finally(() => {
      apiWriteInflight.delete(inKey);
      invalidateApiCache();
    });
    apiWriteInflight.set(inKey, task);
    return task;
  }
  const cacheable = method === 'GET' && !opts.noCache;
  if (cacheable) {
    const hit = apiGetCache.get(path);
    if (hit && Date.now() - hit.at < API_GET_TTL) return hit.data;
    const running = apiInflight.get(path);
    if (running) return running;
  }
  if (!cacheable) invalidateApiCache();
  const task = apiRaw(path, opts, method);
  if (!cacheable) {
    try { return await task; } finally { invalidateApiCache(); }
  }
  apiInflight.set(path, task);
  try {
    const data = await task;
    apiGetCache.set(path, { at: Date.now(), data });
    return data;
  } finally {
    apiInflight.delete(path);
  }
}

async function apiRaw(path, opts, method) {
  const headers = { 'Content-Type': 'application/json' };
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  // 超时兜底：避免网络卡住时页面永久停在“加载中”
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout || 20000);
  let res;
  try {
    res = await fetch(path, {
      method,
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    if (e.name === 'AbortError') throw new Error('请求超时，请检查网络后重试');
    throw new Error('网络异常：' + (e.message || '请求失败'));
  }
  clearTimeout(timer);
  if (res.status === 401) { logout(); throw new Error('登录已过期，请重新登录'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '请求失败 ' + res.status);
  return data;
}

function logout() {
  state.token = ''; state.user = null;
  localStorage.removeItem('inv_token'); localStorage.removeItem('inv_user');
  document.getElementById('app-view').classList.add('hidden');
  document.getElementById('forgot-view').classList.add('hidden');
  const rv = document.getElementById('register-view');
  if (rv) rv.classList.add('hidden');
  document.getElementById('login-view').classList.remove('hidden');
}

// 岗位（与后端 server/data.js 的 ROLE_LABELS 保持一致；label 即注册表单「归属」的提交值）
const ROLE_OPTIONS = [
  { key: 'sales', label: '销售' },
  { key: 'client_manager', label: '客户经理' },
  { key: 'designer', label: '设计师' },
  { key: 'warehouse', label: '库存管理' },
  { key: 'production_manager', label: '生产管理' },
  { key: 'bonded', label: '合作商操作员' },
  { key: 'admin', label: '氧芙森林内部管理员' },
  { key: 'super', label: '超级管理员' },
];
// 自助/代注册可选归属：超级管理员只能由「用户管理」指定
const AFFILIATION_OPTIONS = ROLE_OPTIONS.filter((r) => r.key !== 'super');
function roleTextOf(role, isSuper) {
  if (isSuper) return '超级管理员';
  const hit = ROLE_OPTIONS.find((r) => r.key === role);
  return hit ? hit.label : '合作商操作员';
}
function roleLabel() {
  return roleTextOf(state.user.role, state.user.is_super);
}

let lastUnreadAt = 0;
function setNavBadge(id, n) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = n > 0 ? n : '';
  el.classList.toggle('hidden', n <= 0);
}
async function loadUnread(force) {
  // 短时间内重复切换菜单不再重复拉取通知，force 用于清空/已读后的强制刷新
  if (!force && Date.now() - lastUnreadAt < 5000) return;
  lastUnreadAt = Date.now();
  // 发货申请 / 发样申请的提醒不再挤在「通知」里，分别显示到对应申请栏目的数字角标
  const counts = { other: 0, shipping: 0, sample: 0 };
  try {
    const rows = await api('/api/notifications');
    rows.forEach((r) => {
      if (r.fields['已读'] === '是') return;
      const cat = notificationCategory(r);
      if (cat === 'sample') counts.sample += 1;
      else if (cat === 'shipping') counts.shipping += 1;
      else counts.other += 1;
    });
  } catch (_) { /* 通知拉取失败不影响主功能 */ }
  state.unread = counts.other;
  state.unreadByCat = counts;
  setNavBadge('nav-badge-notify', counts.other);
}
// 申请栏目的角标：按业务数据统计「待处理」条数（与栏目列表口径一致），不是未读通知数
let lastPendingAt = 0;
async function loadPendingCounts(force) {
  if (!force && Date.now() - lastPendingAt < 5000) return;
  lastPendingAt = Date.now();
  try {
    const [orders, ships, sales] = await Promise.all([
      api('/api/orders', { timeout: 25000 }).catch(() => []),
      api('/api/shipping', { timeout: 25000 }).catch(() => []),
      api('/api/sales-records', { timeout: 25000 }).catch(() => []),
    ]);
    const doneNos = new Set((ships || []).filter((r) => r.fields['状态'] === '已完成').map((r) => String(r.fields['申请单号'] || '')));
    const linkedNos = new Set((orders || []).map((r) => String(r.fields['发货单号'] || '')).filter(Boolean));
    const shipByNo = new Map((ships || []).map((r) => [String(r.fields['申请单号'] || ''), r]));
    let shipping = 0;
    let sample = 0;
    (orders || []).forEach((r) => {
      const f = r.fields || {};
      const st = f['状态'];
      let pending = st === '待处理' || (st === '已确认' && !doneNos.has(String(f['发货单号'] || '')));
      // 已发货但合同 / 物流信息没填完：与列表一样保留提醒，计入角标
      if (!pending && st === '已发货') {
        const sale = findSalesForOrder(f, sales);
        const ship = shipByNo.get(String(f['发货单号'] || '')) || null;
        pending = orderMissingList(sale && sale.fields, ship && ship.fields).length > 0;
      }
      if (!pending) return;
      if (f['订单类型'] === '样品') sample += 1; else shipping += 1;
    });
    (ships || []).forEach((r) => {
      const f = r.fields || {};
      if (f['状态'] !== '待处理') return;
      if (linkedNos.has(String(f['申请单号'] || ''))) return;
      if (f['申请类型'] === '发样') sample += 1; else shipping += 1;
    });
    setNavBadge('nav-badge-ship_apply', shipping);
    setNavBadge('nav-badge-sample_apply', sample);
  } catch (_) { /* 计数失败不影响页面使用 */ }
}

function visibleNav() {
  const permOk = (x) => (!x.perm || hasPerm(x.perm)) && (!x.permAny || x.permAny.some(hasPerm));
  const keepItem = permOk;
  return NAV.map((n) => {
    if (!n.group) return permOk(n) ? n : null;
    // 分组：先看组权限，再按子项权限过滤；子项全无权限则隐藏整组
    if (!permOk(n)) return null;
    if (n.subs) {
      const subs = n.subs.map((s) => {
        if (!permOk(s)) return null;
        const items = s.items.filter(keepItem);
        if (!items.length) return null;
        return Object.assign({}, s, { items });
      }).filter(Boolean);
      if (!subs.length) return null;
      return Object.assign({}, n, { subs });
    }
    const items = n.items.filter(keepItem);
    if (!items.length) return null;
    return Object.assign({}, n, { items });
  }).filter(Boolean);
}
// 某组权限能解锁哪些栏目（权限管理页「能看到的页面」预览用）
function navViewsForPerms(perms) {
  const has = (k) => (perms || []).includes(k);
  const permOk = (x) => (!x.perm || has(x.perm)) && (!x.permAny || x.permAny.some(has));
  const out = [];
  NAV.forEach((n) => {
    if (!n.group) { if (permOk(n)) out.push(n.label); return; }
    if (!permOk(n)) return;
    const items = [];
    if (n.subs) n.subs.forEach((s) => { if (permOk(s)) s.items.forEach((i) => { if (permOk(i)) items.push(i.label); }); });
    else (n.items || []).forEach((i) => { if (permOk(i)) items.push(i.label); });
    items.forEach((label) => out.push(label));
  });
  return out;
}
// 分组下的全部页面（subs 两级展开）
function groupItemsOf(n) {
  if (n.subs) return n.subs.reduce((acc, s) => acc.concat(s.items), []);
  return n.items || [];
}
function flatNav(nav) {
  const out = [];
  nav.forEach((n) => { if (n.group) groupItemsOf(n).forEach((i) => out.push(i)); else out.push(n); });
  return out;
}
function makeNavItem(n, isSub) {
  const div = document.createElement('div');
  const activeKey = state.view === 'sales_detail' ? 'stats' : state.view;
  div.className = 'nav-item' + (isSub ? ' sub' : '') + (activeKey === n.key ? ' active' : '');
  const badgeId = n.key === 'notify' ? 'nav-badge-notify'
    : n.key === 'ship_apply' ? 'nav-badge-ship_apply'
      : n.key === 'sample_apply' ? 'nav-badge-sample_apply' : '';
  div.innerHTML = esc(n.label) + (badgeId ? ` <span id="${badgeId}" class="badge-num hidden"></span>` : '');
  div.onclick = () => { state.view = n.key; renderApp(); };
  return div;
}

function renderApp() {
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('forgot-view').classList.add('hidden');
  const rv = document.getElementById('register-view');
  if (rv) rv.classList.add('hidden');
  document.getElementById('app-view').classList.remove('hidden');
  state.userEditing = null;
  document.getElementById('whoami').textContent = `${state.user.display_name}（${roleLabel()}）`;
  const nav = visibleNav();
  const flat = flatNav(nav);
  if (state.view !== 'sales_detail' && !flat.some((n) => n.key === state.view)) {
    state.view = flat.length ? flat[0].key : '';
  }
  renderSidebar();
  renderContent();
  loadUnread();
  loadPendingCounts();
  startBadgePolling();
  checkSalesPaymentReminders();
}

// 待办角标定时刷新：停留在页面也能及时看到新申请、待审核、待处理事项
// 页面可见时每 15 秒刷一次；切回标签页、窗口获得焦点时立即刷新
let badgeTimer = null;
function startBadgePolling() {
  if (badgeTimer) return;
  const tick = () => {
    if (!state.token || document.visibilityState !== 'visible') return;
    loadUnread(true);
    loadPendingCounts(true);
  };
  badgeTimer = setInterval(tick, 15000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
  window.addEventListener('focus', tick);
}

function renderSidebar() {
  const sb = document.getElementById('sidebar');
  const nav = visibleNav();
  sb.innerHTML = '';
  nav.forEach((n) => {
    if (n.group) {
      const containsCurrent = groupItemsOf(n).some((i) => i.key === state.view);
      if (groupOpen[n.group] === undefined) {
        groupOpen[n.group] = containsCurrent || !n.collapsed;
      }
      const open = groupOpen[n.group];
      const gd = document.createElement('button');
      gd.type = 'button';
      gd.className = 'nav-group' + (open ? ' open' : '');
      gd.innerHTML = `<span>${esc(n.group)}</span><span class="caret">▾</span>`;
      gd.onclick = () => {
        groupOpen[n.group] = !open;
        renderSidebar();
      };
      sb.appendChild(gd);
      if (!open) return;
      const pushItems = (items) => items.forEach((item) => sb.appendChild(makeNavItem(item, true)));
      if (n.subs) {
        n.subs.forEach((s) => {
          const st = document.createElement('div');
          st.className = 'nav-subgroup';
          st.textContent = s.label;
          sb.appendChild(st);
          pushItems(s.items);
        });
      } else {
        pushItems(n.items);
      }
    } else {
      sb.appendChild(makeNavItem(n, false));
    }
  });
}

// 表格视觉增强：给「数量/金额/库存…」类列的数字单元格加 .num（右对齐、等宽数字），让数值一眼可比
// 含合并单元格（rowspan/merged）的表格列序会错位，交由各自的渲染逻辑打标，这里跳过
function enhanceTables(root) {
  if (!root) return;
  root.querySelectorAll('table').forEach((t) => {
    if (t.classList.contains('grid-editor')) return;
    if (t.querySelector('td.merged, td[rowspan], th[rowspan]')) return;
    const ths = Array.from(t.querySelectorAll('thead th'));
    if (!ths.length) return;
    const numIdx = [];
    ths.forEach((th, i) => {
      if (th.classList.contains('num')) { numIdx.push(i); return; }
      const label = String(th.textContent || '').trim();
      if (/(数量|金额|现存|入库|出库|销量|单数|小计|合计|折合|库存|重量)/.test(label)) {
        th.classList.add('num');
        numIdx.push(i);
      }
    });
    if (!numIdx.length) return;
    t.querySelectorAll('tbody tr').forEach((tr) => {
      const tds = Array.from(tr.children).filter((el) => el.tagName === 'TD');
      if (!tds.length || tds.some((td) => td.colSpan > 1)) return;
      numIdx.forEach((i) => {
        const td = tds[i];
        if (!td) return;
        const txt = String(td.textContent || '').trim();
        if (/^-?[\d,]+(\.\d+)?\s*(kg|元|笔|单|桶|袋|箱|包|瓶|条)?$/i.test(txt)) td.classList.add('num');
      });
    });
  });
}
// 内容区是异步渲染的：监听 DOM 变化，渲染完成后自动补数字列样式
function initTableEnhancer() {
  const c = document.getElementById('content');
  if (!c || c.__tblEnhancer) return;
  c.__tblEnhancer = true;
  let timer = null;
  const run = () => { clearTimeout(timer); timer = setTimeout(() => enhanceTables(c), 50); };
  new MutationObserver(run).observe(c, { childList: true, subtree: true });
}
function renderContent() {
  const c = document.getElementById('content');
  initTableEnhancer();
  c.innerHTML = '';
  switch (state.view) {
    case 'pickup': return renderPickup(c);
    case 'shanghai_stock': return renderShanghaiStock(c);
    case 'bonded_stock': return renderBondedStock(c);
    case 'supp_stock': return renderSuppStock(c);
    case 'audit': return renderAudit(c);
    case 'system': return renderSystem(c);
    case 'register': return renderRegister(c);
    case 'registrations': return renderRegistrations(c);
    case 'users': return renderUsers(c);
    case 'perms': return renderPerms(c);
    case 'ship_apply': return renderShipApply(c);
    case 'ship_handle': return renderShipHandle(c);
    case 'notify': return renderNotify(c);
    case 'stats': return renderStats(c);
    case 'flow_check': return renderFlowCheck(c);
    case 'sales_detail': return renderSalesDetail(c);
    case 'orders': return renderOrders(c);
    case 'sample_apply':
    case 'sample_notify':
    case 'sample_pending': return renderSampleApply(c);
    case 'sample_detail': return renderSampleDetail(c);
    case 'sample_stats': return renderSampleStats(c);
    case 'ship_notify': return renderShipNotify(c);
    case 'sales_stats': return renderSalesStats(c);
    case 'sales_records': return renderSalesRecords(c);
    case 'production_feed': return renderProductionFeed(c);
    case 'production_records': return renderProductionRecords(c);
    case 'production_out': return renderProductionOut(c);
    case 'catalog_products': return renderCatalogProducts(c);
    case 'catalog_series': return renderCatalogSeries(c);
    case 'shop_products': return renderShopProducts(c);
    case 'shop_orders': return renderShopOrders(c);
    case 'shop_customers': return renderShopCustomers(c);
    case 'crm_overview': return renderCrmOverview(c);
    case 'crm_customers': return renderCrmCustomers(c);
    case 'crm_projects': return renderCrmProjects(c);
    case 'crm_followups': return renderCrmFollowups(c);
    case 'docs': return renderDocs(c);
    default:
      if (MODULES[state.view]) return renderTableModule(c, MODULES[state.view]);
      c.innerHTML = '<div class="empty">暂无可访问的模块，请联系管理员分配权限</div>';
  }
}

// ---------- 销售管理 ----------
function addDaysStr(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function salesMonthOf(r) {
  const f = r.fields || {};
  const d = String(f['出库日期'] || '') || bjDateFromValue(f['创建时间']);
  return String(d || '').slice(0, 7);
}
// 规格 + 规格单位合并展示，如 170kg/桶
function specUnitTextOf(spec, su) {
  const a = String(spec || '').trim();
  const b = String(su || '').trim();
  if (!a) return b;
  if (!b) return a;
  return a.includes(b) ? a : a + b;
}
// 销售明细记录：按月展示销售了哪些产品（含供应商、规格、单位、数量）
async function renderSalesStats(c) {
  const month = state.salesMonth || bjTodayStr().slice(0, 7);
  state.salesMonth = month;
  c.innerHTML = `<h2>销售明细记录</h2>
    <div class="card"><div class="audit-filter">
      <label class="audit-date-label">按月查看<input type="month" id="sales-month" value="${esc(month)}" /></label>
      <span class="muted" id="sales-stats-summary"></span>
    </div><div id="sales-stats-body" class="muted">加载中…</div></div>`;
  document.getElementById('sales-month').onchange = (e) => { state.salesMonth = e.target.value; renderSalesStats(c); };
  let rows = [];
  try { rows = await api('/api/sales-records'); } catch (e) {
    document.getElementById('sales-stats-body').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  // 出库来源记录：补出 供应商、规格（销售记录本身不存这两项）
  const srcRes = await Promise.allSettled([
    api('/api/pickup').catch(() => []),
    api('/api/shanghai-out').catch(() => []),
    api('/api/supp-out').catch(() => []),
  ]);
  const srcMap = new Map();
  srcRes.forEach((s) => {
    if (s.status === 'fulfilled') (s.value || []).forEach((r) => srcMap.set(String(r.record_id || ''), r.fields || {}));
  });
  const list = rows.filter((r) => salesMonthOf(r) === month);
  const map = new Map();
  for (const r of list) {
    const f = r.fields;
    const name = String(f['采购产品名称'] || '');
    if (!name) continue;
    const src = srcMap.get(String(f['来源记录ID'] || '')) || {};
    const supplier = String(src['供应商'] || '').trim();
    const spec = specUnitTextOf(src['产品规格'], src['规格单位']);
    const unit = String(f['数量单位'] || '');
    const key = `${name}||${supplier}||${spec}||${unit}`;
    if (!map.has(key)) map.set(key, { name, supplier, spec, unit, qty: 0, kg: 0, amount: 0, count: 0 });
    const it = map.get(key);
    const qty = Number(f['采购数量']) || 0;
    const rowKg = src['产品规格'] ? specQty(src['产品规格'], qty) : 0;
    const amt = Number(f['合同金额']) || 0;
    const price = Number(f['销售单价']) || 0;
    it.qty += qty;
    it.kg = round3kg(it.kg + rowKg);
    // 金额口径：合同金额优先，未填时按 销售单价×kg 估算（与汇总统计一致）
    it.amount += amt > 0 ? amt : (price > 0 ? Math.round(price * rowKg * 100) / 100 : 0);
    it.count += 1;
  }
  const items = Array.from(map.values()).sort((a, b) => b.amount - a.amount || b.kg - a.kg || b.qty - a.qty);
  const totalAmount = items.reduce((s, x) => s + x.amount, 0);
  const totalKg = round3kg(items.reduce((s, x) => s + x.kg, 0));
  document.getElementById('sales-stats-summary').textContent = `${month} 共 ${list.length} 笔销售，合计金额 ${fmtNum(totalAmount)} 元，合计 ${fmtNum(totalKg)}kg`;
  const body = document.getElementById('sales-stats-body');
  if (!items.length) { body.innerHTML = '<div class="empty">该月暂无销售记录</div>'; return; }
  let html = '<table><thead><tr><th>产品名称</th><th>供应商名称</th><th>规格</th><th>单位</th><th class="num">数量</th><th class="num">折合(kg)</th><th class="num">销售单价(元/kg)</th><th class="num">销售金额(元)</th></tr></thead><tbody>';
  for (const it of items) {
    const price = it.kg > 0 ? Math.round((it.amount / it.kg) * 100) / 100 : 0;
    html += `<tr><td>${esc(it.name)}</td><td>${esc(it.supplier || '—')}</td><td>${esc(it.spec || '—')}</td><td>${esc(it.unit || '—')}</td><td class="num">${fmtNum(it.qty)}</td><td class="num">${fmtNum(it.kg)}</td><td class="num">${price > 0 ? fmtNum(price) : '—'}</td><td class="num">${fmtNum(it.amount)}</td></tr>`;
  }
  html += `<tr><td><strong>合计</strong></td><td colspan="3" class="muted">共 ${list.length} 笔销售（数量按包装分列，合计按 kg 汇总）</td><td class="num muted">—</td><td class="num"><strong>${fmtNum(totalKg)}</strong></td><td class="num muted">—</td><td class="num"><strong>${fmtNum(totalAmount)}</strong></td></tr>`;
  html += '</tbody></table>';
  body.innerHTML = html;
}
// 销售信息缺项（用于红字提醒 + 后续补填）
function salesMissingList(f) {
  const miss = [];
  if (!String(f['客户名称'] || '').trim()) miss.push('客户名称');
  if (!Number(f['合同金额'])) miss.push('合同金额');
  if (!String(f['收货信息'] || '').trim()) miss.push('收货信息');
  const pay = String(f['付款方式'] || '').trim();
  // 周期结算允许暂不填付款日期（客户加急需先发货），不计入缺项
  if (!pay) miss.push('付款方式');
  if (!String(f['协议文件名'] || '').trim()) miss.push('采购销售协议');
  return miss;
}
// 物流信息缺项（承运、发出地点、运单号等可后续补填）
function shipMissingList(f) {
  return ['处理方式', '承运公司', '发出地点', '运单号'].filter((k) => !String(f[k] || '').trim());
}
// 采购订单缺项：销售信息 + 运单号；未填完的订单会继续留在「待处理发货需求」里红字提醒
function orderMissingList(saleF, shipF) {
  if (!saleF) return [];
  const miss = salesMissingList(saleF);
  if (shipF && !String(shipF['运单号'] || '').trim()) miss.push('运单号');
  return miss;
}
// 销售数据及记录：用途=销售的出库自动生成待处理事项，点开补全明细
async function renderSalesRecords(c) {
  c.innerHTML = `<h2>销售数据及记录</h2>
    <p class="muted" style="margin:0 0 12px">此处仅只读展示采购订单处理后的销售明细（客户、合同金额、付款方式与日期、采购销售协议与收货信息），数据不在此修改；如需补充或修改，请到「待处理发货需求」处理对应订单。</p>
    <div class="card">
      <div class="audit-filter">
        <select id="sales-filter"><option value="">全部状态</option><option value="待处理">待处理</option><option value="已登记">已登记</option></select>
        <input type="search" id="sales-search" class="search-input" placeholder="模糊搜索：客户 / 产品 / 仓库 / 收货信息" />
        <span class="muted" id="sales-summary"></span>
      </div>
      <div id="sales-list" class="muted">加载中…</div>
    </div>`;
  let rows = [];
  try { rows = await api('/api/sales-records'); } catch (e) {
    document.getElementById('sales-list').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  const filterEl = document.getElementById('sales-filter');
  const searchEl = document.getElementById('sales-search');
  filterEl.value = state.salesFilter || '';
  searchEl.value = state.salesSearch || '';
  const today = bjTodayStr();
  const soon = addDaysStr(today, 3);
  function paint() {
    const status = filterEl.value;
    const kw = searchEl.value.trim().toLowerCase();
    let list = rows.slice();
    if (status) list = list.filter((r) => String(r.fields['状态'] || '待处理') === status);
    if (kw) {
      const parts = kw.split(/\s+/).filter(Boolean);
      list = list.filter((r) => {
        const text = Object.values(r.fields || {}).join(' ').toLowerCase();
        return parts.every((p) => text.includes(p));
      });
    }
    list.sort((a, b) => {
      const pa = a.fields['状态'] === '待处理' ? 0 : 1;
      const pb = b.fields['状态'] === '待处理' ? 0 : 1;
      return pa - pb || String(b.fields['出库日期'] || '').localeCompare(String(a.fields['出库日期'] || ''));
    });
    const pending = rows.filter((r) => r.fields['状态'] !== '已登记').length;
    document.getElementById('sales-summary').textContent = `共 ${rows.length} 条，待处理 ${pending} 条；当前显示 ${list.length} 条`;
    const box = document.getElementById('sales-list');
    if (!list.length) { box.innerHTML = '<div class="empty">暂无销售事项</div>'; return; }
    let html = '<table><thead><tr><th>状态</th><th>出库日期</th><th>仓库</th><th>采购产品名称</th><th>采购数量</th><th>客户名称</th><th>合同金额(元)</th><th>销售单价(元/kg)</th><th>付款方式</th><th>付款日期</th><th>采购协议</th><th>操作</th></tr></thead><tbody>';
    const page = takeRows('sales_records', list);
    for (const r of page.list) {
      const f = r.fields;
      const st = String(f['状态'] || '待处理');
      const pd = String(f['付款日期'] || '');
      const dueSoon = pd && f['付款方式'] === '周期结算' && pd >= today && pd <= soon;
      const remark = String(f['备注'] || '').replace(/【需继续完成填写[^】]*】/g, '').trim();
      const statusCell = st === '已登记' ? '<span class="badge-ok">已登记</span>' : '<span class="badge-warn">待处理</span>';
      html += `<tr><td>${statusCell}</td>`
        + `<td>${esc(f['出库日期'] || '')}</td><td>${esc(f['仓库'] || '')}</td>`
        + `<td>${esc(f['采购产品名称'] || '')}</td><td>${qtyWithUnit(Number(f['采购数量']) || 0, f['数量单位'])}</td>`
        + `<td>${esc(f['客户名称'] || '待处理中填写')}</td><td>${fmtNum(Number(f['合同金额']) || 0)}</td>`
        + `<td>${Number(f['销售单价']) > 0 ? fmtNum(Number(f['销售单价'])) : '<span class="muted">—</span>'}</td>`
        + `<td>${esc(f['付款方式'] || '—')}</td><td${dueSoon ? ' class="due-soon"' : ''}>${esc(pd || '—')}${dueSoon ? '（临近）' : ''}</td>`
        + `<td>${esc(f['协议文件名'] || '未上传')}</td>`
        + `<td class="actions"><button type="button" class="mini" data-sale-detail="${r.record_id}">详情</button></td></tr>`;
      html += `<tr class="detail-row hidden" id="sale-detail-${r.record_id}"><td colspan="12">`
        + `收货信息：${esc(f['收货信息'] || '—')}　｜　备注：${esc(remark || '—')}　｜　记录时间：${esc(f['创建时间'] || '—')}`
        + `${st === '已登记' ? '' : '　｜　<strong>该笔销售尚未处理，请前往「待处理发货需求」处理对应采购订单并填写销售信息</strong>'}`
        + '</td></tr>';
    }
    html += '</tbody></table>';
    box.innerHTML = html + page.moreHtml;
    bindMoreRows(box, 'sales_records', paint);
    box.querySelectorAll('[data-sale-detail]').forEach((b) => {
      b.onclick = () => {
        const el = document.getElementById(`sale-detail-${b.dataset.saleDetail}`);
        if (el) el.classList.toggle('hidden');
      };
    });
  }
  filterEl.onchange = () => { state.salesFilter = filterEl.value; resetRowLimit('sales_records'); paint(); };
  searchEl.oninput = () => { state.salesSearch = searchEl.value; resetRowLimit('sales_records'); paint(); };
  paint();
}
// 付款日前 3 天弹窗提醒（周期结算且有付款日期的记录）
let salesReminderAt = 0;
async function checkSalesPaymentReminders() {
  if (!state.user || !hasPerm('sales')) return;
  if (Date.now() - salesReminderAt < 60 * 1000) return;
  salesReminderAt = Date.now();
  let rows;
  try { rows = await api('/api/sales-records'); } catch (e) { return; }
  const today = bjTodayStr();
  const soon = addDaysStr(today, 3);
  const due = rows.filter((r) => {
    const f = r.fields || {};
    const d = String(f['付款日期'] || '');
    return f['付款方式'] === '周期结算' && d && d >= today && d <= soon;
  });
  if (!due.length) return;
  const flagKey = `sales_pay_notice_${today}`;
  let shown = [];
  try { shown = JSON.parse(localStorage.getItem(flagKey) || '[]'); } catch (e) { shown = []; }
  const fresh = due.filter((r) => !shown.includes(r.record_id));
  if (!fresh.length) return;
  try { localStorage.setItem(flagKey, JSON.stringify(due.map((r) => r.record_id))); } catch (e) { /* 忽略 */ }
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `<div class="modal"><div class="modal-head"><strong>付款提醒</strong><button type="button" class="mini" id="pay-close">✕</button></div>
    <div class="modal-body"><p>以下销售记录将在 3 天内到付款日，请及时跟进：</p>
      <ul class="pay-list">${due.map((r) => `<li>${esc(r.fields['付款日期'])}　${esc(r.fields['客户名称'] || '未填客户')}　${esc(r.fields['采购产品名称'] || '')}　${qtyWithUnit(Number(r.fields['采购数量']) || 0, r.fields['数量单位'])}</li>`).join('')}</ul>
      <div class="modal-foot"><button type="button" class="btn btn-primary" id="pay-ok">知道了</button></div></div></div>`;
  document.body.appendChild(mask);
  mask.querySelector('#pay-ok').onclick = () => mask.remove();
  mask.querySelector('#pay-close').onclick = () => mask.remove();
}

// ---------- 通用仓库模块 ----------
async function renderTableModule(c, cfg) {
  const view = state.view;
  const st = dfEnsure(view);
  const ids = cfg.dateField ? {
    date: `df-${view}-date`, today: `df-${view}-today`, all: `df-${view}-all`, summary: `df-${view}-summary`,
    obj: `df-${view}-obj`, objList: `df-${view}-obj-list`, objSelect: `df-${view}-obj-select`,
  } : null;
  const filterBar = ids ? dateFilterBarHtml(ids, true) : '';
  const searchId = `search-${view}`;
  // 是否可写：只读权限（如「库存与出入库（只读）」）不渲染录入表单与增删改按钮
  const canWrite = !cfg.writePerm || hasPerm(cfg.writePerm);
  c.innerHTML = `<h2>${cfg.title}</h2>
    <div class="card"><div id="form-${view}">${canWrite ? '' : '<div class="muted">只读查看：你的权限仅能查看本页数据，不能新增、修改或删除记录。如需录入，请联系管理员开通对应仓储编辑权限。</div>'}</div></div>
    <div class="card">${filterBar}
      <div class="audit-filter"><input type="search" id="${searchId}" class="search-input" placeholder="模糊搜索：货柜号 / 产品名称 / 批次号 / 供应商 / 规格 / 备注（多个关键词用空格分隔）" /></div>
      <div id="list-${view}" class="muted">加载中…</div></div>`;
  // 列表、当前库存（出库选货 + 剩余数量）、产品包装层级 并行请求
  const stockUrl = cfg.stockApi || cfg.remainApi || '';
  const dictTypes = Array.from(new Set(cfg.fields.filter((f) => f.dictType).map((f) => f.dictType)));
  const [rowsRes, stockRes, packRes] = await Promise.allSettled([
    api(cfg.api),
    stockUrl ? api(stockUrl) : Promise.resolve([]),
    stockUrl ? api('/api/packaging') : Promise.resolve(null),
  ]);
  if (packRes && packRes.status === 'fulfilled' && packRes.value && typeof packRes.value === 'object') {
    state.packaging = packRes.value;
  }
  // 各字典（货物来源、供应商…）的词条
  const dictResults = await Promise.allSettled(dictTypes.map((t) => api(`/api/dict/${encodeURIComponent(t)}`)));
  const dictMap = {};
  dictTypes.forEach((t, i) => {
    const r = dictResults[i];
    dictMap[t] = r.status === 'fulfilled' && Array.isArray(r.value) ? r.value : [];
  });
  state.dictMap = dictMap;
  state.dictSources = dictMap['货物来源'] || [];
  const rows = rowsRes.status === 'fulfilled' ? (rowsRes.value || []) : [];
  if (rowsRes.status === 'rejected') toast(rowsRes.reason.message, true);
  collectProductNames(rows);
  // 现有库存（仅保留还有库存的货物），用于出库时的货柜号/产品名称/批次号滑动选择
  const stockRows = (stockRes.status === 'fulfilled' && Array.isArray(stockRes.value) ? stockRes.value : [])
    .filter((x) => Number(x.qty) > 0);
  // 剩余数量：按批次 kg 汇总（库存接口带 batchKey / batchKg），每行按所选包装单位换算展示；
  // 同批次整袋与拆零包互通（1袋=40包），基于全量数据计算不受日期筛选影响
  const withWarehouse = cfg.fields.some((f) => f.key === '仓库');
  let remainCtx = null;
  if (stockUrl) {
    remainCtx = { byBatch: {}, byLoose: {}, withWarehouse };
    const srows = stockRes.status === 'fulfilled' && Array.isArray(stockRes.value) ? stockRes.value : [];
    srows.forEach((s) => {
      const f = (s && s.fields) || {};
      const bk = s.batchKey || outBatchKey(f, withWarehouse);
      const kg = round3kg(Number(s.batchKg) || specQty(f['产品规格'], s.qty));
      remainCtx.byBatch[bk] = round3kg((remainCtx.byBatch[bk] || 0) + kg);
      const loose = `${normBatchVal(f['仓库'])}||${normBatchVal(f['货柜号'])}||${normBatchVal(f['批次号'])}`;
      if (!remainCtx.byLoose[loose]) remainCtx.byLoose[loose] = { kg: 0, keys: new Set() };
      remainCtx.byLoose[loose].kg = round3kg(remainCtx.byLoose[loose].kg + kg);
      remainCtx.byLoose[loose].keys.add(bk);
    });
  }
  if (canWrite) renderForm(cfg, rows, stockRows);

  // 「查看对象」候选：从记录里的产品 / 批次 / 货柜 / 供应商 / 收货方 / 仓库去重汇总
  const OBJ_FIELDS = ['产品名称', '批次号', '货柜号', '供应商', '收货方', '收货人', '仓库'];
  const objOptions = ids ? (() => {
    const set = new Set();
    rows.forEach((r) => {
      const f = (r && r.fields) || {};
      OBJ_FIELDS.forEach((k) => { const v = String(f[k] || '').trim(); if (v) set.add(v); });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'zh'));
  })() : [];
  const objListEl = ids ? document.getElementById(ids.objList) : null;
  const objSelectEl = ids ? document.getElementById(ids.objSelect) : null;
  if (objListEl) objListEl.innerHTML = objOptions.map((v) => `<option value="${esc(v)}"></option>`).join('');
  if (objSelectEl) objSelectEl.innerHTML = `<option value="">全部对象</option>${objOptions.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}`;

  function renderListLocal() {
    const box = document.getElementById(`list-${view}`);
    const summaryEl = ids ? document.getElementById(ids.summary) : null;
    const di = ids ? document.getElementById(ids.date) : null;
    const oi = ids ? document.getElementById(ids.obj) : null;
    const si = document.getElementById(searchId);
    if (di) di.value = st.selectedDate || '';
    if (oi && oi.value !== (st.obj || '')) oi.value = st.obj || '';
    if (objSelectEl && objSelectEl.value !== (st.obj || '')) objSelectEl.value = st.obj || '';
    if (si && si.value !== (st.search || '')) si.value = st.search || '';
    const objKw = String(st.obj || '').trim().toLowerCase();
    const kw = String(st.search || '').trim().toLowerCase();
    let shown = rows;
    // 查看对象：按产品 / 批次 / 货柜 / 供应商 / 收货方 / 仓库模糊匹配
    if (objKw) {
      shown = shown.filter((r) => {
        const f = (r && r.fields) || {};
        return OBJ_FIELDS.some((k) => String(f[k] || '').toLowerCase().includes(objKw));
      });
    }
    if (kw) {
      // 模糊搜索：所有列参与匹配，多个关键词需同时命中（空格分隔）；搜索时跨全部日期
      const parts = kw.split(/\s+/).filter(Boolean);
      shown = shown.filter((r) => {
        const text = cfg.fields.map((f) => String((r.fields || {})[f.key] ?? '')).join(' ').toLowerCase();
        return parts.every((p) => text.includes(p));
      });
    } else if (cfg.dateField && st.selectedDate) {
      shown = shown.filter((r) => bjDateFromValue(r.fields[cfg.dateField]) === st.selectedDate);
    }
    if (summaryEl) {
      const objLabel = objKw ? `对象「${String(st.obj).trim()}」` : '';
      summaryEl.textContent = kw
        ? `${objLabel ? objLabel + ' ' : ''}搜索「${st.search.trim()}」：${shown.length} / ${rows.length} 条（全部日期）`
        : (st.selectedDate
          ? `${objLabel ? objLabel + '，' : ''}已筛选 ${st.selectedDate}，显示 ${shown.length} / ${rows.length} 条`
          : `${objLabel ? objLabel + '，' : ''}共 ${shown.length} / ${rows.length} 条记录（全部日期）`);
    }
    renderList(cfg, shown, remainCtx, !canWrite);
  }
  if (ids) bindDateFilter(ids, (v) => { st.selectedDate = v; renderListLocal(); });
  if (ids) {
    const oi = document.getElementById(ids.obj);
    if (oi) oi.addEventListener('input', () => { st.obj = oi.value; renderListLocal(); });
    if (objSelectEl) objSelectEl.addEventListener('change', () => {
      st.obj = objSelectEl.value || '';
      if (oi) oi.value = st.obj;
      renderListLocal();
    });
  }
  const searchEl = document.getElementById(searchId);
  if (searchEl) searchEl.addEventListener('input', () => { st.search = searchEl.value; renderListLocal(); });
  renderListLocal();
}
// ---------- 库存状态（在售 / 下架 / 封存） ----------
// 规格：不同供应商的同名产品视为不同产品 → 状态按「产品名称 + 供应商」分别记录，互不影响
const STOCK_STATUS_OPTIONS = ['在售', '下架', '封存'];
const stockStatusKey = (name, supplier) => `${String(name || '').trim()}||${String(supplier || '').trim()}`;
let stockStatusCache = null;
async function loadStockStatusMap() {
  if (stockStatusCache) return stockStatusCache;
  let rows = [];
  try { rows = await api('/api/stock-status'); } catch (e) { rows = []; }
  const map = {};
  (rows || []).forEach((r) => { if (r.name) map[stockStatusKey(r.name, r.supplier)] = r; });
  stockStatusCache = map;
  return map;
}
function stockStatusInfo(map, name, supplier) {
  const sup = String(supplier || '').trim();
  const exact = map && map[stockStatusKey(name, sup)];
  if (exact) return exact;
  // 兼容历史数据：早期状态只按产品名称记录（无供应商），未单独设置供应商时沿用该记录
  if (sup && map && map[stockStatusKey(name, '')]) return map[stockStatusKey(name, '')];
  return { status: '在售', note: '', supplier: sup };
}
function stockStatusCell(name, supplier, map) {
  const info = stockStatusInfo(map, name, supplier);
  const cls = info.status === '封存' ? 'sealed' : info.status === '下架' ? 'off' : 'on';
  return `<td class="stock-status-cell"><select class="stock-status-pick ${cls}" data-status-name="${esc(name)}" data-status-sup="${esc(supplier || '')}">${STOCK_STATUS_OPTIONS.map((s) => `<option value="${s}" ${s === info.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td>`;
}
function stockNoteCell(name, supplier, map) {
  const info = stockStatusInfo(map, name, supplier);
  return `<td class="stock-note-cell"><input class="stock-note-input" data-note-name="${esc(name)}" data-note-sup="${esc(supplier || '')}" value="${esc(info.note || '')}" placeholder="状态备注（如封存原因）" /></td>`;
}
// 封存产品单独置顶展示：红色强调 + 备注 + 批次与合计重量（按产品 + 供应商分组）
function sealBannerHtml(items, map, unit) {
  const groups = new Map();
  for (const x of items) {
    const name = String(x.fields['产品名称'] || '').trim();
    if (!name) continue;
    const sup = String(x.fields['供应商'] || '').trim();
    const info = stockStatusInfo(map, name, sup);
    if (info.status !== '封存') continue;
    const key = stockStatusKey(name, sup);
    if (!groups.has(key)) groups.set(key, { name, sup, note: info.note || '', batches: 0, kg: 0 });
    const g = groups.get(key);
    g.batches += 1;
    g.kg += specQty(x.fields['产品规格'], x.qty);
  }
  if (!groups.size) return '';
  return `<div class="seal-banner">
    <div class="seal-title">封存产品（${groups.size}）· 已单独标记，出库前请确认</div>
    <ul>${Array.from(groups.values()).map((g) => `<li><b>${esc(g.name)}</b>${g.sup ? `<span class="seal-meta">${esc(g.sup)}</span>` : ''}<span class="seal-note">${esc(g.note || '未填写备注')}</span><span class="seal-meta">${g.batches} 个批次 · 合计 ${fmtNum(g.kg)}kg</span></li>`).join('')}</ul>
  </div>`;
}
function bindStockStatus(box, reload) {
  const noteOf = (name, sup) => {
    let value = '';
    box.querySelectorAll('[data-note-name]').forEach((i) => {
      if (i.dataset.noteName === name && String(i.dataset.noteSup || '') === String(sup || '')) value = i.value;
    });
    return value;
  };
  const statusOf = (name, sup) => {
    let value = '在售';
    box.querySelectorAll('[data-status-name]').forEach((s) => {
      if (s.dataset.statusName === name && String(s.dataset.statusSup || '') === String(sup || '')) value = s.value;
    });
    return value;
  };
  const save = async (name, sup, status, note) => {
    try {
      await api('/api/stock-status', { method: 'PUT', body: { 产品名称: name, 供应商: sup || '', 状态: status, 备注: note } });
      stockStatusCache = null;
      toast('状态已保存');
      reload();
    } catch (e) { toast(e.message, true); }
  };
  box.querySelectorAll('[data-status-name]').forEach((sel) => {
    sel.onchange = () => save(sel.dataset.statusName, sel.dataset.statusSup, sel.value, noteOf(sel.dataset.statusName, sel.dataset.statusSup));
  });
  box.querySelectorAll('[data-note-name]').forEach((input) => {
    input.onchange = () => save(input.dataset.noteName, input.dataset.noteSup, statusOf(input.dataset.noteName, input.dataset.noteSup), input.value);
  });
}

function renderCurrentStock(c) {
  if (state.view === 'bonded_stock') return renderBondedStock(c);
  if (state.view === 'supp_stock') return renderSuppStock(c);
  return renderShanghaiStock(c);
}

// 上海仓库库存明细：只读统计表，入库 − 出库 实时计算（统一批次/包装换算规则），不可手动改动
async function renderShanghaiStock(c) {
  c.innerHTML = `<h2>仓库库存明细（上海仓）</h2>
    <p class="muted" style="margin:0 0 12px">当前上海仓实际存放的货物及库存量，由入库记录减出库记录实时计算，不可手动修改；入库、出库有变更时此表自动更新。已出库清空（库存为 0）的货物不再展示。</p>
    <div class="card"><div id="shanghai-stock-body" class="muted">加载中…</div></div>`;
  const box = document.getElementById('shanghai-stock-body');
  let rows = [];
  try { rows = await api('/api/shanghai-stock'); } catch (e) { toast(e.message, true); }
  // 统一走服务端库存计算（同批次包装换算、出库扣减后数量 ≤ 0 的货物不展示）
  const items = (rows || []).filter((x) => Number(x.qty) > 0);
  const stMap = await loadStockStatusMap();
  if (!items.length) { box.innerHTML = '<div class="empty">上海仓暂无库存</div>'; return; }
  const ordered = sortModuleRows(items, { timeField: '入库时间' });
  let html = '<div class="table-scroll"><table><thead><tr><th>货柜号</th><th>供应商</th><th>产品名称</th><th>状态</th><th>状态备注</th><th>批次号</th><th>产品规格</th><th>单位</th><th>库存数量</th><th>单位</th><th>小计(kg)</th><th>备注</th></tr></thead><tbody>';
  ordered.forEach((x, i) => {
    const f = x.fields;
    const cur = String(f['货柜号'] || '');
    const prev = i > 0 ? String(ordered[i - 1].fields['货柜号'] || '') : null;
    let head = '';
    if (prev !== cur) {
      let n = 1;
      while (i + n < ordered.length && String(ordered[i + n].fields['货柜号'] || '') === cur) n++;
      head = `<td${n > 1 ? ` rowspan="${n}" class="merged"` : ''}>${esc(cur)}</td>`;
    }
    html += `<tr${stockStatusInfo(stMap, f['产品名称'], f['供应商']).status === '封存' ? ' class="row-sealed"' : ''}>${head}<td>${esc(f['供应商'] || '')}</td><td>${esc(f['产品名称'] || '')}</td>${stockStatusCell(f['产品名称'], f['供应商'], stMap)}${stockNoteCell(f['产品名称'], f['供应商'], stMap)}<td>${esc(f['批次号'] || '')}</td><td>${esc(f['产品规格'] || '')}</td><td>${esc(f['规格单位'] || '')}</td><td>${fmtNum(x.qty)}</td><td>${esc(f['数量单位'] || '')}</td><td>${fmtNum(specQty(f['产品规格'], x.qty))}</td><td>${esc(f['备注'] || '')}</td></tr>`;
  });
  html += '</tbody></table></div>';
  box.innerHTML = sealBannerHtml(items, stMap) + html;
  bindStockStatus(box, () => renderCurrentStock(c));
}
// 保税仓库库存明细：只读统计表，入库 − 出库 实时计算，不可手动改动
async function renderBondedStock(c) {
  c.innerHTML = `<h2>仓库库存明细（保税仓）</h2>
    <p class="muted" style="margin:0 0 12px">当前保税仓实际库存 = 入库申请及记录 − 出库申请及记录，实时计算，不可手动修改。</p>
    <div class="card"><div id="bonded-stock-body" class="muted">加载中…</div></div>`;
  const box = document.getElementById('bonded-stock-body');
  let rows = [];
  try { rows = await api('/api/bonded-stock'); } catch (e) { toast(e.message, true); }
  const items = (rows || []).filter((x) => Number(x.qty) > 0);
  const stMap = await loadStockStatusMap();
  if (!items.length) { box.innerHTML = '<div class="empty">保税仓暂无库存</div>'; return; }
  const ordered = sortModuleRows(items, { timeField: '创建时间' });
  let html = '<div class="table-scroll"><table><thead><tr><th>货柜号</th><th>供应商</th><th>产品名称</th><th>状态</th><th>状态备注</th><th>批次号</th><th>产品规格</th><th>单位</th><th>库存数量</th><th>单位</th><th>小计(kg)</th><th>备注</th></tr></thead><tbody>';
  ordered.forEach((x, i) => {
    const f = x.fields;
    const cur = String(f['货柜号'] || '');
    const prev = i > 0 ? String(ordered[i - 1].fields['货柜号'] || '') : null;
    let head = '';
    if (prev !== cur) {
      let n = 1;
      while (i + n < ordered.length && String(ordered[i + n].fields['货柜号'] || '') === cur) n++;
      head = `<td${n > 1 ? ` rowspan="${n}" class="merged"` : ''}>${esc(cur)}</td>`;
    }
    html += `<tr${stockStatusInfo(stMap, f['产品名称'], f['供应商']).status === '封存' ? ' class="row-sealed"' : ''}>${head}<td>${esc(f['供应商'] || '')}</td><td>${esc(f['产品名称'] || '')}</td>${stockStatusCell(f['产品名称'], f['供应商'], stMap)}${stockNoteCell(f['产品名称'], f['供应商'], stMap)}<td>${esc(f['批次号'] || '')}</td><td>${esc(f['产品规格'] || '')}</td><td>${esc(f['规格单位'] || '')}</td><td>${fmtNum(x.qty)}</td><td>${esc(f['数量单位'] || '')}</td><td>${fmtNum(specQty(f['产品规格'], x.qty))}</td><td>${esc(f['备注'] || '')}</td></tr>`;
  });
  html += '</tbody></table></div>';
  box.innerHTML = sealBannerHtml(items, stMap) + html;
  bindStockStatus(box, () => renderCurrentStock(c));
}
// 补充仓储库存明细（工厂仓）：只读统计表，按仓库汇总入库 − 出库
async function renderSuppStock(c) {
  c.innerHTML = `<h2>仓库库存明细（补充仓储）</h2>
    <p class="muted" style="margin:0 0 12px">各补充仓库（工厂仓）当前库存 = 入库申请及记录 − 出库申请及记录，实时计算，不可手动修改。仓储位置即仓库名称。</p>
    <div class="card"><div id="supp-stock-body" class="muted">加载中…</div></div>`;
  const box = document.getElementById('supp-stock-body');
  let rows = [];
  try { rows = await api('/api/supp-stock'); } catch (e) { toast(e.message, true); }
  const items = (rows || []).filter((x) => Number(x.qty) > 0);
  const stMap = await loadStockStatusMap();
  if (!items.length) { box.innerHTML = '<div class="empty">补充仓暂无库存</div>'; return; }
  const ordered = items.slice().sort((a, b) => String(a.fields['仓库'] || '').localeCompare(String(b.fields['仓库'] || ''), 'zh') || String(a.fields['货柜号'] || '').localeCompare(String(b.fields['货柜号'] || ''), 'zh') || (a.ts - b.ts));
  let html = '<div class="table-scroll"><table><thead><tr><th>仓储位置</th><th>货柜号</th><th>原料原产地</th><th>供应商</th><th>产品名称</th><th>状态</th><th>状态备注</th><th>批次号</th><th>产品规格</th><th>单位</th><th>库存数量</th><th>单位</th><th>小计(kg)</th><th>备注</th></tr></thead><tbody>';
  ordered.forEach((x, i) => {
    const f = x.fields;
    const curLoc = String(f['仓库'] || '');
    const curBox = String(f['货柜号'] || '');
    const prev = i > 0 ? ordered[i - 1].fields : null;
    const key = `${curLoc}||${curBox}`;
    const prevKey = prev ? `${String(prev['仓库'] || '')}||${String(prev['货柜号'] || '')}` : null;
    let lead = '';
    if (prevKey !== key) {
      let n = 1;
      while (i + n < ordered.length) {
        const nf = ordered[i + n].fields;
        if (`${String(nf['仓库'] || '')}||${String(nf['货柜号'] || '')}` !== key) break;
        n++;
      }
      lead = `<td${n > 1 ? ` rowspan="${n}" class="merged"` : ''}>${esc(curLoc)}</td><td${n > 1 ? ` rowspan="${n}" class="merged"` : ''}>${esc(curBox)}</td>`;
    }
    html += `<tr${stockStatusInfo(stMap, f['产品名称'], f['供应商']).status === '封存' ? ' class="row-sealed"' : ''}>${lead}<td>${esc(f['原料原产地'] || '')}</td><td>${esc(f['供应商'] || '')}</td><td>${esc(f['产品名称'] || '')}</td>${stockStatusCell(f['产品名称'], f['供应商'], stMap)}${stockNoteCell(f['产品名称'], f['供应商'], stMap)}<td>${esc(f['批次号'] || '')}</td><td>${esc(f['产品规格'] || '')}</td><td>${esc(f['规格单位'] || '')}</td><td>${fmtNum(x.qty)}</td><td>${esc(f['数量单位'] || '')}</td><td>${fmtNum(specQty(f['产品规格'], x.qty))}</td><td>${esc(f['备注'] || '')}</td></tr>`;
  });
  html += '</tbody></table></div>';
  box.innerHTML = sealBannerHtml(items, stMap) + html;
  bindStockStatus(box, () => renderCurrentStock(c));
}
// 产品名称联想词：把各表格已用过的产品名称累积到本地缓存，供录入时自动匹配
function collectProductNames(rows) {
  const set = new Set(state.productNames || []);
  try {
    JSON.parse(localStorage.getItem('inv_product_names') || '[]').forEach((v) => { if (v) set.add(v); });
  } catch (e) { /* 本地缓存损坏时忽略 */ }
  (rows || []).forEach((r) => {
    const v = String((r.fields || {})['产品名称'] || '').trim();
    if (v) set.add(v);
  });
  state.productNames = Array.from(set).sort();
  try { localStorage.setItem('inv_product_names', JSON.stringify(state.productNames)); } catch (e) { /* 存储不可用时仅本次会话生效 */ }
}
// 类 Excel 表格录入：多行增删 + 从 Excel 粘贴多行 + 批量提交
// 数据列顺序与 cfg.fields 一致，粘贴时按列顺序自动对应（小计列为自动计算，不参与粘贴）
function gridEmptyRow(cfg) {
  const o = {};
  for (const f of cfg.fields) o[f.key] = f.def ? f.def() : '';
  return o;
}
// 单元格值标准化：数字去千分位、日期兼容 2026/12/14 与 2026.12.14
function normCellValue(f, v) {
  let s = String(v ?? '').trim();
  if (f.type === 'number') return s.replace(/,/g, '');
  if (f.type === 'date') {
    const m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
    if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  }
  return s;
}
// 解析从 Excel 复制的文本：优先按 Tab 分列，退化为逗号，再退化为单列
function parsePastedRows(text) {
  return String(text || '').replace(/\r/g, '').split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => {
      let cells;
      if (line.includes('\t')) cells = line.split('\t');
      else if (line.includes(',')) cells = line.split(',');
      else cells = [line];
      return cells;
    });
}
function renderForm(cfg, rows, stockRows) {
  const view = state.view;
  const editingId = state.editing[view];
  const editing = editingId ? rows.find((r) => r.record_id === editingId) : null;
  const box = document.getElementById(`form-${view}`);
  if (!box) return;
  const calcField = cfg.fields.find((f) => f.type === 'calc');
  const editFields = cfg.fields.filter((f) => f.type !== 'calc');
  // 字典字段（货物来源、供应商、产品名称…）：每个字段一个 datalist，可分别维护选项
  const dictFields = cfg.fields.filter((f) => f.type === 'dict' || f.dictType);
  const dictIdByKey = new Map();
  dictFields.forEach((f, i) => dictIdByKey.set(f.key, `dl-${view}-dict-${i}`));
  const dictValuesOf = (type) => ((state.dictMap || {})[type] || []);
  // 出库时可滑动选择的字段（数据来自当前库存）
  const stockList = Array.isArray(stockRows) ? stockRows : [];
  const stockValueCache = new Map();
  function stockValues(key) {
    if (stockValueCache.has(key)) return stockValueCache.get(key);
    const set = new Set();
    stockList.forEach((s) => {
      const v = String(((s && s.fields) || {})[key] || '').trim();
      if (v) set.add(v);
    });
    const arr = Array.from(set).sort();
    stockValueCache.set(key, arr);
    return arr;
  }
  // 编辑模式只渲染一行；新增模式默认给 3 行空白，便于连续录入
  let draft = editing ? [{ ...gridEmptyRow(cfg), ...editing.fields }] : [gridEmptyRow(cfg), gridEmptyRow(cfg), gridEmptyRow(cfg)];

  // 临时保存：录入过程中的内容存到本地，切换页面核对后可回来继续（编辑单条记录不存草稿）
  const draftKey = `inv_draft_${view}`;
  let restored = false;
  const draftHasContent = (list) => list.some((r) => editFields.some((f) => !f.def && String(r[f.key] ?? '').trim() !== ''));
  function draftSavedAt() {
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) || 'null');
      return saved && saved.at ? bjTimeStr(new Date(saved.at)) : '';
    } catch (e) { return ''; }
  }
  function paintDraftHint() {
    const el = document.getElementById('draft-hint');
    if (!el) return;
    if (editing) { el.textContent = ''; return; }
    const t = draftSavedAt();
    el.textContent = !t ? '' : (restored ? `已恢复临时保存的内容（${t}）` : `已临时保存 ${t}`);
  }
  function writeDraft(toastIt) {
    if (editing) return;
    try {
      if (draftHasContent(draft)) localStorage.setItem(draftKey, JSON.stringify({ at: Date.now(), rows: draft }));
      else localStorage.removeItem(draftKey);
    } catch (e) { return; }
    restored = false;
    paintDraftHint();
    if (toastIt) toast('已临时保存，可切换页面查看后再回来继续录入');
  }
  let draftTimer = null;
  function queueDraftSave() {
    if (editing) return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => writeDraft(false), 600);
  }
  if (!editing) {
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) || 'null');
      if (saved && Array.isArray(saved.rows) && draftHasContent(saved.rows)) {
        draft = saved.rows.map((r) => ({ ...gridEmptyRow(cfg), ...r }));
        restored = true;
      }
    } catch (e) { /* 损坏的草稿直接忽略 */ }
  }
  // 写入某格（同时更新页面输入框与草稿）
  function setCell(i, key, v) {
    const tbody = document.getElementById(`grid-${view}`);
    const inp = tbody ? Array.from(tbody.querySelectorAll('input[data-row]'))
      .find((el) => Number(el.dataset.row) === i && el.dataset.key === key) : null;
    if (inp) inp.value = v;
    if (draft[i]) draft[i][key] = v;
  }
  // 库存匹配（归一：「无」与空值等价；产品名称允许前缀相互匹配，巴西莓浆 ↔ 巴西莓浆14%）
  function stockMatchesRow(sFields, r) {
    const chosen = STOCK_PICK_KEYS.filter((k) => String(r[k] || '').trim());
    if (!chosen.length) return false;
    return chosen.every((k) => {
      const a = normBatchVal(sFields[k]);
      const b = normBatchVal(r[k]);
      if (a === b) return true;
      if (k === '产品名称' && a && b) return a.startsWith(b) || b.startsWith(a);
      return false;
    });
  }
  // 该行可选的包装规格（产品包装层级）：批次命中库存时只列同一包装族（如 40.8袋/20.4箱/1.02包），否则列产品全部规格
  function specOptionsForRow(i) {
    const r = draft[i] || {};
    let list = packagingListOf(r['产品名称']);
    if (!list.length) return [];
    const matches = stockList.filter((s) => stockMatchesRow((s && s.fields) || {}, r));
    const fam = new Set();
    matches.forEach((s) => {
      const kg = round3kg(specKgPerUnit(((s && s.fields) || {})['产品规格']));
      const it = list.find((p) => Math.abs(p.kgPerUnit - kg) < 1e-6);
      if (it) fam.add(String(it.族 || it.kgPerUnit));
    });
    if (fam.size) list = list.filter((p) => fam.has(String(p.族 || p.kgPerUnit)));
    return list.slice().sort((a, b) => b.kgPerUnit - a.kgPerUnit);
  }
  function packLabel(p, product) {
    const unit = String(p.数量单位 || '').trim();
    const head = `${fmtNum(p.kgPerUnit)}kg/${unit || '单位'}`;
    const list = packagingListOf(product);
    const baseKg = Number(p.族 || 0);
    if (baseKg > 0 && p.kgPerUnit > baseKg) {
      const base = list.find((x) => Math.abs(x.kgPerUnit - baseKg) < 1e-6);
      const baseUnit = base ? String(base.数量单位 || '').trim() : '';
      const n = base && base.kgPerUnit > 0 ? Math.round(p.kgPerUnit / base.kgPerUnit) : 0;
      if (baseUnit && n > 1) return `${head}（1${unit || '件'}=${n}${baseUnit}）`;
    }
    if (baseKg > 0 && Math.abs(p.kgPerUnit - baseKg) < 1e-6) return `${head}（最小包装）`;
    return head;
  }
  function specPickOptionsHtml(i) {
    const r = draft[i] || {};
    const opts = specOptionsForRow(i).map((p) => {
      const val = JSON.stringify({ s: p.产品规格, su: p.规格单位, qu: p.数量单位 });
      return `<option value="${esc(val)}">${esc(packLabel(p, r['产品名称']))}</option>`;
    }).join('');
    return `<option value="">选择包装</option>${opts}`;
  }
  function refreshSpecPick(i) {
    const tbody = document.getElementById(`grid-${view}`);
    if (!tbody) return;
    const sel = tbody.querySelector(`select.spec-pick[data-row="${i}"]`);
    if (sel) sel.innerHTML = specPickOptionsHtml(i);
  }
  // 自动推理：按已选的 仓库/货柜号/货物来源/产品名称/批次号，从现有库存带出 货物来源、产品规格、规格单位、数量单位
  function inferStock(i) {
    const r = draft[i];
    if (!r || !cfg.stockApi || !stockList.length) return;
    const chosen = STOCK_PICK_KEYS.filter((k) => String(r[k] || '').trim());
    if (!chosen.length) return;
    const matches = stockList.filter((s) => stockMatchesRow((s && s.fields) || {}, r));
    if (!matches.length) { refreshSpecPick(i); return; }
    // 只选了产品名称/批次号时，若库存里该批次唯一对应一个货柜号则自动补上，保证出库记录完整且能与库存批次对上
    if (!normBatchVal(r['货柜号'])) {
      const containers = new Set(matches.map((s) => normBatchVal(((s && s.fields) || {})['货柜号'])).filter(Boolean));
      if (containers.size === 1) setCell(i, '货柜号', Array.from(containers)[0]);
    }
    refreshSpecPick(i);
    for (const k of ['供应商', '产品规格', '规格单位', '数量单位']) {
      const vals = new Set(matches.map((s) => String((s.fields || {})[k] || '').trim()).filter(Boolean));
      if (vals.size !== 1) continue;
      const v = Array.from(vals)[0];
      if (String(r[k] || '').trim() !== v) setCell(i, k, v);
    }
    recompute(r);
    const tbody = document.getElementById(`grid-${view}`);
    if (calcField && tbody) {
      const cell = tbody.querySelector(`input[data-row="${i}"][data-key="${calcField.key}"]`);
      if (cell) cell.value = fmtNum(r[calcField.key]);
    }
    queueDraftSave();
  }

  function recompute(row) {
    if (calcField) row[calcField.key] = specQty(row['产品规格'], row[cfg.qtyField]);
    return row;
  }
  function sync() {
    const tbody = document.getElementById(`grid-${view}`);
    if (!tbody) return;
    tbody.querySelectorAll('input[data-row]').forEach((el) => {
      const i = Number(el.dataset.row);
      if (draft[i]) draft[i][el.dataset.key] = el.value;
    });
  }
  function paint() {
    const tbody = document.getElementById(`grid-${view}`);
    if (!tbody) return;
    tbody.innerHTML = draft.map((r, i) => {
      let tds = `<td class="grid-idx">${i + 1}</td>`;
      for (const f of cfg.fields) {
        if (f.type === 'calc') {
          const v = r[f.key] === '' || r[f.key] == null ? '' : fmtNum(r[f.key]);
          tds += `<td><input class="calc-cell" readonly data-row="${i}" data-key="${esc(f.key)}" type="text" value="${v}" placeholder="${esc(f.label)}" /></td>`;
          continue;
        }
        if (f.type === 'stamp') {
          tds += `<td><input data-row="${i}" data-key="${esc(f.key)}" type="datetime-local" step="1" value="${esc(toLocalInput(r[f.key]))}" placeholder="${esc(f.label)}" /></td>`;
          continue;
        }
        if (f.type === 'date') {
          tds += `<td><input data-row="${i}" data-key="${esc(f.key)}" type="date" value="${esc(bjDateFromValue(r[f.key]))}" placeholder="${esc(f.label)}" /></td>`;
          continue;
        }
        // 收货方/收货人：既能直接拼写输入，也能从右侧下拉里滑动选择已有词条
        if (f.type === 'dictfree') {
          const opts = (state.dictSources || []).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
          tds += `<td><div class="combo-cell"><input data-row="${i}" data-key="${esc(f.key)}" type="text" list="dl-sources" value="${esc(r[f.key] ?? '')}" placeholder="${esc(f.label)}（可直接输入）" /><select class="combo-pick" data-row="${i}" data-key="${esc(f.key)}" title="选择已有词条"><option value="">选择</option>${opts}</select></div></td>`;
          continue;
        }
        // 固定词条 + 可自由输入（如「用途」：销售）
        if (f.type === 'combo') {
          const set = new Set(f.options || []);
          draft.forEach((row) => { const v = String(row[f.key] || '').trim(); if (v) set.add(v); });
          const opts = Array.from(set).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
          tds += `<td><div class="combo-cell"><input data-row="${i}" data-key="${esc(f.key)}" type="text" value="${esc(r[f.key] ?? '')}" placeholder="${esc(f.label)}（可输入或选择）" /><select class="combo-pick" data-row="${i}" data-key="${esc(f.key)}" title="选择固定词条"><option value="">选择</option>${opts}</select></div></td>`;
          continue;
        }
        // 出库：产品规格升级为「包装规格」下拉（整袋 40.8kg/袋 / 拆零 1.02kg/包 等），仍可手输
        if (cfg.stockApi && f.key === '产品规格') {
          tds += `<td><div class="combo-cell"><input data-row="${i}" data-key="产品规格" type="text" value="${esc(r[f.key] ?? '')}" placeholder="产品规格" /><select class="spec-pick" data-row="${i}" title="选择包装规格"><option value="">选择包装</option>${specOptionsForRow(i).map((p) => `<option value="${esc(JSON.stringify({ s: p.产品规格, su: p.规格单位, qu: p.数量单位 }))}">${esc(packLabel(p, r['产品名称']))}</option>`).join('')}</select></div></td>`;
          continue;
        }
        // 出库：货柜号/产品名称/批次号/仓库 可从现有库存中滑动选择
        if (f.pick && stockList.length) {
          const opts = stockValues(f.key).map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
          const suggestAttr = f.key === '产品名称' ? ' list="dl-products" autocomplete="off"' : '';
          const dictAttr = f.type === 'dict' ? ` list="${dictIdByKey.get(f.key)}"` : '';
          tds += `<td><div class="combo-cell"><input data-row="${i}" data-key="${esc(f.key)}" type="text" value="${esc(r[f.key] ?? '')}"${suggestAttr}${dictAttr} placeholder="${esc(f.label)}" /><select class="combo-pick" data-row="${i}" data-key="${esc(f.key)}" title="从现有库存中选择"><option value="">选择</option>${opts}</select></div></td>`;
          continue;
        }
        const type = f.type === 'number' ? 'number' : 'text';
        const extra = f.type === 'number' ? 'min="0" step="0.01"' : '';
        const list = (f.type === 'dict' || f.dictType) ? ` list="${dictIdByKey.get(f.key)}"` : '';
        // 产品名称：输入时按已用过的名称自动匹配
        const suggest = f.key === '产品名称' ? ' list="dl-products" autocomplete="off"' : '';
        tds += `<td><input data-row="${i}" data-key="${esc(f.key)}" type="${type}" value="${esc(r[f.key] ?? '')}" ${extra}${list}${suggest} placeholder="${esc(f.label)}" /></td>`;
      }
      tds += `<td class="grid-op"><button type="button" class="mini danger" data-delrow="${i}">删行</button></td>`;
      return `<tr>${tds}</tr>`;
    }).join('');
    tbody.querySelectorAll('[data-delrow]').forEach((b) => {
      b.onclick = () => {
        sync();
        draft.splice(Number(b.dataset.delrow), 1);
        if (!draft.length) draft.push(gridEmptyRow(cfg));
        paint();
        queueDraftSave();
      };
    });
    // 输入时若改了「产品规格」或数量，实时重算小计
    tbody.oninput = (e) => {
      const el = e.target;
      if (!el || !el.dataset || !el.dataset.key) return;
      const i = Number(el.dataset.row);
      if (!draft[i]) return;
      draft[i][el.dataset.key] = el.value;
      queueDraftSave();
      if (!calcField) return;
      if (el.dataset.key === '产品规格' || el.dataset.key === cfg.qtyField) {
        recompute(draft[i]);
        const cell = tbody.querySelector(`input[data-row="${i}"][data-key="${calcField.key}"]`);
        if (cell) cell.value = fmtNum(draft[i][calcField.key]);
      }
    };
    // 收货方/收货人下拉：选中后写入同一格的输入框，输入框仍可自由拼写
    tbody.querySelectorAll('.combo-pick').forEach((sel) => {
      sel.onchange = () => {
        const i = Number(sel.dataset.row);
        const key = sel.dataset.key;
        const v = sel.value;
        sel.value = '';
        if (!v) return;
        const inp = Array.from(tbody.querySelectorAll('input[data-row]'))
          .find((el) => Number(el.dataset.row) === i && el.dataset.key === key);
        if (inp) inp.value = v;
        if (draft[i]) draft[i][key] = v;
        if (cfg.stockApi && STOCK_PICK_KEYS.includes(key)) inferStock(i);
        queueDraftSave();
      };
    });
    // 包装规格下拉：选中整袋/拆零包后，自动写入 产品规格、规格单位、数量单位 并重算小计(kg)
    tbody.querySelectorAll('.spec-pick').forEach((sel) => {
      sel.onchange = () => {
        const i = Number(sel.dataset.row);
        const v = sel.value;
        sel.value = '';
        if (!v) return;
        let p;
        try { p = JSON.parse(v); } catch (e) { return; }
        setCell(i, '产品规格', p.s || '');
        setCell(i, '规格单位', p.su || '');
        setCell(i, '数量单位', p.qu || '');
        if (draft[i]) {
          recompute(draft[i]);
          if (calcField) {
            const cell = tbody.querySelector(`input[data-row="${i}"][data-key="${calcField.key}"]`);
            if (cell) cell.value = fmtNum(draft[i][calcField.key]);
          }
        }
        queueDraftSave();
      };
    });
    // 手动输入/修改这几个维度后（失焦时）同样触发库存推理
    tbody.onchange = (e) => {
      const el = e.target;
      if (!el || el.tagName === 'SELECT' || !el.dataset || !el.dataset.key) return;
      if (!cfg.stockApi || !STOCK_PICK_KEYS.includes(el.dataset.key)) return;
      sync();
      inferStock(Number(el.dataset.row));
    };
  }

  let head = '<th class="grid-idx">#</th>';
  for (const f of cfg.fields) {
    // 带 dictType 的列（货物来源/供应商/产品名称…）都提供 ＋/－ 手动增项，词条全局通用
    if (f.dictType) head += `<th>${esc(f.label)} <button type="button" class="mini" data-dict-add="${esc(f.dictType)}" title="新增选项（保存后所有表格通用）">＋</button><button type="button" class="mini danger" data-dict-del="${esc(f.dictType)}" title="管理/删除选项">－</button></th>`;
    else head += `<th>${esc(f.label)}</th>`;
  }
  head += '<th class="grid-op">操作</th>';
  const dictOptions = (state.dictSources || []).map((v) => `<option value="${esc(v)}"></option>`).join('');
  // 产品名称联想词：历史录入 + 「产品名称」词条（词条全局通用，任何表新增后立即可选）
  const productNamePool = () => Array.from(new Set([...(state.productNames || []), ...((state.dictMap || {})['产品名称'] || [])]));
  const productOptions = productNamePool().map((v) => `<option value="${esc(v)}"></option>`).join('');
  const dictLists = dictFields.map((f) => `<datalist id="${dictIdByKey.get(f.key)}">${dictValuesOf(f.dictType).map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>`).join('');

  box.innerHTML = `<div class="grid-head">
      <div><strong>${editing ? '编辑记录' : '表格录入'}</strong>
        <span class="muted">${editing ? '修改后点击「保存修改」' : '一行一条记录，可增行删行；支持从 Excel 复制多行直接粘贴'}</span>
        <span class="muted draft-hint" id="draft-hint"></span></div>
      <div class="grid-tools">
        ${editing ? '' : '<button type="button" class="btn btn-ghost" id="grid-add">＋ 添加行</button><button type="button" class="btn btn-ghost" id="grid-paste-toggle">从 Excel 粘贴</button><button type="button" class="btn btn-ghost" id="grid-draft-save" title="把当前未提交的录入内容暂存到本机">临时保存</button><button type="button" class="btn btn-ghost" id="grid-draft-clear" title="清空未提交的录入内容">清空草稿</button>'}
        <button type="button" class="btn btn-primary" id="grid-submit">${editing ? '保存修改' : '批量提交'}</button>
        ${editing ? '<button type="button" class="btn btn-ghost" id="grid-cancel">取消编辑</button>' : ''}
      </div>
    </div>
    ${editing ? '' : `<div id="grid-paste" class="grid-paste hidden">
      <textarea id="grid-paste-text" placeholder="在此粘贴从 Excel 复制的内容（Tab 或逗号分列，一行一条记录）"></textarea>
      <div class="grid-paste-foot">
        <span class="muted">列顺序：${editFields.map((f) => esc(f.label)).join(' → ')}（小计自动计算，无需粘贴）</span>
        <button type="button" class="btn btn-primary" id="grid-paste-ok">解析并填入</button>
        <button type="button" class="btn btn-ghost" id="grid-paste-cancel">收起</button>
      </div>
    </div>`}
    <datalist id="dl-sources">${dictOptions}</datalist>
    <datalist id="dl-products">${productOptions}</datalist>
    ${dictLists}
    <div class="grid-wrap"><table class="grid-editor"><thead><tr>${head}</tr></thead><tbody id="grid-${view}"></tbody></table></div>
    ${dictFields.length ? '<div id="dict-panel" class="dict-panel hidden"></div>' : ''}`;
  paint();
  paintDraftHint();

  // 列头「＋」新增、「－」管理各字典（货物来源、供应商…）选项
  function refreshDatalist() {
    dictFields.forEach((f) => {
      const dl = document.getElementById(dictIdByKey.get(f.key));
      if (dl) dl.innerHTML = dictValuesOf(f.dictType).map((x) => `<option value="${esc(x)}"></option>`).join('');
    });
    // 收货方下拉仍沿用「货物来源」词条
    const dl0 = document.getElementById('dl-sources');
    if (dl0) dl0.innerHTML = (state.dictSources || []).map((x) => `<option value="${esc(x)}"></option>`).join('');
    // 产品名称联想：新增词条后立即生效
    const dlp = document.getElementById('dl-products');
    if (dlp) dlp.innerHTML = productNamePool().map((x) => `<option value="${esc(x)}"></option>`).join('');
  }
  const dictPanel = document.getElementById('dict-panel');
  let activeDict = dictFields.length ? dictFields[0].dictType : '';
  function paintDictPanel() {
    if (!dictPanel) return;
    const vals = dictValuesOf(activeDict);
    dictPanel.innerHTML = `<div class="dict-title">${esc(activeDict)} · 已有选项（删除只影响下拉可选，不改动已录入的记录）</div>`
      + (vals.length
        ? vals.map((v) => `<div class="dict-row"><span>${esc(v)}</span><button type="button" class="mini danger" data-dict-remove="${esc(v)}">删除</button></div>`).join('')
        : '<div class="dict-empty">暂无选项</div>');
    dictPanel.querySelectorAll('[data-dict-remove]').forEach((b) => {
      b.onclick = async () => {
        const val = b.dataset.dictRemove;
        if (!confirm(`确认删除「${activeDict}」选项「${val}」？已录入的记录不受影响。`)) return;
        try {
          const res = await api(`/api/dict/${encodeURIComponent(activeDict)}`, { method: 'DELETE', body: { value: val } });
          state.dictMap[activeDict] = res.values || [];
          if (activeDict === '货物来源') state.dictSources = state.dictMap[activeDict];
          refreshDatalist();
          paintDictPanel();
          toast(`已删除「${val}」`);
        } catch (e) { toast(e.message, true); }
      };
    });
  }
  box.querySelectorAll('[data-dict-add]').forEach((btn) => {
    btn.onclick = async () => {
      const type = btn.dataset.dictAdd;
      const v = prompt(`新增「${type}」选项（会保存下来供以后选用）：`);
      if (v === null) return;
      const val = String(v).trim();
      if (!val) return;
      try {
        const res = await api(`/api/dict/${encodeURIComponent(type)}`, { method: 'POST', body: { value: val } });
        state.dictMap[type] = res.values || state.dictMap[type] || [];
        if (type === '货物来源') state.dictSources = state.dictMap[type];
        refreshDatalist();
        if (dictPanel && !dictPanel.classList.contains('hidden') && activeDict === type) paintDictPanel();
        toast(`已添加「${val}」，可从下拉中选用`);
      } catch (e) { toast(e.message, true); }
    };
  });
  box.querySelectorAll('[data-dict-del]').forEach((btn) => {
    btn.onclick = () => {
      if (!dictPanel) return;
      const type = btn.dataset.dictDel;
      if (!dictPanel.classList.contains('hidden') && activeDict === type) {
        dictPanel.classList.add('hidden');
        return;
      }
      activeDict = type;
      dictPanel.classList.remove('hidden');
      paintDictPanel();
    };
  });

  const addBtn = document.getElementById('grid-add');
  if (addBtn) addBtn.onclick = () => { sync(); draft.push(gridEmptyRow(cfg)); paint(); };
  const cancelBtn = document.getElementById('grid-cancel');
  if (cancelBtn) cancelBtn.onclick = () => { state.editing[view] = null; renderContent(); };
  const draftSaveBtn = document.getElementById('grid-draft-save');
  if (draftSaveBtn) draftSaveBtn.onclick = () => { sync(); writeDraft(true); };
  const draftClearBtn = document.getElementById('grid-draft-clear');
  if (draftClearBtn) draftClearBtn.onclick = () => {
    if (!confirm('确认清空当前未提交的录入内容？（已提交的记录不受影响）')) return;
    localStorage.removeItem(draftKey);
    restored = false;
    draft = [gridEmptyRow(cfg), gridEmptyRow(cfg), gridEmptyRow(cfg)];
    paint();
    paintDraftHint();
    toast('已清空草稿');
  };

  const pasteBox = document.getElementById('grid-paste');
  const pasteToggle = document.getElementById('grid-paste-toggle');
  if (pasteToggle) pasteToggle.onclick = () => { pasteBox.classList.toggle('hidden'); };
  const pasteCancel = document.getElementById('grid-paste-cancel');
  if (pasteCancel) pasteCancel.onclick = () => { pasteBox.classList.add('hidden'); };
  const pasteOk = document.getElementById('grid-paste-ok');
  if (pasteOk) pasteOk.onclick = () => {
    const text = document.getElementById('grid-paste-text').value;
    const parsed = parsePastedRows(text);
    if (!parsed.length) { toast('粘贴内容为空', true); return; }
    sync();
    // 从第一行空白行开始填充，避免覆盖已录入内容
    const firstBlank = draft.findIndex((r) => cfg.fields.every((f) => f.def || f.type === 'stamp' || String(r[f.key] ?? '').trim() === ''));
    let at = firstBlank < 0 ? draft.length : firstBlank;
    parsed.forEach((cells) => {
      const row = gridEmptyRow(cfg);
      editFields.forEach((f, ci) => { row[f.key] = normCellValue(f, cells[ci] ?? ''); });
      recompute(row);
      if (at < draft.length) draft[at] = row; else draft.push(row);
      at += 1;
    });
    paint();
    queueDraftSave();
    pasteBox.classList.add('hidden');
    document.getElementById('grid-paste-text').value = '';
    toast(`已填入 ${parsed.length} 行，确认无误后点「批量提交」`);
  };

  document.getElementById('grid-submit').onclick = async () => {
    sync();
    const payloads = [];
    for (let i = 0; i < draft.length; i++) {
      const r = draft[i];
      const hasValue = editFields.some((f) => !f.def && String(r[f.key] ?? '').trim() !== '');
      if (!hasValue) continue;
      const payload = {};
      for (const f of cfg.fields) {
        if (f.type === 'calc') { payload[f.key] = specQty(payload['产品规格'], payload[cfg.qtyField]); continue; }
        if (f.type === 'stamp') {
          const sv = String(r[f.key] ?? '').trim();
          if (sv) payload[f.key] = fromLocalInput(sv);
          continue;
        }
        let v = r[f.key];
        if (f.type === 'number') {
          v = String(v ?? '').replace(/,/g, '');
          v = v === '' ? 0 : Number(v);
          if (isNaN(v)) { toast(`第 ${i + 1} 行「${f.label}」数字格式错误`, true); return; }
        } else {
          v = String(v ?? '').trim();
        }
        if ((v === '' || v == null) && f.key !== '备注' && f.key !== '供应商'
          && !(cfg.stockApi && f.key === '货物来源')) { toast(`第 ${i + 1} 行请填写「${f.label}」`, true); return; }
        payload[f.key] = v;
      }
      // 规格单位必须与数量单位对齐（如 40.8kg/袋 配 袋、1.02kg/包 配 包），否则小计(kg)会算错
      const specUnit = String(payload['规格单位'] || '').trim();
      const qtyUnit = String(payload['数量单位'] || '').trim();
      if (specUnit && qtyUnit && specUnit.includes('/')) {
        const packUnit = specUnit.split('/').pop().trim();
        if (packUnit && packUnit !== qtyUnit) {
          toast(`第 ${i + 1} 行规格单位「${specUnit}」与数量单位「${qtyUnit}」不一致，请把规格改成每${qtyUnit}的重量（或用${packUnit}填写数量）`, true);
          return;
        }
      }
      payloads.push(payload);
    }
    if (!payloads.length) { toast('请先填写数据', true); return; }
    // 用途=销售 但收货方是仓库时二次确认：销售出库直接扣减发货仓库库存并计入销量，不会增加收货仓库库存
    if (cfg.stockApi) {
      const risky = payloads.filter((p) => String(p['用途'] || '').trim() === '销售' && isWarehouseLike(p['收货方'] || p['收货人']));
      if (risky.length) {
        const names = Array.from(new Set(risky.map((p) => `${String(p['收货方'] || p['收货人'] || '').trim()}（${String(p['产品名称'] || '')} ${String(p['发货数量'] || '')}${String(p['数量单位'] || '')}）`))).join('、');
        const ok = window.confirm(`以下出库用途为「销售」，但收货方是仓库：\n${names}\n\n· 按销售出库：扣减发货仓库库存、计入销量，不会增加「${String(risky[0]['收货方'] || risky[0]['收货人'] || '').trim()}」的仓库库存。\n· 若只是把货调拨到该仓库，请点「取消」，把用途改为「仓储」后再提交。\n\n仍要按销售出库提交吗？`);
        if (!ok) return;
      }
    }
    try {
      if (editing) {
        await api(`${cfg.api}/${editingId}`, { method: 'PUT', body: payloads[0] });
        toast('已保存');
      } else {
        const extra = cfg.stamp ? cfg.stamp(state.user) : {};
        const auto = cfg.autoFields ? cfg.autoFields() : {};
        const res = await api(`${cfg.api}/batch`, { method: 'POST', body: { rows: payloads.map((p) => {
          const row = { ...auto, ...extra, ...p };
          for (const k of Object.keys(extra)) if (String(p[k] || '').trim()) row[k] = p[k];
          for (const k of Object.keys(auto)) if (!String(p[k] || '').trim()) row[k] = auto[k];
          // 出库规则：出库的货物来源＝当前所在仓库（补充仓出库取「仓库」栏）
          if (cfg.stockApi && !String(row['货物来源'] || '').trim()) row['货物来源'] = String(row['仓库'] || '').trim();
          return row;
        }) } });
        let msg = `已新增 ${res.created || payloads.length} 条`;
        if (res.autoOut) msg += `，自动生成上游出库 ${res.autoOut} 条`;
        if (res.skipped) msg += `，已存在跳过 ${res.skipped} 条`;
        if (res.sales) msg += `，生成销售待处理 ${res.sales} 条`;
        if (res.prod) msg += `，生成投料事项 ${res.prod} 条`;
        toast(msg);
      }
      // 新录入的产品名称自动沉淀为「产品名称」词条：所有表格通用，并进入系统统计口径
      const knownProducts = new Set(((state.dictMap || {})['产品名称']) || []);
      const freshProducts = Array.from(new Set(payloads
        .map((p) => String(p['产品名称'] || '').trim())
        .filter((v) => v && !knownProducts.has(v))));
      for (const v of freshProducts) {
        try {
          const r2 = await api(`/api/dict/${encodeURIComponent('产品名称')}`, { method: 'POST', body: { value: v } });
          state.dictMap['产品名称'] = r2.values || (state.dictMap['产品名称'] || []).concat(v);
        } catch (e2) { /* 词条保存失败不影响本次录入 */ }
      }
      try { localStorage.removeItem(draftKey); } catch (e) { /* 忽略存储异常 */ }
      state.editing[view] = null;
      renderContent();
    } catch (e) { toast(e.message, true); }
  };
}

// 合并单元格：对 merge keys 相同的连续行合并对应列
function computeMerge(rows, keys) {
  const res = rows.map(() => ({ skip: {}, span: {} }));
  const gk = (r) => keys.map((k) => String(r.fields[k] || '')).join('||');
  let i = 0;
  while (i < rows.length) {
    let j = i;
    const g = gk(rows[i]);
    while (j < rows.length && gk(rows[j]) === g) j++;
    const size = j - i;
    for (const k of keys) {
      res[i].span[k] = size;
      for (let x = i + 1; x < j; x++) res[x].skip[k] = true;
    }
    i = j;
  }
  return res;
}
function renderList(cfg, rows, remainCtx, readOnly) {
  const box = document.getElementById(`list-${state.view}`);
  if (!rows.length) { box.innerHTML = '<div class="empty">暂无数据</div>'; return; }
  let dataRows = sortRowsByDateDesc(rows.slice(), cfg);
  let mergeInfo = null;
  if (cfg.merge) mergeInfo = computeMerge(dataRows, cfg.merge);
  let html = '<table><thead><tr>';
  for (const f of cfg.fields) if (!f.hideInList) html += `<th${f.type === 'number' || f.type === 'calc' ? ' class="num"' : ''}>${f.label}</th>`;
  if (remainCtx) html += '<th class="num">剩余数量</th>';
  if (!readOnly) html += '<th>操作</th>';
  html += '</tr></thead><tbody>';
  // 剩余数量按「批次 + 该行单包装kg」分组：批次键已含供应商，同批次不同包装（袋/包）分别换算显示，不同供应商不合并
  const remainRowKey = (rr) => `${outBatchKey(rr.fields, remainCtx.withWarehouse)}||${String(round3kg(specKgPerUnit(rr.fields['产品规格'])))}`;
  dataRows.forEach((r, idx) => {
    html += '<tr>';
    for (const f of cfg.fields) {
      if (f.hideInList) continue;
      if (mergeInfo && mergeInfo[idx].skip[f.key]) continue;
      let v = r.fields[f.key];
      const span = mergeInfo && mergeInfo[idx].span[f.key] ? ` rowspan="${mergeInfo[idx].span[f.key]}" class="merged"` : '';
      let text;
      if (f.type === 'calc') text = fmtNum(specQty(r.fields['产品规格'], r.fields[cfg.qtyField]));
      else if (f.type === 'stamp') { const d = parseTime(v); text = d ? esc(bjTimeStr(d)) : (v ? esc(v) : ''); }
      else if (f.type === 'number') text = fmtNum(v || 0);
      else text = (v === '' || v === undefined ? '' : esc(v));
      const numCls = f.type === 'number' || f.type === 'calc' ? ' class="num"' : '';
      html += `<td${span || numCls}>${text}</td>`;
    }
    if (remainCtx) {
      const key = remainRowKey(r);
      const prevKey = idx > 0 ? remainRowKey(dataRows[idx - 1]) : null;
      if (prevKey !== key) {
        let span = 1;
        while (idx + span < dataRows.length && remainRowKey(dataRows[idx + span]) === key) span++;
        html += `<td class="remain"${span > 1 ? ` rowspan="${span}"` : ''}>${esc(remainTextOfRow(r.fields, remainCtx))}</td>`;
      }
    }
    if (!readOnly) html += `<td class="actions"><button class="mini" data-edit="${r.record_id}">编辑</button><button class="mini danger" data-del="${r.record_id}">删除</button></td></tr>`;
    else html += '</tr>';
  });
  html += '</tbody></table>';
  box.innerHTML = html;
  box.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => { state.editing[state.view] = b.dataset.edit; renderContent(); }; });
  box.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('确认删除该记录？此操作不可恢复。')) return;
      try {
        const res = await api(`${cfg.api}/${b.dataset.del}`, { method: 'DELETE' });
        const notes = [];
        if (res && res.orderCanceled) notes.push('关联订单已自动取消');
        if (res && res.shipCanceled) notes.push('关联发货记录已自动取消');
        if (res && res.removedSales) notes.push(`已清除 ${res.removedSales} 条销售记录`);
        toast(notes.length ? `已删除，${notes.join('，')}` : '已删除');
        renderContent();
      } catch (e) { toast(e.message, true); }
    };
  });
}

// ---------- 提货 ----------
// 保税仓出库申请及记录：与其它出库表统一为「表格录入 + 批量提交 + 明细编辑删除」
function renderPickup(c) {
  return renderTableModule(c, {
    title: '出库申请及记录',
    api: '/api/pickup',
    writePerm: 'pickup',
    remain: 'product',
    remainApi: '/api/bonded-stock',
    dateField: '出库日期',
    timeField: '出库时间',
    qtyField: '发货数量',
    stockApi: '/api/bonded-stock',
    fields: [
      { key: '出库日期', label: '出库日期', type: 'date', def: () => dfEnsure(state.view).selectedDate || todayStr() },
      ...baseFields('发货数量', '发货数量', false, true),
      { key: '收货方', label: '收货方', type: 'dictfree' },
      { key: '用途', label: '用途', type: 'combo', options: ['销售', '生产', '样品'] },
      { key: '收货信息', label: '收货信息', type: 'text' },
      { key: '运输费', label: '运输费(元)', type: 'number' },
      { key: '备注', label: '备注', type: 'text' },
    ],
    autoFields: () => ({ 出库日期: dfEnsure(state.view).selectedDate || todayStr(), 货物来源: '保税仓' }),
  });
}

// ---------- 系统程序历史操作记录 ----------
async function renderAudit(c, embedded) {
  const view = 'audit';
  const st = dfEnsure(view);
  const ids = { date: 'audit-date', today: 'audit-today', all: 'audit-all', summary: 'audit-summary' };
  c.innerHTML = `${embedded ? '<h3 style="margin-top:0">程序历史操作记录</h3>' : '<h2>程序历史操作记录</h2>'}
    <p class="muted" style="margin:0 0 12px">展示整个系统的调整变更等操作记录；货物出入库、发货、提货等变更请在对应仓储/发货栏目查看明细。</p>
    <div class="card">
      ${dateFilterBarHtml(ids)}
      <div id="audit-body" class="muted">加载中…</div>
    </div>`;
  let rows = [];
  try { rows = await api('/api/audit'); } catch (e) { toast(e.message, true); }

  const today = bjTodayStr();
  // 预处理：解析时间，换算成北京时间的日期 + 时分秒（飞书存的是 UTC ISO 字符串）
  const enriched = [];
  for (const r of rows) {
    const raw = String(r.fields['时间'] || '');
    const d = parseTime(raw);
    enriched.push({ rec: r, raw, date: d ? bjDateStr(d) : '', time: d ? bjTimeStr(d) : raw, ts: d ? d.getTime() : 0 });
  }
  enriched.sort((a, b) => b.ts - a.ts || b.raw.localeCompare(a.raw));
  const { groups, dates } = groupByDate(enriched, (x) => x.date);

  function actionStats(list) {
    const m = {};
    for (const x of list) { const a = x.rec.fields['动作'] || '未知'; m[a] = (m[a] || 0) + 1; }
    return Object.entries(m).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }
  const bodyHtml = (dt, list) => {
    let h = '<div class="table-scroll"><table><thead><tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>详情</th></tr></thead><tbody>';
    for (const x of list) {
      const f = x.rec.fields;
      h += `<tr><td class="nowrap">${esc(x.time)}</td><td>${esc(f['操作人'])}</td><td><span class="badge">${esc(f['动作'])}</span></td><td>${esc(f['对象'])}</td><td>${esc(f['详情'])}</td></tr>`;
    }
    return h + '</tbody></table></div>';
  };
  const headExtra = (dt, list) => actionStats(list).map(([a, n]) => `<span class="badge">${esc(a)} ${n}</span>`).join('');

  function render() {
    const box = document.getElementById('audit-body');
    const summaryEl = document.getElementById(ids.summary);
    const di = document.getElementById(ids.date);
    if (di) di.value = st.selectedDate || '';
    if (!enriched.length) { box.innerHTML = '<div class="empty">暂无日志</div>'; if (summaryEl) summaryEl.textContent = ''; return; }
    renderDayGroups(box, { groups, dates, today, selectedDate: st.selectedDate, expanded: st.expanded, headExtra, bodyHtml, summaryEl });
  }

  bindDateFilter(ids, (v) => { st.selectedDate = v; render(); });
  render();
}

// ---------- 注册新操作员（代注册 / 登录页自助注册） ----------
function mountRegisterForm(container, defaultName, onSuccess, endpoint) {
  const url = endpoint || '/api/register';
  container.innerHTML = `<form id="reg-form" class="form-grid">
    <label>操作单位<input name="操作单位" type="text" required /></label>
    <label>操作人姓名<input name="操作人姓名" type="text" value="${esc(defaultName || '')}" required /></label>
    <label>联系电话（登录账号）<input name="联系电话" type="text" required placeholder="将作为登录账号" /></label>
    <label>邮箱（选填）<input name="邮箱" type="email" placeholder="选填，可后续补充；填了才能自助找回密码" /></label>
    <label>设置登录密码<input name="密码" type="password" required placeholder="至少 6 位" /></label>
    <label>归属<select name="归属" required>${AFFILIATION_OPTIONS.map((r) => `<option value="${r.label}">${r.label}</option>`).join('')}</select></label>
  </form>
  <div class="form-actions"><button type="button" class="btn btn-primary" id="reg-submit">提交申请</button></div>
  <div id="reg-err" class="err"></div>`;
  const f = container.querySelector('#reg-form');
  const errEl = container.querySelector('#reg-err');
  container.querySelector('#reg-submit').onclick = async () => {
    errEl.textContent = '';
    const body = {};
    ['操作单位', '操作人姓名', '联系电话', '邮箱', '密码', '归属'].forEach((k) => { body[k] = f.querySelector(`[name="${k}"]`).value; });
    if (!body['操作单位'] || !body['操作人姓名'] || !body['联系电话']) { errEl.textContent = '请完整填写信息'; return; }
    if (!body['邮箱']) delete body['邮箱'];
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body['邮箱'])) { errEl.textContent = '邮箱格式不正确（也可以留空，之后再补）'; return; }
    if (!body['密码'] || body['密码'].length < 6) { errEl.textContent = '密码至少 6 位'; return; }
    try { await api(url, { method: 'POST', body }); f.reset(); if (onSuccess) onSuccess(); } catch (e) { errEl.textContent = e.message; }
  };
}
function renderRegister(c) {
  c.innerHTML = `<h2>代注册新操作员</h2><div class="card"><p class="muted">为新操作员填写信息并提交，由拥有「注册审批」权限的管理员审批通过后自动开通账号（登录名为联系电话）。邮箱可选填，审批前后都可以补，未填邮箱的账号不能用邮箱自助找回密码。</p><div id="reg-form-host"></div></div>`;
  mountRegisterForm(document.getElementById('reg-form-host'), state.user.display_name, () => { toast('已提交，等待管理员审批'); renderContent(); });
}

// ---------- 注册审批 ----------
async function renderRegistrations(c) {
  c.innerHTML = `<h2>注册审批</h2><div class="card"><div id="reg-list" class="muted">加载中…</div></div>`;
  let rows = [];
  try { rows = await api('/api/registrations'); } catch (e) { toast(e.message, true); }
  const box = document.getElementById('reg-list');
  if (!rows.length) { box.innerHTML = '<div class="empty">暂无注册申请</div>'; return; }
  rows.sort((a, b) => String(b.fields['申请时间']).localeCompare(String(a.fields['申请时间'])));
  let html = '<table><thead><tr><th>申请时间</th><th>操作单位</th><th>操作人</th><th>联系电话</th><th>邮箱</th><th>归属</th><th>状态</th><th>审批人</th><th>操作</th></tr></thead><tbody>';
  for (const r of rows) {
    const f = r.fields;
    const pending = f['状态'] === '待审批';
    html += `<tr><td>${esc(f['申请时间'])}</td><td>${esc(f['操作单位'])}</td><td>${esc(f['操作人姓名'])}</td><td>${esc(f['联系电话'])}</td><td>${f['邮箱'] ? esc(f['邮箱']) : '<span class="muted">未填</span>'}</td><td>${esc(f['归属'])}</td><td><span class="badge">${esc(f['状态'])}</span></td><td>${esc(f['审批人'])}</td><td class="actions">`;
    if (pending) html += `<button class="mini" data-approve="${r.record_id}">通过</button><button class="mini danger" data-reject="${r.record_id}">拒绝</button>`;
    html += '</td></tr>';
  }
  html += '</tbody></table>';
  box.innerHTML = html;
  box.querySelectorAll('[data-approve]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('确认通过该申请？系统将自动为申请人开通账号。')) return;
      try { await api(`/api/registrations/${b.dataset.approve}/approve`, { method: 'POST' }); toast('已通过，账号已开通'); renderRegistrations(c); } catch (e) { toast(e.message, true); }
    };
  });
  box.querySelectorAll('[data-reject]').forEach((b) => {
    b.onclick = async () => {
      const note = window.prompt('请填写拒绝原因（可留空）：', '') || '';
      try { await api(`/api/registrations/${b.dataset.reject}/reject`, { method: 'POST', body: { 备注: note } }); toast('已拒绝'); renderRegistrations(c); } catch (e) { toast(e.message, true); }
    };
  });
}

// ---------- 权限勾选组件：按业务分组 + 说明 + 风险标记 + 栏目预览 ----------
const PERM_RISK_TEXT = { high: '高权限：会影响总账 / 全公司数据 / 账号安全', mid: '可写：会修改业务数据' };
function permPanelHtml(selected, prefix) {
  const sel = selected || [];
  const groups = PERM_GROUPS.map((g) => {
    const items = PERMISSIONS.filter((p) => p.group === g);
    if (!items.length) return '';
    const cards = items.map((p) => {
      const on = sel.includes(p.key);
      const badge = p.risk === 'high' ? '<span class="perm-badge risk-high">高权限</span>' : (p.risk === 'mid' ? '<span class="perm-badge risk-mid">可写</span>' : '');
      return `<label class="perm-card${p.risk === 'high' ? ' risk-high' : ''}">
        <input type="checkbox" data-perm-key="${p.key}" ${on ? 'checked' : ''} />
        <span class="perm-card-body">
          <span class="perm-card-title">${esc(p.label)}${badge}</span>
          <span class="perm-card-desc">${esc(p.desc || '')}</span>
        </span>
      </label>`;
    }).join('');
    return `<div class="perm-group"><div class="perm-group-head">${esc(g)}</div><div class="perm-group-items">${cards}</div></div>`;
  }).join('');
  return `<div class="perm-toolbar">
      <label>岗位模板<select data-perm-template="${prefix}">${PERM_TEMPLATES.map((t) => `<option value="${t.key}">${esc(t.label)}</option>`).join('')}</select></label>
      <button type="button" class="mini" data-perm-apply="${prefix}">套用模板</button>
      <button type="button" class="mini" data-perm-none="${prefix}">全部清空</button>
      <span class="perm-hint" data-perm-hint="${prefix}"></span>
    </div>
    <div class="perm-groups" data-perm-root="${prefix}">${groups}</div>
    <div class="perm-views"><div class="perm-views-head">保存后该账号能看到的栏目 <span data-perm-view-count="${prefix}"></span></div><div class="perm-views-list" data-perm-views="${prefix}"></div></div>`;
}
function readPermGroup(container) {
  if (!container) return [];
  return Array.from(container.querySelectorAll('input[data-perm-key]:checked')).map((c) => c.dataset.permKey);
}
// 绑定模板套用、清空与实时预览
function bindPermPanel(root, prefix) {
  if (!root) return;
  const groupsBox = root.querySelector(`[data-perm-root="${prefix}"]`);
  const viewsBox = root.querySelector(`[data-perm-views="${prefix}"]`);
  const viewCount = root.querySelector(`[data-perm-view-count="${prefix}"]`);
  const hint = root.querySelector(`[data-perm-hint="${prefix}"]`);
  if (!groupsBox) return;
  const boxes = () => Array.from(groupsBox.querySelectorAll('input[data-perm-key]'));
  const refresh = () => {
    const perms = readPermGroup(groupsBox);
    const views = navViewsForPerms(perms);
    if (viewsBox) viewsBox.innerHTML = views.length ? views.map((v) => `<span class="perm-view-chip">${esc(v)}</span>`).join('') : '<span class="muted">无（该账号登录后看不到任何业务栏目）</span>';
    if (viewCount) viewCount.textContent = `（${views.length} 个）`;
    const high = perms.filter((k) => (PERMISSIONS.find((p) => p.key === k) || {}).risk === 'high').length;
    if (hint) hint.textContent = high ? `已勾选 ${high} 个高权限项，请确认确实需要` : (perms.length ? `已勾选 ${perms.length} 项` : '尚未勾选任何权限');
    if (hint) hint.className = `perm-hint${high ? ' warn' : ''}`;
    const stat = root.querySelector(`[data-perm-stat="${prefix}"]`);
    if (stat) stat.textContent = `${perms.length} 项权限 · 可见 ${views.length} 个栏目`;
  };
  boxes().forEach((b) => { b.onchange = refresh; });
  const applyBtn = root.querySelector(`[data-perm-apply="${prefix}"]`);
  const tplSel = root.querySelector(`[data-perm-template="${prefix}"]`);
  if (applyBtn && tplSel) {
    applyBtn.onclick = () => {
      const tpl = PERM_TEMPLATES.find((t) => t.key === tplSel.value);
      if (!tpl) return;
      const set = new Set(tpl.perms);
      boxes().forEach((b) => { b.checked = set.has(b.dataset.permKey); });
      refresh();
    };
  }
  const noneBtn = root.querySelector(`[data-perm-none="${prefix}"]`);
  if (noneBtn) noneBtn.onclick = () => { boxes().forEach((b) => { b.checked = false; }); refresh(); };
  refresh();
}

// ---------- 用户管理 ----------
async function renderUsers(c) {
  c.innerHTML = `<h2>用户管理</h2><div class="card"><div id="user-form"></div></div><div class="card"><div id="user-list" class="muted">加载中…</div></div>`;
  let rows = [];
  try { rows = await api('/api/users'); } catch (e) { toast(e.message, true); }
  renderUserForm(rows);
  renderUserList(rows);
}
function renderUserForm(rows) {
  const box = document.getElementById('user-form');
  const editingId = state.userEditing;
  const editing = editingId ? rows.find((r) => r.record_id === editingId) : null;
  const f = editing ? editing.fields : {};
  const curRole = f['角色'] || 'bonded';
  let html = `<div style="font-weight:600;margin-bottom:10px">${editing ? '编辑账号' : '新增账号'}</div>
    <form id="user-form-el" class="form-grid">
      <label>用户名（登录名）<input name="用户名" type="text" value="${esc(f['用户名'] || '')}" ${editing && editing.is_super ? 'disabled' : ''} /></label>
      <label>显示名<input name="显示名" type="text" value="${esc(f['显示名'] || '')}" /></label>
      <label>邮箱（选填）<input name="邮箱" type="email" value="${esc(f['邮箱'] || '')}" placeholder="选填，可后续补充；用于找回密码" /></label>
      <label>岗位<select name="角色" ${editing && editing.is_super ? 'disabled' : ''}>${ROLE_OPTIONS.map((r) => `<option value="${r.key}" ${curRole === r.key ? 'selected' : ''}>${r.label}</option>`).join('')}</select></label>
      <label>${editing ? '重设密码（留空不改）' : '登录密码'}<input name="密码" type="password" placeholder="${editing ? '留空则不修改' : '至少 6 位'}" /></label>
    </form>
    <div class="form-actions"><button class="btn btn-primary" id="user-save">${editing ? '保存修改' : '新增账号'}</button>${editing ? '<button class="btn btn-ghost" id="user-cancel">取消编辑</button>' : ''}</div><div id="user-err" class="err"></div>`;
  if (editing) {
    if (editing.is_super) {
      html += `<div class="perm-block"><div style="font-weight:600;margin:10px 0 6px">权限</div><div class="muted">该账号为超级管理员，默认拥有全部权限，不可修改。</div></div>`;
    } else {
      html += `<div class="perm-block"><div class="perm-block-head">权限勾选 <span class="muted">先套用岗位模板，再按需增减</span></div><div id="user-perm-panel">${permPanelHtml(editing.perms || [], 'user')}</div><div class="form-actions"><button class="btn btn-primary" id="user-perm-save">保存权限</button></div></div>`;
    }
  }
  box.innerHTML = html;
  bindPermPanel(document.getElementById('user-perm-panel'), 'user');
  document.getElementById('user-save').onclick = async () => {
    const form = document.getElementById('user-form-el');
    const body = {
      用户名: form.querySelector('[name="用户名"]').value.trim(),
      显示名: form.querySelector('[name="显示名"]').value.trim(),
      邮箱: form.querySelector('[name="邮箱"]').value.trim(),
      角色: form.querySelector('[name="角色"]').value,
      密码: form.querySelector('[name="密码"]').value,
    };
    const errEl = document.getElementById('user-err'); errEl.textContent = '';
    if (!body['用户名']) { errEl.textContent = '请填写用户名'; return; }
    try {
      if (editing) { await api(`/api/users/${editingId}`, { method: 'PUT', body }); toast('已保存'); }
      else { if (!body['密码'] || body['密码'].length < 6) { errEl.textContent = '密码至少 6 位'; return; } await api('/api/users', { method: 'POST', body }); toast('已新增'); }
      state.userEditing = null;
      renderUsers(document.getElementById('content'));
    } catch (e) { errEl.textContent = e.message; }
  };
  const cancel = document.getElementById('user-cancel');
  if (cancel) cancel.onclick = () => { state.userEditing = null; renderContent(); };
  const permSave = document.getElementById('user-perm-save');
  if (permSave) permSave.onclick = async () => {
    const perms = readPermGroup(document.getElementById('user-perm-panel'));
    try { await api(`/api/users/${editingId}/perms`, { method: 'PUT', body: { perms } }); toast('权限已保存'); renderUsers(document.getElementById('content')); } catch (e) { toast(e.message, true); }
  };
}
function renderUserList(rows) {
  const box = document.getElementById('user-list');
  if (!rows.length) { box.innerHTML = '<div class="empty">暂无账号</div>'; return; }
  let html = '<table><thead><tr><th>用户名</th><th>显示名</th><th>角色</th><th>邮箱</th><th>操作</th></tr></thead><tbody>';
  for (const r of rows) {
    const f = r.fields;
    const isSelf = state.user && f['用户名'] === state.user.username;
    const roleTxt = roleTextOf(f['角色'], r.is_super);
    html += `<tr><td>${esc(f['用户名'])}</td><td>${esc(f['显示名'])}</td><td><span class="badge">${roleTxt}</span></td><td>${f['邮箱'] ? esc(f['邮箱']) : '<span class="muted">未填</span>'}</td><td class="actions"><button class="mini" data-edit="${r.record_id}">编辑 / 权限</button>`;
    if (!isSelf && !r.is_super) html += `<button class="mini danger" data-del="${r.record_id}">删除</button>`;
    else html += '<span class="muted">' + (r.is_super ? '超管' : '当前账号') + '</span>';
    html += '</td></tr>';
  }
  html += '</tbody></table>';
  box.innerHTML = html;
  box.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => { state.userEditing = b.dataset.edit; renderContent(); }; });
  box.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('确认删除该账号？此操作不可恢复。\n该账号名下的客户会自动转交给当前登录的管理员账号（备注里会写明原建档人）。')) return;
      try {
        const r = await api(`/api/users/${b.dataset.del}`, { method: 'DELETE' });
        toast(r && r.customersMoved ? `已删除，${r.customersMoved} 个客户已转交给你` : '已删除');
        renderContent();
      } catch (e) { toast(e.message, true); }
    };
  });
}

// ---------- 权限管理 ----------
async function renderPerms(c) {
  c.innerHTML = `<h2>权限管理</h2>
    <div class="card perm-intro">
      <div class="perm-intro-title">给谁开什么权限，看这三条就够了</div>
      <ol class="perm-intro-list">
        <li><b>先套模板：</b>每张卡上方选「岗位模板」再点套用，等于给这个岗位一套常用组合，之后按需增减。</li>
        <li><b>看清后果：</b>每项下面写了勾上之后能做什么。带 <span class="perm-badge risk-high">高权限</span> 的项会改动库存总账、看到全公司数据或管理账号，谨慎勾选。</li>
        <li><b>保存即生效：</b>保存后对方刷新页面就按新权限显示，未勾的栏目和接口都不可用。</li>
      </ol>
      <div class="perm-tip"><b>给普通销售人员的推荐组合：</b>销售记录（查看与补填）＋ 待处理发货需求 ＋ 发货与发样 ＋ 客户与跟进（查看/编辑）＋ 产品资料（查看）＋ 库存与出入库（只读）。<b>不要</b>勾保税仓/上海仓「可增删改」、汇总统计（全公司）、操作日志、权限管理、用户管理。</div>
    </div>
    <div id="perms-body" class="muted">加载中…</div>`;
  let rows = [];
  try { rows = await api('/api/users'); } catch (e) { toast(e.message, true); }
  const box = document.getElementById('perms-body');
  if (!rows.length) { box.innerHTML = '<div class="empty">暂无账号</div>'; return; }
  box.innerHTML = '';
  rows.forEach((r) => {
    const card = document.createElement('div');
    card.className = 'card perm-user-card';
    const roleTxt = roleTextOf(r.fields['角色'], r.is_super);
    const prefix = `p${r.record_id}`;
    const name = `${esc(r.fields['显示名'] || r.fields['用户名'])} <span class="muted">（${esc(r.fields['用户名'])} · ${esc(roleTxt)}）</span>`;
    // 默认收缩：只显示账号与概况，点开才展示权限细节
    let inner = `<details class="perm-user"><summary class="perm-user-summary">
        <span class="perm-user-name">${name}</span>
        <span class="perm-user-stat" data-perm-stat="${prefix}">${r.is_super ? '超级管理员 · 全部权限' : ''}</span>
      </summary><div class="perm-user-body">`;
    if (r.is_super) {
      inner += '<div class="muted">超级管理员，默认拥有全部权限，不可修改。</div>';
    } else {
      inner += `${permPanelHtml(r.perms || [], prefix)}<div class="form-actions"><button class="btn btn-primary" data-save="${r.record_id}" data-prefix="${prefix}">保存该账号权限</button></div>`;
    }
    inner += '</div></details>';
    card.innerHTML = inner;
    box.appendChild(card);
    if (!r.is_super) bindPermPanel(card, prefix);
  });
  box.querySelectorAll('[data-save]').forEach((b) => {
    b.onclick = async () => {
      const id = b.dataset.save;
      const prefix = b.dataset.prefix;
      const wrap = b.closest('.perm-user-card');
      const perms = readPermGroup(wrap.querySelector(`[data-perm-root="${prefix}"]`));
      try {
        await api(`/api/users/${id}/perms`, { method: 'PUT', body: { perms } });
        toast(`权限已保存，该账号刷新后生效（可见 ${navViewsForPerms(perms).length} 个栏目）`);
      } catch (e) { toast(e.message, true); }
    };
  });
}

// ---------- 当前页面处理发样 / 发货 ----------
function processKey(kind, id) { return `${kind}-${id}`; }
function processToggleHtml(kind, id, isSample, label) {
  const text = label || (isSample ? '处理发样' : ((kind === 'order') ? '处理订单' : '去处理'));
  return `<button type="button" class="mini" data-process-toggle="${esc(processKey(kind, id))}">${esc(text)}</button>`;
}
// orderFields：发样时用于预填「客户名称 / 收货信息 / 样品产品 / 数量 / 单位」（来自订单或索样需求）
function processPanelHtml(kind, id, isSample, salesRec, shipRec, orderFields) {
  const key = processKey(kind, id);
  const action = isSample ? '发样' : '发货';
  const sf = (salesRec && salesRec.fields) || null;
  const pay = sf ? String(sf['付款方式'] || '') : '';
  // 发出地点默认读取该订单货物的来源仓库（销售记录 仓库 字段，如 百利佳仓库 / 保税仓 / 上海仓）
  const srcPlace = sf ? String(sf['仓库'] || '').trim() : '';
  const placeDefault = srcPlace || '上海仓库';
  // 已发货订单再次进入时回填原有物流信息（本表即订单编辑/收集处）
  const shf = (shipRec && shipRec.fields) || null;
  const shipDone = !!(shf && shf['状态'] === '已完成');
  const methodVal = shf ? String(shf['处理方式'] || '') : `正常${action}`;
  const carrierVal = shf ? String(shf['承运公司'] || '') : '中通';
  const placeVal = (shf && String(shf['发出地点'] || '').trim()) ? String(shf['发出地点']).trim() : placeDefault;
  const trackingVal = shf ? String(shf['运单号'] || '') : '';
  const noteVal = shf ? String(shf['备注'] || '') : '';
  const carrierOpts = ['中通', '顺丰', '京东', '蓝熊冷链', '其他']
    .map((v) => `<option value="${v}"${carrierVal === v ? ' selected' : ''}>${v}</option>`).join('');
  const salesBlock = sf ? `
    <h4 style="margin:0 0 10px">销售信息</h4>
    <div class="form-grid">
      <label>客户名称<input name="客户名称" type="text" value="${esc(sf['客户名称'] || '')}" placeholder="可先留空，提交后红字提醒补填" /></label>
      <label>合同金额（元）<input name="合同金额" type="number" min="0" step="0.01" value="${esc(sf['合同金额'] || '')}" /></label>
      <label>销售单价（元/kg）<input name="销售单价" type="number" min="0" step="0.01" value="${esc(sf['销售单价'] || '')}" /><span class="muted">选填；未填合同金额时按 单价×kg 估算收入</span></label>
      <label class="sales-col-span">收货信息<input name="收货信息" type="text" value="${esc(sf['收货信息'] || '')}" placeholder="地址 / 联系人 / 电话" /></label>
      <label>付款方式<select name="付款方式" data-sales-pay><option value="">请选择</option><option value="付款发货" ${pay === '付款发货' ? 'selected' : ''}>付款发货</option><option value="周期结算" ${pay === '周期结算' ? 'selected' : ''}>周期结算</option></select></label>
      <label data-sales-date-wrap${pay === '付款发货' ? ' class="hidden"' : ''}>付款日期<input name="付款日期" type="date" value="${esc(sf['付款日期'] || '')}" /><span class="muted">周期结算可不填，后续补齐；填写后付款日前 3 天提醒</span></label>
      <label class="sales-col-span">采购销售协议<input type="file" data-sales-file /><span class="muted" data-sales-file-name>${esc(sf['协议文件名'] || '尚未上传')}</span></label>
    </div>` : '';
  // 发样信息：参考销售发货的「客户名称 / 收货信息」，但不需要付款方式、付款日期、合同金额、协议
  // 预填优先级：已存在的发样记录 → 索样需求（订单）里的公司、联系人、地址、产品、数量
  const of = orderFields || null;
  let sCust = '', sRecv = '', sProd = '', sQty = '', sUnit = '', sFreight = '';
  if (isSample) {
    if (shf) {
      sCust = String(shf['客户名称'] || '');
      sRecv = String(shf['收货信息'] || '');
      sProd = String(shf['产品名称'] || '');
      sQty = shf['数量'] != null && Number(shf['数量']) > 0 ? String(shf['数量']) : '';
      sUnit = String(shf['单位'] || '');
      sFreight = shf['运费金额'] != null ? String(shf['运费金额']) : '';
    }
    if (of) {
      if (!sCust) sCust = String(of['品牌公司'] || '');
      if (!sRecv) sRecv = [of['收货人'], of['联系电话'], of['收货地址']].filter(Boolean).join(' ');
      if (!sProd) sProd = String(of['产品名称'] || '');
      if (!sQty && Number(of['数量']) > 0) sQty = String(of['数量']);
      if (!sUnit) sUnit = String(of['单位'] || '');
    }
  }
  // 发样表单：先选发出地点 → 再滑动勾选该地点现有库存产品（禁止自由填写）→ 单位随库存自动带出
  const sampleBlock = isSample ? `
    <h4 style="margin:0 0 10px">发样信息</h4>
    <div class="form-grid sample-form">
      <label>客户名称<input name="客户名称" type="text" value="${esc(sCust)}" placeholder="默认取索样需求的公司名称" /></label>
      <label>运费金额（元）<input name="运费金额" type="number" min="0" step="0.01" value="${esc(sFreight)}" placeholder="选填，计入样品运费统计" /></label>
      <label class="sales-col-span">收货信息<input name="收货信息" type="text" value="${esc(sRecv)}" placeholder="地址 / 联系人 / 电话" /></label>
      <div class="sales-col-span chip-field">
        <span class="field-label">发出地点</span>
        <input name="发出地点" class="chip-value" value="${esc(placeVal)}" readonly placeholder="在下方滑动选择发出地点" />
        <div data-place-chips-wrap></div>
      </div>
      <div class="sales-col-span chip-field">
        <span class="field-label">样品产品<button type="button" class="mini sample-extra-toggle" data-sample-extra-toggle>临时样（库存外）</button></span>
        <input name="产品名称" class="chip-value" value="${esc(sProd)}" readonly placeholder="先选择发出地点，再从下方库存产品中勾选" />
        <div class="sample-extra-hint muted hidden">临时样不受库存限制：可直接填写产品名称与单位，提交后照常记入发样历史。</div>
        <div data-prod-chips-wrap></div>
      </div>
      <label>样品克重（g）<input name="数量" type="number" min="0" step="0.01" value="${esc(sQty)}" placeholder="如 20" /><span class="muted">按克填写，自动折算 kg 并扣减库存</span></label>
      <label>单位<input name="单位" class="chip-value" value="g" readonly /></label>
      <div class="sales-col-span" data-convert-hint-wrap></div>
    </div>` : '';
  // 客户在索样页填写的资料在展开面板里也原样列一份，处理时不用再回表格里找地址
  const sampleSubmitted = (isSample && of) ? `
    <h4 style="margin:0 0 8px">客户提交的索样资料</h4>
    <div class="sample-info">
      <div><span class="muted">品牌/公司</span>${esc(of['品牌公司'] || '—')}</div>
      <div><span class="muted">收货人</span>${esc(of['收货人'] || '—')}</div>
      <div><span class="muted">联系电话</span>${esc(of['联系电话'] || '—')}</div>
      <div><span class="muted">用途</span>${esc(of['用途'] || '—')}</div>
      <div class="wide"><span class="muted">收货地址</span>${esc(of['收货地址'] || '—')}</div>
      <div class="wide"><span class="muted">样品需求</span>${esc(of['样品说明'] || of['产品名称'] || '—')}</div>
      <div><span class="muted">销售经理</span>${esc(of['服务销售经理'] || '—')}</div>
      <div><span class="muted">订单号</span>${esc(of['订单号'] || '—')}</div>
    </div>` : '';
  return `<div class="process-panel hidden" data-process-panel="${esc(key)}" data-kind="${kind}" data-record-id="${esc(id)}" data-sample="${isSample ? '1' : ''}" data-sales-id="${sf ? esc(salesRec.record_id) : ''}" data-sales-remark="${sf ? esc(sf['备注'] || '') : ''}" data-ship-id="${shf ? esc(shipRec.record_id) : ''}" data-order-done="${shipDone ? '1' : ''}" style="margin-top:12px;padding-top:14px;border-top:1px solid #e5e7eb;text-align:left">
    ${!isSample && kind === 'order' ? `<h4 style="margin:0 0 10px">发货申请${sf ? '（销售采购订单）' : ''}</h4>` : ''}
    ${salesBlock}
    ${sampleSubmitted}
    ${sampleBlock}
    ${(sf || isSample) ? '<h4 style="margin:14px 0 10px">物流信息</h4>' : ''}
    <div class="form-grid">
      <label>处理方式<input name="处理方式" type="text" value="${esc(methodVal)}" required /></label>
      <label>承运公司<select name="承运公司" required>${carrierOpts}</select></label>
      ${isSample ? '' : `<label>发出地点<input name="发出地点" list="dl-ship-places" value="${esc(placeVal)}" placeholder="默认取货物所在仓库，可输入新地点" /><span class="muted">${srcPlace ? `自动读取货物所在仓库：${esc(srcPlace)}` : '可输入新地点，提交后自动加入词条'}</span></label>`}
      <label>运单号<input name="运单号" type="text" value="${esc(trackingVal)}" placeholder="可后补" /></label>
      <label>备注<input name="备注" type="text" value="${esc(noteVal)}" placeholder="可留空" /></label>
    </div>
    ${isSample ? '' : '<div data-place-chips-wrap></div>'}
    <p class="muted">${isSample ? '发样按克重折算 kg 扣减所选发出地点的库存（拆零后剩余按 kg 计）；勾选「临时样」则不扣库存。' : '信息可先留空直接提交，未填项会留在本页红字提醒「缺少：…」，随时点「继续填写」补全；补全后自动移入发货历史记录。'}</p>
    <div class="form-actions"><button type="button" class="btn btn-primary" data-process-submit="${esc(key)}">${shipDone ? '保存填写' : '确认并提交'}</button><button type="button" class="btn btn-ghost" data-process-cancel="${esc(key)}">收起</button></div>
    <div class="err" data-process-error="${esc(key)}"></div>
  </div>`;
}
// 发出地点候选词条：来自基础字典 + 已有发货记录 + 默认仓库
function ensureShipPlacesDatalist() {
  let dl = document.getElementById('dl-ship-places');
  if (!dl) {
    dl = document.createElement('datalist');
    dl.id = 'dl-ship-places';
    document.body.appendChild(dl);
  }
  dl.innerHTML = (state.shipPlaces || []).map((v) => `<option value="${esc(v)}"></option>`).join('');
}
// 滑动选择框：横向可滑动的 chip 列表（发出地点 / 该地点现有库存产品 快速选择）
function chipSliderHtml(items, dataAttr, placeholder) {
  const list = (items || []).map((v) => String(v || '').trim()).filter(Boolean);
  const body = list.length
    ? list.map((v) => `<button type="button" class="chip" ${dataAttr}="${esc(v)}">${esc(v)}</button>`).join('')
    : `<span class="chip-empty">${esc(placeholder || '暂无可选项，可直接输入')}</span>`;
  return `<div class="chip-slider">${body}</div>`;
}
// 库存产品按「发出地点」归集：保税仓 / 上海仓 / 各补充仓（含常见别名），供发样时快速选择样品产品
function buildStockByPlace(bondedRows, shRows, suppRows) {
  const map = {};
  const add = (place, name) => {
    const p = String(place || '').trim();
    const n = String(name || '').trim();
    if (!p || !n) return;
    (map[p] = map[p] || new Set()).add(n);
  };
  (bondedRows || []).forEach((r) => add('保税仓', (r.fields || {})['产品名称']));
  (bondedRows || []).forEach((r) => add('保税仓库', (r.fields || {})['产品名称']));
  (shRows || []).forEach((r) => add('上海仓', (r.fields || {})['产品名称']));
  (shRows || []).forEach((r) => add('上海仓库', (r.fields || {})['产品名称']));
  (suppRows || []).forEach((r) => add((r.fields || {})['仓库'], (r.fields || {})['产品名称']));
  const out = {};
  Object.entries(map).forEach(([k, v]) => { out[k] = Array.from(v).sort((a, b) => a.localeCompare(b, 'zh')); });
  return out;
}
// 在「地点 → 产品」基础上带上库存规格与现存 kg：发样时选产品后提示规格与可扣重量
function buildStockDetailByPlace(bondedRows, shRows, suppRows) {
  const out = {};
  const add = (place, row) => {
    const p = String(place || '').trim();
    const f = (row && row.fields) || row || {};
    const n = String(f['产品名称'] || '').trim();
    if (!p || !n) return;
    const unit = String(f['数量单位'] || f['规格单位'] || '').trim();
    const spec = String(f['产品规格'] || '').trim();
    const box = (out[p] = out[p] || {});
    const rec = (box[n] = box[n] || { units: [], specs: [], qty: 0 });
    if (unit && !rec.units.includes(unit)) rec.units.push(unit);
    if (spec && !rec.specs.includes(spec)) rec.specs.push(spec);
    rec.qty = Math.round((rec.qty + specQty(spec, Number(row && row.qty) || 0)) * 1000) / 1000;
  };
  (bondedRows || []).forEach((r) => { add('保税仓', r); add('保税仓库', r); });
  (shRows || []).forEach((r) => { add('上海仓', r); add('上海仓库', r); });
  (suppRows || []).forEach((r) => add((r.fields || {})['仓库'], r));
  return out;
}
// 绑定「发出地点 / 库存产品 / 单位」滑动选择：发样时逐级点选，单位随库存自动带出
function bindChipSliders(root) {
  // 地点候选：字典与历史发货地点 + 当前库存里出现的地点（保证保税仓/上海仓/补充仓都能选到）
  const placeList = Array.from(new Set([...(state.shipPlaces || []), ...Object.keys(state.stockByPlace || {})])).sort((a, b) => a.localeCompare(b, 'zh'));
  root.querySelectorAll('[data-process-panel], .ship-edit').forEach((panel) => {
    const placeInput = panel.querySelector('[name="发出地点"], [data-ship-field="发出地点"]');
    const prodInput = panel.querySelector('[name="产品名称"]');
    const unitInput = panel.querySelector('[name="单位"]');
    const placeBox = panel.querySelector('[data-place-chips-wrap]');
    const prodBox = panel.querySelector('[data-prod-chips-wrap]');
    const unitBox = panel.querySelector('[data-unit-chips-wrap]');
    const mark = (box, input, attr) => {
      if (!box || !input) return;
      box.querySelectorAll(`[${attr}]`).forEach((b) => b.classList.toggle('chip-active', b.getAttribute(attr) === String(input.value || '').trim()));
    };
    if (placeBox) placeBox.innerHTML = placeList.length
      ? chipSliderHtml(placeList, 'data-place-chip', '')
      : `<div class="chip-slider-label muted">暂无可选发出地点</div>`;
    const isSamplePanel = panel.dataset.sample === '1';
    const hintBox = panel.querySelector('[data-convert-hint-wrap]');
    const fillUnits = () => {
      const place = String((placeInput && placeInput.value) || '').trim();
      const prod = String((prodInput && prodInput.value) || '').trim();
      const detail = ((state.stockDetailByPlace || {})[place] || {})[prod] || null;
      // 发样固定按克填写：只提示规格与现存重量，不改写单位
      if (isSamplePanel) {
        if (!hintBox) return;
        if (!prod) { hintBox.innerHTML = ''; return; }
        if (!detail) {
          hintBox.innerHTML = '<div class="chip-slider-label muted">该产品在此地点没有库存记录，如需发样请先登记库存，或点「临时样」手工填写。</div>';
          return;
        }
        const spec = (detail.specs || []).filter(Boolean).join(' / ');
        hintBox.innerHTML = `<div class="sample-convert">规格 ${esc(spec || '未登记')} · 现存 ${fmtNum(detail.qty)}kg<div class="muted">按克填写，系统自动折算 kg 扣减（20g = 0.02kg）</div></div>`;
        return;
      }
      if (!unitBox) return;
      if (!prod) { unitBox.innerHTML = ''; return; }
      const units = detail ? detail.units : [];
      if (!units.length) {
        unitBox.innerHTML = '<div class="chip-slider-label muted">该产品在所选地点没有登记单位，请到仓库库存明细核对</div>';
        return;
      }
      unitBox.innerHTML = `<div class="chip-slider-label muted">库存单位（点击选择）：</div>${chipSliderHtml(units, 'data-unit-chip', '')}`;
      unitBox.querySelectorAll('[data-unit-chip]').forEach((b) => {
        b.onclick = () => { if (unitInput) { unitInput.value = b.dataset.unitChip; mark(unitBox, unitInput, 'data-unit-chip'); } };
      });
      if (unitInput && units.length === 1) unitInput.value = units[0];
      mark(unitBox, unitInput, 'data-unit-chip');
    };
    const fillProds = (clearStale) => {
      if (!prodBox) return;
      const place = String((placeInput && placeInput.value) || '').trim();
      const list = (state.stockByPlace || {})[place] || [];
      if (!list.length) {
        prodBox.innerHTML = `<div class="chip-slider-label muted">${place ? `${esc(place)} 暂无库存产品，无法选择样品` : '先选择发出地点，再从该地点的库存产品中勾选'}</div>`;
        return;
      }
      prodBox.innerHTML = `<div class="chip-slider-label muted">${esc(place)} 现有库存产品（点击勾选）：</div>${chipSliderHtml(list, 'data-prod-chip', '')}`;
      // 仅在用户切换地点时清理已选产品（避免换仓后仍挂着别处货物）；打开已有记录时保留原值
      if (clearStale && panel.dataset.sampleExtra !== '1' && prodInput && String(prodInput.value || '').trim() && !list.includes(String(prodInput.value).trim())) {
        prodInput.value = '';
        if (unitInput) unitInput.value = '';
      }
      prodBox.querySelectorAll('[data-prod-chip]').forEach((b) => {
        b.onclick = () => {
          if (prodInput) prodInput.value = b.dataset.prodChip;
          mark(prodBox, prodInput, 'data-prod-chip');
          fillUnits();
        };
      });
      mark(prodBox, prodInput, 'data-prod-chip');
    };
    if (placeBox) {
      placeBox.querySelectorAll('[data-place-chip]').forEach((b) => {
        b.onclick = () => {
          if (placeInput) placeInput.value = b.dataset.placeChip;
          mark(placeBox, placeInput, 'data-place-chip');
          fillProds(true);
          fillUnits();
        };
      });
      mark(placeBox, placeInput, 'data-place-chip');
    }
    // 临时样：库存里没有的样品，点一下即可手工填写产品（单位仍固定 g），提交时不扣库存
    const extraHint = panel.querySelector('.sample-extra-hint');
    const extraBtn = panel.querySelector('[data-sample-extra-toggle]');
    if (extraBtn) {
      // 打开已有临时样记录时保持「可手工填写」，避免把原产品名清掉
      const applyExtra = (on) => {
        panel.dataset.sampleExtra = on ? '1' : '0';
        extraBtn.classList.toggle('chip-active', on);
        extraBtn.textContent = on ? '临时样：可手工填写' : '临时样（库存外）';
        if (prodInput) prodInput.readOnly = !on;
        if (!isSamplePanel && unitInput) unitInput.readOnly = !on;
        if (extraHint) extraHint.classList.toggle('hidden', !on);
      };
      extraBtn.onclick = () => applyExtra(panel.dataset.sampleExtra !== '1');
      if (panel.dataset.sampleExtra === '1') applyExtra(true);
    }
    fillProds();
    fillUnits();
    if (placeInput) {
      placeInput.addEventListener('input', () => { fillProds(true); fillUnits(); });
      placeInput.addEventListener('change', () => { fillProds(true); fillUnits(); });
    }
  });
}
function bindProcessPanels(box, reload) {
  ensureShipPlacesDatalist();
  bindChipSliders(box);
  const findPanel = (key) => Array.from(box.querySelectorAll('[data-process-panel]')).find((p) => p.dataset.processPanel === key);
  box.querySelectorAll('[data-process-toggle]').forEach((b) => {
    b.onclick = () => {
      const panel = findPanel(b.dataset.processToggle);
      if (!panel) return;
      const opening = panel.classList.contains('hidden');
      panel.classList.toggle('hidden');
      // 点「处理订单」自动跳到发货申请面板
      if (opening) panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
  });
  box.querySelectorAll('[data-process-cancel]').forEach((b) => {
    b.onclick = () => { const panel = findPanel(b.dataset.processCancel); if (panel) panel.classList.add('hidden'); };
  });
  // 付款方式联动：付款发货无需付款日期
  box.querySelectorAll('[data-sales-pay]').forEach((el) => {
    el.onchange = () => {
      const panel = el.closest('[data-process-panel]');
      const wrap = panel && panel.querySelector('[data-sales-date-wrap]');
      const di = panel && panel.querySelector('[name="付款日期"]');
      const isCash = el.value === '付款发货';
      if (wrap) wrap.classList.toggle('hidden', isCash);
      if (isCash && di) di.value = '';
    };
  });
  box.querySelectorAll('[data-sales-file]').forEach((el) => {
    el.onchange = () => {
      const panel = el.closest('[data-process-panel]');
      const nameEl = panel && panel.querySelector('[data-sales-file-name]');
      if (nameEl) nameEl.textContent = el.files[0] ? el.files[0].name : '尚未上传';
    };
  });
  box.querySelectorAll('[data-process-submit]').forEach((b) => {
    b.onclick = async () => {
      const panel = findPanel(b.dataset.processSubmit);
      if (!panel) return;
      const body = {};
      panel.querySelectorAll('[name]').forEach((el) => { body[el.name] = el.value; });
      const err = Array.from(box.querySelectorAll('[data-process-error]')).find((el) => el.dataset.processError === b.dataset.processSubmit);
      if (err) err.textContent = '';
      const salesId = panel.dataset.salesId || '';
      const pay = body['付款方式'] || '';
      // 允许全部留空提交：未填项提交后在销售记录 / 发货历史里以红字「需继续完成填写」标注，可随时补充
      b.disabled = true;
      const id = panel.dataset.recordId;
      const isSample = panel.dataset.sample === '1';
      const shipId = panel.dataset.shipId || '';
      const alreadyDone = panel.dataset.orderDone === '1' && !!shipId;
      const url = panel.dataset.kind === 'order' ? `/api/orders/${id}/complete` : `/api/shipping/${id}/handle`;
      // 发样必须选地点、产品并填克重（会按 kg 扣库存）；「临时样」例外，勾选后不扣库存
      const isExtraSample = isSample && panel.dataset.sampleExtra === '1';
      if (isSample && isExtraSample) body['不扣库存'] = '1';
      if (isSample && !isExtraSample && !alreadyDone) {
        const missing = [];
        if (!String(body['发出地点'] || '').trim()) missing.push('发出地点');
        if (!String(body['产品名称'] || '').trim()) missing.push('样品产品');
        if (!(Number(body['数量']) > 0)) missing.push('样品克重');
        if (missing.length) {
          if (err) err.textContent = `缺少：${missing.join('、')}（库存外样品请先点「临时样（库存外）」）`;
          b.disabled = false;
          return;
        }
      }
      try {
        if (alreadyDone) {
          // 已发货但信息未填完：只更新物流信息，不重复扣库存、不改状态
          const shipBody = {
            处理方式: body['处理方式'] || '',
            承运公司: body['承运公司'] || '',
            发出地点: body['发出地点'] || '',
            运单号: body['运单号'] || '',
            备注: body['备注'] || '',
          };
          // 发样记录允许补填 / 修改客户、收货信息与实际发出的样品
          if (isSample) {
            shipBody['客户名称'] = body['客户名称'] || '';
            shipBody['收货信息'] = body['收货信息'] || '';
            shipBody['产品名称'] = body['产品名称'] || '';
            shipBody['数量'] = Number(body['数量']) || 0;
            shipBody['单位'] = body['单位'] || '';
            if (String(body['运费金额'] ?? '').trim() !== '') shipBody['运费金额'] = Number(body['运费金额']) || 0;
          }
          await api(`/api/shipping/${shipId}`, { method: 'PUT', timeout: 60000, body: shipBody });
        } else {
          // 完成订单会依次创建发货申请、更新订单/发货、发通知，飞书接口慢时可能超过 20 秒，单独放宽超时
          await api(url, { method: 'POST', timeout: 60000, body });
        }
        // 发出地点：新填的地点自动沉淀为词条
        const place = String(body['发出地点'] || '').trim();
        if (place && !(state.shipPlaces || []).includes(place)) {
          try {
            await api(`/api/dict/${encodeURIComponent('发出地点')}`, { method: 'POST', body: { value: place } });
            state.shipPlaces = (state.shipPlaces || []).concat(place);
          } catch (e2) { /* 词条保存失败不阻断发货 */ }
        }
        if (salesId) {
          // 只保留原备注（去掉历史红字标记），缺项由页面按字段实时计算并红字提示
          const origRemark = String(panel.dataset.salesRemark || '').replace(/【需继续完成填写[^】]*】/g, '').trim();
          const salesBody = {
            客户名称: body['客户名称'] || '',
            收货信息: body['收货信息'] || '',
            合同金额: Number(body['合同金额']) || 0,
            销售单价: Number(body['销售单价']) || 0,
            付款方式: pay,
            付款日期: pay === '周期结算' ? body['付款日期'] : '',
            备注: origRemark,
          };
          await api(`/api/sales-records/${salesId}`, { method: 'PUT', body: salesBody });
          const fileEl = panel.querySelector('[data-sales-file]');
          const file = fileEl && fileEl.files[0];
          if (file) {
            const resp = await fetch(`/api/sales-records/${salesId}/agreement?filename=${encodeURIComponent(file.name)}`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${state.token}`, 'Content-Type': file.type || 'application/octet-stream' },
              body: file,
            });
            const d = await resp.json().catch(() => ({}));
            if (!resp.ok) throw new Error(d.error || '协议上传失败');
          }
        }
        toast(alreadyDone ? '已保存，未填完的信息仍会红字提醒' : (isSample ? '发样已完成，已转入发样历史记录' : '发货已完成，已转入发货历史记录'));
        await reload();
      } catch (e) {
        // 发样扣库存较慢（要写库存与留痕），网关可能先超时但服务端已处理完成：
        // 此时轮询记录状态，已完成就按成功处理，避免重复提交与「假失败」
        if (isSample && !alreadyDone) {
          let done = false;
          for (let i = 0; i < 6 && !done; i += 1) {
            await new Promise((r) => setTimeout(r, 5000));
            try {
              const ships = await api('/api/shipping');
              const hit = (ships || []).find((r) => r.record_id === id);
              if (hit && hit.fields['状态'] === '已完成') done = true;
            } catch (e2) { /* 继续轮询 */ }
          }
          if (done) { toast('发样已完成（系统处理较慢，已自动确认）'); reload(); return; }
        }
        if (err) err.textContent = e.message;
        else toast(e.message, true);
        b.disabled = false;
      }
    };
  });
}

// ---------- 通知消息 ----------
function notificationCategory(rec) {
  const f = rec.fields;
  const type = f['类型'] || '';
  const title = f['标题'] || '';
  if (type === '发样申请' || (type === '客户订单' && title.includes('新样品订单'))) return 'sample';
  if (type === '发货申请' || (type === '客户订单' && title.includes('新采购订单'))) return 'shipping';
  return '';
}
function notificationTarget(rec) {
  const f = rec.fields;
  const id = f['关联记录ID'];
  if (!id) return null;
  if (f['类型'] === '发样申请') return { kind: 'shipping', id, sample: true };
  if (f['类型'] === '发货申请') return { kind: 'shipping', id, sample: false };
  if (f['类型'] === '客户订单' && String(f['标题'] || '').includes('新样品订单')) return { kind: 'order', id, sample: true };
  if (f['类型'] === '客户订单' && String(f['标题'] || '').includes('新采购订单')) return { kind: 'order', id, sample: false };
  return null;
}
function renderNotificationCards(box, rows, reload, emptyText) {
  if (!rows.length) { box.innerHTML = `<div class="empty">${esc(emptyText || '暂无通知')}</div>`; return; }
  box.innerHTML = '';
  rows.forEach((r) => {
    const f = r.fields;
    const unread = f['已读'] !== '是';
    const target = notificationTarget(r);
    const card = document.createElement('div');
    card.className = 'card notify-card' + (unread ? ' unread' : '');
    let inner = `<div class="notify-head"><span class="badge">${esc(f['类型'])}</span><strong>${esc(f['标题'])}</strong>${unread ? '<span class="dot"></span>' : ''}<span class="muted" style="margin-left:auto">${esc(f['创建时间'])}</span></div><div class="notify-content">${esc(f['内容'])}</div>`;
    inner += '<div class="form-actions">';
    if (target && hasPerm('ship_handle')) inner += processToggleHtml(target.kind, target.id);
    if (unread) inner += `<button type="button" class="mini" data-read="${r.record_id}">标记已读</button>`;
    inner += '</div>';
    if (target && hasPerm('ship_handle')) inner += processPanelHtml(target.kind, target.id, target.sample);
    card.innerHTML = inner;
    box.appendChild(card);
  });
  box.querySelectorAll('[data-read]').forEach((b) => {
    b.onclick = async () => {
      try { await api(`/api/notifications/${b.dataset.read}/read`, { method: 'POST' }); await reload(); loadUnread(true); }
      catch (e) { toast(e.message, true); }
    };
  });
  bindProcessPanels(box, reload);
}
function bindClearButton(id, category, reload) {
  const b = document.getElementById(id);
  if (!b) return;
  b.onclick = async () => {
    if (!window.confirm('确定清空当前页面的全部通知吗？只会删除通知消息，不会删除订单、发样或发货记录。')) return;
    b.disabled = true;
    try {
      const res = await api('/api/notifications/clear', { method: 'POST', body: { category } });
      toast(`已清空 ${res.count} 条通知`);
      await reload();
      loadUnread(true);
    } catch (e) { toast(e.message, true); b.disabled = false; }
  };
}

// ---------- 待处理发货需求 ----------
// 采购订单与销售记录按「产品+数量+单位」匹配，优先取尚未登记明细的那一条
function findSalesForOrder(f, sales) {
  const keyOf = (name, qty, unit) => `${String(name || '').trim()}|${Number(qty) || 0}|${String(unit || '').trim()}`;
  const k = keyOf(f['产品名称'], f['数量'], f['单位']);
  const list = (sales || []).filter((s) => keyOf(s.fields['采购产品名称'], s.fields['采购数量'], s.fields['数量单位']) === k);
  return list.find((s) => s.fields['状态'] !== '已登记') || list[0] || null;
}
function renderDemandTable(box, orders, ships, isSample, reload, sales) {
  const doneNos = new Set(ships.filter((r) => r.fields['状态'] === '已完成').map((r) => r.fields['申请单号']));
  const linkedNos = new Set(orders.map((r) => r.fields['发货单号']).filter(Boolean));
  const shipByNo = new Map(ships.map((r) => [String(r.fields['申请单号'] || ''), r]));
  const missOfRow = (f) => {
    if (isSample) return [];
    const sale = findSalesForOrder(f, sales);
    const ship = shipByNo.get(String(f['发货单号'] || '')) || null;
    return orderMissingList(sale && sale.fields, ship && ship.fields);
  };
  const orderRows = orders.filter((r) => {
    const f = r.fields;
    const rightType = isSample ? f['订单类型'] === '样品' : f['订单类型'] !== '样品';
    if (!rightType) return false;
    if (f['状态'] === '待处理') return true;
    if (f['状态'] === '已确认' && !doneNos.has(f['发货单号'])) return true;
    // 已发货但信息未填完：仍留在本页红字提醒，可继续编辑补充
    return f['状态'] === '已发货' && missOfRow(f).length > 0;
  });
  const shipRows = ships.filter((r) => {
    const f = r.fields;
    const rightType = isSample ? f['申请类型'] === '发样' : f['申请类型'] !== '发样';
    return rightType && f['状态'] === '待处理' && !linkedNos.has(f['申请单号']);
  });
  if (!orderRows.length && !shipRows.length) {
    box.innerHTML = `<div class="empty">暂无待处理${isSample ? '样品' : '发货'}需求</div>`;
    return;
  }
  let html = '';
  if (orderRows.length) {
    // 采购订单：品牌/公司＝上游发货的目的地（收货仓库）；真正购买方取关联销售记录的客户名称
    // 索样需求：客户提交的品牌/联系人/电话/收货地址/需求要一眼可见，列数控制在 6 列以内，避免地址被挤出屏幕
    const head = isSample
      ? '<th>订单号</th><th>客户与联系人</th><th>样品需求</th><th>收货地址</th><th>销售经理</th><th>操作</th>'
      : '<th>订单号</th><th>收货仓库</th><th>产品 / 需求</th><th>数量</th><th>客户名称</th><th>地址 / 用途</th><th>操作</th>';
    const colspan = isSample ? 6 : 7;
    html += `<h3>${isSample ? '索样需求（主页 / H5 索样页面提交）' : '客户采购订单'}</h3><div class="table-scroll"><table><thead><tr>${head}</tr></thead><tbody>`;
    orderRows.forEach((r) => {
      const f = r.fields;
      const prod = isSample ? (f['样品说明'] || f['产品名称'] || '样品') : (f['产品名称'] || '');
      const qty = isSample ? '—' : `${fmtNum(f['数量'] || 0)}${esc(f['单位'] || '')}`;
      const sale = isSample ? null : findSalesForOrder(f, sales);
      const ship = isSample ? null : (shipByNo.get(String(f['发货单号'] || '')) || null);
      const miss = isSample ? [] : orderMissingList(sale && sale.fields, ship && ship.fields);
      const shipped = f['状态'] === '已发货';
      const controls = `${hasPerm('ship_handle') ? processToggleHtml('order', r.record_id, isSample, shipped ? '继续填写' : '') : ''}${f['状态'] === '待处理' ? `<button type="button" class="mini danger" data-cancel-order="${r.record_id}">取消</button>` : ''}`;
      const customer = sale ? String(sale.fields['客户名称'] || '') : '';
      const missHtml = miss.length ? `<div class="need-fix">缺少：${esc(miss.join('、'))}</div>` : '';
      if (isSample) {
        // 客户提交的资料逐项展示：品牌/联系人/电话合并一列，收货地址独占宽列并完整换行
        const contact = [f['收货人'], f['联系电话']].filter(Boolean).map((v) => esc(v)).join(' · ');
        html += `<tr>
          <td class="nowrap"><b>${esc(f['订单号'])}</b></td>
          <td><b>${esc(f['品牌公司'] || '—')}</b><div class="muted" style="font-size:12px">${contact || '<span class="muted">未填写联系人</span>'}</div></td>
          <td class="addr">${esc(prod)}${f['用途'] ? `<div class="muted" style="font-size:11px">用途：${esc(f['用途'])}</div>` : ''}</td>
          <td class="addr addr-wide">${f['收货地址'] ? esc(f['收货地址']) : '<span class="err">未填写收货地址</span>'}</td>
          <td>${f['服务销售经理'] ? esc(f['服务销售经理']) : '<span class="muted">未填（不自动建档）</span>'}</td>
          <td class="actions">${controls}</td>
        </tr>`;
      } else {
        html += `<tr><td class="nowrap">${esc(f['订单号'])}</td><td>${esc(f['品牌公司'] || '—')}</td><td>${esc(prod)}</td><td>${qty}</td><td>${customer ? esc(customer) : '<span class="muted">待填写</span>'}${missHtml}</td><td class="addr">${esc(f['收货地址'])}<br><span class="muted">${esc(f['用途'] || '')}${shipped ? ' ｜ 已发货，信息待完善' : ''}</span></td><td class="actions">${controls}</td></tr>`;
      }
      html += `<tr class="detail-row"><td colspan="${colspan}">${processPanelHtml('order', r.record_id, isSample, sale, ship, f)}</td></tr>`;
    });
    html += '</tbody></table></div>';
  }
  if (shipRows.length) {
    html += `<h3>${isSample ? '手工发样申请（待完成）' : '其他待处理发货申请'}</h3><div class="table-scroll"><table><thead><tr><th>申请单号</th><th>申请时间</th><th>客户名称</th><th>产品 / 需求</th><th>数量</th><th>申请人</th><th>申请类型</th><th>操作</th></tr></thead><tbody>`;
    shipRows.forEach((r) => {
      const f = r.fields;
      const time = f['申请时间'] ? String(f['申请时间']).slice(0, 16).replace('T', ' ') : '';
      html += `<tr><td class="nowrap">${esc(f['申请单号'])}</td><td class="nowrap">${esc(time)}</td><td>${esc(f['客户名称'])}</td><td>${esc(f['产品名称'] || '')}</td><td>${fmtNum(f['数量'] || 0)}${esc(f['单位'] || '')}</td><td>${esc(f['申请人'] || '')}</td><td>${esc(f['申请类型'] || '手动')}</td><td class="actions">${hasPerm('ship_handle') ? processToggleHtml('shipping', r.record_id) : ''}</td></tr>`;
      html += `<tr class="detail-row"><td colspan="8">${processPanelHtml('shipping', r.record_id, isSample, null, isSample ? r : null, null)}</td></tr>`;
    });
    html += '</tbody></table></div>';
  }
  box.innerHTML = html;
  bindProcessPanels(box, reload);
  box.querySelectorAll('[data-cancel-order]').forEach((b) => {
    b.onclick = async () => {
      const note = window.prompt('请输入取消原因（可留空）', '');
      if (note === null) return;
      b.disabled = true;
      try {
        const res = await api(`/api/orders/${b.dataset.cancelOrder}/cancel`, { method: 'POST', body: { 备注: note } });
        const extra = [];
        if (res && res.shipCanceled) extra.push('关联发货申请已取消');
        if (res && res.removedSales) extra.push(`已清除 ${res.removedSales} 条销售记录`);
        toast(extra.length ? `申请已取消，${extra.join('，')}` : '申请已取消');
        await reload();
      }
      catch (e) { toast(e.message, true); b.disabled = false; }
    };
  });
}

// 发出地点候选：当前货物所在仓库（销售记录 仓库）+ 字典「发出地点」+ 历史发货记录中出现过的地点
async function loadShipPlaces(ships, sales) {
  const set = new Set(['上海仓库', '保税仓']);
  try {
    const list = await api(`/api/dict/${encodeURIComponent('发出地点')}`);
    (Array.isArray(list) ? list : []).forEach((v) => { const s = String(v || '').trim(); if (s) set.add(s); });
  } catch (e) { /* 字典拉取失败不阻断 */ }
  (sales || []).forEach((r) => { const s = String((r.fields || {})['仓库'] || '').trim(); if (s) set.add(s); });
  (ships || []).forEach((r) => { const s = String((r.fields || {})['发出地点'] || '').trim(); if (s) set.add(s); });
  state.shipPlaces = Array.from(set);
}
async function renderShipApply(c) {
  const canHandle = hasPerm('ship_handle');
  c.innerHTML = `<h2>待处理发货需求</h2>
    <p class="muted" style="margin:0 0 12px">订单的填写与编辑都在本页完成：点「处理订单」展开发货申请，填写客户、合同、付款与物流信息后提交。信息可以先留空提交，订单会继续留在本页并以红字标注缺少项，点「继续填写」可随时补全；全部填完后自动转入发货历史记录。</p>
    <div class="card"><div id="ship-demand-body" class="muted">加载中…</div></div>`;
  const reload = () => { loadPendingCounts(true); renderShipApply(c); };
  // 进入本栏目即视为已查看：未读发货通知标记为已读，导航上的待处理数字随之减少
  api('/api/notifications').then((rows) => {
    const unread = rows.filter((r) => notificationCategory(r) === 'shipping' && r.fields['已读'] !== '是');
    if (!unread.length) return;
    Promise.all(unread.map((r) => api(`/api/notifications/${r.record_id}/read`, { method: 'POST' }).catch(() => {})))
      .then(() => { loadUnread(true); loadPendingCounts(true); }).catch(() => {});
  }).catch(() => {});
  const [oRes, sRes, salesRes] = await Promise.allSettled([
    canHandle ? api('/api/orders', { timeout: 25000 }) : Promise.resolve([]),
    api('/api/shipping', { timeout: 25000 }),
    api('/api/sales-records', { timeout: 25000 }).catch(() => []),
  ]);
  const box = document.getElementById('ship-demand-body');
  if (sRes.status === 'rejected' || oRes.status === 'rejected') {
    const err = sRes.status === 'rejected' ? sRes.reason : oRes.reason;
    box.innerHTML = `<span class="err">${esc(err.message)}</span>`;
  } else {
    const sales = salesRes.status === 'fulfilled' ? (salesRes.value || []) : [];
    await loadShipPlaces(sRes.value || [], sales);
    renderDemandTable(box, oRes.value || [], sRes.value || [], false, reload, sales);
  }
}
function renderShipList(box, rows, reload) {
  if (!rows.length) { box.innerHTML = '<div class="empty">暂无数据</div>'; return; }
  let html = '<div class="table-scroll"><table><thead><tr><th>单号</th><th>产品</th><th>数量</th><th>客户</th><th>申请人</th><th>状态</th><th>运单号</th><th>操作</th></tr></thead><tbody>';
  for (const r of rows) {
    const f = r.fields;
    // 物流信息缺项：红字标注，可点「补充填写」后续编辑
    const miss = f['状态'] === '已完成' ? shipMissingList(f) : [];
    const statusCell = miss.length
      ? `<span class="badge-err">待完善</span><div class="need-fix">缺少：${esc(miss.join('、'))}</div>`
      : `<span class="badge">${esc(f['状态'])}</span>`;
    const canEdit = f['状态'] === '已完成' && hasPerm('ship_handle') && reload;
    html += `<tr><td>${esc(f['申请单号'])}</td><td>${esc(f['产品名称'])}</td><td>${esc(f['数量'])}${esc(f['单位'])}</td><td>${esc(f['客户名称'])}</td><td>${esc(f['申请人'])}</td><td>${statusCell}</td><td>${esc(f['运单号'])}</td><td class="actions"><button type="button" class="mini" data-detail="${r.record_id}">详情</button>${canEdit ? `<button type="button" class="mini" data-ship-edit="${r.record_id}">补充填写</button>` : ''}</td></tr>`;
    html += `<tr class="detail-row hidden" id="detail-${r.record_id}"><td colspan="8">${esc(shipDetailText(f))}${canEdit ? shipEditFormHtml(r) : ''}</td></tr>`;
  }
  html += '</tbody></table></div>';
  box.innerHTML = html;
  box.querySelectorAll('[data-detail]').forEach((b) => { b.onclick = () => { const el = document.getElementById(`detail-${b.dataset.detail}`); el.classList.toggle('hidden'); }; });
  if (reload) bindShipEdit(box, reload);
}
// 已发货记录的物流信息补充 / 修改（先留空提交，之后再补）
function shipEditFormHtml(r) {
  const f = r.fields || {};
  const carrier = String(f['承运公司'] || '');
  const opts = ['中通', '顺丰', '京东', '蓝熊冷链', '其他']
    .map((v) => `<option value="${v}"${carrier === v ? ' selected' : ''}>${v}</option>`).join('');
  const isSample = f['申请类型'] === '发样';
  // 临时样（库存外，不扣库存）：原记录折算 kg 为 0 视为临时样，产品可手工填写
  const rawSample = isSample && !(Number(f['折算kg']) > 0);
  return `<div class="ship-edit"${isSample ? ` data-sample="1" data-sample-extra="${rawSample ? '1' : '0'}" data-orig-product="${esc(f['产品名称'] || '')}" data-orig-qty="${esc(f['数量'] == null ? '' : f['数量'])}" data-orig-place="${esc(f['发出地点'] || '')}" data-orig-raw="${rawSample ? '1' : '0'}"` : ''}>
    <h4 style="margin:0 0 8px">${isSample ? '修改发样记录（改产品/克重/发出地点会先撤销原扣减再按新值重扣）' : '补充 / 修改物流信息'}</h4>
    ${isSample ? `<div class="form-grid">
      <label>客户名称<input data-ship-field="客户名称" type="text" value="${esc(f['客户名称'] || '')}" /></label>
      <label>收货信息<input data-ship-field="收货信息" type="text" value="${esc(f['收货信息'] || '')}" /></label>
      <div class="chip-field sales-col-span">
        <span class="field-label">样品产品<button type="button" class="mini sample-extra-toggle${rawSample ? ' chip-active' : ''}" data-sample-extra-toggle>${rawSample ? '临时样：可手工填写' : '临时样（库存外）'}</button></span>
        <input data-ship-field="产品名称" name="产品名称" class="chip-value" value="${esc(f['产品名称'] || '')}"${rawSample ? '' : ' readonly'} placeholder="先选发出地点，再点下方库存产品勾选" />
        <div class="sample-extra-hint muted${rawSample ? '' : ' hidden'}">临时样不受库存限制：可直接填写产品名称，保存后不扣库存。</div>
        <div data-prod-chips-wrap></div>
        <div data-convert-hint-wrap></div>
      </div>
      <label>样品克重（g）<input data-ship-field="数量" type="number" min="0" step="0.01" value="${esc(f['数量'] || '')}" /></label>
      <label>单位<input data-ship-field="单位" type="text" value="g" readonly /></label>
    </div>` : ''}
    <div class="form-grid">
      <label>处理方式<input data-ship-field="处理方式" type="text" value="${esc(f['处理方式'] || '')}" /></label>
      <label>承运公司<select data-ship-field="承运公司"><option value="">请选择</option>${opts}</select></label>
      <label>发出地点<input data-ship-field="发出地点" list="dl-ship-places" value="${esc(f['发出地点'] || '')}" /></label>
      <label>运单号<input data-ship-field="运单号" type="text" value="${esc(f['运单号'] || '')}" /></label>
      <label class="sales-col-span">备注<input data-ship-field="备注" type="text" value="${esc(f['备注'] || '')}" /></label>
    </div>
    <div data-place-chips-wrap></div>
    <div class="form-actions"><button type="button" class="btn btn-primary" data-ship-save="${r.record_id}">保存</button><button type="button" class="btn btn-ghost" data-ship-cancel="${r.record_id}">取消</button></div>
    <div class="err" data-ship-err="${r.record_id}"></div>
  </div>`;
}
function bindShipEdit(box, reload) {
  ensureShipPlacesDatalist();
  bindChipSliders(box);
  box.querySelectorAll('[data-ship-edit]').forEach((b) => {
    b.onclick = () => {
      const el = document.getElementById(`detail-${b.dataset.shipEdit}`);
      if (!el) return;
      el.classList.remove('hidden');
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
  });
  box.querySelectorAll('[data-ship-cancel]').forEach((b) => {
    b.onclick = () => {
      const el = document.getElementById(`detail-${b.dataset.shipCancel}`);
      if (el) el.classList.add('hidden');
    };
  });
  box.querySelectorAll('[data-ship-save]').forEach((b) => {
    b.onclick = async () => {
      const id = b.dataset.shipSave;
      const root = b.closest('.ship-edit');
      if (!root) return;
      const errEl = root.querySelector(`[data-ship-err="${id}"]`);
      if (errEl) errEl.textContent = '';
      const body = {};
      root.querySelectorAll('[data-ship-field]').forEach((el) => { body[el.dataset.shipField] = el.value; });
      if (root.dataset.sample === '1') {
        const wasRaw = root.dataset.origRaw === '1';
        const isRaw = root.dataset.sampleExtra === '1';
        const origProduct = String(root.dataset.origProduct || '');
        const origQty = String(root.dataset.origQty || '');
        const origPlace = String(root.dataset.origPlace || '');
        const productChanged = String(body['产品名称'] || '') !== origProduct;
        const qtyChanged = String(body['数量'] || '') !== origQty;
        const placeChanged = String(body['发出地点'] || '') !== origPlace;
        // 只有真正改了发出内容才动库存：否则仅改运单号/客户也会触发撤销重扣，遇到库存变化会白报错
        if (productChanged || qtyChanged || placeChanged || wasRaw !== isRaw) {
          // 发样记录：通知后端先撤销原扣减、再按新值重扣库存
          body['修改样品'] = '1';
        }
        if (isRaw) body['不扣库存'] = '1';
        if (!isRaw && !String(body['产品名称'] || '').trim()) { toast('请点选样品产品', true); b.disabled = false; return; }
      }
      b.disabled = true;
      try {
        await api(`/api/shipping/${id}`, { method: 'PUT', body });
        // 新填的发出地点自动沉淀为词条（已存在则不重复添加），对所有发出地点输入通用
        const place = String(body['发出地点'] || '').trim();
        if (place && !(state.shipPlaces || []).includes(place)) {
          try {
            await api(`/api/dict/${encodeURIComponent('发出地点')}`, { method: 'POST', body: { value: place } });
            state.shipPlaces = (state.shipPlaces || []).concat(place);
          } catch (e2) { /* 词条保存失败不阻断保存 */ }
        }
        toast(root.dataset.sample === '1' ? '发样记录已修改，库存已同步' : '物流信息已保存');
        await reload();
      } catch (e) {
        if (errEl) errEl.textContent = e.message;
        else toast(e.message, true);
        b.disabled = false;
      }
    };
  });
}
function shipDetailText(f) {
  return `用途：${f['用途'] || ''} ｜ 收货信息：${f['收货信息'] || ''} ｜ 申请时间：${f['申请时间'] || ''}`
    + (f['状态'] === '已完成' ? ` ｜ 处理人：${f['处理人'] || ''} ｜ 处理方式：${f['处理方式'] || ''} ｜ 承运：${f['承运公司'] || ''} ｜ 发出地点：${f['发出地点'] || ''} ｜ 运单号：${f['运单号'] || ''} ｜ 备注：${f['备注'] || ''} ｜ 完成时间：${f['完成时间'] || ''}` : '');
}

// ---------- 发货历史记录 ----------
async function renderShipHandle(c) {
  const reload = () => renderShipHandle(c);
  c.innerHTML = `<h2>发货历史记录</h2><p class="muted" style="margin:0 0 12px">仅保留已完成的货物发货记录，发样历史请在「样品明细」查看。物流信息有缺项时以红字标注「待完善」，点「补充填写」可随时补全。</p>
    <div class="card"><div id="handle-list" class="muted">加载中…</div></div>
    <div id="orders-embed"></div>`;
  try {
    const rows = await api('/api/shipping');
    const done = rows.filter((r) => r.fields['申请类型'] !== '发样' && r.fields['状态'] === '已完成');
    await loadShipPlaces(done, []);
    renderShipList(document.getElementById('handle-list'), done, reload);
  } catch (e) { document.getElementById('handle-list').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  // 已发货订单统计并入本页
  await renderOrders(document.getElementById('orders-embed'), true);
}

// ---------- 通知中心 ----------
async function renderNotify(c) {
  c.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px"><h2>通知</h2><button type="button" class="btn btn-ghost" id="clear-notify">清空通知</button></div>
    <p class="muted" style="margin:0 0 12px">发货申请与发样申请的提醒已移到对应栏目：侧边栏「待处理发货需求」「发样申请」上会显示待处理数字，进入栏目即清掉提醒。本页只保留其他系统通知。</p>
    <div id="notify-body" class="muted">加载中…</div>`;
  const reload = () => renderNotify(c);
  // 只清空「其他通知」，不会误删发货 / 发样申请提醒
  bindClearButton('clear-notify', 'other', reload);
  try {
    const rows = await api('/api/notifications');
    const own = rows.filter((r) => !['sample', 'shipping'].includes(notificationCategory(r)));
    renderNotificationCards(document.getElementById('notify-body'), own, reload, '暂无通知');
  } catch (e) { document.getElementById('notify-body').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  loadUnread();
}

// ---------- 汇总统计 ----------
function curMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
function curYearKey() { return String(new Date().getFullYear()); }
// 上一个自然月（YYYY-MM → YYYY-MM）
function prevMonthKey(m) {
  const [y, mm] = String(m || '').split('-').map(Number);
  if (!y || !mm) return '';
  const d = new Date(y, mm - 1, 1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}
// 净增长与环比：净增长 = 本期 − 上期；环比 = 净增长 ÷ 上期 × 100%（上期为 0 时不可计算）
function momCalc(cur, prev) {
  const c = Number(cur) || 0;
  const pv = Number(prev) || 0;
  const net = Math.round((c - pv) * 100) / 100;
  return { cur: c, prev: pv, net, pct: pv > 0 ? Math.round((net / pv) * 1000) / 10 : null };
}
// 销售金额合计：销售汇总按客户返回「金额」，这里直接求和用于环比
function salesAmountOf(s) {
  if (!s || !s.客户) return 0;
  return Math.round(s.客户.reduce((n, cu) => n + (Number(cu.金额) || 0), 0) * 100) / 100;
}
// 环比结论：统一成结构化对象，页面与导出长图共用同一口径
// applicable=false 时 text 说明原因（范围不适用 / 上月无数据 / 取数失败）
function momInfoOf(cur, prev, unit, prevLabel, metricLabel) {
  const base = { applicable: false, kind: 'flat', unit, prevLabel, metricLabel, cur: Number(cur) || 0, prev: Number(prev) || 0, net: 0, pct: null };
  if (!prevLabel) return { ...base, text: `${metricLabel}的净增长与环比按「按月」统计，切换统计范围后可查看。` };
  if (prev == null) return { ...base, text: `上月（${prevLabel}）数据获取失败，暂无法计算${metricLabel}环比。` };
  const m = momCalc(cur, prev);
  if (m.pct === null) return { ...base, text: `上月（${prevLabel}）无数据，${metricLabel}环比不适用。` };
  return {
    ...base,
    applicable: true,
    kind: m.net > 0 ? 'up' : m.net < 0 ? 'down' : 'flat',
    cur: m.cur,
    prev: m.prev,
    net: m.net,
    pct: m.pct,
  };
}
// 产品维度增长：按「产品名称 + 供应商」合并本月/上月的销量(kg)、收入(元)与单数
function productGrowthOf(cur, prev) {
  const map = new Map();
  const keyOf = (p) => `${String(p.产品名称 || '').trim()}||${String(p.供应商 || '').trim()}`;
  const add = (list, isPrev) => (list || []).forEach((p) => {
    const k = keyOf(p);
    if (!map.has(k)) map.set(k, { name: p.产品名称, sup: p.供应商, curKg: 0, prevKg: 0, curAmt: 0, prevAmt: 0, curOrders: 0, prevOrders: 0, curFreight: 0, prevFreight: 0 });
    const it = map.get(k);
    const kg = Number(p.kg) || 0;
    const amt = Number(p.金额) || 0;
    const cnt = Number(p.单数) || 0;
    const fr = Number(p.运费) || 0;
    if (isPrev) { it.prevKg += kg; it.prevAmt += amt; it.prevOrders += cnt; it.prevFreight += fr; } else { it.curKg += kg; it.curAmt += amt; it.curOrders += cnt; it.curFreight += fr; }
  });
  add(cur && cur.产品占比, false);
  add(prev && prev.产品占比, true);
  return Array.from(map.values()).map((it) => {
    const netKg = Math.round((it.curKg - it.prevKg) * 1000) / 1000;
    const netAmt = Math.round((it.curAmt - it.prevAmt) * 100) / 100;
    // 每个产品自己的均价：不同产品售价差异大（浆 vs 冻干粉），只能各算各的，不能混合平均
    const curPrice = it.curKg > 0 ? Math.round((it.curAmt / it.curKg) * 100) / 100 : 0;
    const prevPrice = it.prevKg > 0 ? Math.round((it.prevAmt / it.prevKg) * 100) / 100 : 0;
    return {
      name: it.name,
      sup: it.sup,
      curKg: Math.round(it.curKg * 1000) / 1000,
      prevKg: Math.round(it.prevKg * 1000) / 1000,
      curAmt: Math.round(it.curAmt * 100) / 100,
      prevAmt: Math.round(it.prevAmt * 100) / 100,
      netKg,
      netAmt,
      pct: it.prevKg > 0 ? Math.round((netKg / it.prevKg) * 1000) / 10 : null,
      amtPct: it.prevAmt > 0 ? Math.round((netAmt / it.prevAmt) * 1000) / 10 : null,
      curPrice,
      prevPrice,
      pricePct: prevPrice > 0 ? Math.round(((curPrice - prevPrice) / prevPrice) * 1000) / 10 : null,
      newProduct: it.prevKg === 0 && it.curKg > 0,
      curOrders: it.curOrders,
      curFreight: Math.round(it.curFreight * 100) / 100,
      prevFreight: Math.round(it.prevFreight * 100) / 100,
    };
  // 排序按本月收入：金额才是可以跨产品相加的口径，kg 只在同一产品内可比
  }).sort((a, b) => b.curAmt - a.curAmt || b.curKg - a.curKg);
}
function growthCls(v) { return v > 0 ? 'grow-up' : v < 0 ? 'grow-down' : 'muted'; }
function growthText(v, unit) {
  if (v == null) return '<span class="muted">—</span>';
  return `<span class="${growthCls(v)}">${v > 0 ? '+' : ''}${fmtNum(v)}${unit || ''}</span>`;
}
function growthPctText(v) {
  if (v == null) return '<span class="muted">—</span>';
  return `<span class="${growthCls(v)}">${v > 0 ? '+' : ''}${fmtNum(v)}%</span>`;
}
// 经营提示：把量价关系、产品结构、集中度翻译成可执行的销售动作
function bizInsights(sales, prev, rows) {
  const out = [];
  const push = (type, text) => out.push({ type, text });
  const curAmt = salesAmountOf(sales);
  const curOrders = Number(sales && (sales.订单数 != null ? sales.订单数 : sales.总单数)) || 0;
  if (!prev) {
    push('提示', '当前不是「按月」范围：把统计范围切到「按月」，才能看到收入、订单与各产品的环比变化。');
  } else {
    const prevAmt = salesAmountOf(prev);
    const prevOrders = Number(prev.订单数 != null ? prev.订单数 : prev.总单数) || 0;
    const amtPct = prevAmt > 0 ? Math.round(((curAmt - prevAmt) / prevAmt) * 1000) / 10 : null;
    const orderPct = prevOrders > 0 ? Math.round(((curOrders - prevOrders) / prevOrders) * 1000) / 10 : null;
    const curAvg = curOrders > 0 ? curAmt / curOrders : 0;
    const prevAvg = prevOrders > 0 ? prevAmt / prevOrders : 0;
    const avgPct = prevAvg > 0 ? Math.round(((curAvg - prevAvg) / prevAvg) * 1000) / 10 : null;
    // 量价关系用「收入 vs 订单数」判断：不同产品单价差异大，重量汇总不可比
    if (orderPct != null && amtPct != null) {
      const gap = Math.round((amtPct - orderPct) * 10) / 10;
      if (gap >= 5) push('机会', `收入增速（${amtPct > 0 ? '+' : ''}${fmtNum(amtPct)}%）明显快于订单数增速（${orderPct > 0 ? '+' : ''}${fmtNum(orderPct)}%），单均销售额${avgPct != null ? `${avgPct > 0 ? '上涨' : '下降'} ${fmtNum(Math.abs(avgPct))}%` : '在变化'}：说明订单在变大或产品结构在升级，可优先把大单客户复制到同类客户。`);
      else if (gap <= -5) push('风险', `订单数增速（${orderPct > 0 ? '+' : ''}${fmtNum(orderPct)}%）快于收入增速（${amtPct > 0 ? '+' : ''}${fmtNum(amtPct)}%），单均销售额${avgPct != null ? `下降 ${fmtNum(Math.abs(avgPct))}%` : '在走低'}：订单变多但单笔变小，先核查是否在用低价小单冲量。`);
      else push('提示', '收入与订单数增速基本同步，单笔规模稳定：重点放在增加客户数与订单数，而不是继续让价。');
    }
    if (amtPct != null && amtPct <= -10) push('风险', `本月收入环比下降 ${fmtNum(Math.abs(amtPct))}%，建议先复盘前十客户的订单减少原因（库存、交期、竞品替换），再决定促销动作。`);
  }
  // 结构：集中度按收入占比（跨产品可比）
  const totalCurAmt = rows.reduce((n, g) => n + g.curAmt, 0);
  const top = rows[0];
  if (top && totalCurAmt > 0) {
    const share = Math.round((top.curAmt / totalCurAmt) * 1000) / 10;
    if (share >= 50) push('风险', `「${top.name}」占本月收入的 ${fmtNum(share)}%，单一产品依赖偏高：一旦该产品断货或客户流失，整体业绩波动会很大，建议培育第二增长产品。`);
    else push('提示', `头部产品「${top.name}」占本月收入 ${fmtNum(share)}%，结构相对分散，可同时推进头部产品的稳定供应与腰部产品的放量。`);
  }
  // 结构性增长与下滑：按收入环比（金额可比），不用重量
  const withAmtPct = rows.filter((g) => g.amtPct != null);
  const up = withAmtPct.filter((g) => g.amtPct >= 15).sort((a, b) => b.amtPct - a.amtPct).slice(0, 3);
  const down = withAmtPct.filter((g) => g.amtPct <= -15).sort((a, b) => a.amtPct - b.amtPct).slice(0, 3);
  if (up.length) push('机会', `收入增长最快：${up.map((g) => `${g.name}（+${fmtNum(g.amtPct)}%）`).join('、')}。建议优先保证备货与交期，并把成功客户画像复制到同类客户。`);
  if (down.length) push('风险', `收入下滑最多：${down.map((g) => `${g.name}（${fmtNum(g.amtPct)}%）`).join('、')}。逐条查明是降价、断货，还是客户需求下降。`);
  // 价格异动：单个产品均价变化（不同产品各算各的，不能混合）
  const priceMoves = rows.filter((g) => g.pricePct != null && Math.abs(g.pricePct) >= 8).sort((a, b) => Math.abs(b.pricePct) - Math.abs(a.pricePct)).slice(0, 3);
  if (priceMoves.length) push('提示', `均价异动：${priceMoves.map((g) => `${g.name} ${g.pricePct > 0 ? '+' : ''}${fmtNum(g.pricePct)}%（${fmtNum(g.prevPrice)}→${fmtNum(g.curPrice)} 元/kg）`).join('；')}。这是各产品自己的价格，不是混合均价。`);
  const fresh = rows.filter((g) => g.newProduct);
  if (fresh.length) push('机会', `本月新增 ${fresh.length} 个有销量的产品（如 ${fresh.slice(0, 3).map((g) => g.name).join('、')}），可观察 2-3 个月判断是否值得纳入主推。`);
  if (!out.length) push('提示', '本月数据较平稳，暂无需要特别调整的点，可按既定节奏推进。');
  push('提示', '不同产品单价差异很大（浆类 vs 冻干粉），因此本页所有总量只按「金额」汇总；重量与均价只在单个产品内比较。补齐客户复购与成本毛利率后，提示可进一步升级为动作建议。');
  return out;
}
// 客户月度增减：新增 / 流失 / 增量 / 缩单（按收入金额口径，客户名称取自销售订单）
function custMomHtml(sales, prev) {
  if (!sales) return '<div class="empty">销量数据加载失败</div>';
  if (!prev) return '<div class="empty">客户增减需要「按月」对比，请把统计范围切到「按月」</div>';
  const keyOf = (c) => String(c.客户名称 || '').trim();
  const cur = new Map((sales.客户 || []).map((c) => [keyOf(c), c]));
  const pre = new Map((prev.客户 || []).map((c) => [keyOf(c), c]));
  const added = [];
  const lost = [];
  const grew = [];
  const shrank = [];
  cur.forEach((c, k) => {
    const amt = Number(c.金额) || 0;
    const p = pre.get(k);
    if (!p) { added.push({ name: k, amt }); return; }
    const diff = Math.round((amt - (Number(p.金额) || 0)) * 100) / 100;
    if (diff > 0) grew.push({ name: k, amt, diff });
    else if (diff < 0) shrank.push({ name: k, amt, diff });
  });
  pre.forEach((c, k) => { if (!cur.has(k)) lost.push({ name: k, amt: Number(c.金额) || 0 }); });
  grew.sort((a, b) => b.diff - a.diff);
  shrank.sort((a, b) => a.diff - b.diff);
  lost.sort((a, b) => b.amt - a.amt);
  added.sort((a, b) => b.amt - a.amt);
  const sumBy = (arr, f) => arr.reduce((n, x) => n + (Number(f(x)) || 0), 0);
  const card = (label, n, desc, tone) => `<div class="biz-kpi-card ${tone}">
      <div class="biz-kpi-label">${esc(label)}</div>
      <div class="biz-kpi-cur">${n}<span>个客户</span></div>
      <div class="biz-kpi-meta">${desc}</div>
    </div>`;
  const list = (title, arr, fmt) => `<div class="cust-mom-list"><b>${esc(title)}</b>${arr.length
    ? `<ol>${arr.slice(0, 5).map((x) => `<li>${esc(x.name)}<span>${fmt(x)}</span></li>`).join('')}</ol>`
    : '<div class="muted">无</div>'}</div>`;
  return `<div class="biz-kpi">
      ${card('新增客户', added.length, added.length ? `本月收入 ${fmtNum(sumBy(added, (x) => x.amt))} 元` : '本月无新客户', 'chance')}
      ${card('流失客户', lost.length, lost.length ? `上月曾贡献 ${fmtNum(sumBy(lost, (x) => x.amt))} 元` : '无客户流失', lost.length ? 'risk' : '')}
      ${card('增量客户', grew.length, grew.length ? `合计增加 ${fmtNum(sumBy(grew, (x) => x.diff))} 元` : '无增量', 'chance')}
      ${card('缩单客户', shrank.length, shrank.length ? `合计减少 ${fmtNum(Math.abs(sumBy(shrank, (x) => x.diff)))} 元` : '无缩单', shrank.length ? 'risk' : '')}
    </div>
    <div class="cust-mom-lists">
      ${list('增量最多（本月 vs 上月）', grew, (x) => `+${fmtNum(x.diff)} 元`)}
      ${list('缩单最多', shrank, (x) => `${fmtNum(x.diff)} 元`)}
      ${list('本月新增', added, (x) => `${fmtNum(x.amt)} 元`)}
      ${list('本月流失（上月有、本月无）', lost, (x) => `上月 ${fmtNum(x.amt)} 元`)}
    </div>
    <p class="muted" style="margin:8px 0 0">口径：按销售订单的合同金额对比上月；缩单客户优先回访，流失客户优先确认是否被竞品替换。</p>`;
}
function bizDashHtml(sales, prev, prevLabel) {
  if (!sales) return '<div class="empty">销量数据加载失败</div>';
  const rows = productGrowthOf(sales, prev);
  const curKg = Math.round((Number(sales.总kg) || 0) * 1000) / 1000;
  const curAmt = salesAmountOf(sales);
  const curOrders = Number(sales.订单数 != null ? sales.订单数 : sales.总单数) || 0;
  const prevAmt = prev ? salesAmountOf(prev) : null;
  const prevOrders = prev ? (Number(prev.订单数 != null ? prev.订单数 : prev.总单数) || 0) : null;
  // 单均销售额 = 收入 ÷ 订单数（订单数按「客户 + 出库日期」去重，同一次发货的多产品行算一单）
  // 它衡量的是「每单做多大」，不是产品价格；不同产品价格只看产品表的单品均价
  const curAvg = curOrders > 0 ? Math.round((curAmt / curOrders) * 100) / 100 : 0;
  const prevAvg = prevOrders > 0 ? Math.round((prevAmt / prevOrders) * 100) / 100 : null;
  const kpi = (label, cur, prevV, unit, fmt, tip) => {
    const net = prevV == null ? null : Math.round((cur - prevV) * 1000) / 1000;
    const pct = prevV != null && prevV > 0 ? Math.round((net / prevV) * 1000) / 10 : null;
    return `<div class="biz-kpi-card" title="${esc(tip)}">
      <div class="biz-kpi-label">${esc(label)}</div>
      <div class="biz-kpi-cur">${fmt(cur)}<span>${esc(unit)}</span></div>
      <div class="biz-kpi-meta">${prevV == null ? '上月无对比' : `上月 ${fmt(prevV)}${esc(unit)}`}</div>
      <div class="biz-kpi-chg">${prevV == null ? '<span class="muted">需按月统计</span>' : `净增长 ${growthText(net, unit)}　环比 ${growthPctText(pct)}`}</div>
    </div>`;
  };
  const insights = bizInsights(sales, prev, rows);
  // 方法论提示：不写进结论，放在可展开的「怎么看」里，避免每次刷新都刷屏
  const guide = `<details class="stats-details biz-guide">
    <summary>怎么看这组数据（4 个判断 + 每月 10 分钟动作）</summary>
    <ol class="biz-guide-list">
      <li><b>金额可加总，重量不可加总</b>：不同产品售价差异大（浆类几十元/kg、冻干粉数百元/kg），把 kg 相加没有业务意义。所有总量只看<b>收入金额</b>，销量与价格只在单个产品内部比较。</li>
      <li><b>收入与订单数的关系决定要不要打折</b>：两者增速接近 → 单笔规模稳定，靠拓客；收入涨得比订单快 → 订单在变大或结构升级，别降价；订单涨得比收入快 → 在用低价小单冲量，先查折扣。</li>
      <li><b>均价要看单品，不看混合均价</b>：混合均价会随着产品结构变化（冻干粉占比上升就抬高均价），没有指导意义；请逐产品看「本月均价 / 均价环比」。</li>
      <li><b>集中度决定风险</b>：单品占收入一半以上、或前 3 客户占收入一半以上，等于一个产品或客户出问题整月业绩就塌。</li>
    </ol>
    <div class="biz-guide-step"><b>每月 10 分钟</b>：① 先看收入环比与单均销售额方向，定这个月是「保价」还是「抢量」；② 再看产品表（按收入排序），增长前 3 确认库存与交期、下滑前 3 逐条问清原因，并核对单品均价有没有异常下降；③ 最后看「客户月度增减」里的缩单与流失，以及前十客户的集中度。</div>
  </details>`;
  return `<div class="biz-kpi">${kpi('销售收入', curAmt, prevAmt, '元', (v) => fmtNum(v), '本月订单合同金额合计。不同产品售价差异大（如浆类与冻干粉），金额是唯一可以跨产品相加的口径，增减以金额为准。')}${kpi('订单数', curOrders, prevOrders, '单', (v) => fmtNum(v), '按「客户 + 出库日期」去重后的成交单数：同一次发货里买了多个产品，算一单，不按产品行拆分。')}${kpi('单均销售额', curAvg, prevAvg, '元/单', (v) => fmtNum(v), '收入 ÷ 订单数。这是「每单做多大」的金额指标，可以跨产品比较；它不是产品价格，产品价格请看下表每个产品自己的均价。')}</div>
    <p class="muted" style="margin:8px 0 2px">本月合计发货 ${fmtNum(curKg)}kg —— 这是混合不同产品的物流重量，<b>不代表销售规模</b>（浆类几十元/kg、冻干粉数百元/kg 不可比），仅作发运参考；销量与价格请看下表按产品分别计算。</p>
    ${prev ? `<p class="muted" style="margin:0 0 10px">对比基准：上月 ${esc(prevLabel)}</p>` : ''}
    <div class="biz-insight-title">经营提示（按本月数据自动生成）</div>
    <div class="biz-insight-list">${insights.map((i) => `<div class="biz-insight ${i.type === '风险' ? 'risk' : i.type === '机会' ? 'chance' : 'note'}"><span class="biz-tag">${esc(i.type)}</span><span>${esc(i.text)}</span></div>`).join('')}</div>
    ${guide}`;
}
// 页面上的环比结论卡：大号百分比 + 右侧上月/本月对比小柱（紧凑，不拉满整行）
function momCardHtml(info) {
  if (!info.applicable) return `<div class="mom-empty">${esc(info.text)}</div>`;
  const arrow = info.kind === 'up' ? '▲' : info.kind === 'down' ? '▼' : '＝';
  const sign = info.net > 0 ? '+' : '';
  const psign = info.pct > 0 ? '+' : '';
  const num = (v) => (Math.round(v * 100) / 100).toLocaleString('zh-CN');
  const maxV = Math.max(info.cur, info.prev, 1);
  const barPx = (v) => `${Math.max(6, Math.round((v / maxV) * 38))}px`;
  return `<div class="mom-card ${info.kind}">
      <div class="mom-main">
        <div class="mom-kicker">环比（较 ${esc(info.prevLabel)}）</div>
        <div class="mom-big">
          <span class="mom-arrow">${arrow}</span>
          <span class="mom-pct">${psign}${info.pct.toFixed(1)}%</span>
        </div>
        <div class="mom-sub">${esc(info.metricLabel)}净增长 <b>${sign}${num(info.net)} ${esc(info.unit)}</b></div>
      </div>
      <div class="mom-chart">
        <div class="mom-col">
          <span class="mom-col-val">${num(info.prev)}</span>
          <i class="mom-col-bar prev" style="height:${barPx(info.prev)}"></i>
          <span class="mom-col-label">上月</span>
        </div>
        <div class="mom-col">
          <span class="mom-col-val">${num(info.cur)}</span>
          <i class="mom-col-bar cur" style="height:${barPx(info.cur)}"></i>
          <span class="mom-col-label">本月</span>
        </div>
      </div>
    </div>`;
}
// 纵轴刻度：金额较大时以「万」为单位
function chartAxisText(v) {
  if (v >= 10000) return `${(v / 10000).toFixed(v >= 100000 ? 0 : 1)}万`;
  return String(Math.round(v));
}
// 1-12 月销售金额柱状图（横轴月份、纵轴金额）；highlight 为高亮的月份（1-12，0 表示不高亮）
function monthSalesChartSvg(amounts, highlight) {
  const w = 420; const h = 220; const pl = 56; const pr = 12; const pt = 14; const pb = 26;
  const iw = w - pl - pr; const ih = h - pt - pb;
  const max = Math.max(1, ...amounts);
  const step = iw / 12;
  const barW = Math.max(6, step - 8);
  const fy = (v) => pt + ih - (v / max) * ih;
  let g = '';
  for (let i = 0; i <= 2; i++) {
    const v = (max * i) / 2;
    const y = fy(v);
    g += `<line x1="${pl}" y1="${y}" x2="${w - pr}" y2="${y}" stroke="#e6e8eb" stroke-width="1" />`;
    g += `<text x="${pl - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#6b7280">${chartAxisText(v)}</text>`;
  }
  g += `<line x1="${pl}" y1="${pt + ih}" x2="${w - pr}" y2="${pt + ih}" stroke="#c9ced6" stroke-width="1" />`;
  amounts.forEach((v, i) => {
    const x = pl + i * step + (step - barW) / 2;
    const y = fy(v);
    const active = highlight === i + 1;
    if (v > 0) {
      g += `<rect class="chart-bar${active ? ' is-active' : ''}" data-chart-month="${i + 1}" x="${x}" y="${y}" width="${barW}" height="${Math.max(1, pt + ih - y)}" rx="2" fill="${active ? '#f59e0b' : '#0f766e'}"><title>${i + 1} 月：${fmtNum(v)} 元（点击查看该月销量统计）</title></rect>`;
    } else {
      g += `<rect class="chart-bar-empty" data-chart-month="${i + 1}" x="${x}" y="${pt + ih - 2}" width="${barW}" height="2" rx="1" fill="#e5e7eb"><title>${i + 1} 月：0 元</title></rect>`;
    }
    g += `<text x="${x + barW / 2}" y="${h - 8}" text-anchor="middle" font-size="10" fill="${active ? '#b45309' : '#6b7280'}">${i + 1}</text>`;
  });
  return `<svg viewBox="0 0 ${w} ${h}" class="month-chart" role="img" aria-label="各月销售金额">${g}</svg>`;
}
// 分类色：相邻颜色色相拉开，避免同色系相邻导致小扇区分不清（原先前三色都是青绿）
const PIE_COLORS = ['#0f766e', '#f59e0b', '#3b82f6', '#ef4444', '#8b5cf6', '#84cc16', '#ec4899', '#14b8a6', '#f97316', '#64748b', '#0ea5e9', '#a16207'];

function pieSvg(items) {
  // 按金额从大到小画：最大的扇区用最容易辨认的颜色，图例顺序与扇区一致
  const list = items.slice().sort((a, b) => (Number(b.数量) || 0) - (Number(a.数量) || 0));
  const total = list.reduce((s, i) => s + (Number(i.数量) || 0), 0);
  const cx = 90, cy = 90, r = 78;
  let angle = -Math.PI / 2;
  let paths = '';
  list.forEach((it, i) => {
    const frac = total > 0 ? (Number(it.数量) || 0) / total : 0;
    if (frac <= 0) return;
    const color = PIE_COLORS[i % PIE_COLORS.length];
    // 白色细描边：相邻扇区有分隔线，小扇区也能看出边界
    const stroke = 'stroke="#fff" stroke-width="1.5"';
    if (frac >= 0.9999) {
      paths += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/>`;
      return;
    }
    const a2 = angle + frac * Math.PI * 2;
    const x1 = cx + r * Math.cos(angle), y1 = cy + r * Math.sin(angle);
    const x2 = cx + r * Math.cos(a2), y2 = cy + r * Math.sin(a2);
    const large = (a2 - angle) > Math.PI ? 1 : 0;
    paths += `<path d="M${cx},${cy} L${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 ${large} 1 ${x2.toFixed(2)},${y2.toFixed(2)} Z" fill="${color}" ${stroke}/>`;
    angle = a2;
  });
  // 图例百分比必须按扇区实际使用的数值重算：扇区画的是收入金额，而接口里的「占比」是按 kg 算的
  // 两者口径不同（浆类 kg 多但单价低），直接显示会与图形对不上
  const legend = list.map((it, i) => {
    const pct = total > 0 ? ((Number(it.数量) || 0) / total) * 100 : 0;
    return `<div class="legend-item"><span class="legend-dot" style="background:${PIE_COLORS[i % PIE_COLORS.length]}"></span><span class="legend-name">${esc(it.产品名称)}${it.规格 ? ` ${esc(it.规格)}` : ''}${it.供应商 ? `<span class="muted">（${esc(it.供应商)}）</span>` : ''}</span><strong>${pct.toFixed(1)}%</strong></div>`;
  }).join('');
  return `<div class="pie-wrap"><svg viewBox="0 0 180 180" width="190" height="190">${paths || `<circle cx="90" cy="90" r="78" fill="#e5e7eb"/>`}</svg><div class="legend">${legend}</div></div>`;
}

// ---------- 流转核查（设置 → 流转核查） ----------
function renderFlowCheck(c) {
  c.innerHTML = `<h2>流转核查</h2>
    <p class="muted" style="margin:0 0 12px">检查各入库/出库表中「产品+货柜号+批次号+规格+数量+日期」完全相同的记录，避免上游出库与下游入库重复登记。</p>
    <div class="card">
      <div class="form-actions" style="margin:0 0 12px"><button type="button" class="btn" id="flow-check-btn">核查重复流水</button></div>
      <div id="flow-check-body" class="muted">点击上方按钮开始核查</div>
    </div>`;
  const btn = document.getElementById('flow-check-btn');
  const body = document.getElementById('flow-check-body');
  btn.onclick = async () => {
    btn.disabled = true;
    btn.textContent = '核查中…';
    try {
      const list = await api('/api/flow-check');
      if (!list.length) body.innerHTML = '<div class="empty">未发现重复流水</div>';
      else {
        let html = '<div class="table-scroll"><table><thead><tr><th>表</th><th>重复次数</th><th>仓库</th><th>产品名称</th><th>货柜号</th><th>批次号</th><th>数量</th><th>日期</th><th>备注</th></tr></thead><tbody>';
        for (const r of list) html += `<tr><td>${esc(r['表'])}</td><td>${r['重复次数']}</td><td>${esc(r['仓库'])}</td><td>${esc(r['产品名称'])}</td><td>${esc(r['货柜号'])}</td><td>${esc(r['批次号'])}</td><td>${fmtNum(r['数量'])}</td><td>${esc(r['日期'])}</td><td>${esc(r['备注'])}</td></tr>`;
        html += '</tbody></table></div>';
        body.innerHTML = html;
      }
    } catch (err) { body.innerHTML = `<span class="err">${esc(err.message)}</span>`; }
    btn.disabled = false;
    btn.textContent = '核查重复流水';
  };
}

// ---------- 生产使用明细 ----------
// 缺项按字段实时计算（与待处理发货需求的「需继续完成填写」同思路）
function productionMissing(f) {
  const miss = [];
  if (!String(f['代工厂名称'] || '').trim()) miss.push('代工厂名称');
  if (!String(f['加工工艺'] || '').trim()) miss.push('加工工艺');
  if (!(Number(f['投料数量']) > 0)) miss.push('投料数量');
  if (!String(f['投料单位'] || '').trim()) miss.push('投料单位');
  if (!String(f['生产产品'] || '').trim()) miss.push('生产产品');
  if (!String(f['包装规格'] || '').trim()) miss.push('包装规格');
  if (!(Number(f['产出数量']) > 0)) miss.push('产出数量');
  if (!String(f['产出单位'] || '').trim()) miss.push('产出单位');
  return miss;
}
function productionPanelHtml(r) {
  const f = r.fields || {};
  const house = String(f['仓库'] || f['来源仓库'] || '');
  const isOrder = !!String(f['生产单号'] || '');
  let detail = [];
  try { detail = JSON.parse(String(f['投料明细'] || '[]')); } catch (_) { detail = []; }
  if (!Array.isArray(detail)) detail = [];
  const detailHtml = detail.length > 1
    ? `<div class="muted" style="margin:8px 0 0">投料明细（${detail.length} 个批次）：${detail.map((d) => `${esc(d['产品'] || '')} 批次 ${esc(d['批次号'] || '—')} ${esc(d['规格'] || '')} ${d['数量']}${esc(d['单位'] || '')} = ${d['kg']}kg`).join('；')}</div>`
    : '';
  return `<div class="process-panel" data-prod-panel="${esc(r.record_id)}">
    <div class="form-grid">
      <label>代工厂名称<input name="代工厂名称" value="${esc(f['代工厂名称'] || '')}" placeholder="手动填写，如：戎丰工厂" /></label>
      <label>加工工艺<input name="加工工艺" value="${esc(f['加工工艺'] || '')}" placeholder="手动填写，如：巴氏杀菌 + 灌装" /></label>
      <label>投料数量<input name="投料数量" type="number" step="0.001" value="${esc(f['投料数量'] || '')}" ${isOrder ? 'readonly' : ''} /></label>
      <label>单位<input name="投料单位" value="${esc(f['投料单位'] || '')}" ${isOrder ? 'readonly' : ''} /></label>
      <label>生产产品<input name="生产产品" list="dl-products" value="${esc(f['生产产品'] || '')}" placeholder="手动填写产出产品名称" /></label>
      <label>包装规格<input name="包装规格" value="${esc(f['包装规格'] || '')}" placeholder="如 1.02kg/包" /></label>
      <label>产出数量<input name="产出数量" type="number" step="0.001" value="${esc(f['产出数量'] || '')}" /></label>
      <label>单位<input name="产出单位" value="${esc(f['产出单位'] || '')}" placeholder="如 包" /></label>
    </div>
    ${detailHtml}
    <p class="muted" style="margin:8px 0 0">投料数量默认取来源出库数量；完成生产后，产出物先从代工厂出库（出库数据及记录），再自动入库到「${esc(house)}」（补充仓储 · 入库申请及记录）。</p>
    <div style="display:flex; gap:8px; margin-top:10px">
      <button type="button" class="btn" data-prod-complete="${esc(r.record_id)}">完成生产</button>
      <button type="button" class="btn btn-ghost" data-prod-save="${esc(r.record_id)}">暂时保存</button>
      <button type="button" class="btn btn-ghost" data-prod-cancel="${esc(r.record_id)}">取消</button>
      ${isOrder ? `<button type="button" class="btn btn-ghost" data-prod-split="${esc(r.record_id)}">拆回批次</button>` : ''}
    </div>
    <div class="muted" data-prod-error style="color:#b91c1c; margin-top:6px"></div>
  </div>`;
}
function bindProductionPanels(box, reload) {
  const rowOf = (id) => box.querySelector(`tr[data-prod-row="${id}"]`);
  box.querySelectorAll('[data-prod-open]').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.prodOpen;
      const row = rowOf(id);
      if (!row) return;
      const willShow = row.classList.contains('hidden');
      box.querySelectorAll('tr[data-prod-row]').forEach((r) => r.classList.add('hidden'));
      if (willShow) row.classList.remove('hidden');
    };
  });
  const collect = (panel) => {
    const body = {};
    panel.querySelectorAll('input[name]').forEach((i) => { body[i.name] = i.value; });
    body['投料数量'] = Number(body['投料数量']) || 0;
    body['产出数量'] = Number(body['产出数量']) || 0;
    return body;
  };
  const setErr = (panel, msg) => { const e = panel.querySelector('[data-prod-error]'); if (e) e.textContent = msg || ''; };
  const panelOf = (btn) => btn.closest('[data-prod-panel]');
  box.querySelectorAll('[data-prod-cancel]').forEach((b) => {
    b.onclick = () => {
      const row = rowOf(b.dataset.prodCancel);
      if (row) row.classList.add('hidden');
    };
  });
  box.querySelectorAll('[data-prod-save]').forEach((b) => {
    b.onclick = async () => {
      const p = panelOf(b); if (!p) return;
      const id = p.dataset.prodPanel;
      b.disabled = true; setErr(p, '');
      try {
        await api(`/api/production/${encodeURIComponent(id)}`, { method: 'PUT', body: collect(p) });
        toast('已暂时保存');
        reload();
      } catch (e) { setErr(p, e.message); b.disabled = false; }
    };
  });
  box.querySelectorAll('[data-prod-complete]').forEach((b) => {
    b.onclick = async () => {
      const p = panelOf(b); if (!p) return;
      const id = p.dataset.prodPanel;
      b.disabled = true; setErr(p, '');
      try {
        await api(`/api/production/${encodeURIComponent(id)}`, { method: 'PUT', body: collect(p) });
        const res = await api(`/api/production/${encodeURIComponent(id)}/complete`, { method: 'POST' });
        toast(`已完成生产：${res.factory || '代工厂'} 出库 → ${res.warehouse || ''} 入库`);
        reload();
      } catch (e) { setErr(p, e.message); b.disabled = false; }
    };
  });
  // 拆回：把合并进生产单的批次恢复为待处理
  box.querySelectorAll('[data-prod-split]').forEach((b) => {
    b.onclick = async () => {
      const p = panelOf(b); if (!p) return;
      const id = p.dataset.prodPanel;
      if (!confirm('确定拆回该生产单？合并进来的批次会恢复为单独待处理事项。')) return;
      b.disabled = true; setErr(p, '');
      try {
        const res = await api(`/api/production/${encodeURIComponent(id)}/split`, { method: 'POST' });
        toast(`已拆回 ${res.批次数} 个批次`);
        reload();
      } catch (e) { setErr(p, e.message); b.disabled = false; }
    };
  });
}
async function renderProductionFeed(c) {
  c.innerHTML = `<h2>投料数据及记录</h2>
    <p class="muted" style="margin:0 0 12px">所有「用途 = 生产」的出库会自动在此生成投料事项。单次生产投多个批次时，勾选后可合并为一张生产单，只填一次表，投料数量按 kg 合计；信息可先留空提交，缺项红字提示。</p>
    <div class="card"><div id="prod-body" class="muted">加载中…</div></div>`;
  const box = document.getElementById('prod-body');
  let rows = [];
  try { rows = await api('/api/production'); } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const skip = ['已完成', '已归并', '已取消'];
  const todo = (rows || []).filter((r) => !skip.includes(String(r.fields['状态'] || '')));
  todo.sort((a, b) => String(b.fields['出库日期'] || '').localeCompare(String(a.fields['出库日期'] || '')));
  const orderNos = todo.map((r) => String(r.fields['生产单号'] || '')).filter(Boolean);
  const toolbar = `<div class="audit-filter">
      <button type="button" class="btn" id="prod-merge">合并为生产单</button>
      <select id="prod-target"><option value="">加入已有生产单…</option>${orderNos.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('')}</select>
      <button type="button" class="btn btn-ghost" id="prod-append">加入</button>
      <span class="muted" id="prod-hint">勾选 2 条及以上批次可合并；单批次直接点「处理生产」</span>
    </div>`;
  if (!todo.length) { box.innerHTML = '<div class="empty">暂无待处理生产事项</div>'; return; }
  let html = toolbar + '<div class="table-scroll"><table><thead><tr><th><input type="checkbox" id="prod-check-all" title="全选" /></th><th>出库日期</th><th>来源仓库</th><th>投料产品 / 批次</th><th>投料数量</th><th>生产产品</th><th>产出数量</th><th>状态</th><th>操作</th></tr></thead><tbody>';
  for (const r of todo) {
    const f = r.fields || {};
    const miss = productionMissing(f);
    const missHtml = miss.length ? `<div class="badge-err" style="margin-top:4px; display:inline-block">缺少：${esc(miss.join('、'))}</div>` : '';
    const orderNo = String(f['生产单号'] || '');
    const n = Number(f['投料明细数']) || 0;
    let detail = [];
    try { detail = JSON.parse(String(f['投料明细'] || '[]')); } catch (_) { detail = []; }
    if (!Array.isArray(detail)) detail = [];
    const prodCell = orderNo
      ? `${n > 1 ? `合并生产单（${n} 个批次）` : '生产单'}<div class="muted">批次：${esc(detail.map((d) => d['批次号'] || '—').join('、') || '—')}</div>`
      : `${esc(f['来源产品名称'] || '')}<div class="muted">批次 ${esc(f['批次号'] || '—')}</div>`;
    html += `<tr><td><input type="checkbox" class="prod-check" value="${esc(r.record_id)}" /></td>
      <td class="nowrap">${esc(f['出库日期'] || '')}</td><td>${esc(f['来源仓库'] || '')}</td>
      <td>${prodCell}</td>
      <td class="nowrap">${qtyWithUnit(f['投料数量'] || 0, f['投料单位'] || '')}</td>
      <td>${f['生产产品'] ? esc(f['生产产品']) : '<span class="muted">待填写</span>'}</td>
      <td class="nowrap">${Number(f['产出数量']) ? qtyWithUnit(f['产出数量'], f['产出单位'] || '') : '<span class="muted">待填写</span>'}</td>
      <td class="nowrap">${miss.length ? '<span class="badge-err">待完善</span>' : '<span class="badge-ok">已填写</span>'}${missHtml}</td>
      <td class="actions"><button type="button" class="btn" data-prod-open="${esc(r.record_id)}">${miss.length ? '继续填写' : '处理生产'}</button></td></tr>
      <tr class="detail-row hidden" data-prod-row="${esc(r.record_id)}"><td colspan="9">${productionPanelHtml(r)}</td></tr>`;
  }
  html += '</tbody></table></div>';
  box.innerHTML = html;
  bindProductionPanels(box, () => renderProductionFeed(c));
  // 勾选合并 / 加入已有生产单
  const checkedIds = () => Array.from(box.querySelectorAll('.prod-check:checked')).map((x) => x.value);
  const all = box.querySelector('#prod-check-all');
  if (all) all.onchange = () => { box.querySelectorAll('.prod-check').forEach((x) => { x.checked = all.checked; }); };
  const mergeBtn = box.querySelector('#prod-merge');
  if (mergeBtn) mergeBtn.onclick = async () => {
    const ids = checkedIds();
    if (ids.length < 2) { toast('请勾选 2 条及以上批次再合并', true); return; }
    mergeBtn.disabled = true;
    try {
      const res = await api('/api/production/merge', { method: 'POST', body: { ids } });
      toast(`已合并为生产单 ${res.生产单号}（${res.批次数} 个批次）`);
      renderProductionFeed(c);
    } catch (e) { toast(e.message, true); mergeBtn.disabled = false; }
  };
  const appendBtn = box.querySelector('#prod-append');
  const targetSel = box.querySelector('#prod-target');
  if (targetSel) targetSel.onchange = () => { if (appendBtn) appendBtn.disabled = !targetSel.value; };
  if (appendBtn) {
    appendBtn.disabled = true;
    appendBtn.onclick = async () => {
      const ids = checkedIds();
      const orderNo = targetSel && targetSel.value;
      if (!orderNo) { toast('请选择要加入的生产单', true); return; }
      if (!ids.length) { toast('请勾选要加入的投料事项', true); return; }
      appendBtn.disabled = true;
      try {
        const res = await api('/api/production/merge', { method: 'POST', body: { ids, orderNo } });
        toast(`已加入生产单 ${res.生产单号}，现共 ${res.批次数} 个批次`);
        renderProductionFeed(c);
      } catch (e) { toast(e.message, true); appendBtn.disabled = false; }
    };
  }
}
// 生产记录明细：已完成生产的事项（只读）
async function renderProductionRecords(c) {
  c.innerHTML = `<h2>生产记录明细</h2>
    <p class="muted" style="margin:0 0 12px">已完成生产的记录；点「展开明细」查看本次投料用到的批次号与数量，点「编辑」可修改生产数据，保存后覆盖原数据并自动同步「补充仓储 · 入库申请及记录」中的产出入库。</p>
    <div class="card"><div id="prod-rec-body" class="muted">加载中…</div></div>`;
  const box = document.getElementById('prod-rec-body');
  let rows = [];
  try { rows = await api('/api/production'); } catch (e) { box.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  const isChild = (f) => String(f['备注'] || '').includes('已归并到生产单 ');
  const done = (rows || [])
    .filter((r) => String(r.fields['状态'] || '') === '已完成')
    // 合并生产单的批次子项不再单列成行，改为在所属生产单里点开查看明细
    .filter((r) => !isChild(r.fields || {}));
  done.sort((a, b) => {
    const ka = String(a.fields['生产完成日期'] || a.fields['完成时间'] || '');
    const kb = String(b.fields['生产完成日期'] || b.fields['完成时间'] || '');
    return kb.localeCompare(ka);
  });
  if (!done.length) { box.innerHTML = '<div class="empty">暂无已完成的生产记录</div>'; return; }
  let html = '<div class="table-scroll"><table><thead><tr><th>生产完成日期</th><th>代工厂</th><th>加工工艺</th><th>投料产品</th><th>投料数量</th><th>生产产品</th><th>包装规格</th><th>产出数量</th><th>入库仓库</th><th>投料明细</th><th>操作</th></tr></thead><tbody>';
  const page = takeRows('production_records', done);
  let seq = 0;
  for (const r of page.list) {
    const f = r.fields || {};
    const t = String(f['生产完成日期'] || f['完成时间'] || '').slice(0, 10);
    let detail = [];
    try { const a = JSON.parse(String(f['投料明细'] || '[]')); if (Array.isArray(a)) detail = a; } catch (_) { detail = []; }
    // 单批次（未合并）的生产记录没有投料明细 JSON：按本行字段补出一条，保证也能展开看批次号
    if (!detail.length && String(f['来源产品名称'] || '').trim()) {
      const q = Number(f['投料数量']) || 0;
      const spec = String(f['投料规格'] || '');
      const kg = spec ? specQty(spec, q) : (String(f['投料单位'] || '').toLowerCase().includes('kg') ? q : 0);
      detail = [{ 产品: String(f['来源产品名称'] || ''), 批次号: String(f['批次号'] || ''), 规格: spec, 数量: q, 单位: String(f['投料单位'] || ''), kg }];
    }
    const products = Array.from(new Set(detail.map((d) => String(d['产品'] || '').trim()).filter(Boolean)));
    const prodText = products.length
      ? products.join('、') + (detail.length > 1 ? `（${detail.length} 个批次）` : '')
      : String(f['来源产品名称'] || '—');
    const rid = `prod-detail-${state.view}-${seq}`;
    const eid = `prod-edit-${state.view}-${seq}`;
    seq += 1;
    html += `<tr><td class="nowrap">${esc(t || '—')}</td><td>${esc(f['代工厂名称'] || '—')}</td><td>${esc(f['加工工艺'] || '—')}</td>
      <td>${esc(prodText)}</td><td class="nowrap">${qtyWithUnit(f['投料数量'] || 0, f['投料单位'] || '')}</td>
      <td>${esc(f['生产产品'] || '—')}</td><td>${esc(f['包装规格'] || '—')}</td>
      <td class="nowrap">${qtyWithUnit(f['产出数量'] || 0, f['产出单位'] || '')}</td><td>${esc(f['仓库'] || f['来源仓库'] || '—')}</td>
      <td class="nowrap">${detail.length ? `<button type="button" class="mini" data-prod-detail="${esc(rid)}">展开明细</button>` : '—'}</td>
      <td class="actions"><button type="button" class="mini" data-prod-edit-open="${esc(eid)}">编辑</button></td></tr>`;
    if (detail.length) html += productionDetailRowHtml(detail, rid);
    html += productionEditRowHtml(f, eid, r.record_id);
  }
  html += '</tbody></table></div>';
  box.innerHTML = html + page.moreHtml;
  box.querySelectorAll('[data-prod-detail]').forEach((b) => {
    b.onclick = () => {
      const row = document.getElementById(b.dataset.prodDetail);
      if (!row) return;
      const show = row.classList.contains('hidden');
      row.classList.toggle('hidden', !show);
      b.textContent = show ? '收起明细' : '展开明细';
    };
  });
  box.querySelectorAll('[data-prod-edit-open]').forEach((b) => {
    b.onclick = () => {
      const row = document.getElementById(b.dataset.prodEditOpen);
      if (!row) return;
      const show = row.classList.contains('hidden');
      row.classList.toggle('hidden', !show);
      b.textContent = show ? '收起' : '编辑';
    };
  });
  box.querySelectorAll('[data-prod-edit-cancel]').forEach((b) => {
    b.onclick = () => {
      const row = document.getElementById(b.dataset.prodEditCancel);
      if (!row) return;
      row.classList.add('hidden');
      const open = box.querySelector(`[data-prod-edit-open="${b.dataset.prodEditCancel}"]`);
      if (open) open.textContent = '编辑';
    };
  });
  box.querySelectorAll('[data-prod-edit-save]').forEach((b) => {
    b.onclick = async () => {
      const panel = b.closest('.prod-detail');
      const grid = panel ? panel.querySelector('[data-prod-edit]') : null;
      if (!grid) return;
      const recordId = grid.dataset.prodEdit;
      const body = {};
      grid.querySelectorAll('input[name]').forEach((i) => { body[i.name] = i.value; });
      body['投料数量'] = Number(body['投料数量']) || 0;
      body['产出数量'] = Number(body['产出数量']) || 0;
      const err = panel.querySelector('[data-prod-edit-error]');
      if (err) err.textContent = '';
      b.disabled = true;
      try {
        const res = await api(`/api/production/${encodeURIComponent(recordId)}/edit`, { method: 'PUT', body });
        const s = res.synced || {};
        const extra = (s.inbound || s.cleanedOut) ? `，已同步产出入库 ${s.inbound || 0} 条${s.cleanedOut ? `，清理历史产出出库 ${s.cleanedOut} 条` : ''}` : '';
        toast(`已保存${extra}`);
        renderProductionRecords(c);
      } catch (e) {
        if (err) err.textContent = e.message;
        b.disabled = false;
      }
    };
  });
  bindMoreRows(box, 'production_records', () => renderProductionRecords(c));
}
// 生产数据修改面板：保存后覆盖原数据，并同步该次生产的产出入库
function productionEditRowHtml(f, id, recordId) {
  const isOrder = !!String(f['生产单号'] || '');
  const house = String(f['仓库'] || f['来源仓库'] || '');
  return `<tr class="prod-detail-row hidden" id="${esc(id)}"><td colspan="11">
    <div class="prod-detail">
      <div class="muted" style="margin:0 0 8px">修改生产数据：保存后覆盖原数据，并自动更新该次生产在「补充仓储 · 入库申请及记录」中的产出入库（生产产出只入库，不再生成出库记录）。</div>
      <div class="form-grid" data-prod-edit="${esc(recordId)}">
        <label>生产完成日期<input name="生产完成日期" type="date" value="${esc(String(f['生产完成日期'] || '').slice(0, 10))}" /></label>
        <label>代工厂名称<input name="代工厂名称" value="${esc(f['代工厂名称'] || '')}" /></label>
        <label>加工工艺<input name="加工工艺" value="${esc(f['加工工艺'] || '')}" /></label>
        <label>投料数量<input name="投料数量" type="number" step="0.001" value="${esc(f['投料数量'] || '')}" ${isOrder ? 'readonly title="合并生产单的投料数量由各批次汇总，不能单独修改"' : ''} /></label>
        <label>单位<input name="投料单位" value="${esc(f['投料单位'] || '')}" ${isOrder ? 'readonly' : ''} /></label>
        <label>生产产品<input name="生产产品" list="dl-products" value="${esc(f['生产产品'] || '')}" /></label>
        <label>包装规格<input name="包装规格" value="${esc(f['包装规格'] || '')}" placeholder="如 1.02kg/包" /></label>
        <label>产出数量<input name="产出数量" type="number" step="0.001" value="${esc(f['产出数量'] || '')}" /></label>
        <label>单位<input name="产出单位" value="${esc(f['产出单位'] || '')}" /></label>
        <label>入库仓库<input name="仓库" value="${esc(house)}" /></label>
        ${isOrder ? '' : `<label>备注<input name="备注" value="${esc(f['备注'] || '')}" /></label>`}
      </div>
      <div style="display:flex; gap:8px; margin-top:10px; align-items:center">
        <button type="button" class="btn btn-primary" data-prod-edit-save="${esc(recordId)}">保存修改</button>
        <button type="button" class="btn btn-ghost" data-prod-edit-cancel="${esc(id)}">取消</button>
        <span class="muted" data-prod-edit-error style="color:#b91c1c"></span>
      </div>
    </div>
  </td></tr>`;
}
// 展开行：本次生产实际投料用到的批次号与数量（合并生产单时会有多条）
function productionDetailRowHtml(list, id) {
  const body = list.map((d) => `<tr>
    <td class="nowrap">${esc(d['批次号'] || '—')}</td>
    <td>${esc(d['产品'] || '—')}</td>
    <td>${esc(d['规格'] || '—')}</td>
    <td class="nowrap">${fmtNum(d['数量'])}${esc(d['单位'] || '')}</td>
    <td class="nowrap">${fmtNum(d['kg'])}</td>
  </tr>`).join('');
  return `<tr class="prod-detail-row hidden" id="${esc(id)}"><td colspan="11">
    <div class="prod-detail">
      <div class="muted" style="margin:0 0 6px">投料明细：共 ${list.length} 个批次</div>
      <table><thead><tr><th>批次号</th><th>投料产品</th><th>规格</th><th>投料数量</th><th>折合(kg)</th></tr></thead><tbody>${body}</tbody></table>
    </div>
  </td></tr>`;
}
// 出库数据及记录：所有用途=生产的出库流水（只读）
async function renderProductionOut(c) {
  c.innerHTML = `<h2>出库数据及记录</h2>
    <p class="muted" style="margin:0 0 12px">所有「用途 = 生产」的出库流水，只读展示。</p>
    <div class="card"><div id="prod-out-body" class="muted">加载中…</div></div>`;
  const box = document.getElementById('prod-out-body');
  const [a, b, d] = await Promise.allSettled([api('/api/pickup'), api('/api/shanghai-out'), api('/api/supp-out')]);
  const pick = (r, src) => (r.status === 'fulfilled' ? (r.value || []) : []).map((x) => ({ ...x, _src: src }));
  const all = [...pick(a, '保税仓'), ...pick(b, '上海仓'), ...pick(d, '')]
    .filter((x) => String((x.fields || {})['用途'] || '').trim() === '生产');
  const rowSrc = (x) => x._src || String((x.fields || {})['仓库'] || '');
  all.sort((x, y) => String(y.fields['出库日期'] || '').localeCompare(String(x.fields['出库日期'] || '')));
  if (!all.length) { box.innerHTML = '<div class="empty">暂无生产用途的出库记录</div>'; return; }
  let html = '<div class="table-scroll"><table><thead><tr><th>出库日期</th><th>来源仓库</th><th>产品名称</th><th>状态</th><th>状态备注</th><th>批次号</th><th>产品规格</th><th>数量</th><th>收货方</th><th>备注</th></tr></thead><tbody>';
  const page = takeRows('production_out', all);
  for (const x of page.list) {
    const f = x.fields || {};
    html += `<tr><td class="nowrap">${esc(f['出库日期'] || '')}</td><td>${esc(rowSrc(x))}</td><td>${esc(f['产品名称'] || '')}</td>
      <td>${esc(f['批次号'] || '—')}</td><td>${esc(f['产品规格'] || '—')}</td>
      <td class="nowrap">${qtyWithUnit(f['发货数量'] || 0, f['数量单位'] || '')}</td>
      <td>${esc(f['收货方'] || f['收货人'] || '—')}</td><td class="muted">${esc(f['备注'] || '')}</td></tr>`;
  }
  html += '</tbody></table></div>';
  box.innerHTML = html + page.moreHtml;
  bindMoreRows(box, 'production_out', () => renderProductionOut(c));
}

// ---------- 设置 → 系统：程序历史操作记录 + 数据重置 ----------
async function renderSystem(c) {
  const isSuper = !!(state.user && state.user.is_super);
  const canAudit = hasPerm('audit');
  c.innerHTML = `<h2>系统</h2>
    <p class="muted" style="margin:0 0 12px">系统级内容：程序历史操作记录与业务数据重置（数据重置仅超级管理员可用）。</p>
    <div id="system-audit"></div>
    ${isSuper ? `<div class="card danger-zone">
      <h3 style="margin-top:0">数据重置（仅超管）</h3>
      <p class="muted" style="margin:0 0 10px">将永久清空以下业务数据：保税仓储明细、上海仓入库明细、上海仓出库明细、客户订单、发货/发样记录。用户账号、权限、操作日志、通知不受影响。<strong>此操作不可恢复。</strong></p>
      <div id="clear-data-result" class="muted">${state.clearResult ? esc(state.clearResult) : ''}</div>
      <button type="button" class="btn btn-danger" id="clear-all-data">清空全部业务数据</button>
    </div>` : ''}`;
  const clearBtn = document.getElementById('clear-all-data');
  if (clearBtn) clearBtn.onclick = async () => {
    const typed = prompt('此操作将永久清空：保税仓储明细、上海仓入库明细、上海仓出库明细、客户订单、发货/发样记录。\n不可恢复！请输入「清空」确认：');
    if (typed === null) return;
    if (String(typed).trim() !== '清空') { toast('确认文字不正确，已取消', true); return; }
    clearBtn.disabled = true;
    const out = document.getElementById('clear-data-result');
    if (out) out.textContent = '正在清空…';
    try {
      const res = await api('/api/admin/clear-business-data', { method: 'POST', body: { confirm: '清空' }, timeout: 90000 });
      const names = { bonded: '保税仓', shanghai_in: '上海仓入库', shanghai_out: '上海仓出库', orders: '订单', shipping: '发货/发样' };
      const t = res.tables || {};
      const detail = Object.keys(t).map((k) => `${names[k] || k} ${t[k]} 条`).join('、');
      state.clearResult = `已清空 ${res.total} 条：${detail}`;
      toast('已清空全部业务数据');
      renderSystem(c);
    } catch (e) {
      if (out) out.textContent = '';
      toast(e.message, true);
      clearBtn.disabled = false;
    }
  };
  if (canAudit) {
    const box = document.getElementById('system-audit');
    if (box) await renderAudit(box, true);
  }
}

async function renderStats(c) {
  const month = state.statsMonth || curMonthKey();
  // 统计范围：按月（YYYY-MM）/ 年数据（YYYY）/ 所有数据（all）；图表固定展示本年度，不受此影响
  const scope = month === 'all' ? 'all' : /^\d{4}$/.test(month) ? 'year' : 'month';
  const monthVal = scope === 'month' ? month : curMonthKey();
  const yearVal = scope === 'year' ? month : curYearKey();
  const curYear = curYearKey();
  c.innerHTML = `<div class="sales-head" style="margin-bottom:10px">
      <h2 style="margin:0">汇总统计</h2>
      <button type="button" class="btn btn-ghost" id="stats-export">导出图片</button>
    </div>
    <p class="muted" style="margin:0 0 12px">按仓储位置统计小计(kg)：现存 = 入库 − 出库。保税仓库存计为「保税仓库」、上海仓库存计为「上海仓库」，补充仓按仓库名称分行；同一产品若来自不同供应商，按供应商分别成行，不合并。</p>
    <div class="card"><h3 style="margin-top:0">库存汇总</h3><div id="stats-body" class="muted">加载中…</div></div>
    <div class="card"><h3 style="margin-top:0">已发样品统计</h3>
      <p class="muted" style="margin:0 0 8px">全部已发出的样品（发样记录 + 出库「用途」含「样品」的记录），按样品名称 + 供应商汇总：累计发出数量、发给了谁、样品运费合计。</p>
      <div id="sample-sum-body" class="muted">加载中…</div></div>
    <div class="card">
      <h3 style="margin-top:0">销量与收入增减（本月 vs 上月）</h3>
      <p class="muted" style="margin:0 0 10px">不统计累计总销量，只看变化：销量（kg）、销售收入（元）、均价（元/kg）的净增长与环比，以及增长最快 / 下滑最多的产品，用来指导销售策略。非「按月」范围只展示当前范围数据。</p>
      <div id="biz-dash" class="muted">加载中…</div>
    </div>
    <div class="card">
      <div class="sales-head">
        <h3 style="margin:0">产品销量与收入增长</h3>
        <div class="stats-scope">
          <select id="sales-scope" title="统计范围">
            <option value="month"${scope === 'month' ? ' selected' : ''}>按月</option>
            <option value="year"${scope === 'year' ? ' selected' : ''}>年数据</option>
            <option value="all"${scope === 'all' ? ' selected' : ''}>所有数据</option>
          </select>
          <input type="month" id="sales-month" class="${scope === 'month' ? '' : 'hidden'}" value="${esc(monthVal)}" />
          <input type="number" id="sales-year" class="${scope === 'year' ? '' : 'hidden'}" min="2000" max="2999" step="1" value="${esc(yearVal)}" />
        </div>
      </div>
      <div id="sales-body" class="muted" style="margin-top:12px">加载中…</div>
    </div>
    <div class="card">
      <h3 style="margin-top:0">客户月度增减</h3>
      <p class="muted" style="margin:0 0 10px">对比上月：哪些客户是新增、哪些流失、哪些在增单、哪些在缩单。缩单和流失比新增更值得优先处理——它们直接吃掉已有业绩。</p>
      <div id="cust-mom" class="muted">加载中…</div>
    </div>
    <div class="card"><h3 style="margin-top:0">产品收入占比</h3><p class="muted" style="margin:-4px 0 10px">按收入金额计算：扇区与图例百分比都按金额，和按重量(kg)算的占比不同——高价低重量的产品（如冻干粉）按金额看占比更高。</p><div id="pie-body" class="muted">加载中…</div></div>
    <div class="stats-two-col">
      <div class="card">
        <h3 style="margin-top:0">月度销售金额（${esc(curYear)} 年 1-12 月）</h3>
        <p class="muted" style="margin:0 0 8px">横轴 1-12 月，纵轴销售金额；不受上方统计范围影响。</p>
        <div id="amount-mom"></div>
        <div id="month-chart">加载中…</div>
      </div>
      <div class="card">
        <h3 style="margin-top:0">前十销售客户</h3>
        <p class="muted" style="margin:0 0 8px">按采购金额排序，随上方统计范围变化。</p>
        <div id="top-customers" class="muted">加载中…</div>
      </div>
    </div>`;

  const scopeSel = document.getElementById('sales-scope');
  if (scopeSel) scopeSel.onchange = () => {
    const v = scopeSel.value;
    state.statsMonth = v === 'all' ? 'all' : v === 'year' ? curYearKey() : curMonthKey();
    renderStats(c);
  };
  // 导出当前统计范围为一张竖版长图（Canvas 自绘，不依赖任何第三方库）
  const exportBtn = document.getElementById('stats-export');
  if (exportBtn) exportBtn.onclick = () => exportStatsImage(exportBtn);
  const monthInput = document.getElementById('sales-month');
  if (monthInput) {
    monthInput.onchange = (e) => {
      state.statsMonth = e.target.value || curMonthKey();
      renderStats(c);
    };
    monthInput.onkeydown = (e) => { if (e.key === 'Enter') monthInput.blur(); };
  }
  const yearInput = document.getElementById('sales-year');
  if (yearInput) {
    yearInput.onchange = (e) => {
      const y = String(e.target.value || '').trim();
      if (/^\d{4}$/.test(y) && Number(y) >= 2000 && Number(y) <= 2999) {
        state.statsMonth = y;
      } else {
        state.statsMonth = curYearKey();
        toast(`${y || '空'} 不是有效年份，已回到 ${curYearKey()} 年`, true);
      }
      renderStats(c);
    };
    yearInput.onkeydown = (e) => { if (e.key === 'Enter') yearInput.blur(); };
  }

  // 库存汇总与销量统计并行请求，避免串行等待；按月统计时同时取上月数据用于环比
  const prevMonth = scope === 'month' ? prevMonthKey(month) : '';
  const [salesRes, locRes, prevRes] = await Promise.allSettled([
    api(`/api/sales/summary?month=${encodeURIComponent(month)}`),
    api('/api/stats-location'),
    prevMonth ? api(`/api/sales/summary?month=${encodeURIComponent(prevMonth)}`) : Promise.resolve(null),
  ]);
  const locRows = locRes.status === 'fulfilled' ? (locRes.value || []) : [];
  if (locRes.status === 'rejected') toast(locRes.reason.message, true);
  const box = document.getElementById('stats-body');
  if (!locRows.length) {
    box.innerHTML = '<div class="empty">暂无库存数据</div>';
  } else {
    const ordered = locRows.slice().sort((a, b) => String(a['仓储位置'] || '').localeCompare(String(b['仓储位置'] || ''), 'zh')
      || String(a['产品名称'] || '').localeCompare(String(b['产品名称'] || ''), 'zh')
      || String(a['供应商'] || '').localeCompare(String(b['供应商'] || ''), 'zh'));
    // 汇总按「仓库 + 产品 + 供应商」分行：不同供应商的同类型产品分别展示，不合并；细项请到各仓库库存明细查看
    let html = '<table class="stats-loc"><thead><tr><th>仓储位置</th><th>产品名称</th><th>供应商</th><th class="num">现存数量</th></tr></thead><tbody>';
    let i = 0;
    while (i < ordered.length) {
      const loc = String(ordered[i]['仓储位置'] || '');
      let j = i;
      while (j < ordered.length && String(ordered[j]['仓储位置'] || '') === loc) j++;
      for (let k = i; k < j; k++) {
        const r = ordered[k];
        html += '<tr>';
        if (k === i) html += `<td class="merged" rowspan="${j - i}">${esc(loc)}</td>`;
        html += `<td>${esc(r['产品名称'] || '')}</td><td>${esc(r['供应商'] || '未标注')}</td><td class="num"><strong>${qtyWithUnit(r['现存kg'] || 0, 'kg')}</strong></td></tr>`;
      }
      i = j;
    }
    html += '</tbody></table>';
    box.innerHTML = html;
  }

  // 已发样品统计：与「已发样品统计数据」同一口径（全部数据），按样品名称汇总数量、接收对象与运费
  (async () => {
    const sbox = document.getElementById('sample-sum-body');
    if (!sbox) return;
    try {
      const list = await loadSampleRecords();
      if (!list.length) { sbox.innerHTML = '<div class="empty">暂无发出样品记录</div>'; return; }
      const prodRows = sampleProductSummary(list);
      const totalKg = round3kg(list.reduce((s, r) => s + sampleKgFromFields(r.fields || {}), 0));
      const freight = Math.round(list.reduce((s, r) => s + (Number((r.fields || {})['运费金额']) || 0), 0) * 100) / 100;
      let html = `<div style="display:flex;gap:24px;flex-wrap:wrap;margin-bottom:10px">
        <div><div class="muted">发样次数</div><strong style="font-size:20px">${list.length}</strong></div>
        <div><div class="muted">样品数量合计</div><strong style="font-size:20px">${fmtNum(totalKg)} kg</strong></div>
        <div><div class="muted">样品运费合计</div><strong style="font-size:20px">${fmtNum(freight)} 元</strong></div>
      </div>`;
      html += '<div class="table-scroll"><table><thead><tr><th>样品名称</th><th>供应商</th><th>发样次数</th><th class="num">累计发出数量</th><th>发给了谁</th><th class="num">运费合计</th></tr></thead><tbody>';
      prodRows.forEach((p) => {
        const unitText = Object.entries(p.单位).filter(([, q]) => q).map(([u, q]) => `${fmtNum(q)}${u}`).join('、');
        const qtyText = p.kg > 0 ? `${fmtNum(p.kg)}kg${unitText ? `（${unitText}）` : ''}` : (unitText || '0');
        const tos = Array.from(p.客户).map((x) => esc(x)).join('、') || '—';
        html += `<tr><td>${esc(p.产品名称)}</td><td>${esc(p.供应商 || '未标注')}</td><td>${p.次数}</td><td class="num">${esc(qtyText)}</td><td>${tos}</td><td class="num">${p.运费 > 0 ? esc(fmtNum(p.运费)) + ' 元' : '—'}</td></tr>`;
      });
      html += '</tbody></table></div>';
      sbox.innerHTML = html;
    } catch (e) { sbox.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
  })();

  // 月度销售金额（本年度 1-12 月）：后端随销量统计一并返回，固定展示，不受统计范围影响
  const chartBox = document.getElementById('month-chart');
  if (chartBox) {
    const snap = salesRes.status === 'fulfilled' ? salesRes.value : null;
    const md = (snap && snap.月度金额) || null;
    const amounts = md ? (md.金额 || []).slice(0, 12) : new Array(12).fill(0);
    const totalAmount = amounts.reduce((s, v) => s + v, 0);
    // 高亮当前统计范围内的月份（按月且同一年时）
    const hiMonth = scope === 'month' && month.slice(0, 4) === curYear ? Number(month.slice(5, 7)) : 0;
    if (!totalAmount) {
      chartBox.innerHTML = `<div class="empty">${esc(curYear)} 年暂无销售金额数据</div>`;
    } else {
      chartBox.innerHTML = monthSalesChartSvg(amounts, hiMonth)
        + `<p class="muted" style="margin:6px 0 0">${esc(curYear)} 年合计销售金额 ${fmtNum(totalAmount)} 元 · 点击柱子可查看该月销量统计</p>`;
      chartBox.querySelectorAll('[data-chart-month]').forEach((b) => {
        b.onclick = () => {
          state.statsMonth = `${curYear}-${String(b.dataset.chartMonth).padStart(2, '0')}`;
          renderStats(c);
        };
      });
    }
  }

  // 销量统计 + 饼图
  const sales = salesRes.status === 'fulfilled' ? salesRes.value : null;
  if (salesRes.status === 'rejected') toast(salesRes.reason.message, true);
  const sbox = document.getElementById('sales-body');
  const pbox = document.getElementById('pie-body');
  // 净增长 / 环比（本月 vs 上月）：销量 kg 与销售金额；非「按月」范围不计算
  const prevSales = prevRes.status === 'fulfilled' ? prevRes.value : null;
  // 经营看板：销量 / 销售收入 / 均价的增减 + 产品结构变化 + 策略提示
  const dashBox = document.getElementById('biz-dash');
  if (dashBox) dashBox.innerHTML = bizDashHtml(sales, prevSales, prevMonth);
  const amountMomBox = document.getElementById('amount-mom');
  if (amountMomBox) {
    amountMomBox.innerHTML = momCardHtml(momInfoOf(
      salesAmountOf(sales),
      prevSales ? salesAmountOf(prevSales) : null,
      '元', prevMonth, '销售金额'
    ));
  }
  if (!sales) {
    sbox.innerHTML = '<div class="empty">销量数据加载失败</div>';
    pbox.innerHTML = '<div class="empty">暂无数据</div>';
    const cbox = document.getElementById('cust-mom');
    if (cbox) cbox.innerHTML = '<div class="empty">销量数据加载失败</div>';
    return;
  }
  if (!sales.客户.length) {
    sbox.innerHTML = `<div class="empty">${esc(sales.月份)}暂无已完成发货记录</div>`;
    pbox.innerHTML = '<div class="empty">暂无销量数据</div>';
    const cbox = document.getElementById('cust-mom');
    if (cbox) cbox.innerHTML = '<div class="empty">该统计范围暂无客户订单，无法对比增减</div>';
    return;
  }
  // 销量统一按 kg 汇总（整袋/拆零包按重量折算相加），件数按包装单位分列
  const custQtyCell = (cu) => {
    const byUnit = {};
    cu.产品列表.forEach((p) => {
      const u = String(p.单位 || '').trim();
      if (u) byUnit[u] = round3kg((byUnit[u] || 0) + (Number(p.数量) || 0));
    });
    const detail = Object.entries(byUnit).filter(([, q]) => q).map(([u, q]) => `${fmtNum(q)}${u}`).join('、');
    const kg = round3kg(cu.总kg || 0);
    return `${fmtNum(kg)}kg${detail ? `<span class="muted">（${esc(detail)}）</span>` : ''}`;
  };
  const growth = productGrowthOf(sales, prevSales);
  // 成本单价（元/kg）：优先用入库时录入的实际成本（按产品+供应商取最近一次），没有再回退字典「产品成本」里的标准成本
  const inCost = {};
  try {
    const list = await api('/api/product-costs');
    (list || []).forEach((x) => { if (x && x.成本单价 > 0) inCost[`${x.产品名称}||${x.供应商 || ''}`] = x; });
  } catch (_) { /* 读不到入库成本时按标准成本处理 */ }
  const costRaw = {};
  try {
    const list = await api(`/api/dict/${encodeURIComponent('产品成本')}`);
    (list || []).forEach((v) => {
      const parts = String(v).split('||');
      if (parts.length >= 3) costRaw[`${parts[0]}||${parts[1]}`] = v;
    });
  } catch (_) { /* 字典不可用时按未填成本处理 */ }
  const costOf = (key) => {
    if (inCost[key]) return Number(inCost[key].成本单价) || 0;
    const raw = costRaw[key];
    return raw ? (Number(String(raw).split('||')[2]) || 0) : 0;
  };
  // 毛利率 = (收入 − 销量×成本 − 运费) ÷ 收入；毛利率环比 = 本月毛利率 − 上月毛利率（百分点）
  // 成本单价未填时不核算毛利率（避免只扣运费、把毛利率算成虚高）
  const marginOf = (kg, amt, cost, freight) => (cost > 0 && amt > 0
    ? Math.round(((amt - kg * cost - (Number(freight) || 0)) / amt) * 1000) / 10
    : null);
  const custRowsHtml = () => {
    let ch = '<div class="table-scroll"><table><thead><tr><th>客户名称</th><th>当月销售产品</th><th>规格单位</th><th>月累计销量</th><th>月采购订单数</th><th>操作</th></tr></thead><tbody>';
    sales.客户.forEach((cu, i) => {
      // 同名产品按供应商分行展示，避免不同供应商被误认为同一产品
      const prods = cu.产品列表.map((p) => `${esc(p.产品名称)}<span class="muted">（${esc(p.供应商 || '未标注')}）</span>`).join('<br>');
      const specs = cu.产品列表.map((p) => esc(p.规格 || '—')).join('<br>');
      ch += `<tr><td><a class="cust-link" data-jump="${i}" title="点击查看销售明细">${esc(cu.客户名称)}</a></td><td>${prods}</td><td>${specs}</td><td>${custQtyCell(cu)}</td><td>${cu.单数}</td><td class="actions"><button class="mini" data-jump="${i}">查看明细 →</button></td></tr>`;
    });
    return ch + '</tbody></table></div>';
  };
  let sh = `<p class="muted" style="margin:0 0 10px">${esc(sales.月份)} 共 ${sales.订单数 != null ? sales.订单数 : sales.总单数} 单（按客户+出库日期去重）。下表按「产品 + 供应商」看变化：销量(kg) 与收入(元) 都是本月对比上月；上月没有该产品时标注「新增」。收入按合同金额统计，未填合同金额时按「销售单价×kg」估算；成本单价优先取该产品最近一次入库录入值，未录入时用标准成本；出库记录里填的运输费按整笔归属到对应产品，毛利率 =（收入 − 销量×成本 − 运费）÷ 收入，未填成本单价的产品不核算毛利率。</p>`;
  sh += '<div class="table-scroll"><table><thead><tr><th>产品 / 供应商</th><th class="num">本月销量</th><th class="num">上月销量</th><th class="num">销量净增长</th><th class="num">销量环比</th><th class="num">本月收入</th><th class="num">收入净增长</th><th class="num">收入环比</th><th class="num">本月均价</th><th class="num">均价环比</th><th class="num">成本单价</th><th class="num">毛利率</th><th class="num">毛利率环比</th></tr></thead><tbody>';
  if (!growth.length) sh += '<tr><td colspan="13" class="muted">该统计范围暂无产品销售数据</td></tr>';
  growth.forEach((g) => {
    const key = `${g.name}||${g.sup || ''}`;
    const cost = costOf(key);
    const curFreight = Number(g.curFreight) || 0;
    const prevFreight = Number(g.prevFreight) || 0;
    const freightPerKg = g.curKg > 0 ? Math.round((curFreight / g.curKg) * 100) / 100 : 0;
    const curMargin = marginOf(g.curKg, g.curAmt, cost, curFreight);
    const prevMargin = marginOf(g.prevKg, g.prevAmt, cost, prevFreight);
    const marginPctDiff = curMargin != null && prevMargin != null ? Math.round((curMargin - prevMargin) * 10) / 10 : null;
    sh += `<tr>
      <td><b>${esc(g.name)}</b><div class="muted" style="font-size:11px">${esc(g.sup || '未标注供应商')}${g.curOrders ? ` · ${g.curOrders} 单` : ''}</div></td>
      <td class="num">${fmtNum(round3kg(g.curKg))}kg</td>
      <td class="num">${g.prevKg ? `${fmtNum(round3kg(g.prevKg))}kg` : '<span class="muted">—</span>'}</td>
      <td class="num">${g.newProduct ? '<span class="badge">新增</span>' : growthText(round3kg(g.netKg), 'kg')}</td>
      <td class="num">${g.newProduct ? '<span class="badge">新增</span>' : growthPctText(g.pct)}</td>
      <td class="num">${fmtNum(g.curAmt)} 元</td>
      <td class="num">${g.prevAmt ? growthText(g.netAmt, ' 元') : '<span class="muted">—</span>'}</td>
      <td class="num">${growthPctText(g.amtPct)}</td>
      <td class="num">${g.curPrice > 0 ? `${fmtNum(g.curPrice)} 元/kg` : '<span class="muted">—</span>'}</td>
      <td class="num">${growthPctText(g.pricePct)}</td>
      <td class="num">${cost > 0 ? `${fmtNum(cost)} 元/kg<div class="muted" style="font-size:11px">${inCost[key] ? '入库成本' : '标准成本'}${curFreight > 0 ? ` · 运费 +${fmtNum(freightPerKg)} 元/kg` : ''}</div>` : `<button type="button" class="mini" data-cost="${esc(key)}">未填</button>`}</td>
      <td class="num">${curMargin == null ? '<span class="muted">—</span>' : `${fmtNum(curMargin)}%`}</td>
      <td class="num">${marginPctDiff == null ? '<span class="muted">—</span>' : `<span class="${growthCls(marginPctDiff)}">${marginPctDiff > 0 ? '+' : ''}${fmtNum(marginPctDiff)}pp</span>`}</td>
    </tr>`;
  });
  sh += '</tbody></table></div>';
  sh += `<details class="stats-details"><summary>按客户查看明细（可跳转销售明细）</summary>${custRowsHtml()}</details>`;
  sbox.innerHTML = sh;
  // 点击客户名称或「查看明细」跳转到独立发货明细页
  const gotoDetail = (i) => {
    state.detailCustomer = sales.客户[i].客户名称;
    state.detailMonth = month;
    state.view = 'sales_detail';
    renderApp();
  };
  sbox.querySelectorAll('[data-jump]').forEach((el) => {
    el.onclick = () => gotoDetail(Number(el.dataset.jump));
  });
  // 成本单价维护：填完即时算毛利率与毛利率环比（存字典「产品成本」，键为 产品||供应商）
  sbox.querySelectorAll('[data-cost]').forEach((btn) => {
    btn.onclick = async () => {
      const key = btn.dataset.cost;
      const [name, sup] = key.split('||');
      const oldRaw = costRaw[key] || '';
      const oldVal = oldRaw ? String(oldRaw).split('||')[2] : '';
      const input = prompt(`「${name}」（${sup || '未标注供应商'}）的成本单价（元/kg）\n用于计算毛利与毛利率，填 0 或留空表示暂不核算`, oldVal);
      if (input == null) return;
      const price = Number(input);
      if (!(price > 0)) { toast('请输入大于 0 的数字', true); return; }
      try {
        if (oldRaw) await api(`/api/dict/${encodeURIComponent('产品成本')}`, { method: 'DELETE', body: { value: oldRaw } });
        await api(`/api/dict/${encodeURIComponent('产品成本')}`, { method: 'POST', body: { value: `${name}||${sup}||${price}` } });
        toast('成本单价已保存，毛利率已重算');
        renderStats(c);
      } catch (e) { toast(e.message, true); }
    };
  });
  // 客户月度增减：新增 / 流失 / 增量 / 缩单
  const custMomBox = document.getElementById('cust-mom');
  if (custMomBox) custMomBox.innerHTML = custMomHtml(sales, prevSales);

  // 产品占比按 kg（整袋与拆零包折算后比较，避免 1袋+3包 直接相加失真）
  // 占比按收入金额计算（金额为 0 时才回退 kg）：不同产品单价差异大，按重量比会低估高价产品
  pbox.innerHTML = pieSvg((sales.产品占比 || []).map((p) => ({ ...p, 数量: Number(p.金额) > 0 ? Number(p.金额) : (Number(p.kg) || 0) })));

  // 前十销售客户（跟随当前统计范围）
  const topBox = document.getElementById('top-customers');
  if (topBox) {
    const top = sales.前十客户 || [];
    if (!top.length) {
      topBox.innerHTML = '<div class="empty">该统计范围暂无销售数据</div>';
    } else {
      let th = '<div class="table-scroll"><table><thead><tr><th>客户名称</th><th>采购金额(元)</th><th>采购量最大产品</th><th>规格</th></tr></thead><tbody>';
      for (const cu of top) {
        th += `<tr><td>${esc(cu.客户名称)}</td><td>${fmtNum(cu.金额)}</td><td>${esc(cu.产品名称 || '—')}</td><td>${esc(cu.规格 || '—')}</td></tr>`;
      }
      th += '</tbody></table></div>';
      topBox.innerHTML = th;
    }
  }
}

// ---------- 汇总统计：导出竖版长图（Canvas 自绘，无第三方依赖） ----------
const RPT = {
  W: 760,        // 逻辑宽度（导出时 2 倍高清）
  SCALE: 2,
  PAD: 40,
  ink: '#16211C',
  ink2: '#3C4A43',
  muted: '#6E7A73',
  line: '#E1DACC',
  head: '#0E2A1F',
  gold: '#B08D57',
  goldSoft: '#C9AC80',
  white: '#FFFFFF',
  headBg: '#F1EDE4',
  zebra: '#FBFAF7',
  // 分类色与页面饼图保持一致：相邻色相拉开，避免同色系挨在一起
  palette: ['#0f766e', '#d97706', '#2563eb', '#dc2626', '#7c3aed', '#65a30d', '#db2777', '#0d9488', '#ea580c', '#475569', '#0284c7', '#92400e'],
};

function rptFont(size, weight) {
  return `${weight || 400} ${size || 12.5}px 'Noto Sans SC','PingFang SC','Microsoft YaHei',-apple-system,'Segoe UI',sans-serif`;
}

// 千分位金额/数量：报表图片里数字较多，统一加分隔符更易读
function rptNum(v) {
  const n = Number(v) || 0;
  const fixed = Math.round(n * 100) / 100;
  const s = String(fixed);
  const [i, d] = s.split('.');
  return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? `.${d}` : '');
}

function rptWrap(ctx, text, maxW, font) {
  ctx.font = font;
  const s = String(text == null ? '' : text);
  const out = [];
  let line = '';
  for (const ch of s) {
    if (ch === '\n') { out.push(line); line = ''; continue; }
    const next = line + ch;
    if (line && ctx.measureText(next).width > maxW) { out.push(line); line = ch; } else line = next;
  }
  out.push(line);
  return out;
}

// 绘制器：dry=true 时只测量不落笔，用于先算总高度，再按实际高度建画布
function rptPainter(ctx, dry) {
  const p = { ctx, dry, y: RPT.PAD };
  p.fill = (x, y, w, h, color) => {
    if (dry || w <= 0 || h <= 0) return;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  p.hline = (x1, x2, y, color) => {
    if (dry) return;
    ctx.strokeStyle = color || RPT.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x1, y + 0.5);
    ctx.lineTo(x2, y + 0.5);
    ctx.stroke();
  };
  p.text = (str, x, y, o) => {
    if (dry) return;
    const opt = o || {};
    ctx.font = rptFont(opt.size, opt.weight);
    ctx.fillStyle = opt.color || RPT.ink;
    ctx.textAlign = opt.align || 'left';
    ctx.fillText(String(str == null ? '' : str), x, y);
    ctx.textAlign = 'left';
  };
  p.wrap = (str, maxW, size, weight) => rptWrap(ctx, str, maxW, rptFont(size || 12.5, weight));
  p.ellipsis = (str, maxW, size, weight) => {
    const font = rptFont(size || 12.5, weight);
    ctx.font = font;
    let s = String(str == null ? '' : str);
    if (ctx.measureText(s).width <= maxW) return s;
    while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
    return `${s}…`;
  };
  return p;
}

function rptSection(p, title, note) {
  p.y += 26;
  p.fill(RPT.PAD, p.y, 4, 18, RPT.gold);
  p.text(title, RPT.PAD + 12, p.y + 14, { size: 17, weight: 600 });
  p.y += 26;
  if (note) {
    p.wrap(note, RPT.W - RPT.PAD * 2, 12).forEach((ln) => {
      p.text(ln, RPT.PAD, p.y, { size: 12, color: RPT.muted });
      p.y += 18;
    });
  }
  p.y += 10;
}

// 环比结论条：大号百分比 + 右侧上月/本月对比小柱（紧凑排版，不拉满整行）
function rptMomBanner(p, mom) {
  const x0 = RPT.PAD;
  const w = RPT.W - RPT.PAD * 2;
  if (!mom || !mom.applicable) {
    p.fill(x0, p.y, w, 36, '#F3F4F6');
    p.text((mom && mom.text) || '暂无环比数据', x0 + 14, p.y + 23, { size: 12, color: RPT.muted });
    p.y += 46;
    return;
  }
  const up = mom.kind === 'up';
  const down = mom.kind === 'down';
  const accent = up ? '#0F766E' : down ? '#DC2626' : '#6B7280';
  const bg = up ? '#ECFDF5' : down ? '#FEF2F2' : '#F3F4F6';
  const h = 104;
  p.fill(x0, p.y, w, h, bg);
  p.fill(x0, p.y, 4, h, accent);
  const arrow = up ? '▲' : down ? '▼' : '＝';
  const sign = mom.net > 0 ? '+' : '';
  const psign = mom.pct > 0 ? '+' : '';
  p.text(`环比（较 ${mom.prevLabel}）`, x0 + 22, p.y + 22, { size: 11, color: RPT.muted });
  p.text(arrow, x0 + 22, p.y + 58, { size: 15, weight: 700, color: accent });
  p.text(`${psign}${mom.pct.toFixed(1)}%`, x0 + 38, p.y + 60, { size: 28, weight: 700, color: accent });
  p.text(`${mom.metricLabel}净增长 ${sign}${rptNum(mom.net)} ${mom.unit}`, x0 + 22, p.y + 84, { size: 11.5, weight: 600, color: accent });
  // 右侧两根对比小柱：紧跟文字，不再贴到画布最右
  const base = p.y + 82;
  const barW = 24;
  const maxV = Math.max(mom.cur, mom.prev, 1);
  [
    { v: mom.prev, label: '上月', color: '#CBD5E1', x: x0 + 300 },
    { v: mom.cur, label: '本月', color: accent, x: x0 + 300 + 56 },
  ].forEach((col) => {
    const bh = Math.max(6, Math.round((col.v / maxV) * 38));
    p.fill(col.x, base - bh, barW, bh, col.color);
    p.text(rptNum(col.v), col.x + barW / 2, base - bh - 5, { size: 10, color: RPT.muted, align: 'center' });
    p.text(col.label, col.x + barW / 2, base + 15, { size: 10, color: RPT.muted, align: 'center' });
  });
  p.y += h + 14;
}

function rptTable(p, opts) {
  const x0 = RPT.PAD;
  const width = RPT.W - RPT.PAD * 2;
  const cols = opts.cols;
  const totalW = cols.reduce((s, c) => s + c.w, 0);
  const widths = cols.map((c) => (c.w / totalW) * width);
  const size = opts.size || 12.5;
  const lh = size + 7;
  const padX = 9;
  const padY = 9;
  const headH = size + padY * 2 + 2;
  p.fill(x0, p.y, width, headH, RPT.headBg);
  let cx = x0;
  cols.forEach((c, i) => {
    p.text(c.t, c.align === 'right' ? cx + widths[i] - padX : cx + padX, p.y + padY + size, { size, weight: 600, color: RPT.ink, align: c.align || 'left' });
    cx += widths[i];
  });
  p.y += headH;
  p.hline(x0, x0 + width, p.y);
  const rows = opts.rows || [];
  if (!rows.length) {
    p.y += padY * 2 + lh;
    p.text(opts.empty || '暂无数据', x0 + padX, p.y - padY - 6, { size, color: RPT.muted });
    return;
  }
  rows.forEach((row, ri) => {
    const cellLines = row.map((cell, i) => p.wrap(cell == null ? '' : String(cell), widths[i] - padX * 2, size));
    const lines = cellLines.reduce((m, l) => Math.max(m, l.length), 1);
    const rowH = lines * lh + padY * 2;
    if (ri % 2 === 1) p.fill(x0, p.y, width, rowH, RPT.zebra);
    let x = x0;
    row.forEach((cell, i) => {
      cellLines[i].forEach((ln, li) => {
        p.text(ln, cols[i].align === 'right' ? x + widths[i] - padX : x + padX, p.y + padY + size + li * lh, {
          size,
          color: cols[i].align === 'right' ? RPT.ink : RPT.ink2,
          weight: cols[i].align === 'right' ? 600 : 400,
          align: cols[i].align === 'right' ? 'right' : 'left',
        });
      });
      x += widths[i];
    });
    p.y += rowH;
    p.hline(x0, x0 + width, p.y);
  });
}

function rptKpis(p, items) {
  const width = RPT.W - RPT.PAD * 2;
  const gap = 12;
  const boxW = (width - gap * (items.length - 1)) / items.length;
  items.forEach((it, i) => {
    const x = RPT.PAD + i * (boxW + gap);
    p.fill(x, p.y, boxW, 62, RPT.headBg);
    p.text(it.label, x + 14, p.y + 24, { size: 11.5, color: RPT.muted });
    p.text(it.value, x + 14, p.y + 48, { size: 17, weight: 600 });
  });
  p.y += 62 + 12;
}

function rptDonut(p, items) {
  const size = 190;
  const cx = RPT.PAD + size / 2 + 4;
  const cy = p.y + size / 2 + 8;
  const r = size / 2;
  const total = items.reduce((s, it) => s + (Number(it.value) || 0), 0);
  if (!p.dry && total > 0) {
    let a = -Math.PI / 2;
    items.forEach((it, i) => {
      const ang = (Number(it.value) / total) * Math.PI * 2;
      p.ctx.beginPath();
      p.ctx.moveTo(cx, cy);
      p.ctx.arc(cx, cy, r, a, a + ang);
      p.ctx.closePath();
      p.ctx.fillStyle = RPT.palette[i % RPT.palette.length];
      p.ctx.fill();
      // 白色细描边：小扇区也能看出边界
      p.ctx.strokeStyle = '#ffffff';
      p.ctx.lineWidth = 1.5;
      p.ctx.stroke();
      a += ang;
    });
    p.ctx.beginPath();
    p.ctx.arc(cx, cy, r * 0.58, 0, Math.PI * 2);
    p.ctx.fillStyle = RPT.white;
    p.ctx.fill();
    p.ctx.textAlign = 'center';
    p.ctx.font = rptFont(11.5);
    p.ctx.fillStyle = RPT.muted;
    p.ctx.fillText('合计', cx, cy - 4);
    p.ctx.font = rptFont(14, 600);
    p.ctx.fillStyle = RPT.ink;
    p.ctx.fillText(`${rptNum(total)} 元`, cx, cy + 16);
    p.ctx.textAlign = 'left';
  }
  const lx = RPT.PAD + size + 30;
  const labelMax = RPT.W - RPT.PAD - lx - 110;
  let ly = p.y + 14;
  items.forEach((it, i) => {
    const pct = total > 0 ? ((Number(it.value) || 0) / total) * 100 : 0;
    p.fill(lx, ly - 9, 9, 9, RPT.palette[i % RPT.palette.length]);
    p.text(p.ellipsis(it.name, labelMax, 12), lx + 15, ly, { size: 12, color: RPT.ink2 });
    p.text(`${rptNum(it.value)} 元 · ${pct.toFixed(1)}%`, RPT.W - RPT.PAD, ly, { size: 12, color: RPT.muted, align: 'right' });
    ly += 22;
  });
  p.y += Math.max(size + 20, items.length * 22 + 22);
}

function rptBars(p, amounts, hiMonth) {
  const x0 = RPT.PAD;
  const w = RPT.W - RPT.PAD * 2;
  const h = 168;
  const base = p.y + h + 26;
  const max = Math.max.apply(null, amounts.concat([1]));
  const step = w / 12;
  const barW = step * 0.52;
  p.text(`峰值 ${rptNum(max)} 元`, x0, p.y + 10, { size: 11, color: RPT.muted });
  p.hline(x0, x0 + w, base, '#CFC5B2');
  amounts.forEach((v, i) => {
    const val = Number(v) || 0;
    const bh = max > 0 ? (val / max) * (h - 26) : 0;
    const bx = x0 + step * i + (step - barW) / 2;
    p.fill(bx, base - bh, barW, bh, hiMonth === i + 1 ? RPT.gold : '#1D4B37');
    p.text(String(i + 1), bx + barW / 2, base + 16, { size: 11, color: RPT.muted, align: 'center' });
    if (val > 0 && bh > 20) {
      const label = rptNum(val);
      p.ctx.font = rptFont(9.5);
      if (p.ctx.measureText(label).width < step - 4) {
        p.text(label, bx + barW / 2, base - bh - 6, { size: 9.5, color: RPT.ink2, align: 'center' });
      }
    }
  });
  p.y = base + 28;
}

function drawStatsReport(p, data) {
  const W = RPT.W;
  // 顶部品牌区
  p.fill(0, 0, W, 118, RPT.head);
  p.fill(0, 114, W, 4, RPT.gold);
  p.text('COCOACAI · B2B 原料供应链', RPT.PAD, 40, { size: 11, color: RPT.goldSoft, weight: 600 });
  p.text('汇总统计报表', RPT.PAD, 76, { size: 26, weight: 600, color: '#F7F5F0' });
  p.text(`统计范围：${data.scopeText}`, RPT.PAD, 100, { size: 12, color: 'rgba(247,245,240,.78)' });
  p.text(`生成时间：${data.timeText}`, W - RPT.PAD, 100, { size: 12, color: 'rgba(247,245,240,.78)', align: 'right' });
  p.y = 130;

  rptSection(p, '库存汇总', '现存 = 入库 − 出库；保税仓计为「保税仓库」、上海仓计为「上海仓库」，补充仓按仓库名称分行。同一产品若来自不同供应商，按供应商分别成行，不合并。');
  rptTable(p, {
    cols: [
      { t: '仓储位置', w: 1.3 },
      { t: '产品名称', w: 2.3 },
      { t: '供应商', w: 1.2 },
      { t: '现存数量', w: 1.2, align: 'right' },
    ],
    rows: data.stockRows,
    empty: '暂无库存数据',
  });

  rptSection(p, '已发样品统计', `全部已发样品（发样记录 + 出库「用途」含「样品」的记录）按样品名称 + 供应商汇总，共 ${data.sample.times} 次发样。`);
  rptKpis(p, [
    { label: '发样次数', value: `${rptNum(data.sample.times)} 次` },
    { label: '样品数量合计', value: `${rptNum(data.sample.kg)} kg` },
    { label: '样品运费合计', value: `${rptNum(data.sample.freight)} 元` },
  ]);
  rptTable(p, {
    cols: [
      { t: '样品名称', w: 2 },
      { t: '供应商', w: 1.1 },
      { t: '发样次数', w: 0.8, align: 'right' },
      { t: '累计发出数量', w: 1.5 },
      { t: '发给了谁', w: 2 },
      { t: '运费合计', w: 1, align: 'right' },
    ],
    rows: data.sampleRows,
    empty: '暂无发出样品记录',
  });

  rptSection(p, '产品销量与收入增长', data.salesNote);
  rptTable(p, {
    size: 11.5,
    cols: [
      { t: '产品', w: 1.85 },
      { t: '供应商', w: 1.4 },
      { t: '本月销量', w: 1.05, align: 'right' },
      { t: '上月销量', w: 1.05, align: 'right' },
      { t: '销量环比', w: 0.95, align: 'right' },
      { t: '本月收入', w: 1.15, align: 'right' },
      { t: '收入环比', w: 0.95, align: 'right' },
      { t: '本月均价', w: 0.95, align: 'right' },
      { t: '均价环比', w: 0.95, align: 'right' },
    ],
    rows: data.salesRows,
    empty: '该统计范围暂无产品销售数据',
  });

  rptSection(p, '产品收入占比', `按收入金额计算（不同产品单价差异大，按重量比会低估高价产品），统计范围：${data.scopeText}。`);
  if (data.shareItems.length) rptDonut(p, data.shareItems);
  else { p.text('暂无销量数据', RPT.PAD, p.y + 14, { size: 12.5, color: RPT.muted }); p.y += 26; }

  rptSection(p, '月度销售金额', `${data.monthly.year} 年 1-12 月销售金额（固定口径，不受统计范围影响），合计 ${rptNum(data.monthly.total)} 元。`);
  rptMomBanner(p, data.momAmount);
  rptBars(p, data.monthly.amounts, data.monthly.hiMonth);

  rptSection(p, '前十销售客户', '按采购金额排序，随统计范围变化。');
  rptTable(p, {
    cols: [
      { t: '客户名称', w: 2 },
      { t: '采购金额(元)', w: 1.3, align: 'right' },
      { t: '采购量最大产品', w: 2.2 },
      { t: '规格', w: 1.3 },
    ],
    rows: data.topRows,
    empty: '该统计范围暂无销售数据',
  });

  p.y += 26;
  p.hline(RPT.PAD, W - RPT.PAD, p.y);
  p.y += 20;
  p.text('由氧芙森林工作台「汇总统计」自动生成', RPT.PAD, p.y, { size: 11, color: RPT.muted });
  p.text(data.timeText, W - RPT.PAD, p.y, { size: 11, color: RPT.muted, align: 'right' });
  p.y += 22;
}

function rptBuildCanvas(draw) {
  const dryCtx = document.createElement('canvas').getContext('2d');
  const dryP = rptPainter(dryCtx, true);
  draw(dryP);
  const height = Math.max(320, Math.ceil(dryP.y));
  const canvas = document.createElement('canvas');
  canvas.width = RPT.W * RPT.SCALE;
  canvas.height = height * RPT.SCALE;
  const ctx = canvas.getContext('2d');
  ctx.scale(RPT.SCALE, RPT.SCALE);
  ctx.fillStyle = RPT.white;
  ctx.fillRect(0, 0, RPT.W, height);
  draw(rptPainter(ctx, false));
  return canvas;
}

function rptSaveCanvas(canvas, fileName) {
  return new Promise((resolve, reject) => {
    const click = (url) => {
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      resolve();
    };
    if (!canvas.toBlob) { click(canvas.toDataURL('image/png')); return; }
    canvas.toBlob((blob) => {
      if (!blob) { reject(new Error('图片生成失败')); return; }
      const url = URL.createObjectURL(blob);
      click(url);
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }, 'image/png');
  });
}

// 供导出使用的数据整理：一次取数，整理成绘制脚本需要的行列
function buildStatsReportData(month, sales, prevSales, locRows, sampleList) {
  const scope = month === 'all' ? 'all' : /^\d{4}$/.test(month) ? 'year' : 'month';
  const scopeText = scope === 'all' ? '所有数据' : scope === 'year' ? `${month} 年（年数据）` : `${month}（按月）`;
  const now = new Date();
  const pad2 = (n) => String(n).padStart(2, '0');
  const timeText = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;

  // 库存汇总：同仓库内按产品、供应商排序；仓储位置只在分组首行显示
  const ordered = (locRows || []).slice().sort((a, b) => String(a['仓储位置'] || '').localeCompare(String(b['仓储位置'] || ''), 'zh')
    || String(a['产品名称'] || '').localeCompare(String(b['产品名称'] || ''), 'zh')
    || String(a['供应商'] || '').localeCompare(String(b['供应商'] || ''), 'zh'));
  const stockRows = [];
  let lastLoc = null;
  ordered.forEach((r) => {
    const loc = String(r['仓储位置'] || '');
    stockRows.push([
      loc === lastLoc ? '' : loc,
      String(r['产品名称'] || ''),
      String(r['供应商'] || '未标注'),
      `${rptNum(Number(r['现存kg']) || 0)} kg`,
    ]);
    lastLoc = loc;
  });

  // 已发样品
  const products = sampleProductSummary(sampleList || []);
  const sampleTimes = (sampleList || []).length;
  const sampleKg = round3kg((sampleList || []).reduce((s, r) => s + sampleKgFromFields(r.fields || {}), 0));
  const sampleFreight = Math.round((sampleList || []).reduce((s, r) => s + (Number((r.fields || {})['运费金额']) || 0), 0) * 100) / 100;
  const sampleRows = products.map((it) => {
    const unitText = Object.entries(it.单位).filter(([, q]) => q).map(([u, q]) => `${rptNum(q)}${u}`).join('、');
    const qtyText = it.kg > 0 ? `${rptNum(it.kg)}kg${unitText ? `（${unitText}）` : ''}` : (unitText || '0');
    return [it.产品名称, it.供应商 || '未标注', String(it.次数), qtyText, Array.from(it.客户).join('、') || '—', it.运费 > 0 ? `${rptNum(it.运费)} 元` : '—'];
  });

  // 产品销量与收入增长（按产品 + 供应商，本月对比上月）
  const salesRows = [];
  let salesNote = '暂无销量数据。';
  if (sales && (sales.客户 || []).length) {
    salesNote = `${sales.月份} 共 ${sales.订单数 != null ? sales.订单数 : sales.总单数} 单（按客户+出库日期去重）。下表按「产品 + 供应商」看本月对比上月的销量与收入变化（上月无数据标「新增」）。每行均价 = 该产品本月收入 ÷ 该产品本月发货 kg，只能在单个产品内部纵向比较。`;
    const growth = productGrowthOf(sales, prevSales);
    growth.forEach((g) => {
      salesRows.push([
        g.name,
        g.sup || '未标注',
        `${rptNum(round3kg(g.curKg))}kg`,
        g.prevKg ? `${rptNum(round3kg(g.prevKg))}kg` : '—',
        g.newProduct ? '新增' : (g.pct == null ? '—' : `${g.pct > 0 ? '+' : ''}${rptNum(g.pct)}%`),
        `${rptNum(g.curAmt)} 元`,
        g.amtPct == null ? '—' : `${g.amtPct > 0 ? '+' : ''}${rptNum(g.amtPct)}%`,
        g.curPrice > 0 ? rptNum(g.curPrice) : '—',
        g.pricePct == null ? '—' : `${g.pricePct > 0 ? '+' : ''}${rptNum(g.pricePct)}%`,
      ]);
    });
  }

  // 产品占比：按收入金额取前 8 个（各产品单价差异大，按 kg 相加会把高价小重量产品算没），剩余合并为「其他」
  const shareAmtOf = (it) => (it.金额 != null ? Number(it.金额) || 0 : 0);
  const shareRaw = (sales && sales.产品占比 ? sales.产品占比 : []).slice().sort((a, b) => shareAmtOf(b) - shareAmtOf(a));
  const shareItems = shareRaw.slice(0, 8).map((it) => ({ name: `${it.产品名称}（${it.供应商 || '未标注'}）`, value: Math.round(shareAmtOf(it) * 100) / 100 }));
  if (shareRaw.length > 8) {
    const rest = shareRaw.slice(8).reduce((s, it) => s + shareAmtOf(it), 0);
    if (rest > 0) shareItems.push({ name: `其他 ${shareRaw.length - 8} 项`, value: Math.round(rest * 100) / 100 });
  }

  // 月度金额
  const monthly = (sales && sales.月度金额) || { 年份: curYearKey(), 金额: new Array(12).fill(0) };
  const amounts = (monthly.金额 || []).slice(0, 12).map((v) => Number(v) || 0);
  while (amounts.length < 12) amounts.push(0);
  const hiMonth = scope === 'month' && month.slice(0, 4) === String(monthly.年份) ? Number(month.slice(5, 7)) : 0;

  // 前十客户
  const topRows = (sales && sales.前十客户 ? sales.前十客户 : []).map((cu) => [cu.客户名称, rptNum(cu.金额), cu.产品名称 || '—', cu.规格 || '—']);

  // 净增长 / 环比（本月 vs 上月；仅「按月」范围计算，与页面共用 momInfoOf 口径）
  const prevLabel = scope === 'month' ? prevMonthKey(month) : '';
  const momAmount = momInfoOf(salesAmountOf(sales), prevSales ? salesAmountOf(prevSales) : null, '元', prevLabel, '销售收入');

  return {
    scopeText,
    timeText,
    stockRows,
    sample: { times: sampleTimes, kg: sampleKg, freight: sampleFreight },
    sampleRows,
    salesNote,
    salesRows,
    shareItems,
    monthly: { year: monthly.年份, amounts, total: amounts.reduce((s, v) => s + v, 0), hiMonth },
    topRows,
    momAmount,
    fileName: `氧芙森林-汇总统计-${scope === 'all' ? '全部数据' : month}.png`,
  };
}

async function exportStatsImage(btn) {
  const label = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '正在生成…'; }
  try {
    const month = state.statsMonth || curMonthKey();
    const scope = month === 'all' ? 'all' : /^\d{4}$/.test(month) ? 'year' : 'month';
    const prevMonth = scope === 'month' ? prevMonthKey(month) : '';
    const [sales, prevSales, locRows, sampleList] = await Promise.all([
      api(`/api/sales/summary?month=${encodeURIComponent(month)}`).catch(() => null),
      prevMonth ? api(`/api/sales/summary?month=${encodeURIComponent(prevMonth)}`).catch(() => null) : Promise.resolve(null),
      api('/api/stats-location').catch(() => []),
      loadSampleRecords().catch(() => []),
    ]);
    const data = buildStatsReportData(month, sales, prevSales, locRows, sampleList);
    const canvas = rptBuildCanvas((p) => drawStatsReport(p, data));
    await rptSaveCanvas(canvas, data.fileName);
    toast('统计图片已生成，请在下载列表中查看');
  } catch (e) {
    toast(e.message || '生成图片失败', true);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = label || '导出图片'; }
  }
}

// ---------- 已发货订单统计数据 ----------
// embedded=true 时作为「发货历史记录」页内的一块内容渲染，不再重复输出大标题
async function renderOrders(c, embedded) {
  const view = 'orders';
  const st = dfEnsure(view);
  const ids = { date: 'orders-date', today: 'orders-today', all: 'orders-all', summary: 'orders-summary' };
  c.innerHTML = `${embedded ? '<h3 style="margin:22px 0 8px">已发货订单统计</h3>' : '<h2>已发货订单统计数据</h2>'}
    <p class="muted" style="margin:0 0 12px">仅统计已完成发货的客户采购订单；待处理订单请前往「待处理发货需求」。按发货完成日期筛选与分组。</p>
    <div id="shipped-order-stats"></div>
    <div class="card">${dateFilterBarHtml(ids)}<div id="orders-body" class="muted">加载中…</div></div>`;
  let enriched = [];
  let groups = new Map(), dates = [];
  const today = bjTodayStr();

  const fmt = (v) => (v ? String(v).slice(0, 16).replace('T', ' ') : '');
  function ordersSummary(list) {
    const totalQty = list.reduce((s, x) => s + (Number(x.rec.fields['数量']) || 0), 0);
    const customers = new Set(list.map((x) => x.rec.fields['品牌公司']).filter(Boolean));
    return `<div class="card"><div style="display:flex;gap:32px;flex-wrap:wrap"><div><div class="muted">已发货订单</div><strong style="font-size:24px">${list.length}</strong></div><div><div class="muted">累计发货数量</div><strong style="font-size:24px">${qtyWithUnit(totalQty, commonUnit(list, (x) => x.rec.fields['单位']))}</strong></div><div><div class="muted">涉及客户数</div><strong style="font-size:24px">${customers.size}</strong></div></div></div>`;
  }
  const bodyHtml = (dt, list) => {
    let h = '<div class="table-scroll"><table><thead><tr><th>提交时间</th><th>订单号</th><th>产品</th><th>数量</th><th>合同金额(元)</th><th>收货人</th><th>电话</th><th>发货单号</th><th>完成时间</th></tr></thead><tbody>';
    list.forEach((x) => {
      const f = x.rec.fields;
      const amt = (x.amount === null || x.amount === undefined) ? '—' : fmtNum(x.amount);
      h += `<tr><td class="nowrap">${esc(x.submitTime)}</td><td class="nowrap">${esc(f['订单号'])}</td><td>${esc(f['产品名称'] || '')}</td><td>${fmtNum(f['数量'] || 0)}${esc(f['单位'] || '')}</td><td class="nowrap">${amt}</td><td>${esc(f['收货人'])}</td><td class="nowrap">${esc(f['联系电话'])}</td><td class="nowrap">${esc(f['发货单号'] || '')}</td><td class="nowrap">${esc(x.doneTime)}</td></tr>`;
    });
    return h + '</tbody></table></div>';
  };
  const headExtra = (dt, list) => {
    const totalQty = list.reduce((s, x) => s + (Number(x.rec.fields['数量']) || 0), 0);
    const customers = new Set(list.map((x) => x.rec.fields['品牌公司']).filter(Boolean));
    return `<span class="badge">${list.length} 单</span><span class="badge">数量 ${qtyWithUnit(totalQty, commonUnit(list, (x) => x.rec.fields['单位']))}</span><span class="badge">客户 ${customers.size}</span>`;
  };

  function render() {
    const statsBox = document.getElementById('shipped-order-stats');
    const box = document.getElementById('orders-body');
    const summaryEl = document.getElementById(ids.summary);
    const di = document.getElementById(ids.date);
    if (di) di.value = st.selectedDate || '';
    if (!enriched.length) {
      statsBox.innerHTML = ordersSummary([]);
      box.innerHTML = '<div class="empty">暂无已发货采购订单</div>';
      if (summaryEl) summaryEl.textContent = '';
      return;
    }
    const shown = st.selectedDate ? (groups.get(st.selectedDate) || []) : enriched;
    statsBox.innerHTML = ordersSummary(shown);
    renderDayGroups(box, { groups, dates, today, selectedDate: st.selectedDate, expanded: st.expanded, headExtra, bodyHtml, summaryEl });
  }

  try {
    const [all, ships, sales] = await Promise.all([
      api('/api/orders', { timeout: 25000 }),
      api('/api/shipping', { timeout: 25000 }),
      api('/api/sales-records', { timeout: 25000 }).catch(() => []),
    ]);
    // 合同金额来自销售记录：按 产品+数量+单位+收货信息 匹配同一笔销售
    const amountByKey = new Map();
    for (const s of (sales || [])) {
      const f = s.fields || {};
      const key = `${String(f['采购产品名称'] || '').trim()}|${Number(f['采购数量']) || 0}|${String(f['数量单位'] || '').trim()}|${String(f['收货信息'] || '').trim()}`;
      const amt = Number(f['合同金额']) || 0;
      amountByKey.set(key, Math.max(amountByKey.get(key) || 0, amt));
    }
    const doneByNo = new Map(ships.filter((r) => r.fields['状态'] === '已完成').map((r) => [r.fields['申请单号'], r.fields]));
    const rows = all.filter((r) => r.fields['订单类型'] !== '样品' && r.fields['状态'] !== '已取消' && (r.fields['状态'] === '已发货' || doneByNo.has(r.fields['发货单号'])));
    enriched = rows.map((r) => {
      const f = r.fields;
      const ship = doneByNo.get(f['发货单号']) || {};
      const date = bjDateFromValue(ship['完成时间']) || bjDateFromValue(f['提交时间']);
      const d = parseTime(ship['完成时间']) || parseTime(f['提交时间']);
      const key = `${String(f['产品名称'] || '').trim()}|${Number(f['数量']) || 0}|${String(f['单位'] || '').trim()}|${String(f['收货地址'] || '').trim()}`;
      const amount = amountByKey.has(key) ? amountByKey.get(key) : null;
      return { rec: r, ship, date, amount, submitTime: fmt(f['提交时间']), doneTime: fmt(ship['完成时间']), ts: d ? d.getTime() : 0 };
    });
    enriched.sort((a, b) => b.ts - a.ts);
    const g = groupByDate(enriched, (x) => x.date);
    groups = g.groups; dates = g.dates;
  } catch (e) {
    document.getElementById('orders-body').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  bindDateFilter(ids, (v) => { st.selectedDate = v; render(); });
  render();
}

// ---------- 样品明细 ----------
// 发样申请（原「发样申请通知」+「待处理样品需求」合并为一个栏目）：
// 数据来源＝主页 / H5 索样页面（/app/order.html?type=sample）提交的样品需求 + 手工发样申请；
// 收到需求后直接在本页展开填写发样信息并提交，完成后转入「发样历史记录明细」；发样不扣减主库存。
// 索样未填「服务销售经理」：不自动进入客户档案，进入本页时弹窗提示（可关闭）
function showSampleManagerTip(list) {
  const names = list.slice(0, 6).map((r) => `${esc(r.fields['品牌公司'] || '未填公司')}（${esc(r.fields['订单号'] || '')}）`).join('、');
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `<div class="modal"><div class="modal-head"><strong>有 ${list.length} 条索样未填写服务销售经理</strong><button type="button" class="mini" data-tip-close>✕</button></div>
    <div class="modal-body">
      <p>填写了服务销售经理的索样，系统会自动把客户加入「客户档案」并关联该销售；以下需求没有填写，<b>不会自动加入客户档案</b>：</p>
      <p class="muted">${names}${list.length > 6 ? ' 等' : ''}</p>
      <p class="muted">处理发样时可让客户补充销售经理，或到「客户档案」手工建档并指派负责人。</p>
      <div class="modal-foot"><button type="button" class="btn btn-primary" data-tip-close>知道了</button></div>
    </div></div>`;
  document.body.appendChild(mask);
  const close = () => mask.remove();
  mask.querySelectorAll('[data-tip-close]').forEach((b) => { b.onclick = close; });
  mask.onclick = (e) => { if (e.target === mask) close(); };
}

async function renderSampleApply(c) {
  c.innerHTML = `<div class="sample-head">
      <h2>发样申请</h2>
      <div class="actions">
        <a class="mini" href="/app/order.html?type=sample" target="_blank" rel="noopener">打开索样页面</a>
        <button type="button" class="btn btn-ghost" id="clear-sample-notify">清空通知</button>
      </div>
    </div>
    <p class="muted" style="margin:0 0 12px">主页与 H5「索样测试」提交的索样需求会自动汇总到这里：点「处理发样」直接填写客户、收货信息、实际发出的样品与物流，提交后转入「发样历史记录」。发样只留档统计，不扣减主库存。填写了「服务销售经理」的索样会自动进入「客户档案」并关联该销售；未填写的不自动建档，本页会弹窗提醒。</p>
    <div id="sample-notify-strip" class="notify-strip muted"></div>
    <div class="card"><div id="sample-pending-body" class="muted">加载中…</div></div>
    <datalist id="dl-apply-products"></datalist>
    <datalist id="dl-apply-units"><option value="份"></option><option value="包"></option><option value="袋"></option><option value="箱"></option><option value="瓶"></option><option value="条"></option><option value="g"></option><option value="克"></option><option value="kg"></option><option value="公斤"></option><option value="吨"></option><option value="T"></option></datalist>`;
  const reload = () => { loadPendingCounts(true); renderSampleApply(c); };
  bindClearButton('clear-sample-notify', 'sample', reload);
  const strip = document.getElementById('sample-notify-strip');
  const body = document.getElementById('sample-pending-body');
  const dlp = document.getElementById('dl-apply-products');
  if (dlp) {
    const pool = Array.from(new Set([...(state.productNames || []), ...((state.dictMap || {})['产品名称'] || [])]));
    dlp.innerHTML = pool.map((v) => `<option value="${esc(v)}"></option>`).join('');
  }
  try {
    const [orders, ships, notices, bStock, sStock, pStock] = await Promise.all([
      api('/api/orders', { timeout: 25000 }),
      api('/api/shipping', { timeout: 25000 }),
      api('/api/notifications', { timeout: 25000 }).catch(() => []),
      api('/api/bonded-stock', { timeout: 25000 }).catch(() => []),
      api('/api/shanghai-stock', { timeout: 25000 }).catch(() => []),
      api('/api/supp-stock', { timeout: 25000 }).catch(() => []),
    ]);
    // 发出地点 → 现有库存产品：发样时点击 chip 即可快速选择该仓库现有的样品
    state.stockByPlace = buildStockByPlace(bStock, sStock, pStock);
    state.stockDetailByPlace = buildStockDetailByPlace(bStock, sStock, pStock);
    const sampleNotices = (notices || []).filter((r) => notificationCategory(r) === 'sample');
    const unread = sampleNotices.filter((r) => r.fields['已读'] !== '是');
    if (strip) {
      strip.innerHTML = sampleNotices.length
        ? `<span class="badge">索样通知 ${sampleNotices.length}</span><span>最新：${esc(String(sampleNotices[0].fields['标题'] || ''))}　${esc(String(sampleNotices[0].fields['内容'] || '').slice(0, 80))}</span>`
        : '暂无新的索样通知；主页 / H5 索样页面提交的新需求会在这里提醒。';
    }
    await loadShipPlaces(ships, []);
    renderDemandTable(body, orders, ships, true, reload);
    // 未填「服务销售经理」的索样不会自动进入客户档案：进入本页弹窗提醒（5 分钟内不重复弹，可关闭）
    const noManager = (orders || []).filter((r) => (r.fields || {})['订单类型'] === '样品'
      && (r.fields || {})['状态'] === '待处理'
      && !String((r.fields || {})['服务销售经理'] || '').trim());
    if (noManager.length && Date.now() - (state.sampleTipAt || 0) > 5 * 60 * 1000) {
      state.sampleTipAt = Date.now();
      showSampleManagerTip(noManager);
    }
    // 打开本栏目视为已查看：未读索样通知标记为已读，顶栏未读数同步刷新
    if (unread.length) {
      unread.forEach((r) => api(`/api/notifications/${r.record_id}/read`, { method: 'POST' }).catch(() => {}));
      loadUnread(true);
    }
    loadPendingCounts(true);
  } catch (e) {
    if (body) body.innerHTML = `<span class="err">${esc(e.message)}</span>`;
  }
}

// 发样历史记录：仅保留已完成的发样记录
async function renderSampleDetail(c) {
  const ids = {
    date: 'sample-detail-date', today: 'sample-detail-today', all: 'sample-detail-all',
    summary: 'sample-detail-summary', obj: 'sample-detail-obj',
    objList: 'sample-detail-obj-list', objSelect: 'sample-detail-obj-select',
  };
  c.innerHTML = `<h2>发样历史记录</h2>
    <p class="muted" style="margin:0 0 12px">已完成发样申请，以及各仓出库中「用途」含「样品」的记录（如「样品」「客户样品」「样品测试」），都会自动收录到这里并计入「已发样品统计数据」。发样不扣减主库存，仅在此单独记录。</p>
    <div class="card">${dateFilterBarHtml(ids, true)}
      <div id="sample-detail-body" class="muted" style="margin-top:12px">加载中…</div></div>`;
  const box = document.getElementById('sample-detail-body');
  const reload = () => renderSampleDetail(c);
  // 筛选条件跨刷新保留：默认展示全部历史，可按日期 / 查看对象（客户、产品、供应商、收货方）筛选
  const filter = state.sampleDetailFilter || (state.sampleDetailFilter = { date: '', obj: '' });
  const dateInput = document.getElementById(ids.date);
  if (dateInput) dateInput.value = filter.date;
  const objInput = document.getElementById(ids.obj);
  if (objInput) objInput.value = filter.obj;
  const objSelect = document.getElementById(ids.objSelect);
  let merged = [];
  const timeOf = (x) => String((x.from
    ? (x.r.fields['出库日期'] || x.r.fields['出库时间'])
    : x.r.fields['完成时间']) || '');

  // 按当前筛选条件重绘表格（不重新取数）
  function paint() {
    const kw = String(filter.obj || '').trim();
    const list = merged.filter((x) => {
      if (filter.date && bjDateFromValue(timeOf(x)) !== filter.date) return false;
      if (!kw) return true;
      const f = x.r.fields || {};
      const hay = [f['申请单号'], f['客户名称'], f['产品名称'], f['供应商'], f['收货方'], f['收货人'], f['发出地点'], x.from, '出库']
        .filter(Boolean).join(' ');
      return hay.includes(kw);
    });
    const sum = document.getElementById(ids.summary);
    if (sum) sum.textContent = merged.length ? `共 ${list.length} / ${merged.length} 条` : '';
    if (!list.length) {
      box.innerHTML = `<div class="empty">${merged.length ? '没有符合条件的记录，可清空「查看对象」或点「显示全部」' : '暂无发样记录'}</div>`;
      return;
    }
    let html = '<div class="table-scroll"><table><thead><tr><th>申请单号 / 来源</th><th>申请时间</th><th>客户名称</th><th>产品/需求</th><th>数量</th><th>状态</th><th>承运公司</th><th>运单号</th><th>发出地点</th><th>运费</th><th>完成时间</th><th>操作</th></tr></thead><tbody>';
    for (const item of list) {
      const r = item.r;
      const f = r.fields || {};
      if (item.from) {
        // 出库记录：只读展示，修改请到对应仓库出库页
        const od = String(f['出库日期'] || f['出库时间'] || '').slice(0, 16).replace('T', ' ');
        html += `<tr>
          <td class="nowrap">出库</td>
          <td class="nowrap">${esc(od)}</td>
          <td>${esc(f['收货方'] || f['收货人'] || '')}</td>
          <td>${esc(f['产品名称'] || '')}</td>
          <td>${fmtNum(f['发货数量'] || 0)}${esc(f['数量单位'] || '')}</td>
          <td><span class="status st-done">已完成</span></td>
          <td>—</td>
          <td class="nowrap">—</td>
          <td>${esc(item.from)}</td>
          <td class="num">—</td>
          <td class="nowrap">${esc(od)}</td>
          <td class="actions"><span class="muted">出库记录</span></td>
        </tr>`;
        continue;
      }
      const statusText = f['状态'] || '';
      const cls = statusText === '已完成' ? 'st-done' : 'st-pending';
      const t1 = f['申请时间'] ? String(f['申请时间']).slice(0, 16).replace('T', ' ') : '';
      const t2 = f['完成时间'] ? String(f['完成时间']).slice(0, 16).replace('T', ' ') : '';
      html += `<tr>
        <td class="nowrap">${esc(f['申请单号'])}</td>
        <td class="nowrap">${esc(t1)}</td>
        <td>${esc(f['客户名称'])}</td>
        <td>${esc(f['产品名称'] || '')}</td>
        <td>${fmtNum(f['数量'] || 0)}${esc(f['单位'] || '')}</td>
        <td><span class="status ${cls}">${esc(statusText)}</span></td>
        <td>${esc(f['承运公司'] || '')}</td>
        <td class="nowrap">${esc(f['运单号'] || '')}</td>
        <td>${esc(f['发出地点'] || '')}</td>
        <td class="num">${Number(f['运费金额']) > 0 ? esc(fmtNum(f['运费金额'])) + ' 元' : ''}</td>
        <td class="nowrap">${esc(t2)}</td>
        <td class="actions">${hasPerm('ship_handle') ? `<button type="button" class="mini" data-ship-edit="${r.record_id}">修改</button>` : ''}</td>
      </tr>
      <tr class="detail-row hidden" id="detail-${r.record_id}"><td colspan="12">${hasPerm('ship_handle') ? shipEditFormHtml(r) : ''}</td></tr>`;
    }
    html += '</tbody></table></div>';
    box.innerHTML = html;
    if (hasPerm('ship_handle')) bindShipEdit(box, reload);
  }

  // 可选对象：客户 / 产品 / 供应商 / 收货方，可输入搜索，也可下拉选择
  function fillObjOptions() {
    const names = new Set();
    merged.forEach((x) => {
      const f = x.r.fields || {};
      [f['客户名称'], f['产品名称'], f['供应商'], f['收货方'], f['收货人']].forEach((v) => {
        const s = String(v || '').trim();
        if (s) names.add(s);
      });
    });
    const arr = Array.from(names).sort((a, b) => a.localeCompare(b, 'zh'));
    const dl = document.getElementById(ids.objList);
    if (dl) dl.innerHTML = arr.map((n) => `<option value="${esc(n)}"></option>`).join('');
    if (objSelect) {
      objSelect.innerHTML = '<option value="">全部对象</option>' + arr.map((n) => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
      objSelect.value = filter.obj || '';
    }
  }

  bindDateFilter(ids, (v) => { filter.date = v; paint(); });
  if (objSelect) {
    objSelect.onchange = () => {
      filter.obj = objSelect.value;
      if (objInput) objInput.value = objSelect.value;
      paint();
    };
  }
  if (objInput) {
    objInput.addEventListener('input', () => {
      filter.obj = objInput.value;
      if (objSelect) objSelect.value = '';
      paint();
    });
  }

  try {
    // 同时取各仓现有库存：修改发样记录时可直接点选该发出地点的标准产品名，避免手写导致扣减对不上库存
    const [rows, bStock, sStock, pStock, pickups, shOut, supOut] = await Promise.all([
      api('/api/shipping', { timeout: 25000 }),
      api('/api/bonded-stock', { timeout: 25000 }).catch(() => []),
      api('/api/shanghai-stock', { timeout: 25000 }).catch(() => []),
      api('/api/supp-stock', { timeout: 25000 }).catch(() => []),
      api('/api/pickup', { timeout: 25000 }).catch(() => []),
      api('/api/shanghai-out', { timeout: 25000 }).catch(() => []),
      api('/api/supp-out', { timeout: 25000 }).catch(() => []),
    ]);
    state.stockByPlace = buildStockByPlace(bStock, sStock, pStock);
    state.stockDetailByPlace = buildStockDetailByPlace(bStock, sStock, pStock);
    const ships = rows.filter((r) => r.fields['申请类型'] === '发样' && r.fields['状态'] === '已完成');
    await loadShipPlaces(ships, []);
    // 出库「用途」含「样品」的词条同样视为发样，合并进明细
    const outRows = [
      ...((pickups || []).map((r) => ({ r, from: '保税仓出库' }))),
      ...((shOut || []).map((r) => ({ r, from: '上海仓出库' }))),
      ...((supOut || []).map((r) => ({ r, from: '补充仓出库' }))),
    ].filter(({ r }) => isSamplePurpose((r.fields || {})['用途']));
    merged = ships.map((r) => ({ r, from: '' })).concat(outRows);
    merged.sort((a, b) => timeOf(b).localeCompare(timeOf(a)));
    fillObjOptions();
    paint();
  } catch (e) { box.innerHTML = `<span class="err">${esc(e.message)}</span>`; }
}

// 样品数量折算 kg：优先按规格换算，其次按产品包装层级匹配单位，最后按单位本身换算（kg/克 g/吨 T）
function sampleKgFromFields(f) {
  const qty = Number(f['数量']) || 0;
  // 发样扣减时服务端已折算并存下「折算kg」，优先用它，保证统计与库存扣减一致
  const folded = Number(f['折算kg']);
  if (Number.isFinite(folded) && folded > 0) return round3kg(folded);
  const spec = String(f['规格'] || '').trim();
  if (spec) return round3kg(specQty(spec, qty));
  const unit = String(f['单位'] || '').trim();
  const list = packagingListOf(f['产品名称']);
  const hit = list.find((p) => String(p.数量单位 || '').trim() === unit);
  if (hit) return round3kg(qty * hit.kgPerUnit);
  if (/^(kg|千克|公斤)$/i.test(unit)) return round3kg(qty);
  if (/^(g|克)$/i.test(unit)) return round3kg(qty / 1000);
  if (/^(t|吨)$/i.test(unit)) return round3kg(qty * 1000);
  return 0;
}
// 出库「用途」只要包含「样品」即视为发样（如「样品」「客户样品」「样品测试」「样品-顺丰」）
function isSamplePurpose(v) {
  return String(v == null ? '' : v).trim().includes('样品');
}
// 样品记录汇总数据：已完成发样记录 + 所有出库中「用途」含「样品」的记录（自动计入）
async function loadSampleRecords() {
  const [rows, pickups, shOut, supOut, pack] = await Promise.all([
    api('/api/shipping', { timeout: 25000 }),
    api('/api/pickup', { timeout: 25000 }).catch(() => []),
    api('/api/shanghai-out', { timeout: 25000 }).catch(() => []),
    api('/api/supp-out', { timeout: 25000 }).catch(() => []),
    api('/api/packaging', { timeout: 25000 }).catch(() => null),
  ]);
  if (pack && typeof pack === 'object') state.packaging = pack;
  const list = rows.filter((r) => r.fields['申请类型'] === '发样' && r.fields['状态'] === '已完成')
    .map((r) => ({ record_id: r.record_id, fields: r.fields }));
  const outbounds = [
    ...((pickups || []).map((r) => ({ r, from: '保税仓出库' }))),
    ...((shOut || []).map((r) => ({ r, from: '上海仓出库' }))),
    ...((supOut || []).map((r) => ({ r, from: '补充仓出库' }))),
  ];
  for (const { r, from } of outbounds) {
    const f = r.fields || {};
    if (!isSamplePurpose(f['用途'])) continue;
    list.push({
      record_id: r.record_id,
      fields: {
        客户名称: String(f['收货方'] || f['收货人'] || '').trim() || '未知客户',
        产品名称: String(f['产品名称'] || '').trim() || '未填产品',
        供应商: String(f['供应商'] || '').trim(),
        规格: String(f['产品规格'] || '').trim(),
        数量: Number(f['发货数量']) || 0,
        单位: String(f['数量单位'] || '').trim(),
        完成时间: String(f['出库日期'] || f['出库时间'] || '').trim(),
        来源: from,
      },
    });
  }
  return list;
}
// 按「产品名称 + 供应商」汇总样品（样品名称 / 供应商 / 累计发出数量 / 发给了谁 / 运费合计），供汇总统计页展示
// 不同供应商的同名产品视为不同产品，分别统计，不合并
function sampleProductSummary(list) {
  const map = new Map();
  (list || []).forEach((r) => {
    const f = r.fields || {};
    const name = String(f['产品名称'] || '').trim() || '未填产品';
    const sup = String(f['供应商'] || '').trim();
    const key = `${name}||${sup}`;
    const it = map.get(key) || { 产品名称: name, 供应商: sup, 次数: 0, kg: 0, 单位: {}, 客户: new Set(), 运费: 0 };
    it.次数 += 1;
    it.kg = round3kg(it.kg + sampleKgFromFields(f));
    const u = String(f['单位'] || '').trim();
    if (u) it.单位[u] = round3kg((it.单位[u] || 0) + (Number(f['数量']) || 0));
    it.客户.add(String(f['客户名称'] || '').trim() || '未知客户');
    it.运费 = Math.round((it.运费 + (Number(f['运费金额']) || 0)) * 100) / 100;
    map.set(key, it);
  });
  return Array.from(map.values()).sort((a, b) => b.kg - a.kg || b.次数 - a.次数);
}

// 已发样品统计数据：按客户 / 产品 / 月份汇总已完成发样（可按完成日期筛选）
async function renderSampleStats(c) {
  const view = 'sample_stats';
  const st = dfEnsure(view);
  const ids = { date: 'sample-stats-date', today: 'sample-stats-today', all: 'sample-stats-all', summary: 'sample-stats-summary' };
  c.innerHTML = `<h2>已发样品统计数据</h2>
    <p class="muted" style="margin:0 0 12px">统计已完成的发样记录，以及所有出库中「用途」含「样品」的记录（自动计入）。可按发样完成日期 / 出库日期筛选。</p>
    <div class="card">${dateFilterBarHtml(ids)}</div>
    <div id="sample-stats-body" class="muted">加载中…</div>`;
  let allDone = [];
  const num = (v) => Number(v) || 0;

  // 样品数量统一折算 kg：出库记录有「规格」直接按 每包装kg×数量；发样记录无规格时按产品包装层级 + 单位换算
  // 单位换算支持：kg/千克/公斤、克/g（÷1000）、吨/T（×1000），以及袋→40.8、包→1.02 等包装层级
  function sampleKgOf(f) {
    const qty = num(f['数量']);
    const spec = String(f['规格'] || '').trim();
    if (spec) return round3kg(specQty(spec, qty));
    const list = packagingListOf(f['产品名称']);
    const unit = String(f['单位'] || '').trim();
    const hit = list.find((p) => String(p.数量单位 || '').trim() === unit);
    if (hit) return round3kg(qty * hit.kgPerUnit);
    if (/^(kg|千克|公斤)$/i.test(unit)) return round3kg(qty);
    if (/^(g|克|克重)$/i.test(unit)) return round3kg(qty / 1000);
    if (/^(t|吨)$/i.test(unit)) return round3kg(qty * 1000);
    return 0;
  }
  function addUnitQty(map, qty, unit) {
    if (!unit) return;
    map[unit] = round3kg((map[unit] || 0) + qty);
  }
  function fmtUnitQty(map) {
    return Object.entries(map || {}).filter(([, q]) => q).map(([u, q]) => `${fmtNum(q)}${u}`).join('、');
  }
  function qtyCell(kg, units) {
    const d = fmtUnitQty(units);
    if (kg > 0) return `${fmtNum(kg)}kg${d ? `<span class="muted">（${esc(d)}）</span>` : ''}`;
    return d || '0';
  }

  function aggregate(done) {
    const byCust = {}, byProd = {}, byMonth = {};
    let freightTotal = 0;
    done.forEach((r) => {
      const f = r.fields;
      const cust = f['客户名称'] || '未知客户';
      const prod = f['产品名称'] || '未填产品';
      const qty = num(f['数量']);
      const unit = String(f['单位'] || '').trim();
      const kg = sampleKgOf(f);
      const fee = num(f['运费金额']);
      freightTotal = Math.round((freightTotal + fee) * 100) / 100;
      const t = f['完成时间'] ? String(f['完成时间']).slice(0, 7) : '未知月份';
      byCust[cust] = byCust[cust] || { 客户名称: cust, 次数: 0, 总kg: 0, 单位: {}, 产品: {}, 运费: 0 };
      byCust[cust].次数 += 1; byCust[cust].总kg = round3kg(byCust[cust].总kg + kg);
      byCust[cust].运费 = Math.round((byCust[cust].运费 + fee) * 100) / 100;
      addUnitQty(byCust[cust].单位, qty, unit);
      byCust[cust].产品[prod] = round3kg((byCust[cust].产品[prod] || 0) + kg);
      // 产品维度加入供应商：不同供应商的同名产品分别统计，不合并
      const sup = String(f['供应商'] || '').trim();
      const prodKey = `${prod}||${sup}`;
      byProd[prodKey] = byProd[prodKey] || { 产品名称: prod, 供应商: sup, 次数: 0, 总kg: 0, 单位: {}, 客户: new Set(), 运费: 0 };
      byProd[prodKey].次数 += 1; byProd[prodKey].总kg = round3kg(byProd[prodKey].总kg + kg); byProd[prodKey].客户.add(cust);
      byProd[prodKey].运费 = Math.round((byProd[prodKey].运费 + fee) * 100) / 100;
      addUnitQty(byProd[prodKey].单位, qty, unit);
      byMonth[t] = byMonth[t] || { 月份: t, 次数: 0, 总kg: 0, 单位: {}, 运费: 0 };
      byMonth[t].次数 += 1; byMonth[t].总kg = round3kg(byMonth[t].总kg + kg);
      byMonth[t].运费 = Math.round((byMonth[t].运费 + fee) * 100) / 100;
      addUnitQty(byMonth[t].单位, qty, unit);
    });
    const custArr = Object.values(byCust).sort((a, b) => b.总kg - a.总kg || b.次数 - a.次数);
    const prodArr = Object.values(byProd).sort((a, b) => b.总kg - a.总kg || b.次数 - a.次数);
    const monthArr = Object.values(byMonth).sort((a, b) => String(b.月份).localeCompare(String(a.月份)));
    const prodTotal = round3kg(prodArr.reduce((s, p) => s + p.总kg, 0));
    const pieItems = prodArr.map((p) => ({ 产品名称: p.产品名称, 供应商: p.供应商, 数量: p.总kg, 占比: prodTotal > 0 ? Math.round(p.总kg / prodTotal * 1000) / 10 : 0 }));
    return { custArr, prodArr, monthArr, pieItems, freightTotal };
  }

  function render() {
    const box = document.getElementById('sample-stats-body');
    const summaryEl = document.getElementById(ids.summary);
    const di = document.getElementById(ids.date);
    if (di) di.value = st.selectedDate || '';
    const done = st.selectedDate ? allDone.filter((r) => bjDateFromValue(r.fields['完成时间']) === st.selectedDate) : allDone;
    if (summaryEl) summaryEl.textContent = st.selectedDate ? `已筛选 ${st.selectedDate}，${done.length} 条发样记录` : `共 ${allDone.length} 条已完成发样记录（全部日期）`;
    if (!done.length) {
      box.innerHTML = `<div class="empty">${st.selectedDate ? esc(st.selectedDate) + ' 暂无发样记录' : '暂无已完成的发样记录'}</div>`;
      return;
    }
    const { custArr, prodArr, monthArr, pieItems, freightTotal } = aggregate(done);
    const totalKg = round3kg(done.reduce((s, r) => s + sampleKgOf(r.fields), 0));
    const totalUnits = {};
    done.forEach((r) => addUnitQty(totalUnits, num(r.fields['数量']), String(r.fields['单位'] || '').trim()));
    let html = `<div class="card"><h3 style="margin-top:0">发样总览</h3>
      <div style="display:flex;gap:24px;flex-wrap:wrap">
        <div><div class="muted">已发样次数</div><strong style="font-size:24px">${done.length}</strong></div>
        <div><div class="muted">累计发样数量（按 kg 汇总）</div><strong style="font-size:24px">${qtyCell(totalKg, totalUnits)}</strong></div>
        <div><div class="muted">涉及客户数</div><strong style="font-size:24px">${custArr.length}</strong></div>
        <div><div class="muted">涉及产品数</div><strong style="font-size:24px">${prodArr.length}</strong></div>
        <div><div class="muted">样品运费合计</div><strong style="font-size:24px">${fmtNum(freightTotal)} 元</strong></div>
      </div></div>`;
    html += '<div class="card"><h3 style="margin-top:0">按客户统计（样品发给了谁）</h3><table><thead><tr><th>客户名称</th><th>发样次数</th><th>累计数量</th><th>发样产品明细</th><th>运费合计</th></tr></thead><tbody>';
    custArr.forEach((cu) => {
      const prods = Object.entries(cu.产品).map(([k, v]) => `${esc(k)} ${fmtNum(v)}kg`).join('、');
      html += `<tr><td>${esc(cu.客户名称)}</td><td>${cu.次数}</td><td>${qtyCell(cu.总kg, cu.单位)}</td><td>${prods}</td><td class="num">${cu.运费 > 0 ? esc(fmtNum(cu.运费)) + ' 元' : '—'}</td></tr>`;
    });
    html += '</tbody></table></div>';
    html += '<div class="card"><h3 style="margin-top:0">按产品统计</h3><table><thead><tr><th>样品名称</th><th>供应商</th><th>发样次数</th><th>累计发出数量</th><th>发给了谁</th><th>运费合计</th></tr></thead><tbody>';
    prodArr.forEach((p) => {
      const tos = Array.from(p.客户).map((c) => esc(c)).join('、');
      html += `<tr><td>${esc(p.产品名称)}</td><td>${esc(p.供应商 || '未标注')}</td><td>${p.次数}</td><td>${qtyCell(p.总kg, p.单位)}</td><td>${tos || '—'}</td><td class="num">${p.运费 > 0 ? esc(fmtNum(p.运费)) + ' 元' : '—'}</td></tr>`;
    });
    html += '</tbody></table></div>';
    html += `<div class="card"><h3 style="margin-top:0">发样产品占比（按 kg）</h3>${pieSvg(pieItems)}</div>`;
    html += '<div class="card"><h3 style="margin-top:0">按月份统计</h3><table><thead><tr><th>月份</th><th>发样次数</th><th>累计数量</th><th>运费合计</th></tr></thead><tbody>';
    monthArr.forEach((m) => {
      html += `<tr><td class="nowrap">${esc(m.月份)}</td><td>${m.次数}</td><td>${qtyCell(m.总kg, m.单位)}</td><td class="num">${m.运费 > 0 ? esc(fmtNum(m.运费)) + ' 元' : '—'}</td></tr>`;
    });
    html += '</tbody></table></div>';
    box.innerHTML = html;
  }

  try {
    allDone = await loadSampleRecords();
  } catch (e) {
    document.getElementById('sample-stats-body').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  bindDateFilter(ids, (v) => { st.selectedDate = v; render(); });
  render();
}

// 发货申请通知：通知可直接在当前页面处理，也可单独清空
async function renderShipNotify(c) {
  c.innerHTML = `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px"><h2>发货申请通知</h2><button type="button" class="btn btn-ghost" id="clear-ship-notify">清空通知</button></div>
    <p class="muted" style="margin:0 0 12px">点「去处理」可在当前通知下直接填写并提交发货信息；清空通知不会删除待处理发货需求。</p>
    <div id="ship-notify-body" class="muted">加载中…</div>`;
  const reload = () => renderShipNotify(c);
  bindClearButton('clear-ship-notify', 'shipping', reload);
  try {
    const all = await api('/api/notifications', { timeout: 25000 });
    const rows = all.filter((r) => notificationCategory(r) === 'shipping');
    renderNotificationCards(document.getElementById('ship-notify-body'), rows, reload, '暂无发货申请通知');
  } catch (e) { document.getElementById('ship-notify-body').innerHTML = `<span class="err">${esc(e.message)}</span>`; }
}

// ---------- 客户发货明细（从销量统计跳转） ----------
async function renderSalesDetail(c) {
  const customer = state.detailCustomer || '';
  const month = state.detailMonth || curMonthKey();
  const monthLabel = month === 'all' ? '全部时间' : /^\d{4}$/.test(month) ? `${month} 年` : month;
  c.innerHTML = `<h2>销售明细 · ${esc(customer)}</h2>
    <p class="muted" style="margin:0 0 12px">统计范围 ${esc(monthLabel)}，按销售订单的出库日期归月。</p>
    <div class="form-actions" style="margin-bottom:12px"><button class="btn btn-ghost" id="back-stats">← 返回汇总统计</button></div>
    <div class="card"><div id="sd-body" class="muted">加载中…</div></div>`;
  document.getElementById('back-stats').onclick = () => { state.view = 'stats'; renderApp(); };

  const box = document.getElementById('sd-body');
  const load = async () => {
    box.innerHTML = '<span class="muted">加载中…</span>';
    try {
      const d = await api(`/api/sales/customer?name=${encodeURIComponent(customer)}&month=${encodeURIComponent(month)}`, { timeout: 25000 });
      if (!d.明细.length) { box.innerHTML = '<div class="empty">该客户本月暂无销售记录</div>'; return; }
      let html = '<div class="table-scroll"><table><thead><tr><th>出库日期</th><th>产品名称</th><th>规格</th><th>数量</th><th>折合(kg)</th><th>仓库</th><th>收货信息</th><th>合同金额(元)</th><th>付款方式</th><th>付款日期</th></tr></thead><tbody>';
      let totalKg = 0;
      for (const it of d.明细) {
        totalKg = round3kg(totalKg + (Number(it.kg) || 0));
        html += `<tr><td class="nowrap">${esc(it.出库日期)}</td><td>${esc(it.产品名称)}</td><td>${esc(it.规格 || '—')}</td><td>${fmtNum(it.数量)}${esc(it.单位 || '')}</td><td>${fmtNum(it.kg || 0)}</td><td>${esc(it.仓库 || '')}</td><td class="addr">${esc(it.收货信息)}</td><td>${fmtNum(it.合同金额)}</td><td>${esc(it.付款方式 || '—')}</td><td>${esc(it.付款日期 || '—')}</td></tr>`;
      }
      html += `<tr class="total-row"><td colspan="3"><strong>合计（${d.记录数} 笔）</strong></td><td class="muted">按包装分列</td><td><strong>${fmtNum(totalKg)}</strong></td><td colspan="5"></td></tr>`;
      html += '</tbody></table></div>';
      box.innerHTML = html;
    } catch (e) {
      box.innerHTML = `<span class="err">${esc(e.message)}</span> <button class="mini" id="sd-retry">重试</button>`;
      const btn = document.getElementById('sd-retry');
      if (btn) btn.onclick = load;
    }
  };
  load();
}


// ---------- 登录 / 忘记密码 ----------
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const u = document.getElementById('login-user').value.trim();
  const p = document.getElementById('login-pass').value;
  const err = document.getElementById('login-err');
  err.textContent = '';
  try {
    const data = await api('/api/login', { method: 'POST', body: { username: u, password: p } });
    state.token = data.token;
    state.user = { username: data.username, role: data.role, display_name: data.display_name, perms: data.perms || [], is_super: !!data.is_super };
    localStorage.setItem('inv_token', data.token);
    localStorage.setItem('inv_user', JSON.stringify(state.user));
    state.view = '';
    renderApp();
  } catch (ex) { err.textContent = ex.message; }
});
document.getElementById('btn-logout').onclick = logout;

// 忘记密码 / 找回账号
document.getElementById('btn-go-forgot').onclick = () => {
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('register-view').classList.add('hidden');
  document.getElementById('forgot-view').classList.remove('hidden');
};
document.getElementById('btn-back-login').onclick = () => {
  document.getElementById('forgot-view').classList.add('hidden');
  document.getElementById('login-view').classList.remove('hidden');
};

// 登录页自助注册
document.getElementById('btn-go-register').onclick = () => {
  document.getElementById('login-view').classList.add('hidden');
  document.getElementById('forgot-view').classList.add('hidden');
  document.getElementById('register-view').classList.remove('hidden');
  mountRegisterForm(document.getElementById('public-reg-host'), '', () => {
    toast('注册申请已提交，等待管理员审批');
    setTimeout(() => {
      document.getElementById('register-view').classList.add('hidden');
      document.getElementById('login-view').classList.remove('hidden');
    }, 1600);
  }, '/api/public/register');
};
document.getElementById('btn-back-login2').onclick = () => {
  document.getElementById('register-view').classList.add('hidden');
  document.getElementById('login-view').classList.remove('hidden');
};
document.getElementById('btn-send-code').onclick = async () => {
  const account = document.getElementById('forgot-account').value.trim();
  const hint = document.getElementById('forgot-hint');
  const err = document.getElementById('forgot-err');
  err.textContent = ''; hint.textContent = '';
  if (!account) { err.textContent = '请先输入用户名或邮箱'; return; }
  const btn = document.getElementById('btn-send-code');
  btn.disabled = true;
  try { const r = await api('/api/forgot/request', { method: 'POST', body: { account } }); hint.textContent = r.hint || '验证码已发送'; }
  catch (e) { err.textContent = e.message; }
  finally { btn.disabled = false; }
};
document.getElementById('forgot-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('forgot-err'); err.textContent = '';
  try {
    await api('/api/forgot/confirm', { method: 'POST', body: { account: document.getElementById('forgot-account').value.trim(), code: document.getElementById('forgot-code').value.trim(), new_password: document.getElementById('forgot-new').value } });
    toast('密码已重置，请用新密码登录');
    document.getElementById('forgot-view').classList.add('hidden');
    document.getElementById('login-view').classList.remove('hidden');
  } catch (ex) { err.textContent = ex.message; }
});

// 改密弹窗
const modal = document.getElementById('modal');
document.getElementById('btn-pwd').onclick = () => {
  document.getElementById('pwd-username').value = state.user.username;
  document.getElementById('pwd-old').value = '';
  document.getElementById('pwd-new').value = '';
  document.getElementById('pwd-err').textContent = '';
  modal.classList.remove('hidden');
};
document.getElementById('pwd-cancel').onclick = () => modal.classList.add('hidden');
document.getElementById('pwd-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const err = document.getElementById('pwd-err'); err.textContent = '';
  try {
    await api('/api/change-password', { method: 'POST', body: { username: document.getElementById('pwd-username').value.trim(), old_password: document.getElementById('pwd-old').value, new_password: document.getElementById('pwd-new').value } });
    toast('密码已修改');
    modal.classList.add('hidden');
  } catch (ex) { err.textContent = ex.message; }
});

// ---------- 官网产品中心（产品 / 系列） ----------
function catalogName(series, id) {
  const hit = (series || []).find((item) => item.id === id);
  return hit ? (hit.name.zh || hit.name.en || hit.id) : (id || '未分类');
}
function catalogStatus(status) {
  return status === '下架' ? '<span class="badge-warn">已下架</span>' : '<span class="badge-ok">已上架</span>';
}
function catalogAppsText(apps) {
  return (apps || []).map((item) => `${item.zh || ''}|${item.en || ''}`).join('\n');
}
function catalogAppsFromText(text) {
  return String(text || '').split(/\n+/).map((line) => {
    const parts = line.split('|');
    return { zh: String(parts[0] || '').trim(), en: String(parts.slice(1).join('|') || '').trim() };
  }).filter((item) => item.zh || item.en);
}

async function renderCatalogProducts(c) {
  c.innerHTML = `<h2>产品中心</h2>
    <div class="card">
      <div class="grid-head">
        <div><b>官网产品目录</b><span class="muted">维护首页产品资料；上架后自动公开，下架后官网不再显示</span></div>
        <div class="grid-tools">
          <button class="btn btn-primary" id="catalog-prod-new">＋ 新建产品</button>
          <a class="btn btn-ghost" href="/#products" target="_blank" rel="noopener">查看官网</a>
        </div>
      </div>
      <div class="catalog-help">带 * 为必填。英文留空时，英文页面显示中文；产品图片统一按 3:4 竖图裁切展示。</div>
      <div class="audit-filter catalog-filters">
        <label class="audit-date-label">系列<select id="catalog-filter-series"></select></label>
        <label class="audit-date-label">状态<select id="catalog-filter-status"><option>全部</option><option>上架</option><option>下架</option></select></label>
        <input class="search-input" id="catalog-filter-search" type="search" placeholder="搜索产品名称、规格或应用" />
        <span class="muted" id="catalog-filter-count"></span>
      </div>
      <div id="catalog-prod-host" class="muted">加载中…</div>
    </div>
    <div class="card hidden" id="catalog-prod-form-card"><div id="catalog-prod-form-host"></div></div>`;
  let catalog;
  try { catalog = await api('/api/admin/catalog'); } catch (e) {
    document.getElementById('catalog-prod-host').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  const series = catalog.series || [];
  const products = catalog.products || [];
  const seriesFilter = document.getElementById('catalog-filter-series');
  const statusFilter = document.getElementById('catalog-filter-status');
  const searchFilter = document.getElementById('catalog-filter-search');
  seriesFilter.innerHTML = `<option value="全部">全部系列</option>${series.map((s) => `<option value="${esc(s.id)}">${esc(s.name.zh || s.name.en || s.id)}</option>`).join('')}`;
  seriesFilter.value = state.catalogSeriesFilter || '全部';
  statusFilter.value = state.catalogStatusFilter || '全部';
  searchFilter.value = state.catalogSearch || '';

  function renderList() {
    const keyword = searchFilter.value.trim().toLowerCase();
    const rows = products.filter((p) => {
      if (seriesFilter.value !== '全部' && p.series !== seriesFilter.value) return false;
      if (statusFilter.value !== '全部' && (p.status || '上架') !== statusFilter.value) return false;
      if (!keyword) return true;
      const text = [p.name.zh, p.name.en, p.spec.zh, p.spec.en, ...(p.apps || []).flatMap((a) => [a.zh, a.en])].join(' ').toLowerCase();
      return text.includes(keyword);
    });
    document.getElementById('catalog-filter-count').textContent = `${rows.length} / ${products.length} 款`;
    const host = document.getElementById('catalog-prod-host');
    if (!rows.length) {
      host.innerHTML = '<div class="empty">没有符合条件的产品</div>';
      return;
    }
    host.innerHTML = `<div class="table-scroll"><table><thead><tr><th>产品</th><th>所属系列</th><th>规格</th><th>应用方向</th><th>排序</th><th>状态</th><th>操作</th></tr></thead><tbody>${rows.map((p) => `<tr>
      <td><div class="catalog-product-cell">
        ${p.img ? `<img class="catalog-thumb" src="${esc(p.img)}" alt="" />` : '<span class="catalog-thumb catalog-thumb-empty">暂无图</span>'}
        <div><b>${esc(p.name.zh || p.name.en)}</b><div class="muted">${esc(p.name.en || p.name.zh)}</div><div class="muted">${esc(p.code)}</div></div>
      </div></td>
      <td>${esc(catalogName(series, p.series))}</td>
      <td class="catalog-spec-cell">${esc(p.spec.zh || p.spec.en || '—')}</td>
      <td>${esc((p.apps || []).map((a) => a.zh || a.en).filter(Boolean).join(' · ') || '—')}</td>
      <td>${esc(p.sort)}</td><td>${catalogStatus(p.status)}</td>
      <td class="actions"><button class="mini" data-edit="${esc(p.id)}">编辑</button><button class="mini" data-toggle="${esc(p.id)}" data-status="${p.status === '下架' ? '上架' : '下架'}">${p.status === '下架' ? '上架' : '下架'}</button><button class="mini danger" data-del="${esc(p.id)}">删除</button></td>
    </tr>`).join('')}</tbody></table></div>`;
    host.querySelectorAll('[data-edit]').forEach((button) => {
      button.onclick = () => openCatalogProductForm(c, products.find((p) => p.id === button.dataset.edit), catalog);
    });
    host.querySelectorAll('[data-toggle]').forEach((button) => {
      button.onclick = async () => {
        button.disabled = true;
        try {
          await api(`/api/admin/catalog/products/${button.dataset.toggle}`, { method: 'PUT', body: { 上架状态: button.dataset.status } });
          toast(button.dataset.status === '上架' ? '产品已上架，官网将自动更新' : '产品已下架');
          renderCatalogProducts(c);
        } catch (e) { toast(e.message, true); button.disabled = false; }
      };
    });
    host.querySelectorAll('[data-del]').forEach((button) => {
      button.onclick = async () => {
        const product = products.find((p) => p.id === button.dataset.del);
        if (!confirm(`确认删除「${product ? product.name.zh : '该产品'}」？如只是暂不展示，建议使用下架。`)) return;
        try { await api(`/api/admin/catalog/products/${button.dataset.del}`, { method: 'DELETE' }); toast('产品已删除'); renderCatalogProducts(c); }
        catch (e) { toast(e.message, true); }
      };
    });
  }
  seriesFilter.onchange = () => { state.catalogSeriesFilter = seriesFilter.value; renderList(); };
  statusFilter.onchange = () => { state.catalogStatusFilter = statusFilter.value; renderList(); };
  searchFilter.oninput = () => { state.catalogSearch = searchFilter.value; renderList(); };
  document.getElementById('catalog-prod-new').onclick = () => openCatalogProductForm(c, null, catalog);
  renderList();
}

async function openCatalogProductForm(c, product, catalog) {
  const series = catalog.series || [];
  if (!series.length) { toast('请先创建一个产品系列', true); return; }
  const p = product || {
    series: state.catalogSeriesFilter && state.catalogSeriesFilter !== '全部' ? state.catalogSeriesFilter : series[0].id,
    name: {}, label: {}, temp: {}, spec: {}, ing: {}, store: {}, look: {}, flavor: {}, apps: [],
    colors: ['#4C1050', '#2A0726'], sort: (catalog.products || []).length * 10 + 10, status: '上架', img: '',
  };
  const card = document.getElementById('catalog-prod-form-card');
  const host = document.getElementById('catalog-prod-form-host');
  const text = (label, key, value, required) => `<label>${label}${required ? ' *' : ''}<input name="${key}" value="${esc(value || '')}" ${required ? 'required' : ''} /></label>`;
  const area = (label, key, value, rows = 2) => `<label>${label}<textarea name="${key}" rows="${rows}">${esc(value || '')}</textarea></label>`;
  card.classList.remove('hidden');
  host.innerHTML = `<div class="catalog-form-title">${product ? `编辑产品 · ${esc(product.code)}` : '新建产品'}</div>
    <form class="form-grid catalog-form" id="catalog-prod-form">
      <label>所属系列 *<select name="系列编码" required>${series.map((s) => `<option value="${esc(s.id)}" ${s.id === p.series ? 'selected' : ''}>${esc(s.name.zh || s.name.en || s.id)}${s.status === '下架' ? '（已下架）' : ''}</option>`).join('')}</select></label>
      ${text('产品中文名称', '中文名称', p.name.zh, true)}
      ${text('产品英文名称', '英文名称', p.name.en)}
      ${text('中文分类标签', '中文标签', p.label.zh)}
      ${text('英文分类标签', '英文标签', p.label.en)}
      ${text('中文储运标签', '中文储运', p.temp.zh)}
      ${text('英文储运标签', '英文储运', p.temp.en)}
      <label>排序（越小越靠前）<input name="排序" type="number" value="${esc(p.sort)}" /></label>
      <label>上架状态<select name="上架状态"><option ${p.status !== '下架' ? 'selected' : ''}>上架</option><option ${p.status === '下架' ? 'selected' : ''}>下架</option></select></label>
      <label>主色<input name="主色" type="color" value="${esc(p.colors[0] || '#4C1050')}" /></label>
      <label>辅色<input name="辅色" type="color" value="${esc(p.colors[1] || '#2A0726')}" /></label>
      <div class="sales-col-span catalog-image-editor">
        <div class="catalog-image-preview-wrap"><img id="catalog-image-preview" class="catalog-image-preview ${p.img ? '' : 'hidden'}" src="${esc(p.img || '')}" alt="产品竖图预览" /><span id="catalog-image-empty" class="catalog-image-preview catalog-image-empty ${p.img ? 'hidden' : ''}">3:4<br/>竖图预览</span></div>
        <div class="catalog-image-controls"><label>产品图片（从本地上传，JPG / PNG / WebP，≤5MB）<input type="file" id="catalog-image-file" accept="image/jpeg,image/png,image/webp" /></label><p class="muted">建议使用清晰竖图；横图会按 3:4 居中裁切，不会拉伸变形。点击「保存产品」后自动上传并替换官网图片。</p></div>
      </div>
      ${area('中文规格', '中文规格', p.spec.zh)}
      ${area('英文规格', '英文规格', p.spec.en)}
      ${area('中文配料', '中文配料', p.ing.zh)}
      ${area('英文配料', '英文配料', p.ing.en)}
      ${area('中文贮存', '中文贮存', p.store.zh)}
      ${area('英文贮存', '英文贮存', p.store.en)}
      ${area('中文观感', '中文观感', p.look.zh)}
      ${area('英文观感', '英文观感', p.look.en)}
      ${area('中文风味', '中文风味', p.flavor.zh)}
      ${area('英文风味', '英文风味', p.flavor.en)}
      <label class="sales-col-span">应用方向（每行一条，格式：中文 | English）<textarea name="应用方向" rows="4" placeholder="现制饮品 | Beverages&#10;巴西莓碗 | Açaí bowls">${esc(catalogAppsText(p.apps))}</textarea></label>
    </form>
    <div class="form-actions"><button class="btn btn-primary" id="catalog-prod-save">保存产品</button><button class="btn btn-ghost" id="catalog-prod-cancel">取消</button></div><div id="catalog-prod-err" class="err"></div>`;
  const form = document.getElementById('catalog-prod-form');
  const fileInput = document.getElementById('catalog-image-file');
  const preview = document.getElementById('catalog-image-preview');
  const empty = document.getElementById('catalog-image-empty');
  let previewUrl = '';
  fileInput.onchange = () => {
    const file = fileInput.files && fileInput.files[0];
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = ''; }
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      fileInput.value = '';
      toast('产品图片不能超过 5MB', true);
      return;
    }
    previewUrl = URL.createObjectURL(file);
    preview.src = previewUrl;
    preview.classList.remove('hidden');
    empty.classList.add('hidden');
  };
  document.getElementById('catalog-prod-cancel').onclick = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    card.classList.add('hidden');
  };
  document.getElementById('catalog-prod-save').onclick = async () => {
    const body = Object.fromEntries(new FormData(form).entries());
    delete body['主图'];
    body['排序'] = Number(body['排序']) || 0;
    body['应用方向'] = catalogAppsFromText(body['应用方向']);
    const err = document.getElementById('catalog-prod-err');
    if (!body['中文名称'].trim()) { err.textContent = '请填写产品中文名称'; return; }
    const button = document.getElementById('catalog-prod-save');
    button.disabled = true; err.textContent = '';
    try {
      const saved = await api(product ? `/api/admin/catalog/products/${product.id}` : '/api/admin/catalog/products', { method: product ? 'PUT' : 'POST', body });
      const file = fileInput.files && fileInput.files[0];
      if (file) {
        const targetId = product ? product.id : saved.id;
        await uploadCatalogImage(targetId, file);
        toast('产品已保存，图片已上传');
      } else {
        toast('产品已保存，官网目录已更新');
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      invalidateApiCache();
      card.classList.add('hidden');
      renderCatalogProducts(c);
    } catch (e) { err.textContent = e.message; button.disabled = false; }
  };
  if (card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// 产品图片本地上传：直接发送文件字节流（不带 JSON 包装），服务端校验后存入飞书附件
async function uploadCatalogImage(productId, file) {
  let res;
  try {
    res = await fetch(`/api/admin/catalog/products/${productId}/image?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': file.type || 'application/octet-stream', Authorization: 'Bearer ' + state.token },
      body: file,
    });
  } catch (e) { throw new Error('图片上传失败：网络异常'); }
  if (res.status === 401) { logout(); throw new Error('登录已过期，请重新登录'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || '图片上传失败');
  return data;
}

async function renderCatalogSeries(c) {
  c.innerHTML = `<h2>系列管理</h2><div class="card">
    <div class="grid-head"><div><b>官网产品系列</b><span class="muted">调整系列名称、说明、显示顺序与上下架；下架系列会同时隐藏其中产品</span></div><div class="grid-tools"><button class="btn btn-primary" id="catalog-series-new">＋ 新建系列</button><button class="btn btn-ghost" id="catalog-series-products">管理产品</button></div></div>
    <div class="catalog-help">系列编码用于关联产品，创建后不可修改。排序数字越小，官网位置越靠前。</div>
    <div id="catalog-series-host" class="muted">加载中…</div></div>
    <div class="card hidden" id="catalog-series-form-card"><div id="catalog-series-form-host"></div></div>`;
  let catalog;
  try { catalog = await api('/api/admin/catalog'); } catch (e) { document.getElementById('catalog-series-host').innerHTML = `<span class="err">${esc(e.message)}</span>`; return; }
  const rows = catalog.series || [];
  const products = catalog.products || [];
  const host = document.getElementById('catalog-series-host');
  host.innerHTML = rows.length ? `<div class="table-scroll"><table><thead><tr><th>系列</th><th>编码</th><th>说明</th><th>产品数</th><th>排序</th><th>状态</th><th>操作</th></tr></thead><tbody>${rows.map((s) => `<tr>
    <td><div class="catalog-series-cell"><span class="catalog-series-color" style="background:${esc(s.colors[0])}"></span><div><b>${esc(s.name.zh)}</b><div class="muted">${esc(s.name.en)}</div></div></div></td>
    <td>${esc(s.id)}</td><td class="catalog-series-desc">${esc(s.desc.zh || '—')}</td><td>${products.filter((p) => p.series === s.id).length}</td><td>${esc(s.sort)}</td><td>${catalogStatus(s.status)}</td>
    <td class="actions"><button class="mini" data-edit="${esc(s.recordId)}">编辑</button><button class="mini" data-toggle="${esc(s.recordId)}" data-status="${s.status === '下架' ? '上架' : '下架'}">${s.status === '下架' ? '上架' : '下架'}</button><button class="mini danger" data-del="${esc(s.recordId)}">删除</button></td>
  </tr>`).join('')}</tbody></table></div>` : '<div class="empty">还没有系列，请先新建</div>';
  document.getElementById('catalog-series-new').onclick = () => openCatalogSeriesForm(c, null, rows);
  document.getElementById('catalog-series-products').onclick = () => { state.view = 'catalog_products'; renderApp(); };
  host.querySelectorAll('[data-edit]').forEach((button) => { button.onclick = () => openCatalogSeriesForm(c, rows.find((s) => s.recordId === button.dataset.edit), rows); });
  host.querySelectorAll('[data-toggle]').forEach((button) => {
    button.onclick = async () => {
      try { await api(`/api/admin/catalog/series/${button.dataset.toggle}`, { method: 'PUT', body: { 上架状态: button.dataset.status } }); toast('系列状态已更新'); renderCatalogSeries(c); }
      catch (e) { toast(e.message, true); }
    };
  });
  host.querySelectorAll('[data-del]').forEach((button) => {
    button.onclick = async () => {
      if (!confirm('确认删除该空系列？有关联产品时无法删除。')) return;
      try { await api(`/api/admin/catalog/series/${button.dataset.del}`, { method: 'DELETE' }); toast('系列已删除'); renderCatalogSeries(c); }
      catch (e) { toast(e.message, true); }
    };
  });
}

function openCatalogSeriesForm(c, series, allSeries) {
  const s = series || { id: '', name: {}, desc: {}, eyebrow: '', colors: ['#2E5B32', '#17301A'], sort: (allSeries.length + 1) * 10, status: '上架' };
  const card = document.getElementById('catalog-series-form-card');
  const host = document.getElementById('catalog-series-form-host');
  card.classList.remove('hidden');
  host.innerHTML = `<div class="catalog-form-title">${series ? `编辑系列 · ${esc(series.id)}` : '新建系列'}</div>
    <form class="form-grid" id="catalog-series-form">
      <label>系列编码 *<input name="系列编码" value="${esc(s.id)}" ${series ? 'readonly' : ''} placeholder="如 raw、powder" required /></label>
      <label>排序<input name="排序" type="number" value="${esc(s.sort)}" /></label>
      <label>中文名称 *<input name="中文名称" value="${esc(s.name.zh || '')}" required /></label>
      <label>英文名称<input name="英文名称" value="${esc(s.name.en || '')}" /></label>
      <label>英文眉题<input name="英文标题" value="${esc(s.eyebrow || '')}" placeholder="INDUSTRIAL INGREDIENTS" /></label>
      <label>上架状态<select name="上架状态"><option ${s.status !== '下架' ? 'selected' : ''}>上架</option><option ${s.status === '下架' ? 'selected' : ''}>下架</option></select></label>
      <label>主色<input name="主色" type="color" value="${esc(s.colors[0])}" /></label><label>辅色<input name="辅色" type="color" value="${esc(s.colors[1])}" /></label>
      <label class="sales-col-span">中文说明<textarea name="中文描述" rows="3">${esc(s.desc.zh || '')}</textarea></label>
      <label class="sales-col-span">英文说明<textarea name="英文描述" rows="3">${esc(s.desc.en || '')}</textarea></label>
    </form><div class="form-actions"><button class="btn btn-primary" id="catalog-series-save">保存系列</button><button class="btn btn-ghost" id="catalog-series-cancel">取消</button></div><div class="err" id="catalog-series-err"></div>`;
  document.getElementById('catalog-series-cancel').onclick = () => card.classList.add('hidden');
  document.getElementById('catalog-series-save').onclick = async () => {
    const body = Object.fromEntries(new FormData(document.getElementById('catalog-series-form')).entries());
    body['排序'] = Number(body['排序']) || 0;
    const button = document.getElementById('catalog-series-save');
    button.disabled = true;
    try {
      await api(series ? `/api/admin/catalog/series/${series.recordId}` : '/api/admin/catalog/series', { method: series ? 'PUT' : 'POST', body });
      toast('系列已保存'); card.classList.add('hidden'); renderCatalogSeries(c);
    } catch (e) { document.getElementById('catalog-series-err').textContent = e.message; button.disabled = false; }
  };
  if (card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- 氧芙商城（商品 / 订单 / 客户） ----------
function shopMoney(n) { return '¥' + (Number(n) || 0).toFixed(2); }
function shopStatusBadge(s) {
  const cls = s === '已取消' ? 'badge-err' : (s === '待付款' || s === '待确认收款') ? 'badge-warn' : 'badge';
  return `<span class="${cls}">${esc(s)}</span>`;
}
// 阶梯价输入：「起订量,单价[,客户等级]」每行一档，空行忽略
function parseShopTierInput(txt) {
  return String(txt || '').split(/\n/).map((l) => l.trim()).filter(Boolean).map((line) => {
    const m = line.split(/[,，\s]+/).filter(Boolean);
    return { min: Number(m[0]) || 1, price: Number(m[1]) || 0, level: (m[2] || '').trim() };
  }).filter((t) => t.price > 0);
}

async function renderShopProducts(c) {
  c.innerHTML = `<h2>商城商品</h2>
    <div class="card">
      <div class="grid-head">
        <div><b>商品列表</b><span class="muted">前台 /shop 展示、阶梯价与上架状态在此维护</span></div>
        <div class="grid-tools">
          <button class="btn btn-primary" id="shop-prod-new">＋ 新建商品</button>
          <a class="btn btn-ghost" href="/shop" target="_blank" rel="noopener">打开商城</a>
        </div>
      </div>
      <div id="shop-prod-host" class="muted">加载中…</div>
    </div>
    <div class="card hidden" id="shop-prod-form-card"><div id="shop-prod-form-host"></div></div>`;
  let rows = [];
  try { rows = await api('/api/admin/shop/products'); } catch (e) {
    document.getElementById('shop-prod-host').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  const host = document.getElementById('shop-prod-host');
  if (!rows.length) {
    host.innerHTML = '<div class="empty">还没有商品，点击「新建商品」添加第一款主推产品</div>';
  } else {
    let html = '<div class="table-scroll"><table><thead><tr><th>商品</th><th>分类</th><th>规格 / 包装</th><th>起订量</th><th>阶梯价</th><th>状态</th><th>排序</th><th>操作</th></tr></thead><tbody>';
    for (const p of rows) {
      const tiers = (p.tiers || []).map((t) => `${t.min}${esc(p.unit || '')}→${shopMoney(t.price)}`).join('；') || '<span class="muted">未设置</span>';
      const on = (p.status || '上架') === '上架';
      html += `<tr>
        <td><div style="display:flex;gap:8px;align-items:center">
          ${p.image ? `<img src="${esc(p.image)}" alt="" style="width:38px;height:38px;object-fit:cover;border-radius:6px" onerror="this.style.display='none'"/>` : ''}
          <div><div>${esc(p.name)}</div><div class="muted" style="font-size:11px">${esc(p.code)} · ${esc(p.unit || '')}</div></div>
        </div></td>
        <td>${esc(p.category || '—')}</td>
        <td>${esc([p.spec, p.pack].filter(Boolean).join(' / ') || '—')}</td>
        <td>${esc(p.minQty)}${esc(p.unit || '')}</td>
        <td style="font-size:12px">${tiers}</td>
        <td><span class="badge">${esc(p.status || '上架')}</span></td>
        <td>${esc(p.sort || 0)}</td>
        <td class="actions">
          <button class="mini" data-edit="${p.id}">编辑</button>
          <button class="mini" data-toggle="${p.id}" data-status="${on ? '下架' : '上架'}">${on ? '下架' : '上架'}</button>
          <button class="mini danger" data-del="${p.id}">删除</button>
        </td></tr>`;
    }
    html += '</tbody></table></div>';
    host.innerHTML = html;
    host.querySelectorAll('[data-edit]').forEach((b) => {
      b.onclick = () => {
        const p = rows.find((x) => x.id === b.dataset.edit);
        if (p) openShopProductForm(c, p);
      };
    });
    host.querySelectorAll('[data-toggle]').forEach((b) => {
      b.onclick = async () => {
        try {
          await api(`/api/admin/shop/products/${b.dataset.toggle}`, { method: 'PUT', body: { 上架状态: b.dataset.status } });
          toast(b.dataset.status === '上架' ? '已上架' : '已下架');
          renderShopProducts(c);
        } catch (e) { toast(e.message, true); }
      };
    });
    host.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => {
        if (!confirm('确认删除该商品？对应的阶梯价也会一并删除。')) return;
        try { await api(`/api/admin/shop/products/${b.dataset.del}`, { method: 'DELETE' }); toast('已删除'); renderShopProducts(c); } catch (e) { toast(e.message, true); }
      };
    });
  }
  document.getElementById('shop-prod-new').onclick = () => openShopProductForm(c, null);
}

function openShopProductForm(c, p) {
  const card = document.getElementById('shop-prod-form-card');
  const host = document.getElementById('shop-prod-form-host');
  const f = p || {};
  const tiers = (f.tiers || []).map((t) => `${t.min},${t.price}${t.level ? ',' + t.level : ''}`).join('\n');
  const selling = (f.selling || []).join('\n');
  const opt = (val, cur) => `<option value="${esc(val)}" ${String(cur) === val ? 'selected' : ''}>${esc(val)}</option>`;
  card.classList.remove('hidden');
  host.innerHTML = `<div style="font-weight:600;margin-bottom:10px">${p ? '编辑商品 · ' + esc(p.code) : '新建商品'}</div>
    <form class="form-grid" id="shop-prod-form">
      <label>商品名称<input name="商品名称" value="${esc(f.name || '')}" placeholder="如 巴西莓浆 14%" /></label>
      <label>分类<input name="分类" value="${esc(f.category || '')}" placeholder="如 冷冻原浆 / 冻干粉" /></label>
      <label>产品规格<input name="规格" value="${esc(f.spec || '')}" placeholder="如 1.02kg/包" /></label>
      <label>包装<input name="包装" value="${esc(f.pack || '')}" placeholder="如 40包/袋" /></label>
      <label>计价单位<input name="数量单位" value="${esc(f.unit || '')}" placeholder="袋 / 包 / 箱" /></label>
      <label>起订量<input name="起订量" type="number" min="1" value="${esc(f.minQty || 1)}" /></label>
      <label>排序（越小越靠前）<input name="排序" type="number" value="${esc(f.sort || 0)}" /></label>
      <label>上架状态<select name="上架状态">${opt('上架', f.status || '上架')}${opt('下架', f.status || '上架')}</select></label>
      <label>库存显示<select name="库存显示">${opt('自动', f.stockMode || '自动')}${opt('现货', f.stockMode || '自动')}${opt('预订', f.stockMode || '自动')}</select></label>
      <label class="sales-col-span">主图地址（/assets/xxx.jpg 或 https://…）<input name="主图" value="${esc(f.image || '')}" /></label>
      <label class="sales-col-span">卖点（每行一条）<textarea name="卖点" rows="3">${esc(selling)}</textarea></label>
      <label class="sales-col-span">商品简介<textarea name="简介" rows="3">${esc(f.intro || '')}</textarea></label>
      <label class="sales-col-span">阶梯价（每行「起订量,单价」，可加第三列客户等级；留空表示未定价）<textarea name="价格" rows="3" placeholder="1,120&#10;50,108&#10;200,96">${esc(tiers)}</textarea></label>
    </form>
    <div class="form-actions"><button class="btn btn-primary" id="shop-prod-save">保存</button><button class="btn btn-ghost" id="shop-prod-cancel">取消</button></div>
    <div id="shop-prod-err" class="err"></div>`;
  if (card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  document.getElementById('shop-prod-cancel').onclick = () => card.classList.add('hidden');
  document.getElementById('shop-prod-save').onclick = async () => {
    const form = document.getElementById('shop-prod-form');
    const val = (name) => form.querySelector(`[name="${name}"]`).value.trim();
    const errEl = document.getElementById('shop-prod-err');
    errEl.textContent = '';
    const body = {
      商品名称: val('商品名称'),
      分类: val('分类'),
      规格: val('规格'),
      包装: val('包装'),
      数量单位: val('数量单位'),
      起订量: Number(val('起订量')) || 1,
      排序: Number(val('排序')) || 0,
      上架状态: val('上架状态'),
      库存显示: val('库存显示'),
      主图: val('主图'),
      卖点: val('卖点'),
      简介: val('简介'),
      价格: parseShopTierInput(val('价格')),
    };
    if (!body['商品名称']) { errEl.textContent = '请填写商品名称'; return; }
    if (!body['数量单位']) { errEl.textContent = '请填写计价单位'; return; }
    const btn = document.getElementById('shop-prod-save');
    btn.disabled = true;
    try {
      if (p) await api(`/api/admin/shop/products/${p.id}`, { method: 'PUT', body });
      else await api('/api/admin/shop/products', { method: 'POST', body });
      toast(p ? '已保存' : '已新建商品');
      card.classList.add('hidden');
      renderShopProducts(c);
    } catch (e) {
      errEl.textContent = e.message;
      btn.disabled = false;
    }
  };
}

async function renderShopOrders(c) {
  const filter = state.shopOrderFilter || '全部';
  c.innerHTML = `<h2>商城订单</h2>
    <div class="card">
      <div class="grid-head">
        <div><b>订单列表</b><span class="muted">确认收款 → 转发货（进入待处理发货需求）→ 发货 → 标记完成</span></div>
        <div class="grid-tools">
          <select id="shop-order-filter" style="padding:7px 10px;border:1px solid #d1d5db;border-radius:6px">
            ${['全部', '待付款', '待确认收款', '已付款', '已发货', '已完成', '已取消'].map((s) => `<option value="${s}" ${s === filter ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
          <button class="btn btn-ghost" id="shop-order-refresh">刷新</button>
        </div>
      </div>
      <div id="shop-order-host" class="muted">加载中…</div>
    </div>`;
  document.getElementById('shop-order-filter').onchange = (e) => { state.shopOrderFilter = e.target.value; renderShopOrders(c); };
  document.getElementById('shop-order-refresh').onclick = () => renderShopOrders(c);
  let rows = [];
  try { rows = await api('/api/admin/shop/orders', { noCache: true }); } catch (e) {
    document.getElementById('shop-order-host').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  const list = filter === '全部' ? rows : rows.filter((o) => o.status === filter);
  const host = document.getElementById('shop-order-host');
  if (!list.length) { host.innerHTML = `<div class="empty">${filter === '全部' ? '暂无商城订单' : '该状态下暂无订单'}</div>`; return; }
  const open = state.shopOrderOpen || '';
  let html = '<div class="table-scroll"><table><thead><tr><th>订单号</th><th>客户</th><th>商品摘要</th><th>金额</th><th>状态</th><th>下单时间</th><th>操作</th></tr></thead><tbody>';
  for (const o of list) {
    const time = o.createdAt ? String(o.createdAt).replace('T', ' ').slice(0, 16) : '';
    html += `<tr>
      <td>${esc(o.no)}</td>
      <td>${esc(o.company)}<div class="muted" style="font-size:11px">${esc(o.contact)} ${esc(o.phone)}</div></td>
      <td style="max-width:240px;font-size:12px">${esc(o.summary)}</td>
      <td>${shopMoney(o.total)}</td>
      <td>${shopStatusBadge(o.status)}</td>
      <td>${esc(time)}</td>
      <td class="actions">${shopOrderActions(o)}</td></tr>`;
    if (open === o.id) {
      const items = (o.items || []).map((it) => `<div style="font-size:12px">${esc(it.name)}　${esc(it.qty)}${esc(it.unit || '')} × ${shopMoney(it.price)} = ${shopMoney(it.subtotal)}</div>`).join('');
      html += `<tr><td colspan="7" style="background:#fafafa">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px 24px;font-size:12.5px">
          <div><b>商品明细</b>${items || '<div class="muted">无</div>'}</div>
          <div>
            <div>收货人：${esc(o.contact)} ${esc(o.phone)}</div>
            <div>收货地址：${esc(o.address)}</div>
            ${o.note ? `<div>客户备注：${esc(o.note)}</div>` : ''}
            <div>付款水单：${o.hasProof ? `<a href="/api/admin/shop/orders/${o.id}/proof" target="_blank" rel="noopener">${esc(o.proofFileName || '查看水单')}</a>` : '<span class="muted">未上传</span>'}</div>
            ${o.paidAt ? `<div>确认收款时间：${esc(String(o.paidAt).replace('T', ' ').slice(0, 16))}</div>` : ''}
            ${o.shipNo ? `<div>发货单号：${esc(o.shipNo)}</div>` : ''}
          </div>
        </div></td></tr>`;
    }
  }
  html += '</tbody></table></div>';
  host.innerHTML = html;
  const reload = () => renderShopOrders(c);
  host.querySelectorAll('[data-detail]').forEach((b) => {
    b.onclick = () => { state.shopOrderOpen = state.shopOrderOpen === b.dataset.detail ? '' : b.dataset.detail; reload(); };
  });
  host.querySelectorAll('[data-pay]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('确认已收到该客户的货款？确认后可转发货。')) return;
      try { await api(`/api/admin/shop/orders/${b.dataset.pay}/confirm-payment`, { method: 'POST' }); toast('已确认收款'); reload(); } catch (e) { toast(e.message, true); }
    };
  });
  host.querySelectorAll('[data-ship]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('确认转发货？将按商品明细生成发货申请，可在「待处理发货需求」中处理。')) return;
      try { const r = await api(`/api/admin/shop/orders/${b.dataset.ship}/ship`, { method: 'POST' }); toast('已转发货：' + (r['发货单号'] || '')); reload(); } catch (e) { toast(e.message, true); }
    };
  });
  host.querySelectorAll('[data-finish]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('确认该订单已完成（客户已收货）？')) return;
      try { await api(`/api/admin/shop/orders/${b.dataset.finish}/finish`, { method: 'POST' }); toast('已标记完成'); reload(); } catch (e) { toast(e.message, true); }
    };
  });
  host.querySelectorAll('[data-cancel]').forEach((b) => {
    b.onclick = async () => {
      const note = window.prompt('请填写取消原因（可留空）：', '') || '';
      try { await api(`/api/admin/shop/orders/${b.dataset.cancel}/cancel`, { method: 'POST', body: { 备注: note } }); toast('已取消'); reload(); } catch (e) { toast(e.message, true); }
    };
  });
}
function shopOrderActions(o) {
  let h = `<button class="mini" data-detail="${o.id}">${state.shopOrderOpen === o.id ? '收起' : '详情'}</button>`;
  if (o.status === '待付款' || o.status === '待确认收款') h += `<button class="mini" data-pay="${o.id}">确认收款</button>`;
  if (o.status === '已付款') h += `<button class="mini" data-ship="${o.id}">转发货</button>`;
  if (o.status === '已发货') h += `<button class="mini" data-finish="${o.id}">标记完成</button>`;
  if (o.status !== '已发货' && o.status !== '已完成' && o.status !== '已取消') h += `<button class="mini danger" data-cancel="${o.id}">取消</button>`;
  return h;
}

async function renderShopCustomers(c) {
  c.innerHTML = `<h2>商城客户</h2>
    <div class="card">
      <div class="grid-head">
        <div><b>客户与审核</b><span class="muted">注册申请需审核通过后才能登录、查看价格并下单</span></div>
        <div class="grid-tools"><button class="btn btn-ghost" id="shop-cust-refresh">刷新</button></div>
      </div>
      <div id="shop-cust-host" class="muted">加载中…</div>
    </div>`;
  document.getElementById('shop-cust-refresh').onclick = () => renderShopCustomers(c);
  let rows = [];
  try { rows = await api('/api/admin/shop/customers', { noCache: true }); } catch (e) {
    document.getElementById('shop-cust-host').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  const host = document.getElementById('shop-cust-host');
  if (!rows.length) { host.innerHTML = '<div class="empty">暂无商城客户，客户可在 /shop 页面自助注册</div>'; return; }
  const levels = ['普通', 'VIP', '战略客户'];
  let html = '<div class="table-scroll"><table><thead><tr><th>公司</th><th>联系人</th><th>手机号</th><th>客户等级</th><th>审核状态</th><th>注册时间</th><th>操作</th></tr></thead><tbody>';
  for (const x of rows) {
    const st = x.status || '待审核';
    const badge = st === '已通过' ? 'badge' : st === '已驳回' ? 'badge-err' : 'badge-warn';
    const time = x.createdAt ? String(x.createdAt).replace('T', ' ').slice(0, 16) : '';
    html += `<tr>
      <td>${esc(x.company)}<div class="muted" style="font-size:11px">${esc(x.code)}${x.license ? ' · ' + esc(x.license) : ''}</div></td>
      <td>${esc(x.contact)}</td>
      <td>${esc(x.phone)}</td>
      <td><select data-level="${x.id}" style="padding:5px 8px;border:1px solid #d1d5db;border-radius:6px;font-size:12px">
        ${levels.map((l) => `<option value="${l}" ${l === (x.level || '普通') ? 'selected' : ''}>${l}</option>`).join('')}
      </select></td>
      <td><span class="${badge}">${esc(st)}</span></td>
      <td>${esc(time)}</td>
      <td class="actions">
        ${st !== '已通过' ? `<button class="mini" data-approve="${x.id}">通过</button>` : ''}
        ${st !== '已驳回' ? `<button class="mini danger" data-reject="${x.id}">驳回</button>` : ''}
        <button class="mini" data-pwd="${x.id}">重置密码</button>
      </td></tr>`;
  }
  html += '</tbody></table></div>';
  host.innerHTML = html;
  const reload = () => renderShopCustomers(c);
  host.querySelectorAll('[data-approve]').forEach((b) => {
    b.onclick = async () => {
      try { await api(`/api/admin/shop/customers/${b.dataset.approve}/approve`, { method: 'POST', body: {} }); toast('已通过审核'); reload(); } catch (e) { toast(e.message, true); }
    };
  });
  host.querySelectorAll('[data-reject]').forEach((b) => {
    b.onclick = async () => {
      const note = window.prompt('请填写驳回原因（可留空）：', '') || '';
      try { await api(`/api/admin/shop/customers/${b.dataset.reject}/reject`, { method: 'POST', body: { 备注: note } }); toast('已驳回'); reload(); } catch (e) { toast(e.message, true); }
    };
  });
  host.querySelectorAll('[data-level]').forEach((s) => {
    s.onchange = async () => {
      try { await api(`/api/admin/shop/customers/${s.dataset.level}`, { method: 'PUT', body: { 客户等级: s.value } }); toast('等级已更新为 ' + s.value); } catch (e) { toast(e.message, true); }
    };
  });
  host.querySelectorAll('[data-pwd]').forEach((b) => {
    b.onclick = async () => {
      const pwd = window.prompt('请输入新密码（至少 6 位）：', '');
      if (!pwd) return;
      try { await api(`/api/admin/shop/customers/${b.dataset.pwd}`, { method: 'PUT', body: { 新密码: pwd } }); toast('密码已重置'); } catch (e) { toast(e.message, true); }
    };
  });
}

// 启动
(async () => {
  const saved = localStorage.getItem('inv_user');
  if (state.token && saved) {
    try {
      state.user = JSON.parse(saved);
      const me = await api('/api/me');
      state.user = { username: me.username, role: me.role, display_name: me.display_name, perms: me.perms || [], is_super: !!me.is_super };
      localStorage.setItem('inv_user', JSON.stringify(state.user));
      renderApp();
      return;
    } catch (_) { /* 失效则走登录 */ }
  }
  logout();
})();

// ---------- 客户档案与跟进记录 ----------
const CRM_STATUS_OPTIONS = ['潜在', '跟进中', '已成交', '暂停'];
const CRM_LEVEL_OPTIONS = ['A', 'B', 'C'];
const CRM_WAY_OPTIONS = ['电话', '微信', '邮件', '拜访', '其他'];
const CRM_SOURCE_OPTIONS = ['官网索样', '商城客户', '展会', '转介绍', '自主开发', '其他'];
// 所在省份候选：与客户分布地图的省份简称一致，勾选后直接落到地图上
const CRM_PROVINCE_OPTIONS = [
  '北京', '天津', '河北', '山西', '内蒙古', '辽宁', '吉林', '黑龙江', '上海', '江苏', '浙江', '安徽',
  '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '广西', '海南', '重庆', '四川', '贵州',
  '云南', '西藏', '陕西', '甘肃', '青海', '宁夏', '新疆', '台湾', '香港', '澳门',
];
function crmCanEdit() { return hasPerm('crm_edit'); }
function crmOpts(list, current) {
  return list.map((v) => `<option ${String(v) === String(current || '') ? 'selected' : ''}>${esc(v)}</option>`).join('');
}
function crmStatusBadge(s) {
  const v = s || '潜在';
  const cls = v === '已成交' ? 'badge' : v === '暂停' ? 'badge-err' : v === '跟进中' ? 'badge-warn' : 'badge';
  return `<span class="${cls}">${esc(v)}</span>`;
}
// scope='own' 只取自己建档的客户（客户档案）；默认取全量（汇总页与跟进/项目选择器）
async function crmLoadAll(scope) {
  const custUrl = scope === 'own' ? '/api/crm/customers' : '/api/crm/customers/all';
  const [customers, followups, summary] = await Promise.all([
    api(custUrl), api('/api/crm/followups'), api('/api/crm/summary'),
  ]);
  return { customers, followups, summary };
}
function crmLatestMap(followups) {
  const latest = new Map();
  for (const r of followups) {
    const cur = latest.get(r.customer);
    if (!cur || String(r.date) > String(cur.date)) latest.set(r.customer, r);
  }
  return latest;
}
// 待跟进提醒：逾期用红色、今日用橙色，直接显示客户与下一步动作
function crmDueHtml(summary) {
  const due = (summary && summary.due) || [];
  if (!due.length) return '';
  const overdue = due.filter((d) => d.overdue);
  return `<div class="seal-banner" style="background:#fdf1ef;border-color:#f0c4bd">
    <div class="seal-title" style="color:#b3261e">待跟进提醒（${due.length}）${overdue.length ? ' · 已逾期 ' + overdue.length : ''}</div>
    <ul>${due.slice(0, 10).map((d) => `<li><b>${esc(d.customer)}</b><span class="seal-note">${esc(d.nextStep || d.content || '未填写下一步')}</span><span class="seal-meta">${d.overdue ? '逾期 ' : '计划 '}${esc(d.next)}${d.owner ? ' · ' + esc(d.owner) : ''}</span></li>`).join('')}</ul>
    ${due.length > 10 ? '<div class="muted" style="margin-top:6px">仅显示前 10 条，完整列表见「跟进记录」</div>' : ''}
  </div>`;
}
// ---------- 客户情况汇总：省份地图视图 + 表格视图 ----------
// 地图口径：纯色填充（有客户 / 暂无客户 / 已选中三档，不按数量渐变）；
// 点省份 → 右侧列出该省客户 → 再点客户展开详细信息（编辑仍走客户档案表单）
const CRM_OV_VIEW_KEY = 'crm_ov_view';
const crmOvState = {
  view: localStorage.getItem(CRM_OV_VIEW_KEY) === 'table' ? 'table' : 'map',
  province: '',
  customer: '',
};
// 省界 GeoJSON 只在地图视图才加载（约 150KB gzip），失败可重试
let chinaGeoPromise = null;
function loadChinaGeo() {
  if (!chinaGeoPromise) {
    chinaGeoPromise = fetch('/app/china.geo.json')
      .then((r) => {
        if (!r.ok) throw new Error(`省界数据加载失败（${r.status}）`);
        return r.json();
      })
      .catch((e) => { chinaGeoPromise = null; throw e; });
  }
  return chinaGeoPromise;
}
// 省界要素名（河北省 / 内蒙古自治区…）→ 简称（河北 / 内蒙古…），与后端 crmProvinceOf 同一口径
const CRM_PROVINCE_SPECIAL = {
  内蒙古自治区: '内蒙古', 广西壮族自治区: '广西', 西藏自治区: '西藏',
  宁夏回族自治区: '宁夏', 新疆维吾尔自治区: '新疆',
  香港特别行政区: '香港', 澳门特别行政区: '澳门',
};
function crmProvinceKeyOf(name) {
  const n = String(name || '').trim();
  if (!n) return '';
  if (CRM_PROVINCE_SPECIAL[n]) return CRM_PROVINCE_SPECIAL[n];
  return n.replace(/(省|市|自治区|特别行政区)$/, '');
}
// 墨卡托投影把省界多边形转 SVG path：视野按中国本土取（不把南海诸岛算进图幅，避免国土被压扁）
function crmProvincePaths(features, width) {
  const LON_MIN = 73.4;
  const LON_MAX = 135.2;
  const LAT_MIN = 17.6;
  const LAT_MAX = 53.7;
  const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
  const scale = width / (((LON_MAX - LON_MIN) * Math.PI) / 180);
  const yTop = mercY(LAT_MAX);
  const height = Math.round((yTop - mercY(LAT_MIN)) * scale);
  const px = (lon) => +((((lon - LON_MIN) * Math.PI) / 180) * scale).toFixed(1);
  const py = (lat) => +((yTop - mercY(lat)) * scale).toFixed(1);
  const provinces = [];
  for (const f of features) {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const parts = [];
    for (const poly of polys) {
      for (const ring of poly) {
        let x1 = Infinity; let x2 = -Infinity; let y1 = Infinity; let y2 = -Infinity;
        const pts = [];
        for (const pt of ring) {
          const x = px(pt[0]); const y = py(pt[1]);
          if (x < x1) x1 = x;
          if (x > x2) x2 = x;
          if (y < y1) y1 = y;
          if (y > y2) y2 = y;
          pts.push(`${x} ${y}`);
        }
        // 不足 1px 的零星小岛不画（省界整体轮廓不受影响）
        if (pts.length < 3 || (x2 - x1 < 1 && y2 - y1 < 1)) continue;
        parts.push(`M${pts.join('L')}Z`);
      }
    }
    if (!parts.length) continue;
    provinces.push({ key: crmProvinceKeyOf(f.properties.name), name: f.properties.name, d: parts.join('') });
  }
  return { width, height, provinces };
}
// 客户卡片：点击标题行展开详细信息（联系人 / 电话 / 地址 / 项目阶段 / 跟进等）
function crmOvCustomerHtml(x) {
  const detailRows = [
    ['客户类型', x.type], ['联系人', x.contact], ['联系电话', x.phone], ['邮箱', x.email],
    ['所在省份', x.province || '未标注（按地址识别）'], ['地址', x.address], ['客户来源', x.source], ['负责人', x.owner],
    ['项目数', String(x.projectCount || 0)], ['当前阶段', x.stage],
    ['最近跟进', x.lastFollow],
    ['下次跟进', x.nextFollow ? `${x.nextFollow}${x.nextStep ? ' · ' + x.nextStep : ''}` : ''],
    ['建档人', x.creatorName || x.creator],
    ['最后编辑', x.editor ? `${x.editor}${x.editedAt ? '（' + String(x.editedAt).slice(0, 10) + '）' : ''}` : ''],
    ['备注', x.note],
  ];
  const detail = detailRows.filter((r) => r[1])
    .map((r) => `<div class="crm-detail-row"><span class="crm-detail-k">${esc(r[0])}</span><span class="crm-detail-v">${esc(r[1])}</span></div>`).join('');
  return `<div class="crm-cust-item" data-cust="${esc(x.id)}">
    <button type="button" class="crm-cust-row">
      <span class="crm-cust-name">${esc(x.name)}</span>
      ${crmStatusBadge(x.status)}
      ${x.level ? `<span class="crm-level">${esc(x.level)} 级</span>` : ''}
      <span class="crm-cust-meta">${esc(x.creatorName || x.creator || '—')} · ${x.projectCount || 0} 个项目${x.stage ? ' · ' + esc(x.stage) : ''}${x.overdue ? ' · 跟进已逾期' : x.due ? ' · 今日待跟进' : ''}</span>
    </button>
    <div class="crm-cust-detail hidden">
      ${detail || '<div class="muted">暂无更多资料</div>'}
      <div class="crm-detail-actions">${crmCanEdit() ? `<button type="button" class="mini" data-edit="${esc(x.id)}">编辑客户</button>` : '<span class="muted">只读</span>'}</div>
    </div>
  </div>`;
}
function crmOvHighlight(host) {
  host.querySelectorAll('.crm-prov').forEach((p) => {
    p.classList.toggle('sel', !!crmOvState.province && p.getAttribute('data-prov') === crmOvState.province);
  });
}
function crmOvBindCustomerActions(c, side) {
  side.querySelectorAll('.crm-cust-row').forEach((btn) => {
    btn.onclick = () => {
      const item = btn.closest('.crm-cust-item');
      const detail = item.querySelector('.crm-cust-detail');
      const willOpen = detail.classList.contains('hidden');
      side.querySelectorAll('.crm-cust-detail').forEach((d) => d.classList.add('hidden'));
      side.querySelectorAll('.crm-cust-item').forEach((i) => i.classList.remove('open'));
      if (willOpen) { detail.classList.remove('hidden'); item.classList.add('open'); }
      crmOvState.customer = willOpen ? item.getAttribute('data-cust') : '';
    };
  });
  side.querySelectorAll('[data-edit]').forEach((b) => {
    b.onclick = async () => {
      try {
        const all = await api('/api/crm/customers/all');
        const hit = all.find((x) => x.id === b.getAttribute('data-edit'));
        if (!hit) { toast('客户不存在，请刷新后重试', true); return; }
        openCrmCustomerForm(c, hit, () => renderCrmOverview(c));
      } catch (e) { toast(e.message, true); }
    };
  });
}
// 右侧栏：未选省 → 各省客户数排行；已选省 → 该省客户列表 + 未标注省份兜底
function crmOvRenderSide(c, host, groups, unknown) {
  const side = host.querySelector('#crm-map-side');
  if (!side) return;
  const total = Array.from(groups.values()).reduce((n, a) => n + a.length, 0);
  const sel = crmOvState.province;
  if (!sel) {
    const rank = Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0])));
    side.innerHTML = `<div class="crm-side-head"><b>客户分布</b><span class="muted">共 ${total} 个客户 · ${rank.length} 个省份</span></div>
      <p class="crm-side-hint">点击左侧地图中的省份，查看该省客户；再点客户名称展开详细信息。</p>
      <div class="crm-side-list">${rank.map(([k, list]) => `<button type="button" class="crm-prov-row" data-goto="${esc(k)}"><span>${esc(k)}</span><b>${list.length}</b></button>`).join('')}</div>
      ${unknown.length ? `<div class="crm-side-foot"><button type="button" class="crm-prov-row" data-goto="__none__"><span>未标注省份</span><b>${unknown.length}</b></button></div>` : ''}`;
  } else {
    const isNone = sel === '__none__';
    const list = isNone ? unknown : (groups.get(sel) || []);
    side.innerHTML = `<div class="crm-side-head"><b>${esc(isNone ? '未标注省份' : sel)}</b><span class="muted">${list.length} 个客户</span><button type="button" class="mini" id="crm-side-clear">返回全部</button></div>
      ${isNone ? '<p class="crm-side-hint">这些客户没有勾选「所在省份」，地址里也识别不到省份；在客户档案里勾选省份后即可上图。</p>' : ''}
      ${list.length ? `<div class="crm-side-list">${list.map((x) => crmOvCustomerHtml(x)).join('')}</div>` : '<div class="empty">该省暂无客户</div>'}`;
  }
  side.querySelectorAll('[data-goto]').forEach((b) => {
    b.onclick = () => {
      crmOvState.province = b.getAttribute('data-goto');
      crmOvState.customer = '';
      crmOvHighlight(host);
      crmOvRenderSide(c, host, groups, unknown);
    };
  });
  const clear = side.querySelector('#crm-side-clear');
  if (clear) {
    clear.onclick = () => {
      crmOvState.province = '';
      crmOvState.customer = '';
      crmOvHighlight(host);
      crmOvRenderSide(c, host, groups, unknown);
    };
  }
  crmOvBindCustomerActions(c, side);
}
async function crmOvRenderMap(c, rows, host) {
  host.innerHTML = '<div class="muted">省界地图加载中…</div>';
  let geo;
  try { geo = await loadChinaGeo(); } catch (e) {
    host.innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  const features = (geo.features || []).filter((f) => f && f.geometry && f.properties && f.properties.name);
  const map = crmProvincePaths(features, 720);
  const groups = new Map();
  const unknown = [];
  for (const x of rows) {
    const key = x.province || '';
    if (!key) { unknown.push(x); continue; }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  // 客户改地址后原选中省份可能没有客户了，这里兜底回到总览
  if (crmOvState.province && crmOvState.province !== '__none__' && !groups.has(crmOvState.province)) crmOvState.province = '';
  const paths = map.provinces.map((p) => {
    const n = (groups.get(p.key) || []).length;
    const cls = `crm-prov${n ? ' has-cust' : ''}${crmOvState.province === p.key ? ' sel' : ''}`;
    return `<path class="${cls}" d="${p.d}" data-prov="${esc(p.key)}" data-name="${esc(p.name)}" data-count="${n}"></path>`;
  }).join('');
  host.innerHTML = `<div class="crm-map-grid">
    <div class="crm-map-canvas">
      <svg class="crm-map-svg" viewBox="0 0 ${map.width} ${map.height}" role="img" aria-label="中国客户分布地图">${paths}</svg>
      <div class="crm-map-tip hidden"></div>
      <div class="crm-map-legend">
        <span><i class="crm-dot crm-dot-cust"></i>有客户</span>
        <span><i class="crm-dot crm-dot-none"></i>暂无客户</span>
        <span><i class="crm-dot crm-dot-sel"></i>已选中</span>
      </div>
    </div>
    <div class="crm-map-side" id="crm-map-side"></div>
  </div>`;
  const canvas = host.querySelector('.crm-map-canvas');
  const tip = host.querySelector('.crm-map-tip');
  host.querySelectorAll('.crm-prov').forEach((p) => {
    p.addEventListener('mousemove', (ev) => {
      const box = canvas.getBoundingClientRect();
      tip.innerHTML = `<b>${esc(p.getAttribute('data-name'))}</b> · ${p.getAttribute('data-count')} 个客户`;
      tip.classList.remove('hidden');
      tip.style.left = `${ev.clientX - box.left + 14}px`;
      tip.style.top = `${ev.clientY - box.top + 12}px`;
    });
    p.addEventListener('mouseleave', () => tip.classList.add('hidden'));
    p.addEventListener('click', () => {
      const key = p.getAttribute('data-prov');
      crmOvState.province = crmOvState.province === key ? '' : key;
      crmOvState.customer = '';
      crmOvHighlight(host);
      crmOvRenderSide(c, host, groups, unknown);
    });
  });
  crmOvRenderSide(c, host, groups, unknown);
}
function crmOvRenderBody(c, payload) {
  const host = document.getElementById('crm-ov-host');
  if (!host) return;
  const rows = payload.rows || [];
  if (!rows.length) {
    host.innerHTML = '<div class="empty">还没有客户，请先到「客户档案」建档</div>';
    return;
  }
  crmOvRenderMap(c, rows, host);
}
// 客户情况汇总：全量客户 + 建档人 + 最后编辑人 + 项目进度，任何有编辑权的人都能二次编辑
async function renderCrmOverview(c) {
  c.innerHTML = `<h2>客户情况汇总</h2>
    <div class="card">
      <div class="grid-head">
        <div><b>全部客户与项目进度</b><span class="muted">客户档案按建档人归属，这里汇总全部客户；地图上点省份看该省客户，再点客户看详细信息</span></div>
        <div class="grid-tools" id="crm-ov-tools"></div>
      </div>
      <div id="crm-ov-stats" class="muted"></div>
      <div id="crm-ov-host" class="muted">加载中…</div>
    </div>
    <div class="card hidden" id="crm-cust-form-card"><div id="crm-cust-form-host"></div></div>`;
  let payload;
  try { payload = await api('/api/crm/overview'); } catch (e) {
    document.getElementById('crm-ov-host').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  const counts = payload.counts || {};
  const byStatus = counts.byStatus || {};
  const statusChips = CRM_STATUS_OPTIONS.map((s) => `<span class="crm-stage-chip">${esc(s)}<b>${byStatus[s] || 0}</b></span>`).join('');
  document.getElementById('crm-ov-stats').innerHTML = `<div class="crm-stage-strip">${statusChips}</div>
    <div class="muted" style="margin:8px 0 12px">共 ${counts.customers || 0} 个客户 · ${counts.projects || 0} 个项目 · 待跟进 ${counts.due || 0} 个${counts.overdue ? `（已逾期 ${counts.overdue}）` : ''}</div>`;
  const tools = document.getElementById('crm-ov-tools');
  // 只保留地图视图（表格视图已按需求移除）
  tools.innerHTML = `${crmCanEdit() ? '<button class="btn btn-ghost" id="crm-ov-jump">我的客户档案</button>' : ''}`;
  const jump = document.getElementById('crm-ov-jump');
  if (jump) jump.onclick = () => { state.view = 'crm_customers'; renderApp(); };
  crmOvRenderBody(c, payload);
}
async function renderCrmCustomers(c) {  c.innerHTML = `<h2>客户档案</h2>
    <div class="card">
      <div class="grid-head">
        <div><b>我的客户档案</b><span class="muted">这里只显示本账号建档的客户（建档人即项目发起人，客户跟着建档人走）；跨账号协作请看「客户情况汇总」</span></div>
        <div class="grid-tools"><button class="btn btn-ghost" id="crm-cust-auto">索样自动建档（待核实）</button>${crmCanEdit() ? '<button class="btn btn-primary" id="crm-cust-new">＋ 新建客户</button><button class="btn btn-ghost" id="crm-cust-jump">跟进记录</button>' : ''}</div>
      </div>
      <div id="crm-cust-due"></div>
      <div id="crm-cust-host" class="muted">加载中…</div>
    </div>
    <div class="card hidden" id="crm-cust-form-card"><div id="crm-cust-form-host"></div></div>
    <div class="card hidden" id="crm-follow-form-card"><div id="crm-follow-form-host"></div></div>`;
  let payload;
  try { payload = await crmLoadAll('own'); } catch (e) {
    document.getElementById('crm-cust-host').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  const { customers, followups, summary } = payload;
  document.getElementById('crm-cust-due').innerHTML = crmDueHtml(summary);
  const latest = crmLatestMap(followups);
  const host = document.getElementById('crm-cust-host');
  if (!customers.length) {
    host.innerHTML = '<div class="empty">还没有客户，点击「新建客户」开始建档</div>';
  } else {
    host.innerHTML = `<div class="table-scroll"><table><thead><tr><th>客户名称</th><th>类型</th><th>联系人</th><th>联系电话</th><th>等级</th><th>状态</th><th>负责人</th><th>最近跟进</th><th>下次跟进</th><th>操作</th></tr></thead><tbody>${customers.map((x) => {
      const last = latest.get(x.name);
      return `<tr>
        <td><b>${esc(x.name)}</b>${x.note ? `<div class="muted" style="font-size:11px">${esc(x.note)}</div>` : ''}</td>
        <td>${esc(x.type || '—')}</td>
        <td>${esc(x.contact || '—')}</td>
        <td>${esc(x.phone || '—')}</td>
        <td>${esc(x.level || '—')}</td>
        <td>${crmStatusBadge(x.status)}</td>
        <td>${esc(x.owner || '—')}</td>
        <td>${last ? esc(last.date) : '<span class="muted">未跟进</span>'}</td>
        <td>${last && last.next ? esc(last.next) : '<span class="muted">—</span>'}</td>
        <td class="actions"><button class="mini" data-follow="${esc(x.name)}">跟进</button>${crmCanEdit() ? `<button class="mini" data-edit="${esc(x.id)}">编辑</button><button class="mini danger" data-del="${esc(x.id)}">删除</button>` : ''}</td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
  }
  const autoBtn = document.getElementById('crm-cust-auto');
  if (autoBtn) autoBtn.onclick = () => openSampleAutoModal(c);
  if (crmCanEdit()) {
    const jump = document.getElementById('crm-cust-jump');
    if (jump) jump.onclick = () => { state.view = 'crm_followups'; renderApp(); };
    const newBtn = document.getElementById('crm-cust-new');
    if (newBtn) newBtn.onclick = () => openCrmCustomerForm(c, null);
  }
  host.querySelectorAll('[data-follow]').forEach((b) => {
    b.onclick = () => openCrmFollowForm(c, null, customers, b.dataset.follow);
  });
  host.querySelectorAll('[data-edit]').forEach((b) => {
    b.onclick = () => openCrmCustomerForm(c, customers.find((x) => x.id === b.dataset.edit));
  });
  host.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('确认删除该客户？存在跟进记录时无法删除。')) return;
      try { await api(`/api/crm/customers/${b.dataset.del}`, { method: 'DELETE' }); toast('客户已删除'); renderCrmCustomers(c); }
      catch (e) { toast(e.message, true); }
    };
  });
}
// 索样自动建档客户：待核实清单 + 一键清理（只清无跟进记录的）
async function openSampleAutoModal(c) {
  const mask = document.createElement('div');
  mask.className = 'modal-mask';
  mask.innerHTML = `<div class="modal" style="max-width:880px"><div class="modal-head"><strong>索样自动建档客户（待核实）</strong><button type="button" class="mini" data-close>✕</button></div>
    <div class="modal-body"><div class="muted">加载中…</div></div></div>`;
  document.body.appendChild(mask);
  const bodyEl = mask.querySelector('.modal-body');
  const close = () => mask.remove();
  mask.querySelector('[data-close]').onclick = close;
  mask.onclick = (e) => { if (e.target === mask) close(); };
  let list = [];
  try { list = await api('/api/crm/sample-auto'); } catch (e) { bodyEl.innerHTML = `<span class="err">${esc(e.message)}</span>`; return; }
  if (!list.length) { bodyEl.innerHTML = '<div class="empty">没有待核实的自动建档客户</div>'; return; }
  const removable = list.filter((x) => x.followCount === 0).length;
  const assignable = list.filter((x) => !x.creator && x.owner).length;
  bodyEl.innerHTML = `<p class="muted" style="margin:0 0 10px">这些客户由索样申请自动建档（来源=官网索样）。负责人能对上系统账号时，客户只出现在该负责人的「客户档案」里；对不上账号的暂时共享（所有人可见）。清理只删除<b>没有任何跟进记录</b>的客户，已跟进的真实客户会保留。</p>
    <div class="table-scroll"><table><thead><tr><th>客户名称</th><th>联系人</th><th>联系电话</th><th>负责人</th><th>可见范围</th><th>建档时间</th><th>跟进</th></tr></thead><tbody>
    ${list.map((x) => `<tr>
      <td><b>${esc(x.name)}</b>${x.unmatched ? '<div class="muted" style="font-size:11px">销售经理未匹配到账号，请核实</div>' : ''}</td>
      <td>${esc(x.contact || '—')}</td><td>${esc(x.phone || '—')}</td><td>${esc(x.owner || '—')}</td>
      <td>${x.creator ? '<span class="muted">仅负责人可见</span>' : '<span style="color:#b45309">共享（所有人可见）</span>'}</td>
      <td>${esc(String(x.createdAt || '').slice(0, 10) || '—')}</td><td>${x.followCount}</td>
    </tr>`).join('')}</tbody></table></div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-close>关闭</button>
      ${crmCanEdit() ? `<button type="button" class="btn btn-ghost" id="sample-auto-assign"${assignable ? '' : ' disabled'}>归属到负责人名下 ${assignable} 条</button>` : ''}
      ${crmCanEdit() ? `<button type="button" class="btn danger" id="sample-auto-clean"${removable ? '' : ' disabled'}>清理无跟进的 ${removable} 条</button>` : ''}
    </div>`;
  bodyEl.querySelectorAll('[data-close]').forEach((b) => { b.onclick = close; });
  const assign = bodyEl.querySelector('#sample-auto-assign');
  if (assign) assign.onclick = async () => {
    try {
      const r = await api('/api/crm/sample-auto/assign', { method: 'POST' });
      toast(`已归属 ${r.updated} 条${r.unmatched ? `，${r.unmatched} 条负责人对不上账号仍为共享` : ''}`);
      close();
      openSampleAutoModal(c);
    } catch (e) { toast(e.message, true); }
  };
  const clean = bodyEl.querySelector('#sample-auto-clean');
  if (clean) clean.onclick = async () => {
    if (!confirm(`确定删除 ${removable} 条无跟进记录的自动建档客户？删除后不可恢复。`)) return;
    try {
      const r = await api('/api/crm/sample-auto/cleanup', { method: 'POST' });
      toast(`已清理 ${r.removed} 条，保留 ${r.kept} 条（有跟进记录）`);
      close();
      renderCrmCustomers(c);
    } catch (e) { toast(e.message, true); }
  };
}
function openCrmCustomerForm(c, customer, afterSave) {
  const x = customer || { name: '', type: '', contact: '', phone: '', email: '', source: '', level: '', owner: '', status: '潜在', address: '', province: '', note: '' };
  const refresh = () => (afterSave ? afterSave() : renderCrmCustomers(c));
  const card = document.getElementById('crm-cust-form-card');
  const host = document.getElementById('crm-cust-form-host');
  card.classList.remove('hidden');
  const trace = customer
    ? `<div class="muted" style="margin:-4px 0 10px">建档人：${esc(x.creatorName || x.creator || '—')}${x.editor ? ` · 最后编辑：${esc(x.editor)}` : ''}${x.editedAt ? `（${esc(String(x.editedAt).slice(0, 10))}）` : ''}</div>`
    : '';
  host.innerHTML = `<div class="catalog-form-title">${customer ? '编辑客户 · ' + esc(x.name) : '新建客户'}</div>
    ${trace}
    <form class="form-grid" id="crm-cust-form">
      <label>客户名称 *<input name="客户名称" value="${esc(x.name)}" required maxlength="60" /></label>
      <label>客户类型<input name="客户类型" value="${esc(x.type)}" placeholder="如 饮品品牌 / 工厂 / 贸易商" /></label>
      <label>联系人<input name="联系人" value="${esc(x.contact)}" /></label>
      <label>联系电话<input name="联系电话" value="${esc(x.phone)}" placeholder="可含 + - ( )" /></label>
      <label>邮箱（选填）<input name="邮箱" type="email" value="${esc(x.email)}" placeholder="选填，如 name@company.com" /></label>
      <label>客户来源<select name="客户来源"><option value="" ${x.source ? '' : 'selected'}>未指定</option>${crmOpts(CRM_SOURCE_OPTIONS, x.source)}</select></label>
      <label>客户等级<select name="客户等级"><option value="" ${x.level ? '' : 'selected'}>未评级</option>${crmOpts(CRM_LEVEL_OPTIONS, x.level)}</select></label>
      <label>状态<select name="状态">${crmOpts(CRM_STATUS_OPTIONS, x.status)}</select></label>
      <label>负责人<input name="负责人" value="${esc(x.owner)}" /></label>
      <label>所在省份<select name="所在省份"><option value="">未指定（按地址自动识别）</option>${crmOpts(CRM_PROVINCE_OPTIONS, x.province)}</select></label>
      <label class="sales-col-span">详细地址<input name="地址" value="${esc(x.address)}" placeholder="如 上海市浦东新区张江路 88 号；省份以上面勾选为准" /></label>
      <label class="sales-col-span">备注<textarea name="备注" rows="2">${esc(x.note)}</textarea></label>
    </form>
    <div class="form-actions"><button class="btn btn-primary" id="crm-cust-save">保存客户</button><button class="btn btn-ghost" id="crm-cust-cancel">取消</button></div>
    <div class="err" id="crm-cust-err"></div>`;
  document.getElementById('crm-cust-cancel').onclick = () => card.classList.add('hidden');
  document.getElementById('crm-cust-save').onclick = async () => {
    const body = Object.fromEntries(new FormData(document.getElementById('crm-cust-form')).entries());
    const btn = document.getElementById('crm-cust-save');
    btn.disabled = true;
    try {
      await api(customer ? `/api/crm/customers/${customer.id}` : '/api/crm/customers', { method: customer ? 'PUT' : 'POST', body });
      toast('客户已保存'); card.classList.add('hidden'); refresh();
    } catch (e) {
      document.getElementById('crm-cust-err').textContent = e.message; btn.disabled = false;
    }
  };
  if (card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
async function renderCrmFollowups(c) {
  c.innerHTML = `<h2>跟进记录</h2>
    <div class="card">
      <div class="grid-head">
        <div><b>跟进流水</b><span class="muted">每次沟通登记一条；「关联项目」列出该客户的项目与阶段，可一键跳到项目详情；填写「下次跟进日期」后到期会出现在待跟进提醒</span></div>
        <div class="grid-tools">${crmCanEdit() ? '<button class="btn btn-primary" id="crm-follow-new">＋ 登记跟进</button>' : ''}</div>
      </div>
      <div id="crm-follow-due"></div>
      <div id="crm-follow-host" class="muted">加载中…</div>
    </div>
    <div class="card hidden" id="crm-follow-form-card"><div id="crm-follow-form-host"></div></div>`;
  let payload;
  try { payload = await crmLoadAll(); } catch (e) {
    document.getElementById('crm-follow-host').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  const { customers, followups, summary } = payload;
  document.getElementById('crm-follow-due').innerHTML = crmDueHtml(summary);
  // 与「项目详情」打通：每条跟进显示该客户的项目与阶段，可一键跳到对应项目
  let projects = [];
  try { projects = (await api('/api/crm/projects')) || []; } catch (_) { projects = []; }
  const projByCustomer = new Map();
  projects.forEach((p) => {
    if (!projByCustomer.has(p.customer)) projByCustomer.set(p.customer, []);
    projByCustomer.get(p.customer).push(p);
  });
  const rows = followups.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const host = document.getElementById('crm-follow-host');
  if (!rows.length) {
    host.innerHTML = '<div class="empty">还没有跟进记录</div>';
  } else {
    host.innerHTML = `<div class="table-scroll"><table><thead><tr><th>跟进日期</th><th>客户</th><th>关联项目</th><th>方式</th><th>跟进内容</th><th>下一步</th><th>下次跟进</th><th>负责人</th><th>操作</th></tr></thead><tbody>${rows.map((r) => {
      const ps = projByCustomer.get(r.customer) || [];
      const projCell = ps.length
        ? `${ps.slice(0, 2).map((p) => `<span class="crm-proj-chip">${esc(p.name)}${crmStageBadge(p.stage)}</span>`).join('')}${ps.length > 2 ? `<span class="muted"> 等 ${ps.length} 个</span>` : ''}`
        : '<span class="muted">—</span>';
      return `<tr>
      <td>${esc(r.date)}</td><td><b>${esc(r.customer)}</b></td><td>${projCell}</td><td>${esc(r.way || '—')}</td>
      <td class="catalog-series-desc">${esc(r.content)}</td><td>${esc(r.nextStep || '—')}</td>
      <td>${r.next ? esc(r.next) : '<span class="muted">—</span>'}</td><td>${esc(r.owner || '—')}</td>
      <td class="actions">${ps.length ? `<button class="mini" data-project="${esc(r.customer)}">看项目</button>` : ''}${crmCanEdit() ? `<button class="mini" data-edit="${esc(r.id)}">编辑</button><button class="mini danger" data-del="${esc(r.id)}">删除</button>` : '<span class="muted">只读</span>'}</td>
    </tr>`;
    }).join('')}</tbody></table></div>`;
  }
  host.querySelectorAll('[data-project]').forEach((b) => {
    b.onclick = () => { state.crmProjectFocus = b.dataset.project; state.view = 'crm_projects'; renderApp(); };
  });
  const newBtn = document.getElementById('crm-follow-new');
  if (newBtn) newBtn.onclick = () => openCrmFollowForm(c, null, customers, '');
  host.querySelectorAll('[data-edit]').forEach((b) => {
    b.onclick = () => openCrmFollowForm(c, followups.find((r) => r.id === b.dataset.edit), customers, '');
  });
  host.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('确认删除该跟进记录？')) return;
      try { await api(`/api/crm/followups/${b.dataset.del}`, { method: 'DELETE' }); toast('跟进记录已删除'); renderCrmFollowups(c); }
      catch (e) { toast(e.message, true); }
    };
  });
}
function openCrmFollowForm(c, record, customers, presetCustomer) {
  const r = record || { customer: presetCustomer || '', date: todayStr(), way: '电话', content: '', next: '', nextStep: '', owner: '' };
  const card = document.getElementById('crm-follow-form-card');
  const host = document.getElementById('crm-follow-form-host');
  if (!card || !host) return;
  card.classList.remove('hidden');
  const options = customers.map((x) => `<option ${x.name === r.customer ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  host.innerHTML = `<div class="catalog-form-title">${record ? '编辑跟进 · ' + esc(r.customer) : '登记跟进'}</div>
    <form class="form-grid" id="crm-follow-form">
      <label>客户 *<select name="客户名称" required>${r.customer ? options : '<option value="">请选择客户</option>' + options}</select></label>
      <label>跟进日期 *<input name="跟进日期" type="date" value="${esc(r.date || todayStr())}" required /></label>
      <label>跟进方式<select name="跟进方式">${crmOpts(CRM_WAY_OPTIONS, r.way)}</select></label>
      <label>负责人<input name="负责人" value="${esc(r.owner)}" /></label>
      <label class="sales-col-span">跟进内容 *<textarea name="跟进内容" rows="3" required>${esc(r.content)}</textarea></label>
      <label class="sales-col-span">下一步<textarea name="下一步" rows="2">${esc(r.nextStep)}</textarea></label>
      <label>下次跟进日期<input name="下次跟进日期" type="date" value="${esc(r.next || '')}" /></label>
    </form>
    <div class="form-actions"><button class="btn btn-primary" id="crm-follow-save">保存跟进</button><button class="btn btn-ghost" id="crm-follow-cancel">取消</button></div>
    <div class="err" id="crm-follow-err"></div>`;
  document.getElementById('crm-follow-cancel').onclick = () => card.classList.add('hidden');
  document.getElementById('crm-follow-save').onclick = async () => {
    const body = Object.fromEntries(new FormData(document.getElementById('crm-follow-form')).entries());
    const btn = document.getElementById('crm-follow-save');
    btn.disabled = true;
    try {
      await api(record ? `/api/crm/followups/${record.id}` : '/api/crm/followups', { method: record ? 'PUT' : 'POST', body });
      toast('跟进已保存'); card.classList.add('hidden');
      if (state.view === 'crm_followups') renderCrmFollowups(c);
      else if (state.view === 'crm_projects') renderCrmProjects(c);
      else renderCrmCustomers(c);
    } catch (e) {
      document.getElementById('crm-follow-err').textContent = e.message; btn.disabled = false;
    }
  };
  if (card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- 项目商机与阶段推进 ----------
const CRM_PROJECT_STAGES = ['初次接触', '需求确认', '报价中', '打样中', '谈判中', '已成交', '已搁置'];
const CRM_PROJECT_CURRENCIES = ['CNY', 'USD', 'EUR'];
const CRM_CURRENCY_SYMBOL = { CNY: '¥', USD: '$', EUR: '€' };
function crmMoney(amount, currency) {
  const sym = CRM_CURRENCY_SYMBOL[currency] || '';
  return sym + fmtNum(Number(amount) || 0);
}
function crmStageBadge(stage) {
  const v = stage || '初次接触';
  const cls = v === '已成交' ? 'badge' : v === '已搁置' ? 'badge-err' : 'badge-warn';
  return `<span class="${cls}">${esc(v)}</span>`;
}
function crmProjectStatsHtml(rows) {
  const counts = {};
  CRM_PROJECT_STAGES.forEach((s) => { counts[s] = 0; });
  let cny = 0;
  rows.forEach((p) => {
    counts[p.stage] = (counts[p.stage] || 0) + 1;
    if (p.currency === 'CNY') cny += Number(p.amount) || 0;
  });
  const chips = CRM_PROJECT_STAGES.map((s) => `<span class="crm-stage-chip">${esc(s)}<b>${counts[s] || 0}</b></span>`).join('');
  return `<div class="crm-stage-strip">${chips}</div>
    <div class="muted" style="margin:8px 0 12px">共 ${rows.length} 个项目 · 人民币预计金额合计 ${crmMoney(cny, 'CNY')}（不含外币项目）</div>`;
}
async function renderCrmProjects(c) {
  c.innerHTML = `<h2>项目详情</h2>
    <div class="card">
      <div class="grid-head">
        <div><b>项目与阶段推进</b><span class="muted">阶段：初次接触 → 需求确认 → 报价中 → 打样中 → 谈判中 → 已成交；每行显示该客户最近一次跟进，可点「登记跟进」直接落到跟进记录</span></div>
        <div class="grid-tools">${crmCanEdit() ? '<button class="btn btn-primary" id="crm-proj-new">＋ 新建项目</button>' : ''}</div>
      </div>
      <div id="crm-proj-stats"></div>
      <div id="crm-proj-host" class="muted">加载中…</div>
    </div>
    <div class="card hidden" id="crm-proj-form-card"><div id="crm-proj-form-host"></div></div>`;
  let projects = [];
  let customers = [];
  let followups = [];
  try {
    const res = await Promise.all([
      api('/api/crm/projects'),
      api('/api/crm/customers/all'),
      api('/api/crm/followups').catch(() => []),
    ]);
    projects = res[0] || [];
    customers = res[1] || [];
    followups = res[2] || [];
  } catch (e) {
    document.getElementById('crm-proj-host').innerHTML = `<span class="err">${esc(e.message)}</span>`;
    return;
  }
  const latestFollow = crmLatestMap(followups);
  const followCount = new Map();
  followups.forEach((r) => followCount.set(r.customer, (followCount.get(r.customer) || 0) + 1));
  document.getElementById('crm-proj-stats').innerHTML = crmProjectStatsHtml(projects);
  const host = document.getElementById('crm-proj-host');
  if (!customers.length) {
    host.innerHTML = '<div class="empty">还没有客户档案，请先在「客户档案」建档后再创建项目</div>';
    return;
  }
  const focus = state.crmProjectFocus || '';
  const list = focus ? projects.filter((p) => p.customer === focus) : projects.slice();
  if (!projects.length) {
    host.innerHTML = '<div class="empty">还没有项目，点击「新建项目」录入第一条商机</div>';
  } else {
    const rows = list.slice().sort((a, b) => {
      const ai = CRM_PROJECT_STAGES.indexOf(a.stage);
      const bi = CRM_PROJECT_STAGES.indexOf(b.stage);
      if (ai !== bi) return ai - bi;
      return String(a.expectDate || '9999').localeCompare(String(b.expectDate || '9999'));
    });
    const focusBar = focus
      ? `<div class="crm-link-bar">只看客户 <b>${esc(focus)}</b> 的项目（${list.length} 个）<button type="button" class="mini" id="crm-proj-focus-clear">查看全部项目</button></div>`
      : '';
    host.innerHTML = `${focusBar}<div class="table-scroll"><table><thead><tr><th>项目名称</th><th>客户</th><th>阶段</th><th>预计金额</th><th>预计成交</th><th>负责人</th><th>最近跟进</th><th>阶段变更</th><th>操作</th></tr></thead><tbody>${rows.map((p) => {
      const idx = CRM_PROJECT_STAGES.indexOf(p.stage);
      const canPrev = idx > 0;
      const canNext = idx >= 0 && idx < CRM_PROJECT_STAGES.length - 1;
      const moves = crmCanEdit()
        ? `<button class="mini" data-prev="${esc(p.id)}" ${canPrev ? '' : 'disabled'}>← 退回</button><button class="mini" data-next="${esc(p.id)}" ${canNext ? '' : 'disabled'}>推进 →</button>`
        : '';
      const lf = latestFollow.get(p.customer);
      const total = followCount.get(p.customer) || 0;
      const lfCell = lf
        ? `<div>${esc(lf.date)}<span class="muted"> · 共 ${total} 次</span></div><div class="muted" style="font-size:11px">${esc(lf.way || '')}${lf.content ? ' · ' + esc(String(lf.content).slice(0, 16)) : ''}</div>`
        : '<span class="muted">暂无跟进</span>';
      return `<tr>
        <td><b>${esc(p.name)}</b>${p.note ? `<div class="muted" style="font-size:11px">${esc(p.note)}</div>` : ''}</td>
        <td>${esc(p.customer)}</td>
        <td>${crmStageBadge(p.stage)}</td>
        <td>${crmMoney(p.amount, p.currency)}</td>
        <td>${p.expectDate ? esc(p.expectDate) : '<span class="muted">—</span>'}</td>
        <td>${esc(p.owner || '—')}</td>
        <td>${lfCell}</td>
        <td>${p.stageAt ? esc(String(p.stageAt).slice(0, 10)) : '<span class="muted">—</span>'}</td>
        <td class="actions">${moves}${crmCanEdit() ? `<button class="mini" data-follow-of="${esc(p.customer)}">登记跟进</button><button class="mini" data-edit="${esc(p.id)}">编辑</button><button class="mini danger" data-del="${esc(p.id)}">删除</button>` : '<span class="muted">只读</span>'}</td>
      </tr>`;
    }).join('')}</tbody></table></div>`;
  }
  const newBtn = document.getElementById('crm-proj-new');
  if (newBtn) newBtn.onclick = () => openCrmProjectForm(c, null, customers);
  const focusClear = document.getElementById('crm-proj-focus-clear');
  if (focusClear) focusClear.onclick = () => { state.crmProjectFocus = ''; renderCrmProjects(c); };
  host.querySelectorAll('[data-follow-of]').forEach((b) => {
    b.onclick = () => openCrmFollowForm(c, null, customers, b.dataset.followOf);
  });
  host.querySelectorAll('[data-edit]').forEach((b) => {
    b.onclick = () => openCrmProjectForm(c, projects.find((p) => p.id === b.dataset.edit), customers);
  });
  host.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('确认删除该项目？')) return;
      try { await api(`/api/crm/projects/${b.dataset.del}`, { method: 'DELETE' }); toast('项目已删除'); renderCrmProjects(c); }
      catch (e) { toast(e.message, true); }
    };
  });
  const step = async (id, direction) => {
    try {
      const res = await api(`/api/crm/projects/${id}/stage`, { method: 'POST', body: { direction } });
      toast(`${res.from} → ${res.stage}`);
      renderCrmProjects(c);
    } catch (e) { toast(e.message, true); }
  };
  host.querySelectorAll('[data-next]').forEach((b) => { b.onclick = () => step(b.dataset.next, 'next'); });
  host.querySelectorAll('[data-prev]').forEach((b) => { b.onclick = () => step(b.dataset.prev, 'prev'); });
}
function openCrmProjectForm(c, project, customers) {
  const p = project || { name: '', customer: '', stage: '初次接触', amount: 0, currency: 'CNY', expectDate: '', owner: '', note: '' };
  const card = document.getElementById('crm-proj-form-card');
  const host = document.getElementById('crm-proj-form-host');
  card.classList.remove('hidden');
  const options = customers.map((x) => `<option ${x.name === p.customer ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
  host.innerHTML = `<div class="catalog-form-title">${project ? '编辑项目 · ' + esc(p.name) : '新建项目'}</div>
    <form class="form-grid" id="crm-proj-form">
      <label>项目名称 *<input name="项目名称" value="${esc(p.name)}" required maxlength="80" placeholder="如 上海某品牌 2027 年度巴西莓浆直供" /></label>
      <label>所属客户 *<select name="客户名称" required>${p.customer ? options : '<option value="">请选择客户</option>' + options}</select></label>
      <label>阶段<select name="阶段">${crmOpts(CRM_PROJECT_STAGES, p.stage)}</select></label>
      <label>预计金额<input name="预计金额" type="number" step="0.01" min="0" value="${esc(p.amount || 0)}" /></label>
      <label>币种<select name="币种">${crmOpts(CRM_PROJECT_CURRENCIES, p.currency)}</select></label>
      <label>预计成交日期<input name="预计成交日期" type="date" value="${esc(p.expectDate || '')}" /></label>
      <label>负责人<input name="负责人" value="${esc(p.owner || '')}" /></label>
      <label class="sales-col-span">备注<textarea name="备注" rows="2">${esc(p.note || '')}</textarea></label>
    </form>
    <div class="form-actions"><button class="btn btn-primary" id="crm-proj-save">保存项目</button><button class="btn btn-ghost" id="crm-proj-cancel">取消</button></div>
    <div class="err" id="crm-proj-err"></div>`;
  document.getElementById('crm-proj-cancel').onclick = () => card.classList.add('hidden');
  document.getElementById('crm-proj-save').onclick = async () => {
    const body = Object.fromEntries(new FormData(document.getElementById('crm-proj-form')).entries());
    const btn = document.getElementById('crm-proj-save');
    btn.disabled = true;
    try {
      await api(project ? `/api/crm/projects/${project.id}` : '/api/crm/projects', { method: project ? 'PUT' : 'POST', body });
      toast('项目已保存'); card.classList.add('hidden'); renderCrmProjects(c);
    } catch (e) {
      document.getElementById('crm-proj-err').textContent = e.message; btn.disabled = false;
    }
  };
  if (card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---------- 产品资料库（内部使用：COA / 检测报告 / 报关单等，不对外公开） ----------
// 资料按「产品名称 + 供应商」绑定（同名不同供应商视为不同产品）；文件存在飞书附件字段，
// 前端只拿站内下载地址，file_token 不会出现在任何响应里。
const DOC_TYPES = ['COA', '检测报告', '报关单', 'MSDS', '规格书', '生产许可', '其他'];
const DOC_ALLOWED_EXTS = ['pdf', 'jpg', 'jpeg', 'png', 'xlsx', 'xls', 'doc', 'docx'];
const DOC_MAX_KB = 20 * 1024;
const DOC_ACCEPT = DOC_ALLOWED_EXTS.map((x) => `.${x}`).join(',');
function docsCanEdit() { return hasPerm('doc_edit'); }
function isAllowedDocFile(name) {
  const m = String(name || '').trim().match(/\.([A-Za-z0-9]+)$/);
  return !!m && DOC_ALLOWED_EXTS.includes(m[1].toLowerCase());
}
// 表单提交（multipart）：不能复用只发 JSON 的 api()，单独走 FormData
async function apiForm(path, formData) {
  const headers = {};
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  let res;
  try {
    res = await fetch(path, { method: 'POST', headers, body: formData });
  } catch (e) {
    throw new Error('网络异常：' + (e.message || '上传失败'));
  }
  if (res.status === 401) { logout(); throw new Error('登录已过期，请重新登录'); }
  const result = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(result.error || '上传失败 ' + res.status);
  invalidateApiCache();
  return result;
}
// 附件下载：接口需要登录态，只能先取 blob 再触发浏览器下载（手机端同样可用）
async function apiDownload(path, fileName) {
  const headers = {};
  if (state.token) headers['Authorization'] = 'Bearer ' + state.token;
  let res;
  try {
    res = await fetch(path, { headers });
  } catch (e) {
    throw new Error('网络异常：' + (e.message || '下载失败'));
  }
  if (res.status === 401) { logout(); throw new Error('登录已过期，请重新登录'); }
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d.error || '下载失败 ' + res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName || '产品资料';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
// 有效期提示：已过期 / 30 天内即将到期
function docExpiryHtml(expiresAt) {
  const d = String(expiresAt || '').slice(0, 10);
  if (!d) return '<span class="muted">未填写</span>';
  const t = Date.parse(`${d}T00:00:00+08:00`);
  if (isNaN(t)) return esc(d);
  const days = Math.round((t - Date.parse(`${bjTodayStr()}T00:00:00+08:00`)) / 86400000);
  if (days < 0) return `${esc(d)}<span class="doc-expire doc-expire-err">已过期</span>`;
  if (days <= 30) return `${esc(d)}<span class="doc-expire doc-expire-warn">即将到期</span>`;
  return esc(d);
}
function docUploadTimeText(v) {
  const d = parseTime(v);
  if (!d) return '';
  return `${bjDateStr(d)} ${bjTimeStr(d).slice(0, 5)}`;
}
function renderDocCards(box, rows, reload) {
  box.classList.remove('muted');
  if (!rows.length) {
    box.innerHTML = '<div class="empty">暂无资料<br/><span class="muted">换个类型或关键词再试，也可以点「上传资料」新增</span></div>';
    return;
  }
  box.innerHTML = rows.map((d) => {
    const bc = [d.batch, d.container].filter(Boolean).join(' / ');
    return `<div class="doc-card">
      <div class="doc-card-head"><b class="doc-name">${esc(d.name)}</b><span class="doc-type">${esc(d.type || '其他')}</span></div>
      <div class="doc-meta"><span>产品</span><em>${esc(d.product || '—')}</em></div>
      <div class="doc-meta"><span>供应商</span><em>${esc(d.supplier || '—')}</em></div>
      ${bc ? `<div class="doc-meta"><span>批次/货柜</span><em>${esc(bc)}</em></div>` : ''}
      <div class="doc-meta"><span>签发/有效期</span><em>${d.issuedAt ? esc(d.issuedAt) : '—'} / ${docExpiryHtml(d.expiresAt)}</em></div>
      <div class="doc-meta"><span>文件</span><em class="doc-file">${esc(d.fileName || '—')}${d.sizeKB ? ` · ${fmtNum(d.sizeKB)}KB` : ''}</em></div>
      <div class="doc-meta"><span>上传</span><em>${esc(d.uploader || '—')} ${esc(docUploadTimeText(d.uploadedAt))}</em></div>
      ${d.note ? `<div class="doc-note">${esc(d.note)}</div>` : ''}
      <div class="doc-actions">
        <button type="button" class="mini" data-doc-down="${esc(d.id)}" data-doc-name="${esc(d.fileName || d.name)}">下载</button>
        ${docsCanEdit() ? `<button type="button" class="mini danger" data-doc-void="${esc(d.id)}">作废</button>` : ''}
      </div>
    </div>`;
  }).join('');
  box.querySelectorAll('[data-doc-down]').forEach((b) => {
    b.onclick = async () => {
      b.disabled = true;
      try {
        await apiDownload(`/api/docs/${encodeURIComponent(b.dataset.docDown)}/download`, b.dataset.docName);
      } catch (e) { toast(e.message, true); }
      b.disabled = false;
    };
  });
  box.querySelectorAll('[data-doc-void]').forEach((b) => {
    b.onclick = async () => {
      if (!confirm('确认作废该资料？作废后不再出现在列表中，记录仍保留可追溯。')) return;
      const reason = prompt('作废原因（可留空）', '');
      if (reason === null) return;
      try {
        await api(`/api/docs/${encodeURIComponent(b.dataset.docVoid)}/void`, { method: 'POST', body: { 原因: reason || '' } });
        toast('资料已作废');
        reload();
      } catch (e) { toast(e.message, true); }
    };
  });
}
async function renderDocs(c) {
  const st = state.docsFilter;
  c.innerHTML = `<h2>产品资料</h2>
    <p class="muted" style="margin:0 0 12px">内部资料库：COA / 检测报告 / 报关单等产品文件，按「产品名称 + 供应商」归档，仅内部账号可查看与下载，不对外公开。</p>
    <div class="card">
      <div class="grid-head">
        <div><b>资料检索</b><span class="muted">可搜索资料名称 / 产品名称 / 批次号 / 货柜号 / 备注</span></div>
        <div class="grid-tools">${docsCanEdit() ? '<button class="btn btn-primary" id="doc-upload-open">＋ 上传资料</button>' : ''}</div>
      </div>
      <div class="audit-filter"><input type="search" id="doc-q" class="search-input" value="${esc(st.q)}" placeholder="输入关键词搜索资料" autocomplete="off" /></div>
      <div class="chip-slider" id="doc-type-chips"></div>
      <div class="muted" id="doc-summary"></div>
      <div id="doc-list" class="doc-grid muted">加载中…</div>
    </div>
    <div id="doc-upload-host"></div>
    <datalist id="doc-product-list"></datalist>
    <datalist id="doc-supplier-list"></datalist>`;
  const chips = document.getElementById('doc-type-chips');
  // 输入防抖 300ms，并用序号丢弃过期响应，避免慢请求覆盖新结果
  let seq = 0;
  const load = async () => {
    const box = document.getElementById('doc-list');
    if (!box) return;
    const mine = ++seq;
    box.classList.add('muted');
    box.innerHTML = '加载中…';
    const qs = new URLSearchParams();
    if (st.q) qs.set('q', st.q);
    if (st.type) qs.set('type', st.type);
    let rows;
    try {
      rows = await api(`/api/docs?${qs.toString()}`);
    } catch (e) {
      if (mine !== seq) return;
      box.innerHTML = `<div class="err">${esc(e.message)}</div>`;
      return;
    }
    if (mine !== seq) return;
    renderDocCards(box, rows || [], load);
    const sum = document.getElementById('doc-summary');
    if (sum) sum.textContent = (rows && rows.length) ? `共 ${rows.length} 份资料` : '暂无匹配资料';
  };
  const renderChips = () => {
    if (!chips) return;
    chips.innerHTML = ['', ...DOC_TYPES]
      .map((t) => `<button type="button" class="chip${st.type === t ? ' chip-active' : ''}" data-doc-type="${esc(t)}">${esc(t || '全部')}</button>`)
      .join('');
    chips.querySelectorAll('[data-doc-type]').forEach((b) => {
      b.onclick = () => { st.type = b.dataset.docType; renderChips(); load(); };
    });
  };
  const qi = document.getElementById('doc-q');
  if (qi) {
    let timer = null;
    qi.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => { st.q = qi.value.trim(); load(); }, 300);
    });
  }
  const openBtn = document.getElementById('doc-upload-open');
  if (openBtn) openBtn.onclick = () => openDocUpload(load);
  renderChips();
  // 产品 / 供应商联想词条：产品取历史记录 + 字典，供应商取字典「供应商」
  Promise.all([
    api('/api/dict/产品名称').catch(() => []),
    api('/api/dict/供应商').catch(() => []),
  ]).then(([pd, sd]) => {
    const products = Array.from(new Set([...(state.productNames || []), ...(pd || [])])).sort();
    const suppliers = (sd || []).slice().sort();
    const pl = document.getElementById('doc-product-list');
    const sl = document.getElementById('doc-supplier-list');
    if (pl) pl.innerHTML = products.map((v) => `<option value="${esc(v)}"></option>`).join('');
    if (sl) sl.innerHTML = suppliers.map((v) => `<option value="${esc(v)}"></option>`).join('');
  });
  await load();
}
// 上传弹层：沿用项目既有 .modal / .form-grid 样式
function openDocUpload(reload) {
  if (!docsCanEdit()) return;
  const host = document.getElementById('doc-upload-host');
  if (!host) return;
  host.innerHTML = `<div class="modal-mask" id="doc-modal">
    <div class="doc-modal-card">
      <div class="modal-head"><strong>上传产品资料</strong><button type="button" class="mini" id="doc-modal-close">✕</button></div>
      <div class="modal-body">
        <form class="form-grid" id="doc-form">
          <label>资料类型 *<select name="资料类型">${DOC_TYPES.map((t, i) => `<option value="${esc(t)}"${i === 0 ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
          <label>产品名称 *<input name="产品名称" list="doc-product-list" required maxlength="80" placeholder="如：HPP冷压巴西莓浆" /></label>
          <label>供应商 *<input name="供应商" list="doc-supplier-list" required maxlength="80" placeholder="如：ECO FOODS" /></label>
          <label>资料名称<input name="资料名称" maxlength="80" placeholder="留空自动用「产品名称 + 类型」" /></label>
          <label>批次号<input name="批次号" maxlength="60" placeholder="有则填写" /></label>
          <label>货柜号<input name="货柜号" maxlength="60" placeholder="有则填写" /></label>
          <label>签发日期<input name="签发日期" type="date" /></label>
          <label>有效期至<input name="有效期至" type="date" /></label>
          <label class="sales-col-span">备注<textarea name="备注" rows="2" maxlength="500"></textarea></label>
          <label class="sales-col-span">文件 *（PDF / JPG / PNG / Excel / Word，不超过 20MB）<input name="file" type="file" accept="${DOC_ACCEPT}" required /></label>
        </form>
        <div class="modal-foot"><button type="button" class="btn btn-ghost" id="doc-cancel">取消</button><button type="button" class="btn btn-primary" id="doc-submit">上传</button></div>
        <div class="err" id="doc-err"></div>
      </div>
    </div>
  </div>`;
  const mask = document.getElementById('doc-modal');
  const form = document.getElementById('doc-form');
  const errEl = document.getElementById('doc-err');
  const submit = document.getElementById('doc-submit');
  const close = () => { if (mask) mask.remove(); };
  mask.onclick = (e) => { if (e.target === mask) close(); };
  document.getElementById('doc-modal-close').onclick = close;
  document.getElementById('doc-cancel').onclick = close;
  form.onsubmit = (e) => { e.preventDefault(); submit.click(); };
  submit.onclick = async () => {
    errEl.textContent = '';
    const fd = new FormData(form);
    const fileInput = form.querySelector('input[name="file"]');
    const file = fileInput && fileInput.files && fileInput.files[0];
    if (!String(fd.get('产品名称') || '').trim()) { errEl.textContent = '请填写产品名称'; return; }
    if (!String(fd.get('供应商') || '').trim()) { errEl.textContent = '请填写供应商'; return; }
    if (!file) { errEl.textContent = '请选择要上传的文件'; return; }
    if (!isAllowedDocFile(file.name)) { errEl.textContent = '仅支持 PDF / 图片 / Excel / Word 文件'; return; }
    if (file.size > DOC_MAX_KB * 1024) { errEl.textContent = '文件不能超过 20MB'; return; }
    submit.disabled = true;
    submit.textContent = '上传中…';
    try {
      await apiForm('/api/docs', fd);
      close();
      toast('资料已上传');
      reload();
    } catch (e) {
      errEl.textContent = e.message;
      submit.disabled = false;
      submit.textContent = '上传';
    }
  };
}
