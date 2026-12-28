'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const data = require('../server/data');
const seed = require('../server/catalog-seed');
const lark = require('../server/lark');

test('官网目录种子：完整保留现有 22 款产品、4 个系列与既有图片', () => {
  assert.strictEqual(seed.PRODUCTS.length, 22);
  assert.strictEqual(seed.SERIES.length, 4);
  assert.strictEqual(new Set(seed.PRODUCTS.map((p) => p.name.zh)).size, 22);
  const counts = Object.fromEntries(seed.SERIES.map((s) => [s.id, seed.PRODUCTS.filter((p) => p.series === s.id).length]));
  assert.deepStrictEqual(counts, { raw: 13, powder: 5, pulp: 3, ice: 1 });
  for (const product of seed.PRODUCTS) {
    assert.ok(product.name.zh && product.name.en);
    assert.ok(product.series);
    if (product.img) {
      const file = path.join(__dirname, '..', product.img.replace(/^\//, ''));
      assert.strictEqual(fs.existsSync(file), true, `缺少图片 ${product.img}`);
    }
  }
});

test('产品字段校验：双语资料、应用方向、排序和素材地址可安全保存', () => {
  const fields = data.websiteProductFields({
    系列编码: 'powder',
    中文名称: '测试产品',
    英文名称: 'Test Product',
    主图: 'assets/products/freeze-dried.jpg',
    主色: '#a1b2c3',
    辅色: '#2A0726',
    应用方向: [{ zh: '现制饮品', en: 'Beverages' }, { zh: '烘焙', en: 'Bakery' }],
    排序: '20',
    上架状态: '上架',
  });
  assert.strictEqual(fields['主图'], '/assets/products/freeze-dried.jpg');
  assert.strictEqual(fields['主色'], '#A1B2C3');
  assert.strictEqual(fields['排序'], 20);
  assert.deepStrictEqual(JSON.parse(fields['应用方向'])[0], { zh: '现制饮品', en: 'Beverages' });
  assert.strictEqual(data.websiteProductFields({ 主图: 'https://cdn.example.com/a.jpg' })['主图'], 'https://cdn.example.com/a.jpg');
});

test('产品与系列边界校验：拒绝空名称、非法系列编码、危险图片地址与状态', () => {
  assert.throws(() => data.websiteProductFields({ 中文名称: '' }), /中文名称/);
  assert.throws(() => data.websiteProductFields({ 系列编码: '' }), /所属系列/);
  assert.throws(() => data.websiteProductFields({ 主图: 'javascript:alert(1)' }), /图片/);
  assert.throws(() => data.websiteProductFields({ 主图: '/assets/../server/data.js' }), /图片/);
  assert.throws(() => data.websiteProductFields({ 上架状态: '未知' }), /上架状态/);
  assert.throws(() => data.websiteProductFields({ 主色: 'red;position:fixed' }), /颜色/);
  assert.throws(() => data.websiteSeriesFields({ 系列编码: 'Raw Bad!' }), /系列编码/);
  assert.throws(() => data.websiteSeriesFields({ 中文名称: '' }), /中文名称/);
});

test('公开目录：只返回已上架系列中的已上架产品，并按排序值排列', () => {
  const series = [
    { id: 'b', recordId: 'rec-b', name: { zh: '系列 B', en: 'B' }, desc: {}, colors: [], sort: 20, status: '上架' },
    { id: 'a', recordId: 'rec-a', name: { zh: '系列 A', en: 'A' }, desc: {}, colors: [], sort: 10, status: '上架' },
    { id: 'off', recordId: 'rec-off', name: { zh: '隐藏系列', en: 'Off' }, desc: {}, colors: [], sort: 0, status: '下架' },
  ];
  const products = [
    { id: 'p2', series: 'a', name: { zh: '第二', en: 'Second' }, sort: 20, status: '上架' },
    { id: 'p1', series: 'a', name: { zh: '第一', en: 'First' }, sort: 10, status: '上架' },
    { id: 'p3', series: 'a', name: { zh: '下架', en: 'Off' }, sort: 0, status: '下架' },
    { id: 'p4', series: 'off', name: { zh: '隐藏系列的产品', en: 'Hidden' }, sort: 0, status: '上架' },
    { id: 'p5', series: 'missing', name: { zh: '无系列', en: 'Missing' }, sort: 0, status: '上架' },
  ];
  const out = data.publicWebsiteCatalog(series, products);
  assert.deepStrictEqual(out.series.map((s) => s.id), ['a', 'b']);
  assert.deepStrictEqual(out.products.map((p) => p.id), ['p1', 'p2']);
  assert.deepStrictEqual(out.series.map((s) => s.no), ['01', '02']);
  assert.strictEqual(JSON.stringify(out).includes('rec-a'), false, '公开接口不应暴露系列内部记录 ID');
});

test('产品中心权限：管理员默认拥有，显式权限可独立授予且过滤未知权限', () => {
  assert.strictEqual(data.getPerms({ fields: { 角色: 'admin', 权限: '' } }).includes('product_edit'), true);
  assert.deepStrictEqual(data.getPerms({ fields: { 角色: 'bonded', 权限: JSON.stringify(['product_edit', 'not_exists']) } }), ['product_edit']);
  assert.strictEqual(data.getPerms({ fields: { 角色: 'bonded', 权限: '' } }).includes('product_edit'), false);
});

test('产品图片本地上传：仅接受真实 JPG/PNG/WebP 且不超过 5MB', () => {
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(64, 1)]);
  assert.doesNotThrow(() => data.assertProductImage('pulp.jpg', 'image/jpeg', jpg));
  assert.doesNotThrow(() => data.assertProductImage('pulp.png', 'image/png', png));
  assert.throws(() => data.assertProductImage('pulp.pdf', 'application/pdf', pdf), /仅支持 JPG/);
  assert.throws(() => data.assertProductImage('pulp.gif', 'image/gif', jpg), /仅支持 JPG/);
  assert.throws(() => data.assertProductImage('fake.jpg', 'image/jpeg', pdf), /不一致/);
  assert.throws(() => data.assertProductImage('pulp.jpg', 'image/jpeg', Buffer.alloc(0)), /请选择/);
  const big = Buffer.concat([jpg, Buffer.alloc(5 * 1024 * 1024, 1)]);
  assert.throws(() => data.assertProductImage('pulp.jpg', 'image/jpeg', big), /5MB/);
});

test('产品图片优先使用本地上传结果，未上传时沿用静态图片', () => {
  const uploaded = data.websiteProductOfRow({
    record_id: 'rec123', fields: { 中文名称: '巴西莓冻干粉', 图片文件: 'tok12345678', 主图: '/assets/products/freeze-dried.jpg', 上架状态: '上架', 系列编码: 'powder', 排序: 10 },
  });
  assert.strictEqual(uploaded.img, '/api/public/product-image/rec123?v=12345678');
  const fallback = data.websiteProductOfRow({ record_id: 'rec456', fields: { 中文名称: '旧图', 主图: '/assets/products/pulp-14.jpg' } });
  assert.strictEqual(fallback.img, '/assets/products/pulp-14.jpg');
  assert.strictEqual(data.websiteProductOfRow({ record_id: 'rec789', fields: {} }).img, '');
});

test('库存状态：只允许 在售 / 下架 / 封存，按「产品名称 + 供应商」新增或更新', async () => {
  const tableBackup = { ...data.TABLES };
  const originals = { listRecords: lark.listRecords, updateRecord: lark.updateRecord, createRecord: lark.createRecord };
  data.TABLES.stock_status = 'test-stock-status';
  data.TABLES.audit = 'test-audit';
  const calls = { created: [], updated: [] };
  lark.listRecords = async (table) => {
    if (table === 'test-stock-status') return [{ record_id: 'r1', fields: { 产品名称: '巴西莓浆 14%', 状态: '封存', 备注: '待复检' } }];
    return [];
  };
  lark.updateRecord = async (_t, id, fields) => { calls.updated.push({ id, fields }); return {}; };
  lark.createRecord = async (_t, fields) => { calls.created.push(fields); return { record_id: 'r2', fields: {} }; };
  try {
    const list = await data.listStockStatus();
    assert.deepStrictEqual(list.map((x) => [x.name, x.status, x.note]), [['巴西莓浆 14%', '封存', '待复检']]);

    await data.saveStockStatus({ username: 'tester' }, '巴西莓浆 14%', '', '下架', '暂停销售');
    assert.strictEqual(calls.updated[0].id, 'r1');
    assert.strictEqual(calls.updated[0].fields['状态'], '下架');
    assert.strictEqual(calls.updated[0].fields['备注'], '暂停销售');

    // 同名不同供应商视为不同产品：不会更新已有那条（供应商为空），而是新建一条
    await data.saveStockStatus({ username: 'tester' }, '巴西莓浆 14%', '果香园', '封存', '不同供应商独立');
    const supRow = calls.created.find((f) => f['产品名称'] === '巴西莓浆 14%' && f['供应商'] === '果香园');
    assert.ok(supRow, '同名不同供应商应新建独立状态记录');
    assert.strictEqual(supRow['状态'], '封存');
    assert.strictEqual(calls.updated.length, 1, '不应更新其它供应商的状态记录');

    await data.saveStockStatus({ username: 'tester' }, '新品试验浆', '', '封存', '');
    const createdRow = calls.created.find((f) => f['产品名称'] === '新品试验浆');
    assert.ok(createdRow, '新产品应新建状态记录');
    assert.strictEqual(createdRow['状态'], '封存');

    await assert.rejects(() => data.saveStockStatus({ username: 'tester' }, '巴西莓浆 14%', '', '报废', ''), /在售 \/ 下架 \/ 封存/);
    await assert.rejects(() => data.saveStockStatus({ username: 'tester' }, '  ', '', '在售', ''), /产品名称/);
  } finally {
    Object.assign(data.TABLES, tableBackup);
    Object.assign(lark, originals);
  }
});

test('系列删除保护：仍有产品的系列不允许删除', async () => {
  const tableBackup = { ...data.TABLES };
  const originals = { getRecord: lark.getRecord, deleteRecord: lark.deleteRecord };
  let deleted = false;
  data.TABLES.website_series = 'test-series';
  data.TABLES.website_products = 'test-products';
  lark.getRecord = async () => ({ record_id: 's1', fields: { 系列编码: 'raw', 中文名称: '工业端原料系列' } });
  lark.deleteRecord = async () => { deleted = true; };
  const origList = lark.listRecords;
  lark.listRecords = async () => [{ record_id: 'p1', fields: { 系列编码: 'raw' } }];
  try {
    await assert.rejects(() => data.adminDeleteWebsiteSeries({ username: 'tester' }, 's1'), /仍有产品/);
    assert.strictEqual(deleted, false, '有产品时不得删除系列');
  } finally {
    Object.assign(data.TABLES, tableBackup);
    Object.assign(lark, originals);
    lark.listRecords = origList;
  }
});

test('产品更新：仅切换上下架即可保存，不要求重复提交完整资料', async () => {
  const tableBackup = { ...data.TABLES };
  const originals = {
    getRecord: lark.getRecord,
    updateRecord: lark.updateRecord,
    createRecord: lark.createRecord,
  };
  let updated = null;
  data.TABLES.website_products = 'test-products';
  data.TABLES.website_series = 'test-series';
  data.TABLES.audit = 'test-audit';
  lark.getRecord = async () => ({ record_id: 'rec1', fields: { 中文名称: '巴西莓冻干粉' } });
  lark.updateRecord = async (_table, id, fields) => { updated = { id, fields }; return {}; };
  lark.createRecord = async () => ({ record_id: 'audit1', fields: {} });
  try {
    const result = await data.adminSaveWebsiteProduct({ username: 'tester' }, 'rec1', { 上架状态: '下架' });
    assert.strictEqual(result.ok, true);
    assert.strictEqual(updated.id, 'rec1');
    assert.strictEqual(updated.fields['上架状态'], '下架');
    assert.ok(updated.fields['更新时间']);
    assert.strictEqual(updated.fields['中文名称'], undefined);
  } finally {
    Object.assign(data.TABLES, tableBackup);
    Object.assign(lark, originals);
  }
});
