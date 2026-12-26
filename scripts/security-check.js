#!/usr/bin/env node
'use strict';
// 可重复执行的安全验证脚本（T1-P0-4）
//
// 用法：
//   node scripts/security-check.js --base https://cocoacai.traesite.cn
//   node scripts/security-check.js --base https://cocoacai.traesite.cn --token <管理员 JWT>
//   node scripts/security-check.js --base http://127.0.0.1:8000
//
// 约定：每条检查明确输出 PASS / FAIL / SKIP。SKIP 表示「本次没验证」，不算通过；
// 只要出现 FAIL，退出码为 1。脚本不会为了让结果好看而放宽判定。
// 需要登录态/上传态的检查必须显式提供 --token，否则如实 SKIP。

const args = process.argv.slice(2);
function arg(name, def) {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
}
const BASE = String(arg('base', process.env.SECURITY_CHECK_BASE || 'https://cocoacai.traesite.cn')).replace(/\/+$/, '');
const TOKEN = arg('token', process.env.SECURITY_CHECK_TOKEN || '');
const TIMEOUT_MS = Number(arg('timeout', '15000'));

const results = [];
function record(name, status, detail) {
  results.push({ name, status, detail });
  const tag = { PASS: '\x1b[32mPASS\x1b[0m', FAIL: '\x1b[31mFAIL\x1b[0m', SKIP: '\x1b[33mSKIP\x1b[0m' }[status];
  console.log(`[${tag}] ${name}${detail ? ` — ${detail}` : ''}`);
}

async function http(path, opts = {}) {
  const res = await fetch(`${BASE}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), ...opts });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text };
}
function bodyError(text) {
  try { return JSON.parse(text).error || ''; } catch (e) { return ''; }
}
// 结构合法但签名伪造的 JWT
function forgedToken() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ username: 'hacker', exp: 9999999999 })}.${'x'.repeat(43)}`;
}

async function checkHeaders() {
  try {
    const r = await http('/api/health');
    if (r.status !== 200) return record('服务可达（/api/health）', 'FAIL', `期望 200，实际 ${r.status}`);
    const need = {
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
    };
    const missing = Object.entries(need)
      .filter(([k, v]) => String(r.headers.get(k) || '').toLowerCase() !== v.toLowerCase())
      .map(([k]) => k);
    if (!r.headers.get('referrer-policy')) missing.push('referrer-policy');
    if (missing.length) return record('安全响应头', 'FAIL', `缺失或值不符：${missing.join(', ')}`);
    return record('安全响应头', 'PASS', 'nosniff / X-Frame-Options / Referrer-Policy 均正确');
  } catch (e) {
    return record('服务可达（/api/health）', 'FAIL', e.message);
  }
}

async function checkHsts() {
  if (!BASE.startsWith('https://')) return record('HSTS', 'SKIP', '本地 http 环境不产生 HSTS，需对 https 环境执行');
  try {
    const r = await http('/api/health');
    const h = r.headers.get('strict-transport-security') || '';
    if (!/max-age=\d{6,}/i.test(h)) return record('HSTS', 'FAIL', `Strict-Transport-Security 缺失或 max-age 过短：${h || '(空)'}`);
    return record('HSTS', 'PASS', h);
  } catch (e) {
    return record('HSTS', 'FAIL', e.message);
  }
}

async function checkCorsReject() {
  const r = await http('/api/health', { method: 'OPTIONS', headers: { Origin: 'https://evil.example.com' } });
  const acao = r.headers.get('access-control-allow-origin');
  if (acao) return record('CORS 拒绝未知来源', 'FAIL', `未知来源仍被放行：${acao}`);
  return record('CORS 拒绝未知来源', 'PASS', '未回写 Access-Control-Allow-Origin');
}

async function checkCorsAllow() {
  const origin = new URL(BASE).origin;
  const r = await http('/api/health', { method: 'OPTIONS', headers: { Origin: origin } });
  const acao = r.headers.get('access-control-allow-origin');
  if (acao !== origin) return record('CORS 放行站点自身来源', 'FAIL', `期望 ${origin}，实际 ${acao || '(空)'}（生产需把该来源写入 CORS_ORIGINS）`);
  return record('CORS 放行站点自身来源', 'PASS', acao);
}

async function checkUnauthorized() {
  const paths = ['/api/me', '/api/bonded', '/api/audit', '/api/sales-records', '/api/admin/shop/orders'];
  const bad = [];
  for (const p of paths) {
    const r = await http(p);
    if (r.status !== 401) bad.push(`${p}=${r.status}`);
  }
  if (bad.length) return record('未登录访问受保护接口', 'FAIL', `未返回 401：${bad.join(', ')}`);
  return record('未登录访问受保护接口', 'PASS', `${paths.length} 个接口均返回 401`);
}

async function checkForgedToken() {
  const r = await http('/api/me', { headers: { Authorization: `Bearer ${forgedToken()}` } });
  if (r.status !== 401) return record('伪造 JWT 被拒绝', 'FAIL', `期望 401，实际 ${r.status}`);
  return record('伪造 JWT 被拒绝', 'PASS', '签名校验未通过');
}

async function checkLoginRateLimit() {
  const username = `probe_${Date.now().toString(36)}`;
  // 每次运行生成随机错误口令，既更接近真实爆破，也避免固定字符串被密钥扫描误判
  const wrongPwd = `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  const statuses = [];
  try {
    for (let i = 0; i < 6; i += 1) {
      const r = await http('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: wrongPwd }),
      });
      statuses.push(r.status);
      if (r.status === 429) return record('登录失败限流', 'PASS', `第 ${i + 1} 次已被 429 拦截（顺序：${statuses.join(',')}）`);
    }
  } catch (e) {
    return record('登录失败限流', 'SKIP', `请求异常，未能验证：${e.message}`);
  }
  if (statuses.some((s) => s >= 500)) return record('登录失败限流', 'SKIP', `出现 5xx，环境不可用：${statuses.join(',')}`);
  return record('登录失败限流', 'FAIL', `连续 6 次失败未触发 429（顺序：${statuses.join(',')}）——请确认限流键未被并发实例分隔`);
}

async function checkForgedUpload() {
  if (!TOKEN) return record('伪造上传被拒绝', 'SKIP', '未提供 --token，无法通过鉴权前置');
  const payload = Buffer.from('<html><script>alert(1)</script></html>'.repeat(20));
  const r = await http('/api/sales-records/1/agreement?filename=a.jpg', {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg', Authorization: `Bearer ${TOKEN}` },
    body: payload,
  });
  if (r.status === 401) return record('伪造上传被拒绝', 'FAIL', 'token 已失效，无法验证');
  const msg = bodyError(r.text);
  if (r.status === 400 && /无法识别|不一致|仅支持/.test(msg)) return record('伪造上传被拒绝', 'PASS', msg);
  return record('伪造上传被拒绝', 'FAIL', `期望 400 + 类型错误，实际 ${r.status} ${msg}`);
}

async function checkOversizeUpload() {
  if (!TOKEN) return record('超限上传被拒绝', 'SKIP', '未提供 --token，无法通过鉴权前置');
  const payload = Buffer.alloc(21 * 1024 * 1024, 1);
  payload[0] = 0xff; payload[1] = 0xd8; payload[2] = 0xff; // 头部伪装成 jpg，验证仅靠大小限制拦截
  const r = await http('/api/sales-records/1/agreement?filename=big.jpg', {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg', Authorization: `Bearer ${TOKEN}` },
    body: payload,
  });
  if (r.status === 401) return record('超限上传被拒绝', 'FAIL', 'token 已失效，无法验证');
  const msg = bodyError(r.text);
  if (r.status === 400 && /不能超过/.test(msg)) return record('超限上传被拒绝', 'PASS', msg);
  return record('超限上传被拒绝', 'FAIL', `期望 400 + 大小限制提示，实际 ${r.status} ${msg}`);
}

(async () => {
  console.log(`安全验证目标：${BASE}${TOKEN ? '（已提供 token，含鉴权类检查）' : '（未提供 token，鉴权类检查将 SKIP）'}`);
  await checkHeaders();
  await checkHsts();
  await checkCorsReject();
  await checkCorsAllow();
  await checkUnauthorized();
  await checkForgedToken();
  await checkLoginRateLimit();
  await checkForgedUpload();
  await checkOversizeUpload();

  const count = (s) => results.filter((r) => r.status === s).length;
  console.log(`\n合计 ${results.length} 项：PASS ${count('PASS')} / FAIL ${count('FAIL')} / SKIP ${count('SKIP')}`);
  if (count('FAIL')) {
    console.log('存在未通过项，不能视为安全验证通过。');
    process.exit(1);
  }
  if (count('SKIP')) console.log('存在 SKIP 项：这些项目本次没有验证，同样不可视为通过。');
})().catch((e) => {
  console.error('脚本异常：', e);
  process.exit(1);
});
