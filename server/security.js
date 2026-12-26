'use strict';
// 安全基础能力：CORS 来源白名单、上传文件校验与接收、上传并发闸门（零第三方依赖，便于单测）
const path = require('path');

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
const UPLOAD_MAX_BYTES = 20 * 1024 * 1024;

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
  if (size > UPLOAD_MAX_BYTES) throw new Error('文件不能超过 20MB');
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

// 仅凭文件头判定真实类型（供接收阶段前置拦截，不等整包读完）。
// 头部不足 12 字节时无法判定，返回而不抛错，由收完后的 assertUpload 兜底。
function assertMagic(fileName, head) {
  const ext = path.extname(String(fileName || '')).toLowerCase();
  if (!UPLOAD_EXT.includes(ext)) throw new Error('仅支持 jpg / png / webp / pdf 文件');
  if (!head || head.length < 12) return;
  const actual = sniffType(head);
  if (!actual) throw new Error('无法识别的文件内容，仅支持真实的 jpg / png / webp / pdf 文件');
  if (EXT_TYPE[ext] !== actual) throw new Error('文件扩展名与真实内容不一致，已拒绝上传');
}

// 接收上传字节流：边读边攒，首块完成魔术字节校验（伪造文件在收完前即被断开），
// 超出上限立即停止，不再继续占用内存。不落临时文件——飞书上传接口要求完整 Buffer，
// 真正的流式直传需等 OSS 直传（T2/T3），当前只治理并发与内存峰值，不宣称已实现流式。
function readUpload(req, opts = {}) {
  const limit = Number(opts.limit) > 0 ? Number(opts.limit) : UPLOAD_MAX_BYTES;
  const fileName = opts.fileName;
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let checked = false;
    let finished = false;
    function abort(message) {
      if (finished) return;
      finished = true;
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.on('error', () => {});
      req.resume(); // 丢弃后续字节，避免继续堆积
      reject(new Error(message));
    }
    function onData(c) {
      size += c.length;
      if (size > limit) { abort(`文件不能超过 ${Math.floor(limit / 1024 / 1024)}MB`); return; }
      chunks.push(c);
      if (!checked && size >= 12) {
        try { assertMagic(fileName, Buffer.concat(chunks, size)); } catch (e) { abort(e.message); return; }
        checked = true;
      }
    }
    function onEnd() {
      if (finished) return;
      finished = true;
      const buf = Buffer.concat(chunks, size);
      if (!checked) {
        try { assertMagic(fileName, buf); } catch (e) { reject(new Error(e.message)); return; }
      }
      resolve(buf);
    }
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', (e) => { if (!finished) { finished = true; reject(e); } });
  });
}

// 上传并发闸门：限制同时处理中的上传数，避免多份 20MB Buffer 叠加导致内存峰值失控。
// 超出并发时直接拒绝（503），不排队——排队同样会把字节堆在 socket 缓冲区里。
function createConcurrencyGate(max) {
  const limit = Number(max) > 0 ? Number(max) : 1;
  let active = 0;
  return {
    get active() { return active; },
    tryEnter() {
      if (active >= limit) return false;
      active += 1;
      return true;
    },
    leave() {
      if (active > 0) active -= 1;
    },
  };
}

module.exports = {
  makeOriginAllowed,
  assertUpload,
  assertMagic,
  readUpload,
  createConcurrencyGate,
  sniffType,
  resolveClientIp,
  UPLOAD_EXT,
  UPLOAD_MIME,
  UPLOAD_MAX_BYTES,
};
