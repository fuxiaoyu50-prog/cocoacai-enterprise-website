'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const path = require('path');

const { makeOriginAllowed, assertUpload, readUpload, createConcurrencyGate } = require('../server/security');
const { hashPassword, verifyPassword, signJWT, verifyJWT } = require('../server/auth');
const data = require('../server/data');

test('密码哈希：scrypt 加盐哈希可校验，错误密码/篡改哈希被拒绝', () => {
  const stored = hashPassword('Str0ng!Pass');
  assert.notStrictEqual(stored, hashPassword('Str0ng!Pass')); // 随机盐
  assert.strictEqual(verifyPassword('Str0ng!Pass', stored), true);
  assert.strictEqual(verifyPassword('wrong', stored), false);
  assert.strictEqual(verifyPassword('Str0ng!Pass', 'badformat'), false);
});

test('JWT：签名校验、过期与篡改拦截', () => {
  const t = signJWT({ username: 'u1' }, 's3cret', 60);
  assert.strictEqual(verifyJWT(t, 's3cret').username, 'u1');
  assert.strictEqual(verifyJWT(t, 'other'), null);
  assert.strictEqual(verifyJWT(t.slice(0, -2) + 'xx', 's3cret'), null);
  const expired = signJWT({ username: 'u1' }, 's3cret', -10);
  assert.strictEqual(verifyJWT(expired, 's3cret'), null);
});

test('CORS：生产仅白名单，开发放行 localhost', () => {
  const prod = makeOriginAllowed({ production: true, allowlist: ['https://cocoacai.traesite.cn'] });
  assert.strictEqual(prod('https://cocoacai.traesite.cn'), true);
  assert.strictEqual(prod('https://evil.example.com'), false);
  assert.strictEqual(prod('http://localhost:8000'), false);
  const dev = makeOriginAllowed({ production: false, allowlist: [] });
  assert.strictEqual(dev('http://localhost:8000'), true);
  assert.strictEqual(dev('http://127.0.0.1:5173'), true);
  assert.strictEqual(dev('https://evil.example.com'), false);
});

test('上传校验：类型白名单、大小限制与真实签名一致性', () => {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8)]);
  const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(8)]);
  assert.doesNotThrow(() => assertUpload('水单.jpg', 'image/jpeg', jpg.length, jpg));
  assert.doesNotThrow(() => assertUpload('协议.PDF', 'application/pdf', pdf.length, pdf));
  assert.doesNotThrow(() => assertUpload('图.png', 'image/png', png.length, png));
  // octet-stream：不信任 MIME，仅凭扩展名+真实签名放行
  assert.doesNotThrow(() => assertUpload('水单.jpg', 'application/octet-stream', jpg.length, jpg));
  assert.throws(() => assertUpload('evil.exe', 'application/octet-stream', 1024, jpg), /仅支持/);
  assert.throws(() => assertUpload('a.html', 'text/html', 1024, jpg));
  assert.throws(() => assertUpload('a.jpg', 'text/html', jpg.length, jpg), /不支持/);
  assert.throws(() => assertUpload('a.jpg', 'image/jpeg', 21 * 1024 * 1024, jpg), /20MB/);
  // 扩展名与真实内容不匹配 / 伪造内容
  assert.throws(() => assertUpload('伪装.jpg', 'image/jpeg', png.length, png), /不一致/);
  assert.throws(() => assertUpload('脚本.jpg', 'image/jpeg', 14, Buffer.from('<html>bad-content</html>')), /无法识别/);
});

test('上传接收：分段到达的正常文件完整读出，伪造内容在接收阶段即被拒绝', async () => {
  const { Readable } = require('stream');
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4096, 7)]);
  const ok = await readUpload(Readable.from([jpg.subarray(0, 6), jpg.subarray(6, 100), jpg.subarray(100)]), { fileName: '水单.jpg' });
  assert.strictEqual(ok.length, jpg.length);
  assert.ok(ok.equals(jpg));

  // 伪造：文件名声称 jpg，首块内容为 HTML —— 不等收完就断开
  await assert.rejects(
    () => readUpload(Readable.from([Buffer.from('<html>not-a-image</html>'), Buffer.alloc(2048, 1)]), { fileName: '伪装.jpg' }),
    /无法识别/,
  );
  // 扩展名白名单在接收阶段就生效，不消耗后续字节
  await assert.rejects(() => readUpload(Readable.from([jpg]), { fileName: 'shell.exe' }), /仅支持/);
  // 超出上限立即中断
  await assert.rejects(
    () => readUpload(Readable.from([jpg, Buffer.alloc(1024 * 1024, 9)]), { fileName: '水单.jpg', limit: 1024 * 1024 }),
    /不能超过/,
  );
});

test('上传并发闸门：超出并发数直接拒绝，释放后可重新进入', () => {
  const gate = createConcurrencyGate(2);
  assert.strictEqual(gate.tryEnter(), true);
  assert.strictEqual(gate.tryEnter(), true);
  assert.strictEqual(gate.tryEnter(), false, '超过并发上限应拒绝');
  gate.leave();
  assert.strictEqual(gate.tryEnter(), true, '释放名额后应可再次进入');
  gate.leave(); gate.leave(); gate.leave();
  assert.strictEqual(gate.active, 0, '重复释放不应把计数减成负数');
});

test('超管判断：只认权限记录，不认用户名', () => {
  assert.strictEqual(data.isSuperUser({ fields: { 用户名: data.SUPER_USERNAME } }), false);
  assert.strictEqual(data.isSuperUser({ fields: { 用户名: 'any', 是否超管: '是' } }), true);
  assert.strictEqual(data.isSuperUser(null), false);
});

test('商城客户密码强度：至少 8 位且同时含字母和数字', () => {
  assert.doesNotThrow(() => data.assertShopPassword('Abcd1234'));
  assert.doesNotThrow(() => data.assertShopPassword('a1234567'));
  assert.throws(() => data.assertShopPassword('abc123'), /至少 8 位/);
  assert.throws(() => data.assertShopPassword('abcdefgh'), /字母和数字/);
  assert.throws(() => data.assertShopPassword('12345678'), /字母和数字/);
  assert.throws(() => data.assertShopPassword(''), /至少 8 位/);
  assert.throws(() => data.assertShopPassword(undefined), /至少 8 位/);
  assert.throws(() => data.assertShopPassword('abc123', '新密码'), /新密码/);
});

test('生产环境缺少 JWT_SECRET 时拒绝启动', () => {
  const env = { ...process.env, NODE_ENV: 'production' };
  delete env.JWT_SECRET;
  let code = 0; let out = '';
  try {
    execFileSync(process.execPath, ['-e', `require(${JSON.stringify(path.join(__dirname, '../server/server.js'))})`], { env, timeout: 15000, stdio: 'pipe' });
  } catch (e) {
    code = e.status; out = String(e.stderr || '') + String(e.stdout || '');
  }
  assert.strictEqual(code, 1, '应当以退出码 1 拒绝启动');
  assert.match(out, /JWT_SECRET/);
});

test('生产环境 JWT_SECRET 长度不足 32 时拒绝启动', () => {
  const env = { ...process.env, NODE_ENV: 'production', JWT_SECRET: 'too-short' };
  let code = 0; let out = '';
  try {
    execFileSync(process.execPath, ['-e', `require(${JSON.stringify(path.join(__dirname, '../server/server.js'))})`], { env, timeout: 15000, stdio: 'pipe' });
  } catch (e) {
    code = e.status; out = String(e.stderr || '') + String(e.stdout || '');
  }
  assert.strictEqual(code, 1);
  assert.match(out, /JWT_SECRET/);
});

test('生产环境初始化管理员缺少 ADMIN_PWD/BONDED_PWD 时拒绝初始化', async () => {
  const lark = require('../server/lark');
  const orig = lark.listRecords;
  lark.listRecords = async () => []; // 模拟空用户表，避免网络
  const envBackup = { NODE_ENV: process.env.NODE_ENV, ADMIN_PWD: process.env.ADMIN_PWD, BONDED_PWD: process.env.BONDED_PWD };
  process.env.NODE_ENV = 'production';
  delete process.env.ADMIN_PWD; delete process.env.BONDED_PWD;
  try {
    await assert.rejects(() => data.seedUsers(), /ADMIN_PWD/);
  } finally {
    lark.listRecords = orig;
    if (envBackup.NODE_ENV === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = envBackup.NODE_ENV;
    if (envBackup.ADMIN_PWD !== undefined) process.env.ADMIN_PWD = envBackup.ADMIN_PWD;
    if (envBackup.BONDED_PWD !== undefined) process.env.BONDED_PWD = envBackup.BONDED_PWD;
  }
});

test('客户端 IP：默认仅信 socket；TRUST_PROXY=1 时取 X-Forwarded-For 最后一跳（防伪造绕过）', () => {
  const { resolveClientIp } = require('../server/security');
  const req = { socket: { remoteAddress: '10.0.0.1' }, headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' } };
  assert.strictEqual(resolveClientIp(req, false), '10.0.0.1');
  assert.strictEqual(resolveClientIp(req, true), '5.6.7.8', '必须取代理追加的最后一跳，不能取客户端可伪造的首个地址');
  // 伪造前缀不得影响判定
  const spoofed = { socket: { remoteAddress: '10.0.0.1' }, headers: { 'x-forwarded-for': '9.9.9.9, 203.0.113.7' } };
  assert.strictEqual(resolveClientIp(spoofed, true), '203.0.113.7');
  // 伪造多跳时仍只认最后一跳
  const multi = { socket: { remoteAddress: '10.0.0.1' }, headers: { 'x-forwarded-for': '9.9.9.9, 8.8.8.8, 203.0.113.7' } };
  assert.strictEqual(resolveClientIp(multi, true), '203.0.113.7');
  const noXff = { socket: { remoteAddress: '10.0.0.1' }, headers: {} };
  assert.strictEqual(resolveClientIp(noXff, true), '10.0.0.1');
});
