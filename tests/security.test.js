'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const path = require('path');

const { createLoginLimiter, makeOriginAllowed, assertUpload } = require('../server/security');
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

test('登录限流：连续失败达到上限后锁定，登录成功清零', () => {
  const lim = createLoginLimiter({ maxFailures: 3, windowMs: 60000, lockMs: 60000 });
  assert.strictEqual(lim.check('k'), null);
  lim.fail('k'); lim.fail('k');
  assert.strictEqual(lim.check('k'), null);
  lim.fail('k');
  assert.ok(lim.check('k') > 0, '第 3 次失败后应锁定');
  const lim2 = createLoginLimiter({ maxFailures: 3 });
  lim2.fail('a'); lim2.fail('a'); lim2.ok('a'); lim2.fail('a'); lim2.fail('a');
  assert.strictEqual(lim2.check('a'), null, '成功清零后不应锁定');
});

test('登录限流：锁定期满自动解除', async () => {
  const lim = createLoginLimiter({ maxFailures: 1, windowMs: 1000, lockMs: 30 });
  lim.fail('k');
  assert.ok(lim.check('k') > 0);
  await new Promise((r) => setTimeout(r, 45));
  assert.strictEqual(lim.check('k'), null);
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

test('上传校验：类型白名单与大小限制', () => {
  assert.doesNotThrow(() => assertUpload('水单.jpg', 'image/jpeg', 1024));
  assert.doesNotThrow(() => assertUpload('协议.PDF', 'application/pdf', 1024));
  assert.throws(() => assertUpload('evil.exe', 'application/octet-stream', 1024), /仅支持/);
  assert.throws(() => assertUpload('a.html', 'text/html', 1024));
  assert.throws(() => assertUpload('a.jpg', 'text/html', 1024), /不支持/);
  assert.throws(() => assertUpload('a.jpg', 'image/jpeg', 21 * 1024 * 1024), /20MB/);
});

test('超管判断：只认权限记录，不认用户名', () => {
  assert.strictEqual(data.isSuperUser({ fields: { 用户名: data.SUPER_USERNAME } }), false);
  assert.strictEqual(data.isSuperUser({ fields: { 用户名: 'any', 是否超管: '是' } }), true);
  assert.strictEqual(data.isSuperUser(null), false);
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
