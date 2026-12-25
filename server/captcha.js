'use strict';
// 零依赖图形验证码：4 位数字 SVG，内存存储，一次性校验，附 IP 限流
const crypto = require('crypto');

const TTL_MS = 5 * 60 * 1000;
const MAX_STORE = 5000;
const store = new Map();

function prune() {
  const now = Date.now();
  for (const [k, v] of store) {
    if (v.exp < now) store.delete(k);
  }
  if (store.size > MAX_STORE) {
    const keys = Array.from(store.keys()).slice(0, store.size - MAX_STORE);
    keys.forEach((k) => store.delete(k));
  }
}

const COLORS = ['#0f766e', '#0d9488', '#115e59', '#134e4a', '#0e7490'];

function renderSvg(code) {
  const w = 120;
  const h = 44;
  let noise = '';
  for (let i = 0; i < 4; i += 1) {
    noise += `<line x1="${(Math.random() * w).toFixed(1)}" y1="${(Math.random() * h).toFixed(1)}" x2="${(Math.random() * w).toFixed(1)}" y2="${(Math.random() * h).toFixed(1)}" stroke="#99f6e4" stroke-width="1"/>`;
  }
  for (let i = 0; i < 12; i += 1) {
    noise += `<circle cx="${(Math.random() * w).toFixed(1)}" cy="${(Math.random() * h).toFixed(1)}" r="1" fill="#5eead4"/>`;
  }
  let text = '';
  for (let i = 0; i < code.length; i += 1) {
    const x = 16 + i * 26;
    const y = 31 + (Math.random() * 6 - 3);
    const rot = (Math.random() * 26 - 13).toFixed(1);
    const size = 22 + Math.floor(Math.random() * 4);
    const color = COLORS[Math.floor(Math.random() * COLORS.length)];
    text += `<text x="${x}" y="${y.toFixed(1)}" font-size="${size}" font-family="Consolas,monospace" font-weight="700" fill="${color}" transform="rotate(${rot} ${x} ${y.toFixed(1)})">${code[i]}</text>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#f0fdfa"/>${noise}${text}</svg>`;
}

function create() {
  prune();
  const id = crypto.randomBytes(12).toString('hex');
  const code = String(Math.floor(1000 + Math.random() * 9000));
  store.set(id, { code, exp: Date.now() + TTL_MS });
  return { id, svg: renderSvg(code), ttl_seconds: Math.floor(TTL_MS / 1000) };
}

// 一次性校验：无论成功失败都作废，防止暴力尝试
function verify(id, input) {
  if (!id || input === undefined || input === null) return false;
  const rec = store.get(id);
  if (!rec) return false;
  store.delete(id);
  if (rec.exp < Date.now()) return false;
  return String(input).trim() === rec.code;
}

const hits = new Map();

function rateLimited(ip, max, windowMs) {
  const now = Date.now();
  const key = String(ip || 'unknown');
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) {
    hits.set(key, arr);
    return true;
  }
  arr.push(now);
  hits.set(key, arr);
  if (hits.size > 20000) hits.clear();
  return false;
}

module.exports = { create, verify, rateLimited };
