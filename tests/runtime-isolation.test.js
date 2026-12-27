'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('child_process');
const path = require('path');

process.env.COCOACAI_ENV = 'staging';
process.env.DATA_ACCESS_MODE = 'readwrite';
process.env.ALLOW_TABLE_AUTO_CREATE = '0';

const ROOT = path.resolve(__dirname, '..');
const lark = require('../server/lark');
const data = require('../server/data');

function probeRuntime(extraEnv, script) {
  const result = spawnSync(process.execPath, ['-e', script], {
    cwd: ROOT,
    env: { ...process.env, ...extraEnv },
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

test('未显式允许写入时，所有飞书写入口均在网络请求前拒绝', () => {
  const script = `
    const lark = require('./server/lark');
    const attempts = [
      () => lark.createField('table', 'field', 1),
      () => lark.createTable('table', []),
      () => lark.createRecord('table', { name: 'x' }),
      () => lark.updateRecord('table', 'record', { name: 'x' }),
      () => lark.deleteRecord('table', 'record'),
      () => lark.batchCreate('table', [{ name: 'x' }]),
      () => lark.batchDelete('table', ['record']),
      () => lark.uploadMedia('x.jpg', Buffer.alloc(12), 'image/jpeg'),
    ];
    (async () => {
      const results = [];
      for (const attempt of attempts) {
        try { await attempt(); throw new Error('写入未被拒绝'); }
        catch (error) {
          if (error.message === '写入未被拒绝') throw error;
          results.push(error.status === 403 && error.code === 'READ_ONLY');
        }
      }
      console.log(JSON.stringify({ runtime: lark.RUNTIME, blocked: results }));
    })().catch((error) => { console.error(error); process.exit(1); });
  `;
  const result = probeRuntime({ COCOACAI_ENV: 'staging', DATA_ACCESS_MODE: 'readonly' }, script);
  assert.equal(result.runtime.environment, 'staging');
  assert.equal(result.runtime.readOnly, true);
  assert.deepEqual(result.blocked, Array(8).fill(true));
});

test('环境缺失、非法或生产标识不匹配时安全失败为只读', () => {
  const script = `const lark = require('./server/lark'); console.log(JSON.stringify(lark.RUNTIME));`;
  for (const env of [
    { COCOACAI_ENV: '', DATA_ACCESS_MODE: 'readwrite', NODE_ENV: 'production' },
    { COCOACAI_ENV: 'invalid', DATA_ACCESS_MODE: 'readwrite', NODE_ENV: 'production' },
    { COCOACAI_ENV: 'production', DATA_ACCESS_MODE: 'readwrite', NODE_ENV: 'development' },
    { COCOACAI_ENV: 'production', DATA_ACCESS_MODE: '', NODE_ENV: 'production' },
  ]) {
    assert.equal(probeRuntime(env, script).readOnly, true);
  }
  assert.equal(probeRuntime({ COCOACAI_ENV: 'production', DATA_ACCESS_MODE: 'readwrite', NODE_ENV: 'production' }, script).readOnly, false);
});

test('匿名目录初始化缺少显式开关时不会建表', async () => {
  const original = { ...data.TABLES };
  const originalList = lark.listRecords;
  const originalCreate = lark.createTable;
  let createCalls = 0;
  data.TABLES.website_products = '';
  data.TABLES.website_series = '';
  data.TABLES.dict = 'dict';
  lark.listRecords = async () => [];
  lark.createTable = async () => { createCalls += 1; return { table_id: 'unexpected' }; };
  try {
    await assert.rejects(() => data.adminListWebsiteCatalog(), /自动建表未显式开启/);
    assert.equal(createCalls, 0);
  } finally {
    Object.assign(data.TABLES, original);
    lark.listRecords = originalList;
    lark.createTable = originalCreate;
  }
});

test('产品图片缓存超过总字节预算后淘汰最旧条目', async () => {
  const originalGet = lark.getRecord;
  const originalDownload = lark.downloadMedia;
  const downloads = new Map();
  const image = Buffer.alloc(5 * 1024 * 1024);
  image[0] = 0xff; image[1] = 0xd8; image[2] = 0xff;
  lark.getRecord = async (_table, id) => ({ record_id: id, fields: { 图片文件: `token-${id}` } });
  lark.downloadMedia = async (token) => {
    downloads.set(token, (downloads.get(token) || 0) + 1);
    return image;
  };
  try {
    for (let i = 0; i < 7; i += 1) await data.readWebsiteProductImage(`image-${i}`);
    await data.readWebsiteProductImage('image-0');
    assert.equal(downloads.get('token-image-0'), 2);
    assert.equal(downloads.get('token-image-6'), 1);
  } finally {
    lark.getRecord = originalGet;
    lark.downloadMedia = originalDownload;
  }
});
