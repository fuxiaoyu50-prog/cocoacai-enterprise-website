'use strict';
// 消费者身份 Token（小程序 / 公众号 H5 共用）
// 微信侧只允许后端用 code 兑换 openid；兑换成功后签发短期签名 Token，
// 客户端后续只回传 Token，openid 由后端从 Token 中读取，不再信任请求体/URL 里的 openid。
const { signJWT, verifyJWT } = require('./auth');

const SCOPE = 'consumer';
// 短期有效：2 小时。过期后小程序重新 wx.login 即可换新（不需要用户操作）
const CONSUMER_TTL = 2 * 3600;

function signConsumerToken(openid, secret, ttlSeconds) {
  const oid = String(openid || '').trim();
  if (!oid) throw new Error('openid 不能为空');
  return signJWT({ scope: SCOPE, openid: oid }, secret, ttlSeconds || CONSUMER_TTL);
}

// 只从 Authorization: Bearer 读取；签名不对 / 已过期 / 不是消费者身份，一律返回空串
function readConsumerOpenid(authHeader, secret) {
  const m = String(authHeader || '').match(/^Bearer\s+(.+)$/i);
  if (!m) return '';
  const payload = verifyJWT(m[1], secret);
  if (!payload || payload.scope !== SCOPE || !payload.openid) return '';
  return String(payload.openid);
}

module.exports = { CONSUMER_TTL, signConsumerToken, readConsumerOpenid };
