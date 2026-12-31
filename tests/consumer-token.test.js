'use strict';
// 小程序 / 公众号消费者身份 Token（T1-P1 P0-2）：只认后端签发的短期签名 Token
const test = require('node:test');
const assert = require('node:assert');
const { signJWT, verifyJWT } = require('../server/auth');
const { CONSUMER_TTL, signConsumerToken, readConsumerOpenid } = require('../server/consumer-token');

const SECRET = 'test-secret-0123456789-abcdefghijklmn';

function bearer(token) { return `Bearer ${token}`; }

test('正常签发的 Token 能读回 openid，且默认有效期 2 小时', () => {
  const token = signConsumerToken('oid-1', SECRET);
  assert.strictEqual(readConsumerOpenid(bearer(token), SECRET), 'oid-1');
  const payload = verifyJWT(token, SECRET);
  assert.strictEqual(payload.scope, 'consumer');
  assert.strictEqual(payload.exp - payload.iat, CONSUMER_TTL);
  assert.strictEqual(CONSUMER_TTL, 7200);
});

test('篡改 Token 内容（改 openid / 改签名 / 改编码）一律验证失败', () => {
  const token = signConsumerToken('oid-1', SECRET);
  const [h, p, s] = token.split('.');
  const forgedBody = Buffer.from(JSON.stringify({
    scope: 'consumer', openid: 'oid-2', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 600,
  })).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  assert.strictEqual(readConsumerOpenid(bearer(`${h}.${forgedBody}.${s}`), SECRET), '', '改 openid 必须失败');
  assert.strictEqual(readConsumerOpenid(bearer(`${h}.${p}.${s.slice(0, -2)}xx`), SECRET), '', '改签名必须失败');
  assert.strictEqual(readConsumerOpenid(bearer('not-a-jwt'), SECRET), '');
  assert.strictEqual(readConsumerOpenid(bearer(`${h}.${p}`), SECRET), '');
});

test('过期 Token 必须拒绝', () => {
  const expired = signConsumerToken('oid-1', SECRET, -10);
  assert.strictEqual(readConsumerOpenid(bearer(expired), SECRET), '');
});

test('换一个密钥签发的 Token 不算身份', () => {
  const other = signConsumerToken('oid-1', `${SECRET}-other`);
  assert.strictEqual(readConsumerOpenid(bearer(other), SECRET), '');
});

test('后台登录 Token（无 consumer scope）不能当作消费者身份使用', () => {
  const admin = signJWT({ username: '傅小渝', role: 'super' }, SECRET, 3600);
  assert.strictEqual(readConsumerOpenid(bearer(admin), SECRET), '');
});

test('没有 Authorization / 不是 Bearer 前缀时返回空身份', () => {
  const token = signConsumerToken('oid-1', SECRET);
  assert.strictEqual(readConsumerOpenid('', SECRET), '');
  assert.strictEqual(readConsumerOpenid(null, SECRET), '');
  assert.strictEqual(readConsumerOpenid(token, SECRET), '');
});

test('openid 为空时拒绝签发', () => {
  assert.throws(() => signConsumerToken('', SECRET), /openid/);
});
