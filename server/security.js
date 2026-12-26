'use strict';
// 安全基础能力：登录失败限流、CORS 来源白名单、上传文件校验（零第三方依赖，便于单测）
const path = require('path');

// 登录限流：同一 IP+账号 在 windowMs 内失败 maxFailures 次后锁定 lockMs
// 注意：进程内 Map 仅为 V1 单实例过渡实现；V2 T1 必须以 Redis 等集中式存储实现同接口，保证多实例共享限流状态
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

// 文件真实签名（magic bytes）识别，防止改扩展名绕过类型校验
function sniffType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'pdf';
  return null;
}
const EXT_TYPE = { '.jpg': 'jpg', '.jpeg': 'jpg', '.png': 'png', '.webp': 'webp', '.pdf': 'pdf' };

// 规则：扩展名白名单 + MIME 白名单 + 真实签名必须与扩展名一致。
// application/octet-stream 不直接信任（浏览器/客户端可能不带上报类型），仅凭扩展名+签名判定。
function assertUpload(fileName, contentType, size, buf) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (!UPLOAD_EXT.includes(ext)) throw new Error('仅支持 jpg / png / webp / pdf 文件');
  if (contentType) {
    const mime = String(contentType).split(';')[0].trim().toLowerCase();
    if (!UPLOAD_MIME.includes(mime)) throw new Error('不支持的文件类型');
  }
  if (size > 20 * 1024 * 1024) throw new Error('文件不能超过 20MB');
  const actual = sniffType(buf);
  if (!actual) throw new Error('无法识别的文件内容，仅支持真实的 jpg / png / webp / pdf 文件');
  if (EXT_TYPE[ext] !== actual) throw new Error('文件扩展名与真实内容不一致，已拒绝上传');
}

// 客户端 IP：默认只信直连 socket；仅当部署在受信反向代理后且显式 TRUST_PROXY=1 时才解析 X-Forwarded-For。
// 安全要点：客户端可自行伪造 XFF 前缀，因此必须取「最后一跳」——即受信代理追加的地址，而非首个地址，否则限流可被绕过。
function resolveClientIp(req, trustProxy) {
  if (trustProxy) {
    const parts = String(req.headers['x-forwarded-for'] || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

module.exports = { createLoginLimiter, makeOriginAllowed, assertUpload, sniffType, resolveClientIp, UPLOAD_EXT, UPLOAD_MIME };
