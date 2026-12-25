'use strict';
// 安全基础能力：登录失败限流、CORS 来源白名单、上传文件校验（零第三方依赖，便于单测）
const path = require('path');

// 登录限流：同一 IP+账号 在 windowMs 内失败 maxFailures 次后锁定 lockMs
function createLoginLimiter(opts = {}) {
  const maxFailures = opts.maxFailures || 5;
  const windowMs = opts.windowMs || 10 * 60 * 1000;
  const lockMs = opts.lockMs || 10 * 60 * 1000;
  const hits = new Map();
  function rec(key) {
    const r = hits.get(key) || { fails: [], lockedUntil: 0 };
    r.fails = r.fails.filter((t) => Date.now() - t < windowMs);
    return r;
  }
  return {
    // 返回 null 表示允许尝试；否则返回剩余锁定毫秒数
    check(key) {
      const r = rec(key);
      if (r.lockedUntil > Date.now()) return r.lockedUntil - Date.now();
      return null;
    },
    fail(key) {
      const r = rec(key);
      r.fails.push(Date.now());
      if (r.fails.length >= maxFailures) { r.lockedUntil = Date.now() + lockMs; r.fails = []; }
      hits.set(key, r);
      if (hits.size > 5000) {
        for (const [k, v] of hits) {
          if (!v.fails.length && v.lockedUntil < Date.now()) hits.delete(k);
        }
      }
    },
    ok(key) { hits.delete(key); },
  };
}

// CORS：生产环境仅放行 CORS_ORIGINS 白名单；开发环境额外放行 localhost/127.0.0.1
function makeOriginAllowed({ production, allowlist }) {
  const list = Array.isArray(allowlist) ? allowlist : [];
  return function originAllowed(origin) {
    if (!origin) return false;
    if (list.includes(origin)) return true;
    if (!production && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
    return false;
  };
}

const UPLOAD_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.pdf'];
const UPLOAD_MIME = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf', 'application/octet-stream'];
function assertUpload(fileName, contentType, size) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (!UPLOAD_EXT.includes(ext)) throw new Error('仅支持 jpg / png / webp / pdf 文件');
  if (contentType) {
    const mime = String(contentType).split(';')[0].trim().toLowerCase();
    if (!UPLOAD_MIME.includes(mime)) throw new Error('不支持的文件类型');
  }
  if (size > 20 * 1024 * 1024) throw new Error('文件不能超过 20MB');
}

module.exports = { createLoginLimiter, makeOriginAllowed, assertUpload, UPLOAD_EXT, UPLOAD_MIME };
