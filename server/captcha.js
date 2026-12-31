'use strict';
// 零依赖图形验证码：4 位数字，内存存储，一次性校验（IP 限流见 server/ratelimit.js）
// 输出两种形态：SVG（网页直接用）；PNG 位图（微信小程序 image 组件渲染 SVG 不稳定，必须给位图）
const crypto = require('crypto');
const zlib = require('zlib');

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

// ---------- PNG 位图（小程序专用，不依赖任何图形库） ----------
// 5×7 点阵数字，放大后用纯 JS 拼像素，再用内置 zlib 压成 PNG
const FONT = {
  0: ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  1: ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  2: ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  3: ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  4: ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  5: ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  6: ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  7: ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  8: ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  9: ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
};
const RGB = [[15, 118, 110], [13, 148, 136], [17, 94, 89], [19, 78, 74], [14, 116, 144]];
const BG = [240, 253, 250];
const NOISE_LINE = [153, 246, 228];
const NOISE_DOT = [94, 234, 212];

let crcTable = null;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n += 1) {
      let c = n;
      for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
  }
  let c = -1;
  for (let i = 0; i < buf.length; i += 1) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'latin1');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}
function encodePng(w, h, rgba) {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y += 1) {
    raw[y * (stride + 1)] = 0; // 每行滤波器：None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // 位深
  ihdr[9] = 6; // 颜色类型：RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
function renderPng(code) {
  const w = 120;
  const h = 44;
  const buf = Buffer.alloc(w * h * 4);
  const put = (x, y, rgb) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    buf[i] = rgb[0];
    buf[i + 1] = rgb[1];
    buf[i + 2] = rgb[2];
    buf[i + 3] = 255;
  };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) put(x, y, BG);
  }
  // 干扰线
  for (let i = 0; i < 4; i += 1) {
    const x1 = Math.random() * w;
    const y1 = Math.random() * h;
    const x2 = Math.random() * w;
    const y2 = Math.random() * h;
    const steps = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) | 0;
    for (let s = 0; s <= steps; s += 1) {
      const t = steps ? s / steps : 0;
      put(Math.round(x1 + (x2 - x1) * t), Math.round(y1 + (y2 - y1) * t), NOISE_LINE);
    }
  }
  // 干扰点
  for (let i = 0; i < 12; i += 1) put((Math.random() * w) | 0, (Math.random() * h) | 0, NOISE_DOT);
  // 数字：每字符独立缩放与纵向抖动，避免被模板匹配
  for (let i = 0; i < code.length; i += 1) {
    const rows = FONT[code[i]] || FONT[0];
    const scale = 4;
    const x0 = 12 + i * 27;
    const y0 = 8 + Math.floor(Math.random() * 5) - 2;
    const rgb = RGB[Math.floor(Math.random() * RGB.length)];
    for (let ry = 0; ry < rows.length; ry += 1) {
      for (let rx = 0; rx < 5; rx += 1) {
        if (rows[ry][rx] !== '1') continue;
        for (let dy = 0; dy < scale; dy += 1) {
          for (let dx = 0; dx < scale; dx += 1) put(x0 + rx * scale + dx, y0 + ry * scale + dy, rgb);
        }
      }
    }
  }
  return encodePng(w, h, buf);
}
// 小程序用：返回 id + base64 位图（image 的 src 直接用 data URI）
function createPng() {
  prune();
  const id = crypto.randomBytes(12).toString('hex');
  const code = String(Math.floor(1000 + Math.random() * 9000));
  store.set(id, { code, exp: Date.now() + TTL_MS });
  return {
    id,
    image: `data:image/png;base64,${renderPng(code).toString('base64')}`,
    ttl_seconds: Math.floor(TTL_MS / 1000),
  };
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

module.exports = { create, createPng, verify };
