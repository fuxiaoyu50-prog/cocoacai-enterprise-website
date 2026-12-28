'use strict';
const test = require('node:test');
const assert = require('node:assert');
const data = require('../server/data');
const lark = require('../server/lark');

// 资料库列表项（与 listDocs 输出结构一致）
const doc = (fields) => Object.assign({
  id: 'd1', name: '', type: '', product: '', supplier: '', batch: '', container: '',
  issuedAt: '', expiresAt: '', fileName: '', sizeKB: 0, scope: '内部', note: '',
  uploader: '', uploadedAt: '', voided: false,
}, fields);

const DOCS = [
  doc({ id: '1', name: '2026 COA', type: 'COA', product: 'HPP冷压巴西莓浆', supplier: 'ECO FOODS', batch: 'B2601', container: 'C-101', note: '冷冻运输' }),
  doc({ id: '2', name: '微生物检测报告', type: '检测报告', product: 'HPP冷压巴西莓浆', supplier: '北海集尚食品', batch: 'B2602', note: '菌落总数合格' }),
  doc({ id: '3', name: '报关单 2026-03', type: '报关单', product: '巴西莓冻干粉', supplier: 'ECO FOODS', container: 'MSKU-77' }),
  doc({ id: '4', name: '已作废规格书', type: '规格书', product: '巴西莓冻干粉', supplier: 'ECO FOODS', voided: true }),
];

test('资料库过滤：关键词可命中资料名称 / 产品名称 / 批次号 / 货柜号 / 备注，且不区分大小写', () => {
  const ids = (opt) => data.filterDocs(DOCS, opt).map((x) => x.id);
  assert.deepStrictEqual(ids({ q: 'coa' }), ['1']);
  assert.deepStrictEqual(ids({ q: 'HPP' }), ['1', '2']);
  assert.deepStrictEqual(ids({ q: 'b2602' }), ['2']);
  assert.deepStrictEqual(ids({ q: 'msku' }), ['3']);
  assert.deepStrictEqual(ids({ q: '菌落' }), ['2']);
  // 默认排除已作废资料
  assert.deepStrictEqual(ids({ q: '规格书' }), []);
  assert.deepStrictEqual(ids({}), ['1', '2', '3']);
  assert.deepStrictEqual(ids({ includeVoided: true, q: '规格书' }), ['4']);
  assert.deepStrictEqual(ids({ q: '不存在的关键词' }), []);
});

test('资料库过滤：类型 / 产品 / 供应商 精确匹配，多条件叠加', () => {
  const ids = (opt) => data.filterDocs(DOCS, opt).map((x) => x.id);
  assert.deepStrictEqual(ids({ type: 'COA' }), ['1']);
  assert.deepStrictEqual(ids({ type: '报关单' }), ['3']);
  assert.deepStrictEqual(ids({ product: 'HPP冷压巴西莓浆' }), ['1', '2']);
  assert.deepStrictEqual(ids({ supplier: 'ECO FOODS' }), ['1', '3']);
  assert.deepStrictEqual(ids({ supplier: 'eco foods' }), ['1', '3'], '供应商匹配不区分大小写');
  assert.deepStrictEqual(ids({ product: 'HPP冷压巴西莓浆', supplier: '北海集尚食品' }), ['2']);
  assert.deepStrictEqual(ids({ product: '巴西莓冻干粉', type: 'COA' }), []);
  assert.deepStrictEqual(data.filterDocs(null, {}), [], '空列表不报错');
});

test('资料库文件白名单：支持 PDF / 图片 / Excel / Word，大小写不敏感，拒绝其它类型', () => {
  ['coa.pdf', 'a.JPG', 'a.jpeg', 'a.png', 'a.xlsx', 'a.xls', 'a.doc', 'a.docx', '报告 2026.PDF', 'a.pdf ']
    .forEach((n) => assert.strictEqual(data.isAllowedDocFile(n), true, `${n} 应被允许`));
  ['a.exe', 'a.zip', 'a.gif', 'a.txt', 'a.pdf.exe', 'noext', '', null, undefined]
    .forEach((n) => assert.strictEqual(data.isAllowedDocFile(n), false, `${n} 应被拒绝`));
  assert.ok(data.DOC_ALLOWED_EXTS.includes('pdf'));
  assert.strictEqual(data.DOC_MAX_BYTES, 20 * 1024 * 1024);
});

test('资料库字段归一：产品与供应商必填，资料名称留空自动用「产品名称 + 类型」', () => {
  const ok = data.normalizeDocFields({
    产品名称: ' HPP冷压巴西莓浆 ', 供应商: ' ECO FOODS ', 资料类型: 'COA',
    批次号: 'B2601', 签发日期: '2026-01-05', 有效期至: '2027-01-05', 备注: '冷冻',
  });
  assert.strictEqual(ok['产品名称'], 'HPP冷压巴西莓浆');
  assert.strictEqual(ok['供应商'], 'ECO FOODS');
  assert.strictEqual(ok['资料名称'], 'HPP冷压巴西莓浆 COA');
  assert.strictEqual(ok['可见范围'], '内部');
  assert.strictEqual(ok['签发日期'], '2026-01-05');

  assert.strictEqual(data.normalizeDocFields({ 产品名称: 'A', 供应商: 'B' })['资料类型'], '其他');
  assert.strictEqual(data.normalizeDocFields({ 产品名称: 'A', 供应商: 'B', 资料名称: '自定义名称' })['资料名称'], '自定义名称');

  assert.throws(() => data.normalizeDocFields({ 供应商: 'B' }), /产品名称/);
  assert.throws(() => data.normalizeDocFields({ 产品名称: 'A', 供应商: '  ' }), /供应商/);
  assert.throws(() => data.normalizeDocFields({ 产品名称: 'A', 供应商: 'B', 资料类型: '未知类型' }), /资料类型/);
  assert.throws(() => data.normalizeDocFields({ 产品名称: 'A', 供应商: 'B', 签发日期: '2026/01/05' }), /签发日期/);
  assert.throws(() => data.normalizeDocFields({ 产品名称: 'A', 供应商: 'B', 有效期至: '2026-13-01' }), /有效期至/);
});

test('资料上传：文件类型 / 大小 / 必填校验在写飞书之前拦截', async () => {
  const tableBackup = { ...data.TABLES };
  data.TABLES.product_docs = 'test-docs';
  const buf = Buffer.from('%PDF-1.7\n test');
  try {
    await assert.rejects(() => data.saveDoc({ username: 'tester' }, { 产品名称: '', 供应商: 'ECO' }, { name: 'a.pdf', buf }), /产品名称/);
    await assert.rejects(() => data.saveDoc({ username: 'tester' }, { 产品名称: '浆', 供应商: '' }, { name: 'a.pdf', buf }), /供应商/);
    await assert.rejects(() => data.saveDoc({ username: 'tester' }, { 产品名称: '浆', 供应商: 'ECO' }, null), /请选择要上传的文件/);
    await assert.rejects(() => data.saveDoc({ username: 'tester' }, { 产品名称: '浆', 供应商: 'ECO' }, { name: 'virus.exe', buf }), /文件类型不支持/);
    await assert.rejects(() => data.saveDoc({ username: 'tester' }, { 产品名称: '浆', 供应商: 'ECO' }, { name: 'a.pdf', buf: Buffer.alloc(0) }), /文件内容为空/);
    const big = Buffer.concat([buf, Buffer.alloc(data.DOC_MAX_BYTES, 1)]);
    await assert.rejects(() => data.saveDoc({ username: 'tester' }, { 产品名称: '浆', 供应商: 'ECO' }, { name: 'a.pdf', buf: big }), /20MB/);
  } finally {
    Object.assign(data.TABLES, tableBackup);
  }
});

test('资料上传：上传附件并写记录，返回对象不含 file_token', async () => {
  const tableBackup = { ...data.TABLES };
  const originals = { uploadMedia: lark.uploadMedia, createRecord: lark.createRecord };
  data.TABLES.product_docs = 'test-docs';
  data.TABLES.audit = 'test-audit';
  const calls = { created: [], audited: [] };
  lark.uploadMedia = async (name) => `tok_${name}`;
  lark.createRecord = async (table, fields) => {
    if (table === 'test-audit') { calls.audited.push(fields); return { record_id: 'a1', fields: {} }; }
    calls.created.push(fields);
    return { record_id: 'd9', fields: {} };
  };
  try {
    const buf = Buffer.from('%PDF-1.7\n test');
    const out = await data.saveDoc({ username: 'tester' }, {
      产品名称: 'HPP冷压巴西莓浆', 供应商: 'ECO FOODS', 资料类型: 'COA', 批次号: 'B1',
    }, { name: 'coa.pdf', type: 'application/pdf', buf });
    assert.strictEqual(calls.created.length, 1);
    const fields = calls.created[0];
    assert.strictEqual(fields['资料名称'], 'HPP冷压巴西莓浆 COA');
    assert.strictEqual(fields['供应商'], 'ECO FOODS');
    assert.deepStrictEqual(fields['文件'], [{ file_token: 'tok_coa.pdf' }]);
    assert.strictEqual(fields['文件名'], 'coa.pdf');
    assert.strictEqual(fields['可见范围'], '内部');
    assert.strictEqual(fields['上传人'], 'tester');
    assert.strictEqual(fields['作废'], '');
    assert.ok(fields['大小KB'] >= 1);
    assert.ok(fields['上传时间']);
    assert.strictEqual(out.id, 'd9');
    assert.strictEqual(out.fileName, 'coa.pdf');
    assert.strictEqual(JSON.stringify(out).includes('tok_'), false, '响应对象不得包含 file_token');
    assert.strictEqual(calls.audited.filter((x) => x['动作'] === 'doc_upload').length, 1);
  } finally {
    Object.assign(data.TABLES, tableBackup);
    Object.assign(lark, originals);
  }
});

test('资料列表：按上传时间倒序，且下发的数据不含 file_token', async () => {
  const tableBackup = { ...data.TABLES };
  const originals = { listRecords: lark.listRecords };
  data.TABLES.product_docs = 'test-docs';
  lark.listRecords = async () => [
    { record_id: 'r1', fields: { 资料名称: '旧 COA', 资料类型: 'COA', 产品名称: '浆', 供应商: 'ECO', 文件名: 'a.pdf', 文件: '', 上传时间: '2026-01-01T00:00:00.000Z', 大小KB: 12 } },
    { record_id: 'r2', fields: { 资料名称: '新 COA', 资料类型: 'COA', 产品名称: '浆', 供应商: 'ECO', 文件名: 'b.pdf', 文件: [{ file_token: 'tok_secret' }], 上传时间: '2026-05-01T00:00:00.000Z', 大小KB: 8 } },
    { record_id: 'r3', fields: { 资料名称: '作废 COA', 产品名称: '浆', 供应商: 'ECO', 作废: '是' } },
  ];
  try {
    const list = await data.listDocs({});
    assert.deepStrictEqual(list.map((x) => x.id), ['r2', 'r1']);
    assert.strictEqual(list[0].fileName, 'b.pdf');
    assert.strictEqual(list[0].sizeKB, 8);
    assert.strictEqual(JSON.stringify(list).includes('tok_secret'), false, '列表响应不得包含 file_token');
    const filtered = await data.listDocs({ q: '旧' });
    assert.deepStrictEqual(filtered.map((x) => x.id), ['r1']);
  } finally {
    Object.assign(data.TABLES, tableBackup);
    Object.assign(lark, originals);
  }
});

test('资料作废：只打作废标记并在备注追加原因，不做物理删除', async () => {
  const tableBackup = { ...data.TABLES };
  const originals = { getRecord: lark.getRecord, updateRecord: lark.updateRecord, createRecord: lark.createRecord };
  data.TABLES.product_docs = 'test-docs';
  data.TABLES.audit = 'test-audit';
  const calls = { updated: [], audited: [] };
  lark.getRecord = async () => ({ record_id: 'r1', fields: { 资料名称: 'COA', 产品名称: '浆', 供应商: 'ECO', 备注: '原备注', 作废: '' } });
  lark.updateRecord = async (_t, id, fields) => { calls.updated.push({ id, fields }); return {}; };
  lark.createRecord = async (table, fields) => {
    if (table === 'test-audit') calls.audited.push(fields);
    return { record_id: 'a1', fields: {} };
  };
  try {
    const res = await data.voidDoc({ username: 'tester' }, 'r1', ' 供应商换版 ');
    assert.strictEqual(res.ok, true);
    assert.strictEqual(calls.updated.length, 1);
    assert.strictEqual(calls.updated[0].fields['作废'], '是');
    assert.ok(calls.updated[0].fields['备注'].includes('原备注'));
    assert.ok(calls.updated[0].fields['备注'].includes('供应商换版'));
    assert.strictEqual(calls.audited.filter((x) => x['动作'] === 'doc_void').length, 1);
  } finally {
    Object.assign(data.TABLES, tableBackup);
    Object.assign(lark, originals);
  }
});

test('资料库权限：查看/上传两个权限点已登记，岗位默认权限合理', () => {
  const keys = data.PERMISSIONS.map((p) => p.key);
  assert.ok(keys.includes('doc_view') && keys.includes('doc_edit'));
  const has = (role, key) => data.DEFAULT_PERMS_BY_ROLE[role].includes(key);
  assert.ok(has('admin', 'doc_view') && has('admin', 'doc_edit'));
  assert.ok(has('client_manager', 'doc_view') && has('client_manager', 'doc_edit'));
  assert.ok(has('warehouse', 'doc_view') && has('warehouse', 'doc_edit'));
  assert.ok(has('designer', 'doc_view') && !has('designer', 'doc_edit'));
  assert.ok(has('production_manager', 'doc_view') && !has('production_manager', 'doc_edit'));
  assert.ok(has('bonded', 'doc_view') && !has('bonded', 'doc_edit'));
  // 未显式授权时按岗位默认，超管自动全权限
  assert.strictEqual(data.getPerms({ fields: { 角色: 'designer', 权限: '' } }).includes('doc_view'), true);
  assert.strictEqual(data.getPerms({ fields: { 角色: 'bonded', 权限: JSON.stringify(['doc_view']) } }).includes('doc_view'), true);
  assert.strictEqual(data.getPerms({ fields: { 角色: 'bonded', 权限: JSON.stringify(['doc_view', 'doc_edit']) } }).includes('doc_edit'), true);
});
