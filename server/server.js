'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { verifyPassword, signJWT, verifyJWT } = require('./auth');
const data = require('./data');
const lark = require('./lark');
const captcha = require('./captcha');

const PORT = process.env.PORT ? Number(process.env.PORT) : 8000;
const IS_PROD = process.env.NODE_ENV === 'production';
const JWT_SECRET = process.env.JWT_SECRET || 'dev-insecure-secret-change-me';
if (IS_PROD && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) {
  console.error('生产环境必须设置 JWT_SECRET（至少 32 位随机字符串），拒绝启动');
  process.exit(1);
}
const security = require('./security');
const { createFailureLimiter, createFixedWindowLimiter } = require('./ratelimit');
// 限流全部走抽象层（未来换 Redis 只改 server/ratelimit.js）；见该文件关于多实例 F3 风险的说明
const loginLimiter = createFailureLimiter();
const publicLimiter = createFixedWindowLimiter();
const uploadGate = security.createConcurrencyGate(Number(process.env.UPLOAD_CONCURRENCY || 2));
const originAllowed = security.makeOriginAllowed({
  production: IS_PROD,
  allowlist: String(process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
});
const PUBLIC_DIR = path.join(__dirname, 'public');
const TTL = 12 * 3600;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2',
};

// 响应压缩：文本类 JSON / 静态资源超过 2KB 时 gzip，明显降低大表格与脚本的传输时间
function wantsGzip(req) {
  if (!req) return false;
  return /\bgzip\b/.test(String(req.headers['accept-encoding'] || ''));
}
// 合并 Vary 头，避免 CORS 的 Origin 与压缩的 Accept-Encoding 相互覆盖
function mergeVary(res, add) {
  const set = new Set(String(res.getHeader('Vary') || '').split(',').map((s) => s.trim()).filter(Boolean));
  set.add(add);
  return Array.from(set).join(', ');
}
function send(res, status, body, headers = {}) {
  const h = { 'Content-Type': 'application/json; charset=utf-8', ...headers };
  const buf = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
  if (buf.length > 2048 && wantsGzip(res.req)) {
    const gz = zlib.gzipSync(buf, { level: 6 });
    h['Content-Encoding'] = 'gzip';
    h['Vary'] = mergeVary(res, 'Accept-Encoding');
    h['Content-Length'] = gz.length;
    res.writeHead(status, h);
    res.end(gz);
    return;
  }
  h['Content-Length'] = buf.length;
  res.writeHead(status, h);
  res.end(buf);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (e) { reject(new Error('请求体不是合法 JSON')); }
    });
    req.on('error', reject);
  });
}
// 接收上传：并发闸门 + 首块魔术字节前置校验 + 20MB 上限（详见 security.readUpload）
// 一期默认关闭敏感文件上传（T4）：只有显式 UPLOADS_ENABLED=1 才开放，
// 避免在 OSS 私有 Bucket 方案验证完成前接收正式敏感文件。
const UPLOADS_ENABLED = process.env.UPLOADS_ENABLED === '1';
async function receiveUpload(req, fileName) {
  if (!UPLOADS_ENABLED) {
    const e = new Error('附件上传功能暂未开放');
    e.status = 403;
    throw e;
  }
  if (!uploadGate.tryEnter()) {
    const e = new Error('当前上传任务较多，请稍后重试');
    e.status = 503;
    throw e;
  }
  try {
    return await security.readUpload(req, { fileName, limit: security.UPLOAD_MAX_BYTES });
  } finally {
    uploadGate.leave();
  }
}
function tokenUsername(req) {  const auth = req.headers.authorization || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const payload = verifyJWT(m[1], JWT_SECRET);
  return payload ? payload.username : null;
}
// ---------- 消费者身份（小程序 / 公众号） ----------
// 微信登录 code 只能由后端兑换 openid；兑换成功后签发短期签名 Token，
// 后续「我的记录」「下单」一律用 Token 鉴权，后端不再信任客户端直接提交的 openid。
const { CONSUMER_TTL, signConsumerToken, readConsumerOpenid } = require('./consumer-token');
function consumerOpenid(req) {
  return readConsumerOpenid(req && req.headers && req.headers.authorization, JWT_SECRET);
}
// 实时读取用户最新权限（勾选后即时生效）
async function getAuth(req) {
  const username = tokenUsername(req);
  if (!username) return null;
  return data.getAuthByUsername(username);
}
async function requireAuth(req, res) {
  const user = await getAuth(req);
  if (!user) { send(res, 401, { error: '未登录或登录已过期' }); return null; }
  return user;
}
async function requirePerm(req, res, permKey) {
  const user = await requireAuth(req, res);
  if (!user) return null;
  if (!user.perms.includes(permKey)) { send(res, 403, { error: '无权限' }); return null; }
  return user;
}
async function requireAnyPerm(req, res, permKeys) {
  const user = await requireAuth(req, res);
  if (!user) return null;
  if (!permKeys.some((k) => user.perms.includes(k))) { send(res, 403, { error: '无权限' }); return null; }
  return user;
}

const ROUTES = {};
function route(method, pattern, handler) { ROUTES[`${method} ${pattern}`] = handler; }
// 包装：捕获异步异常，并记录慢接口耗时与失败请求（写入运行日志）
const SLOW_API_MS = Number(process.env.SLOW_API_LOG_MS || 800);
function h(fn) {
  return async (req, res, id) => {
    const t0 = Date.now();
    let failed = false;
    try {
      await fn(req, res, id);
    } catch (e) {
      failed = true;
      send(res, e.status || 400, { error: e.message });
    } finally {
      const ms = Date.now() - t0;
      if (failed || ms >= SLOW_API_MS) {
        const p = String(req.url || '').split('?')[0];
        console.log(`[api] ${req.method} ${p} ${ms}ms${failed ? ' failed' : ''}`);
      }
    }
  };
}

// ---------- 登录 ----------
route('POST', '/api/login', h(async (req, res) => {
  const { username, password } = await readBody(req);
  if (!username || !password) return send(res, 400, { error: '请输入用户名和密码' });
  const loginKey = `${clientIp(req)}|${String(username).toLowerCase()}`;
  const gate = await loginLimiter.check(loginKey);
  if (!gate.allowed) return send(res, 429, { error: `失败次数过多，账号已临时锁定，请 ${Math.max(1, Math.ceil(gate.retryAfterMs / 60000))} 分钟后再试` });
  const user = await data.findUser(username);
  if (!user || !verifyPassword(password, user.fields['密码哈希'])) {
    await loginLimiter.fail(loginKey);
    return send(res, 401, { error: '用户名或密码错误' });
  }
  await loginLimiter.ok(loginKey);
  const u = {
    username: user.fields['用户名'],
    role: user.fields['角色'],
    display_name: user.fields['显示名'] || user.fields['用户名'],
  };
  const token = signJWT(u, JWT_SECRET, TTL);
  send(res, 200, {
    token,
    ...u,
    perms: data.getPerms(user),
    is_super: data.isSuperUser(user),
  });
}));

route('GET', '/api/me', h(async (req, res) => {
  const user = await requireAuth(req, res);
  if (user) send(res, 200, user);
}));
route('GET', '/api/health', (_req, res) => send(res, 200, {
  ok: true,
  environment: lark.RUNTIME.environment,
  dataAccess: lark.RUNTIME.readOnly ? 'readonly' : 'readwrite',
}));
route('GET', '/api/permissions', h(async (req, res) => {
  const user = await requireAuth(req, res);
  if (user) send(res, 200, data.PERMISSIONS);
}));

// ---------- 保税仓 ----------
route('GET', '/api/bonded', (req, res) => listHandler(req, res, 'bonded', ['bonded_edit', 'stock_view']));
route('GET', '/api/bonded-stock', h(async (req, res) => {
  const user = await requireStockRead(req, res);
  if (!user) return;
  send(res, 200, await data.getBondedStock());
}));
route('POST', '/api/bonded', (req, res) => createHandler(req, res, 'bonded', 'bonded_edit'));
route('PUT', '/api/bonded/:id', (req, res, id) => updateHandler(req, res, 'bonded', id, 'bonded_edit'));
route('DELETE', '/api/bonded/:id', (req, res, id) => deleteHandler(req, res, 'bonded', id, 'bonded_edit'));
route('POST', '/api/bonded/batch', (req, res) => batchCreateHandler(req, res, 'bonded', 'bonded_edit'));
// ---------- 上海仓 ----------
route('GET', '/api/shanghai-in', (req, res) => listHandler(req, res, 'shanghai_in', ['shanghai_edit', 'stock_view']));
route('POST', '/api/shanghai-in', (req, res) => createHandler(req, res, 'shanghai_in', 'shanghai_edit'));
route('PUT', '/api/shanghai-in/:id', (req, res, id) => updateHandler(req, res, 'shanghai_in', id, 'shanghai_edit'));
route('DELETE', '/api/shanghai-in/:id', (req, res, id) => deleteHandler(req, res, 'shanghai_in', id, 'shanghai_edit'));
route('GET', '/api/shanghai-out', (req, res) => listHandler(req, res, 'shanghai_out', ['shanghai_edit', 'stock_view']));
route('GET', '/api/shanghai-stock', h(async (req, res) => {
  const user = await requireStockRead(req, res);
  if (!user) return;
  send(res, 200, await data.getShanghaiStock());
}));
route('POST', '/api/shanghai-out', (req, res) => createHandler(req, res, 'shanghai_out', 'shanghai_edit'));
route('PUT', '/api/shanghai-out/:id', (req, res, id) => updateHandler(req, res, 'shanghai_out', id, 'shanghai_edit'));
route('DELETE', '/api/shanghai-out/:id', (req, res, id) => deleteHandler(req, res, 'shanghai_out', id, 'shanghai_edit'));
route('POST', '/api/shanghai-in/batch', (req, res) => batchCreateHandler(req, res, 'shanghai_in', 'shanghai_edit'));
route('POST', '/api/shanghai-out/batch', (req, res) => batchCreateHandler(req, res, 'shanghai_out', 'shanghai_edit'));

// ---------- 补充仓储（工厂仓） ----------
route('GET', '/api/supp-in', (req, res) => listHandler(req, res, 'supp_in', ['shanghai_edit', 'stock_view']));
route('POST', '/api/supp-in', (req, res) => createHandler(req, res, 'supp_in', 'shanghai_edit'));
route('PUT', '/api/supp-in/:id', (req, res, id) => updateHandler(req, res, 'supp_in', id, 'shanghai_edit'));
route('DELETE', '/api/supp-in/:id', (req, res, id) => deleteHandler(req, res, 'supp_in', id, 'shanghai_edit'));
route('POST', '/api/supp-in/batch', (req, res) => batchCreateHandler(req, res, 'supp_in', 'shanghai_edit'));
route('GET', '/api/supp-out', (req, res) => listHandler(req, res, 'supp_out', ['shanghai_edit', 'stock_view']));
route('POST', '/api/supp-out', (req, res) => createHandler(req, res, 'supp_out', 'shanghai_edit'));
route('PUT', '/api/supp-out/:id', (req, res, id) => updateHandler(req, res, 'supp_out', id, 'shanghai_edit'));
route('DELETE', '/api/supp-out/:id', (req, res, id) => deleteHandler(req, res, 'supp_out', id, 'shanghai_edit'));
route('POST', '/api/supp-out/batch', (req, res) => batchCreateHandler(req, res, 'supp_out', 'shanghai_edit'));
route('GET', '/api/supp-stock', h(async (req, res) => {
  const user = await requireStockRead(req, res);
  if (!user) return;
  send(res, 200, await data.getSuppStock());
}));
// 产品包装层级（规格拆零关系）：出库选包装、库存展示、统计换算共用
route('GET', '/api/packaging', h(async (req, res) => {
  const user = await requireAuth(req, res);
  if (!user) return;
  send(res, 200, await data.getPackaging());
}));
route('GET', '/api/stats-location', h(async (req, res) => {
  const user = await requireStockRead(req, res);
  if (!user) return;
  send(res, 200, await data.getStatsByLocation());
}));
route('GET', '/api/flow-check', h(async (req, res) => {
  const user = await requirePerm(req, res, 'stats');
  if (!user) return;
  send(res, 200, await data.getFlowCheck());
}));

// ---------- 数据重置（仅超级管理员） ----------
route('POST', '/api/admin/clear-business-data', h(async (req, res) => {
  const user = await requireAuth(req, res);
  if (!user) return;
  if (!user.is_super) return send(res, 403, { error: '仅超级管理员可执行清空操作' });
  const body = await readBody(req);
  if (String(body.confirm || '') !== '清空') return send(res, 400, { error: '请输入确认文字「清空」' });
  send(res, 200, await data.clearBusinessData(user.username));
}));

// ---------- 提货 / 日志 / 改密 ----------
route('GET', '/api/dict/:type', h(async (req, res, type) => {
  const user = await requireAuth(req, res);
  if (!user) return;
  send(res, 200, await data.listDict(type));
}));
route('POST', '/api/dict/:type', h(async (req, res, type) => {
  const user = await requireAuth(req, res);
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.addDict(type, body.value, user.username));
}));
route('DELETE', '/api/dict/:type', h(async (req, res, type) => {
  const user = await requireAuth(req, res);
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.removeDict(type, body.value, user.username));
}));
route('POST', '/api/pickup', h(async (req, res) => {
  const user = await requirePerm(req, res, 'pickup');
  if (!user) return;
  send(res, 200, await data.pickup(user, await readBody(req)));
}));
route('GET', '/api/pickup', (req, res) => listHandler(req, res, 'pickup', ['pickup', 'stock_view']));
route('POST', '/api/pickup/batch', h(async (req, res) => {
  const user = await requirePerm(req, res, 'pickup');
  if (!user) return;
  try {
    const body = await readBody(req);
    const rid = String(body.request_id || '').trim();
    const ck = rid ? `${user.username}|pickup|batch|${rid}` : '';
    if (ck) { const hit = idemGet(ck); if (hit) return send(res, 200, { ...hit, idempotent: true }); }
    const result = await data.createPickupRows(body.rows, user.username);
    if (ck) idemSet(ck, result);
    send(res, 200, result);
  } catch (e) { send(res, 400, { error: e.message }); }
}));
route('PUT', '/api/pickup/:id', (req, res, id) => updateHandler(req, res, 'pickup', id, 'pickup'));
route('DELETE', '/api/pickup/:id', (req, res, id) => deleteHandler(req, res, 'pickup', id, 'pickup'));
// ---------- 销售管理 ----------
route('GET', '/api/sales-records', h(async (req, res) => {
  const user = await requirePerm(req, res, 'sales');
  if (!user) return;
  send(res, 200, await data.listSales());
}));
route('PUT', '/api/sales-records/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'sales');
  if (!user) return;
  send(res, 200, await data.updateSales(id, await readBody(req), user.username));
}));
// 上传采购销售协议：原始字节流，文件名走 query，避免 JSON/base64 膨胀
route('POST', '/api/sales-records/:id/agreement', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'sales');
  if (!user) return;
  const q = new URL(req.url, 'http://localhost').searchParams;
  const fileName = String(q.get('filename') || '采购销售协议').split(/[\\/]/).pop();
  const buf = await receiveUpload(req, fileName);
  if (!buf.length) { send(res, 400, { error: '未收到文件内容' }); return; }
  security.assertUpload(fileName, req.headers['content-type'], buf.length, buf);
  send(res, 200, await data.uploadSalesAgreement(id, fileName, buf, req.headers['content-type']));
}));
route('GET', '/api/audit', h(async (req, res) => {
  const user = await requirePerm(req, res, 'audit');
  if (!user) return;
  send(res, 200, await data.listTable('audit'));
}));
route('POST', '/api/change-password', h(async (req, res) => {
  const user = await requireAuth(req, res);
  if (!user) return;
  const { username, old_password, new_password } = await readBody(req);
  await data.changePassword(username || user.username, old_password, new_password, user);
  send(res, 200, { ok: true });
}));

// ---------- 公开：客户自助下单（微信端） ----------
function clientIp(req) {
  return security.resolveClientIp(req, process.env.TRUST_PROXY === '1');
}

route('GET', '/api/public/captcha', h(async (req, res) => {
  // 小程序用位图（image 组件渲染 SVG 不稳定）：/api/public/captcha?format=png
  const u = new URL(req.url, 'http://localhost');
  if ((u.searchParams.get('format') || '') === 'png') return send(res, 200, captcha.createPng(), { 'Cache-Control': 'no-store' });
  send(res, 200, captcha.create());
}));

route('GET', '/api/public/catalog', h(async (req, res) => {
  if (!(await publicLimiter.hit(`catalog:${clientIp(req)}`, 60, 60000)).allowed) {
    return send(res, 429, { error: '请求过于频繁，请稍后再试' });
  }
  send(res, 200, await data.listPublicWebsiteCatalog(), { 'Cache-Control': 'public, max-age=30' });
}));

// 官网产品图片：后台本地上传后由这里公开只读输出（带浏览器长缓存）
route('GET', '/api/public/product-image/:id', h(async (req, res, id) => {
  if (!(await publicLimiter.hit(`pimg:${clientIp(req)}`, 900, 60000)).allowed) {
    return send(res, 429, { error: '请求过于频繁，请稍后再试' });
  }
  const image = await data.readWebsiteProductImage(id);
  if (!image) return send(res, 404, { error: '图片不存在' });
  const etag = `"${image.buf.length.toString(16)}-${String(id).slice(-6)}"`;
  if (String(req.headers['if-none-match'] || '') === etag) {
    res.writeHead(304, { ETag: etag, 'Cache-Control': 'public, max-age=86400' });
    return res.end();
  }
  res.writeHead(200, {
    'Content-Type': image.type,
    'Content-Length': image.buf.length,
    'Cache-Control': 'public, max-age=86400',
    ETag: etag,
  });
  res.end(image.buf);
}));

route('GET', '/api/public/products', h(async (req, res) => {
  if (!(await publicLimiter.hit(`prod:${clientIp(req)}`, 60, 60000)).allowed) {
    return send(res, 429, { error: '请求过于频繁，请稍后再试' });
  }
  const names = await data.listProductNames();
  send(res, 200, names.filter(Boolean));
}));

route('POST', '/api/public/order', h(async (req, res) => {
  if (!(await publicLimiter.hit(`order:${clientIp(req)}`, 5, 60000)).allowed) {
    return send(res, 429, { error: '提交过于频繁，请稍后再试' });
  }
  const body = await readBody(req);
  if (!captcha.verify(body.captcha_id, body.captcha_code)) {
    return send(res, 400, { error: '验证码不正确或已过期，请重新输入' });
  }
  // 下单身份只认后端签发的消费者 Token；请求体里的 openid 一律忽略
  if (body.openid) {
    data.recordAbnormalQuery({ kind: 'client_openid_ignored', source: 'public/order', ip: clientIp(req), input: body.openid });
  }
  send(res, 200, await data.createCustomerOrder(body, { openid: consumerOpenid(req) }));
}));

// 客户自助查询：只接受「完整订单编码」或「下单手机号」，或用后端签发的消费者 Token 自动列本人记录
// 免登录，按 IP 限流防枚举；异常查询写入记录，失败统一返回空结果不暴露订单是否存在
route('GET', '/api/public/my-orders', h(async (req, res) => {
  if (!(await publicLimiter.hit(`myorders:${clientIp(req)}`, 20, 60000)).allowed) {
    return send(res, 429, { error: '查询过于频繁，请稍后再试' });
  }
  const u = new URL(req.url, 'http://localhost');
  const openid = consumerOpenid(req);
  // 带了 Token 但校验不通过（被篡改或已过期）：明确要求重新登录，不降级成匿名查询
  if (!openid && /^Bearer\s+\S/i.test(String(req.headers.authorization || ''))) {
    return send(res, 401, { error: '登录状态已失效，请重新进入页面后再查询' });
  }
  // 旧客户端仍在 URL 上直接传 openid：不再作为身份，记录异常查询
  if (!openid && String(u.searchParams.get('openid') || '').trim()) {
    data.recordAbnormalQuery({ kind: 'client_openid_ignored', source: 'public/my-orders', ip: clientIp(req), input: u.searchParams.get('openid') });
  }
  send(res, 200, await data.queryCustomerOrders({
    phone: u.searchParams.get('phone') || '',
    orderNo: u.searchParams.get('no') || u.searchParams.get('orderNo') || '',
    openid,
    ip: clientIp(req),
    source: 'public/my-orders',
  }));
}));

// 预留：客户凭订单号 + 手机号查询进度（页面入口暂不开放）
route('GET', '/api/public/order-status', h(async (req, res) => {
  if (!(await publicLimiter.hit(`qry:${clientIp(req)}`, 20, 60000)).allowed) {
    return send(res, 429, { error: '查询过于频繁，请稍后再试' });
  }
  const u = new URL(req.url, 'http://localhost');
  const rec = await data.queryCustomerOrder(u.searchParams.get('no') || '', u.searchParams.get('phone') || '');
  if (!rec) return send(res, 404, { error: '未找到匹配的订单，请核对订单号与手机号' });
  send(res, 200, rec);
}));

// ---------- 客户订单（后台处理） ----------
route('GET', '/api/orders', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['ship_handle', 'ship_apply', 'sample']);
  if (!user) return;
  send(res, 200, await data.listCustomerOrders());
}));

route('POST', '/api/orders/:id/confirm', h(async (req, res, id) => {
  const user = await requireAnyPerm(req, res, ['ship_handle', 'ship_apply', 'sample']);
  if (!user) return;
  send(res, 200, await data.confirmCustomerOrder(user, id));
}));

route('POST', '/api/orders/:id/complete', h(async (req, res, id) => {
  const user = await requireAnyPerm(req, res, ['ship_handle', 'ship_apply', 'sample']);
  if (!user) return;
  send(res, 200, await data.completeCustomerOrder(user, id, await readBody(req)));
}));

route('POST', '/api/orders/:id/cancel', h(async (req, res, id) => {
  const user = await requireAnyPerm(req, res, ['ship_handle', 'ship_apply', 'sample']);
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.cancelCustomerOrder(user, id, body['备注'] || body.note || ''));
}));

// 通知补发：订单已创建但通知失败（通知状态=待补发）时手工补发，不会重复建单
route('POST', '/api/orders/:id/resend-notify', h(async (req, res, id) => {
  const user = await requireAnyPerm(req, res, ['ship_handle', 'ship_apply', 'sample']);
  if (!user) return;
  send(res, 200, await data.resendOrderNotification(user, id));
}));

// ---------- 氧芙商城（前台 H5：客户手机号登录） ----------
const SHOP_TTL = 7 * 24 * 3600;
const SHOP_APPROVED = '已通过';

function shopTokenPayload(req) {
  const auth = req.headers.authorization || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (!m) return null;
  const p = verifyJWT(m[1], JWT_SECRET);
  if (!p || p.sub !== 'shop' || !p.id) return null;
  return p;
}
async function requireShop(req, res) {
  const p = shopTokenPayload(req);
  if (!p) { send(res, 401, { error: '请先登录' }); return null; }
  const cust = await data.getShopCustomer(p.id);
  if (!cust || cust.status !== SHOP_APPROVED) { send(res, 401, { error: '登录状态已失效，请重新登录' }); return null; }
  return cust;
}
// 商品对未登录用户也开放（价格不下发），登录后按客户等级下发阶梯价
async function shopPriceScope(req) {
  const p = shopTokenPayload(req);
  if (!p) return { withPrice: false, level: '' };
  try {
    const cust = await data.getShopCustomer(p.id);
    if (cust && cust.status === SHOP_APPROVED) return { withPrice: true, level: cust.level };
  } catch (e) { /* 登录态异常时按未登录处理 */ }
  return { withPrice: false, level: '' };
}
function sendFile(res, name, buf) {
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(name || 'file')}`,
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
  });
  res.end(buf);
}

route('GET', '/api/shop/products', h(async (req, res) => {
  const scope = await shopPriceScope(req);
  send(res, 200, await data.listShopProducts(scope));
}));
route('GET', '/api/shop/products/:id', h(async (req, res, id) => {
  const scope = await shopPriceScope(req);
  const p = await data.getShopProduct(id, scope);
  if (!p) return send(res, 404, { error: '商品不存在或已下架' });
  send(res, 200, p);
}));
route('POST', '/api/shop/register', h(async (req, res) => {
  if (!(await publicLimiter.hit(`shopreg:${clientIp(req)}`, 5, 60000)).allowed) {
    return send(res, 429, { error: '提交过于频繁，请稍后再试' });
  }
  const body = await readBody(req);
  if (!captcha.verify(body.captcha_id, body.captcha_code)) {
    return send(res, 400, { error: '验证码不正确或已过期，请重新输入' });
  }
  send(res, 200, await data.shopRegister(body));
}));
route('POST', '/api/shop/login', h(async (req, res) => {
  if (!(await publicLimiter.hit(`shoplogin:${clientIp(req)}`, 20, 60000)).allowed) {
    return send(res, 429, { error: '尝试过于频繁，请稍后再试' });
  }
  const body = await readBody(req);
  const shopKey = `${clientIp(req)}|shop|${String(body.phone || '')}`;
  const shopGate = await loginLimiter.check(shopKey);
  if (!shopGate.allowed) return send(res, 429, { error: `失败次数过多，请 ${Math.max(1, Math.ceil(shopGate.retryAfterMs / 60000))} 分钟后再试` });
  let customer;
  try {
    customer = await data.shopLogin(body.phone, body.password);
  } catch (e) {
    await loginLimiter.fail(shopKey);
    throw e;
  }
  await loginLimiter.ok(shopKey);
  const token = signJWT({ sub: 'shop', id: customer.id, phone: customer.phone }, JWT_SECRET, SHOP_TTL);
  send(res, 200, { token, customer });
}));
route('GET', '/api/shop/me', h(async (req, res) => {
  const cust = await requireShop(req, res);
  if (cust) send(res, 200, cust);
}));
route('PUT', '/api/shop/me', h(async (req, res) => {
  const cust = await requireShop(req, res);
  if (!cust) return;
  send(res, 200, await data.updateShopProfile(cust.id, await readBody(req)));
}));
route('POST', '/api/shop/password', h(async (req, res) => {
  const cust = await requireShop(req, res);
  if (!cust) return;
  const body = await readBody(req);
  send(res, 200, await data.changeShopPassword(cust.id, body.old_password, body.new_password));
}));
route('GET', '/api/shop/orders', h(async (req, res) => {
  const cust = await requireShop(req, res);
  if (!cust) return;
  send(res, 200, await data.shopOrdersWithItems(cust.code));
}));
route('GET', '/api/shop/orders/:id', h(async (req, res, id) => {
  const cust = await requireShop(req, res);
  if (!cust) return;
  const order = await data.getShopOrder(id, cust.code);
  if (!order) return send(res, 404, { error: '订单不存在' });
  send(res, 200, order);
}));
route('POST', '/api/shop/orders', h(async (req, res) => {
  const cust = await requireShop(req, res);
  if (!cust) return;
  send(res, 200, await data.createShopOrder(cust, await readBody(req)));
}));
// 上传付款水单：原始字节流，文件名走 query
route('POST', '/api/shop/orders/:id/proof', h(async (req, res, id) => {
  const cust = await requireShop(req, res);
  if (!cust) return;
  const q = new URL(req.url, 'http://localhost').searchParams;
  const fileName = String(q.get('filename') || '付款水单').split(/[\\/]/).pop();
  const buf = await receiveUpload(req, fileName);
  if (!buf.length) return send(res, 400, { error: '未收到文件内容' });
  security.assertUpload(fileName, req.headers['content-type'], buf.length, buf);
  send(res, 200, await data.uploadShopProof(cust.code, id, fileName, buf, req.headers['content-type']));
}));
route('GET', '/api/shop/orders/:id/proof', h(async (req, res, id) => {
  const cust = await requireShop(req, res);
  if (!cust) return;
  const file = await data.readShopProof(id, cust.code);
  if (!file) return send(res, 404, { error: '尚未上传付款水单' });
  sendFile(res, file.name, file.buf);
}));
route('POST', '/api/shop/orders/:id/cancel', h(async (req, res, id) => {
  const cust = await requireShop(req, res);
  if (!cust) return;
  send(res, 200, await data.cancelShopOrderByCustomer(cust.code, id));
}));

// ---------- 库存状态（在售 / 下架 / 封存） ----------
route('GET', '/api/stock-status', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['stock_status', 'bonded_edit', 'shanghai_edit']);
  if (!user) return;
  send(res, 200, await data.listStockStatus());
}));
route('PUT', '/api/stock-status', h(async (req, res) => {
  const user = await requirePerm(req, res, 'stock_status');
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.saveStockStatus(user, body['产品名称'], body['供应商'], body['状态'], body['备注']));
}));

// ---------- 产品资料库（内部使用：COA / 检测报告 / 报关单等，不对外公开） ----------
// multipart/form-data 解析（零依赖）：资料库上传字段较多，改为「字段 + 文件」一张表单提交，
// 与历史「原始字节流 + query 文件名」的接口并存，互不影响。
function parseMultipart(buf, boundary) {
  const sep = Buffer.from(`--${boundary}`);
  const out = { fields: {}, file: null };
  let idx = buf.indexOf(sep);
  while (idx >= 0) {
    const start = idx + sep.length;
    if (buf.subarray(start, start + 2).toString() === '--') break; // 结束分隔符
    const next = buf.indexOf(sep, start);
    if (next < 0) break;
    // 每个 part 形如：\r\n<headers>\r\n\r\n<body>\r\n
    const part = buf.subarray(start + 2, next - 2);
    const headEnd = part.indexOf('\r\n\r\n');
    if (headEnd >= 0) {
      const head = part.subarray(0, headEnd).toString('utf8');
      const body = part.subarray(headEnd + 4);
      const nameMatch = head.match(/name="([^"]*)"/i);
      const fileMatch = head.match(/filename="([^"]*)"/i);
      const typeMatch = head.match(/content-type:\s*([^\r\n]+)/i);
      if (fileMatch) {
        const fileName = String(fileMatch[1] || '').split(/[\\/]/).pop();
        if (fileName) out.file = { name: fileName, type: typeMatch ? typeMatch[1].trim() : '', buf: body };
      } else if (nameMatch && nameMatch[1]) {
        out.fields[nameMatch[1]] = body.toString('utf8');
      }
    }
    idx = next;
  }
  return out;
}
function readMultipart(req, limit) {
  const ctype = String(req.headers['content-type'] || '');
  const m = ctype.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
  if (!/multipart\/form-data/i.test(ctype) || !m) {
    return Promise.reject(new Error('请求格式应为 multipart/form-data'));
  }
  const boundary = String(m[1] || m[2] || '').trim();
  if (!boundary) return Promise.reject(new Error('表单缺少分隔符'));
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let finished = false;
    const fail = (message) => {
      if (finished) return;
      finished = true;
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.on('error', () => {});
      req.resume();
      reject(new Error(message));
    };
    function onData(c) {
      size += c.length;
      if (size > limit) { fail(`文件不能超过 ${Math.floor(limit / 1024 / 1024)}MB`); return; }
      chunks.push(c);
    }
    function onEnd() {
      if (finished) return;
      finished = true;
      try { resolve(parseMultipart(Buffer.concat(chunks, size), boundary)); }
      catch (e) { reject(new Error(`表单解析失败：${e.message}`)); }
    }
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', (e) => { if (!finished) { finished = true; reject(e); } });
  });
}
// 与其它敏感附件一致：走 UPLOADS_ENABLED 总开关 + 上传并发闸门
async function receiveMultipart(req) {
  if (!UPLOADS_ENABLED) {
    const e = new Error('附件上传功能暂未开放');
    e.status = 403;
    throw e;
  }
  if (!uploadGate.tryEnter()) {
    const e = new Error('当前上传任务较多，请稍后重试');
    e.status = 503;
    throw e;
  }
  try {
    return await readMultipart(req, data.DOC_MAX_BYTES + 1024 * 1024);
  } finally {
    uploadGate.leave();
  }
}
// 下载：中文文件名按 RFC 5987 编码，ASCII 兜底名去掉非可打印字符
function sendDownload(res, name, buf) {
  const fileName = String(name || 'file').replace(/[\r\n"]/g, '_');
  const fallback = fileName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || 'download';
  res.writeHead(200, {
    'Content-Type': 'application/octet-stream',
    'Content-Disposition': `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(buf);
}
route('GET', '/api/docs', h(async (req, res) => {
  const user = await requirePerm(req, res, 'doc_view');
  if (!user) return;
  const q = new URL(req.url, 'http://localhost').searchParams;
  send(res, 200, await data.listDocs({
    q: q.get('q') || '',
    type: q.get('type') || '',
    product: q.get('product') || '',
    supplier: q.get('supplier') || '',
  }));
}));
route('POST', '/api/docs', h(async (req, res) => {
  const user = await requirePerm(req, res, 'doc_edit');
  if (!user) return;
  const form = await receiveMultipart(req);
  send(res, 200, await data.saveDoc(user, form.fields, form.file));
}));
route('GET', '/api/docs/:id/download', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'doc_view');
  if (!user) return;
  const file = await data.getDocFile(user, id);
  sendDownload(res, file.fileName, file.buf);
}));
route('POST', '/api/docs/:id/void', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'doc_edit');
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.voidDoc(user, id, body['原因'] || body.reason || ''));
}));

// ---------- 客户档案与跟进记录 ----------
route('GET', '/api/crm/summary', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['crm_view', 'crm_edit']);
  if (!user) return;
  send(res, 200, await data.crmSummary());
}));
// 客户情况汇总：全量客户 + 建档人/最后编辑人 + 项目进度（多人协作）
route('GET', '/api/crm/overview', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['crm_view', 'crm_edit']);
  if (!user) return;
  send(res, 200, await data.crmOverview());
}));
// 客户档案：按建档人归属，只返回自己建的（超级管理员看全部）
route('GET', '/api/crm/customers', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['crm_view', 'crm_edit']);
  if (!user) return;
  send(res, 200, await data.listCrmCustomers(user));
}));
// 全量客户名单：跟进/项目表单的客户选择器与汇总页用
route('GET', '/api/crm/customers/all', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['crm_view', 'crm_edit']);
  if (!user) return;
  send(res, 200, await data.listCrmCustomersAll());
}));
// 索样自动建档的客户（待核实）：列出与清理（只删无跟进记录的）
route('GET', '/api/crm/sample-auto', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['crm_view', 'crm_edit']);
  if (!user) return;
  send(res, 200, await data.listSampleAutoCustomers());
}));
route('POST', '/api/crm/sample-auto/cleanup', h(async (req, res) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.cleanupSampleAutoCustomers(user));
}));
// 历史自动建档客户归属到负责人名下（建档人为空且负责人能对上账号时）
route('POST', '/api/crm/sample-auto/assign', h(async (req, res) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.assignSampleAutoCustomers(user));
}));
route('POST', '/api/crm/customers', h(async (req, res) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.saveCrmCustomer(user, '', await readBody(req)));
}));
route('PUT', '/api/crm/customers/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.saveCrmCustomer(user, id, await readBody(req)));
}));
route('DELETE', '/api/crm/customers/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.deleteCrmCustomer(user, id));
}));
route('GET', '/api/crm/followups', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['crm_view', 'crm_edit']);
  if (!user) return;
  send(res, 200, await data.listCrmFollowups());
}));
route('POST', '/api/crm/followups', h(async (req, res) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.saveCrmFollowup(user, '', await readBody(req)));
}));
route('PUT', '/api/crm/followups/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.saveCrmFollowup(user, id, await readBody(req)));
}));
route('DELETE', '/api/crm/followups/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.deleteCrmFollowup(user, id));
}));
// 项目商机与阶段推进
route('GET', '/api/crm/projects', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['crm_view', 'crm_edit']);
  if (!user) return;
  send(res, 200, await data.listCrmProjects());
}));
route('POST', '/api/crm/projects', h(async (req, res) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.saveCrmProject(user, '', await readBody(req)));
}));
route('PUT', '/api/crm/projects/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.saveCrmProject(user, id, await readBody(req)));
}));
route('POST', '/api/crm/projects/:id/stage', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  const body = await readBody(req);
  const direction = String((body && body.direction) || 'next').toLowerCase();
  if (direction !== 'next' && direction !== 'prev') {
    send(res, 400, { error: 'direction 只能是 next 或 prev' });
    return;
  }
  send(res, 200, await data.advanceCrmProject(user, id, direction));
}));
route('DELETE', '/api/crm/projects/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'crm_edit');
  if (!user) return;
  send(res, 200, await data.deleteCrmProject(user, id));
}));

// ---------- 官网产品中心（后台管理，需 product_edit 权限） ----------
route('GET', '/api/admin/catalog', h(async (req, res) => {
  const user = await requirePerm(req, res, 'product_edit');
  if (!user) return;
  send(res, 200, await data.adminListWebsiteCatalog());
}));
route('POST', '/api/admin/catalog/products', h(async (req, res) => {
  const user = await requirePerm(req, res, 'product_edit');
  if (!user) return;
  send(res, 200, await data.adminSaveWebsiteProduct(user, '', await readBody(req)));
}));
route('PUT', '/api/admin/catalog/products/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'product_edit');
  if (!user) return;
  send(res, 200, await data.adminSaveWebsiteProduct(user, id, await readBody(req)));
}));
route('DELETE', '/api/admin/catalog/products/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'product_edit');
  if (!user) return;
  send(res, 200, await data.adminDeleteWebsiteProduct(user, id));
}));
route('POST', '/api/admin/catalog/products/:id/image', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'product_edit');
  if (!user) return;
  if (!uploadGate.tryEnter()) return send(res, 503, { error: '当前上传任务较多，请稍后重试' });
  try {
    const u = new URL(req.url, 'http://localhost');
    const fileName = u.searchParams.get('name') || 'product.jpg';
    const buf = await security.readUpload(req, { fileName, limit: data.PRODUCT_IMAGE_MAX_BYTES });
    send(res, 200, await data.saveWebsiteProductImage(user, id, fileName, req.headers['content-type'] || '', buf));
  } finally {
    uploadGate.leave();
  }
}));
route('POST', '/api/admin/catalog/series', h(async (req, res) => {
  const user = await requirePerm(req, res, 'product_edit');
  if (!user) return;
  send(res, 200, await data.adminSaveWebsiteSeries(user, '', await readBody(req)));
}));
route('PUT', '/api/admin/catalog/series/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'product_edit');
  if (!user) return;
  send(res, 200, await data.adminSaveWebsiteSeries(user, id, await readBody(req)));
}));
route('DELETE', '/api/admin/catalog/series/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'product_edit');
  if (!user) return;
  send(res, 200, await data.adminDeleteWebsiteSeries(user, id));
}));

// ---------- 氧芙商城（后台管理，需 shop 权限） ----------
route('GET', '/api/admin/shop/products', h(async (req, res) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  send(res, 200, await data.adminListShopProducts());
}));
route('POST', '/api/admin/shop/products', h(async (req, res) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  send(res, 200, await data.adminSaveShopProduct(user, '', await readBody(req)));
}));
route('PUT', '/api/admin/shop/products/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  send(res, 200, await data.adminSaveShopProduct(user, id, await readBody(req)));
}));
route('DELETE', '/api/admin/shop/products/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  send(res, 200, await data.adminDeleteShopProduct(user, id));
}));
route('GET', '/api/admin/shop/orders', h(async (req, res) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  send(res, 200, await data.adminListShopOrders());
}));
route('POST', '/api/admin/shop/orders/:id/confirm-payment', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  send(res, 200, await data.adminConfirmShopPayment(user, id));
}));
route('POST', '/api/admin/shop/orders/:id/ship', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  send(res, 200, await data.adminShipShopOrder(user, id));
}));
route('POST', '/api/admin/shop/orders/:id/finish', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  send(res, 200, await data.adminFinishShopOrder(user, id));
}));
route('POST', '/api/admin/shop/orders/:id/cancel', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.adminCancelShopOrder(user, id, body['备注'] || body.note || ''));
}));
route('GET', '/api/admin/shop/orders/:id/proof', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  const file = await data.readShopProof(id);
  if (!file) return send(res, 404, { error: '尚未上传付款水单' });
  sendFile(res, file.name, file.buf);
}));
route('GET', '/api/admin/shop/customers', h(async (req, res) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  send(res, 200, await data.adminListShopCustomers());
}));
route('POST', '/api/admin/shop/customers/:id/approve', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.adminReviewShopCustomer(user, id, true, body['备注']));
}));
route('POST', '/api/admin/shop/customers/:id/reject', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.adminReviewShopCustomer(user, id, false, body['备注'] || ''));
}));
route('PUT', '/api/admin/shop/customers/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'shop');
  if (!user) return;
  send(res, 200, await data.adminUpdateShopCustomer(user, id, await readBody(req)));
}));

// ---------- 微信网页授权（订阅号，静默获取 openid） ----------
route('GET', '/api/public/wx/config', h(async (req, res) => {
  const appid = process.env.WX_APPID || '';
  const secret = process.env.WX_SECRET || '';
  // 必须 AppID 与 AppSecret 同时具备才启用，避免半配置状态下反复跳转
  send(res, 200, { enabled: !!(appid && secret), appid: appid && secret ? appid : '' });
}));

route('GET', '/api/public/wx/openid', h(async (req, res) => {
  const appid = process.env.WX_APPID || '';
  const secret = process.env.WX_SECRET || '';
  if (!appid || !secret) return send(res, 503, { error: '微信授权未配置' });
  const u = new URL(req.url, 'http://localhost');
  const code = u.searchParams.get('code') || '';
  if (!code) return send(res, 400, { error: '缺少授权 code' });
  const url = `https://api.weixin.qq.com/sns/oauth2/access_token?appid=${encodeURIComponent(appid)}&secret=${encodeURIComponent(secret)}&code=${encodeURIComponent(code)}&grant_type=authorization_code`;
  const r = await fetch(url);
  const d = await r.json();
  if (!d.openid) return send(res, 400, { error: d.errmsg || '微信授权失败' });
  send(res, 200, { token: signConsumerToken(d.openid), expires_in: CONSUMER_TTL });
}));

// ---------- 微信小程序登录：wx.login 的 code 换 openid（只用于「我的记录」，不返回 session_key） ----------
// 必须单独配置小程序的 AppID/Secret：公众号的 AppID 无法用于 jscode2session，未配置时直接返回未启用
route('POST', '/api/public/wx/mini-session', h(async (req, res) => {
  const appid = process.env.WX_MINI_APPID || '';
  const secret = process.env.WX_MINI_SECRET || '';
  if (!appid || !secret) return send(res, 503, { enabled: false, error: '小程序登录未配置' });
  if (!(await publicLimiter.hit(`mini:${clientIp(req)}`, 30, 60000)).allowed) {
    return send(res, 429, { error: '请求过于频繁，请稍后再试' });
  }
  const body = await readBody(req);
  const code = String(body.code || '').trim();
  if (!code) return send(res, 400, { error: '缺少登录 code' });
  const url = `https://api.weixin.qq.com/sns/jscode2session?appid=${encodeURIComponent(appid)}&secret=${encodeURIComponent(secret)}&js_code=${encodeURIComponent(code)}&grant_type=authorization_code`;
  const r = await fetch(url);
  const d = await r.json();
  if (!d.openid) return send(res, 400, { error: d.errmsg || '微信登录失败' });
  // 只回短期签名 Token：openid 留在 Token 里由后端校验，不再作为客户端可直接提交的身份
  send(res, 200, { enabled: true, token: signConsumerToken(d.openid), expires_in: CONSUMER_TTL });
}));

// ---------- 公开注册（登录页自助注册，提交后待审批） ----------
route('POST', '/api/public/register', h(async (req, res) => {
  send(res, 200, await data.createRegistration(await readBody(req)));
}));

// ---------- 代注册新操作员（需 register 权限） ----------
route('POST', '/api/register', h(async (req, res) => {
  const user = await requirePerm(req, res, 'register');
  if (!user) return;
  send(res, 200, await data.createRegistration(await readBody(req)));
}));
// ---------- 注册审批 ----------
route('GET', '/api/registrations', h(async (req, res) => {
  const user = await requirePerm(req, res, 'approve');
  if (!user) return;
  send(res, 200, await data.listRegistrations());
}));
route('POST', '/api/registrations/:id/approve', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'approve');
  if (!user) return;
  send(res, 200, await data.approveRegistration(id, user));
}));
route('POST', '/api/registrations/:id/reject', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'approve');
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.rejectRegistration(id, user, body['备注']));
}));

// ---------- 用户管理 / 权限管理 ----------
route('GET', '/api/users', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['user_admin', 'perm_admin']);
  if (!user) return;
  send(res, 200, await data.listUsers());
}));
route('POST', '/api/users', h(async (req, res) => {
  const user = await requirePerm(req, res, 'user_admin');
  if (!user) return;
  send(res, 200, await data.createUser(await readBody(req), user));
}));
route('PUT', '/api/users/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'user_admin');
  if (!user) return;
  send(res, 200, await data.updateUser(id, await readBody(req), user));
}));
route('PUT', '/api/users/:id/perms', h(async (req, res, id) => {
  const user = await requireAnyPerm(req, res, ['user_admin', 'perm_admin']);
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.updateUserPerms(id, body.perms, user));
}));
route('DELETE', '/api/users/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'user_admin');
  if (!user) return;
  send(res, 200, await data.deleteUser(id, user));
}));

// ---------- 忘记密码（公开） ----------
route('POST', '/api/forgot/request', h(async (req, res) => {
  if (!(await publicLimiter.hit(`forgotreq:${clientIp(req)}`, 5, 10 * 60000)).allowed) {
    return send(res, 429, { error: '操作过于频繁，请稍后再试' });
  }
  send(res, 200, await data.requestPasswordReset(await readBody(req)));
}));
route('POST', '/api/forgot/confirm', h(async (req, res) => {
  if (!(await publicLimiter.hit(`forgotcfm:${clientIp(req)}`, 10, 10 * 60000)).allowed) {
    return send(res, 429, { error: '尝试次数过多，请稍后再试' });
  }
  send(res, 200, await data.confirmPasswordReset(await readBody(req)));
}));

// ---------- 发货 ----------
route('GET', '/api/products', h(async (req, res) => {
  const user = await requireAuth(req, res);
  if (!user) return;
  send(res, 200, await data.listProductNames());
}));
route('POST', '/api/shipping', h(async (req, res) => {
  const user = await requirePerm(req, res, 'ship_apply');
  if (!user) return;
  send(res, 200, await data.createShipRequest(user, await readBody(req)));
}));
route('GET', '/api/shipping', h(async (req, res) => {
  // 发货/发样记录含客户与地址：只有销售、发货处理与汇总统计相关岗位可读
  const user = await requireAnyPerm(req, res, ['ship_apply', 'ship_handle', 'sample', 'sales', 'stats', 'production']);
  if (!user) return;
  send(res, 200, await data.listShipRequests(user));
}));
route('POST', '/api/shipping/:id/handle', h(async (req, res, id) => {
  // 发样由「样品管理」处理，销售发货由「发货历史记录」处理
  const user = await requireAnyPerm(req, res, ['ship_handle', 'sample']);
  if (!user) return;
  send(res, 200, await data.handleShipRequest(user, id, await readBody(req)));
}));
// 已发货记录的物流信息补充 / 修改
route('PUT', '/api/shipping/:id', h(async (req, res, id) => {
  const user = await requireAnyPerm(req, res, ['ship_handle', 'sample']);
  if (!user) return;
  send(res, 200, await data.updateShipFields(user, id, await readBody(req)));
}));

// ---------- 生产使用明细 ----------
route('GET', '/api/production', h(async (req, res) => {
  const user = await requirePerm(req, res, 'production');
  if (!user) return;
  send(res, 200, await data.listProduction());
}));
route('PUT', '/api/production/:id', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'production');
  if (!user) return;
  send(res, 200, await data.updateProduction(id, await readBody(req), user.username));
}));
// 生产数据修改：覆盖原数据，并同步下游的产出出库 / 产出入库
route('PUT', '/api/production/:id/edit', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'production');
  if (!user) return;
  send(res, 200, await data.updateProductionFull(id, await readBody(req), user.username));
}));
// 多批次合并为一张生产单 / 生产单拆回
route('POST', '/api/production/merge', h(async (req, res) => {
  const user = await requirePerm(req, res, 'production');
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.mergeProductionItems(body.ids, body.orderNo, user.username));
}));
route('POST', '/api/production/:id/split', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'production');
  if (!user) return;
  send(res, 200, await data.splitProductionOrder(id, user.username));
}));
route('POST', '/api/production/:id/complete', h(async (req, res, id) => {
  const user = await requirePerm(req, res, 'production');
  if (!user) return;
  send(res, 200, await data.completeProduction(id, user.username));
}));

// ---------- 通知 ----------
route('GET', '/api/notifications', h(async (req, res) => {
  const user = await requireAuth(req, res);
  if (!user) return;
  send(res, 200, await data.listNotifications(user));
}));
route('POST', '/api/notifications/clear', h(async (req, res) => {
  const user = await requireAuth(req, res);
  if (!user) return;
  const body = await readBody(req);
  send(res, 200, await data.clearNotifications(user, body.category || ''));
}));
route('POST', '/api/notifications/:id/read', h(async (req, res, id) => {
  const user = await requireAuth(req, res);
  if (!user) return;
  send(res, 200, await data.markNotificationRead(user, id));
}));

// ---------- 汇总统计 ----------
route('GET', '/api/stats', h(async (req, res) => {
  const user = await requirePerm(req, res, 'stats');
  if (!user) return;
  send(res, 200, await data.getStats());
}));

// ---------- 入库成本单价（汇总统计核算毛利用） ----------
route('GET', '/api/product-costs', h(async (req, res) => {
  const user = await requireAnyPerm(req, res, ['stats', 'bonded_edit', 'shanghai_edit']);
  if (!user) return;
  send(res, 200, await data.getProductCosts());
}));

// ---------- 销量统计（按月） ----------
route('GET', '/api/sales/summary', h(async (req, res) => {
  const user = await requirePerm(req, res, 'stats');
  if (!user) return;
  const u = new URL(req.url, 'http://localhost');
  send(res, 200, await data.getSalesSummary(u.searchParams.get('month') || ''));
}));
route('GET', '/api/sales/customer', h(async (req, res) => {
  const user = await requirePerm(req, res, 'stats');
  if (!user) return;
  const u = new URL(req.url, 'http://localhost');
  const name = u.searchParams.get('name') || '';
  if (!name) return send(res, 400, { error: '缺少客户名称' });
  send(res, 200, await data.getCustomerShipments(name, u.searchParams.get('month') || ''));
}));

// ---------- 通用 CRUD 处理器 ----------
// 仓储类「查看」权限：本仓可编辑权限，或只读的库存查看权限（只读不会放开写接口）
const STOCK_READ_PERMS = ['bonded_edit', 'shanghai_edit', 'pickup', 'stock_view'];
async function requireStockRead(req, res) {
  return requireAnyPerm(req, res, STOCK_READ_PERMS);
}
async function listHandler(req, res, key, perm) {
  const user = Array.isArray(perm) ? await requireAnyPerm(req, res, perm) : await requirePerm(req, res, perm);
  if (!user) return;
  try { send(res, 200, await data.listTable(key)); } catch (e) { send(res, 500, { error: e.message }); }
}
// 管理端提交幂等：前端每次提交带 request_id，同一用户 + 同一接口 + 同一 id 只真正执行一次，
// 重复提交（卡顿连点、网络重发）直接返回首次结果，不会重复建单。
const idemStore = new Map();
const IDEM_TTL = Number(process.env.IDEM_TTL_MS || 10 * 60 * 1000);
const IDEM_MAX = 500;
function idemGet(k) {
  const hit = idemStore.get(k);
  if (!hit) return null;
  if (Date.now() - hit.at > IDEM_TTL) { idemStore.delete(k); return null; }
  return hit.result;
}
function idemSet(k, result) {
  if (idemStore.size >= IDEM_MAX) idemStore.delete(idemStore.keys().next().value);
  idemStore.set(k, { at: Date.now(), result });
}

async function createHandler(req, res, key, perm) {
  const user = await requirePerm(req, res, perm);
  if (!user) return;
  try {
    const body = await readBody(req);
    const rid = String(body.request_id || '').trim();
    delete body.request_id;
    const ck = rid ? `${user.username}|${key}|create|${rid}` : '';
    if (ck) { const hit = idemGet(ck); if (hit) return send(res, 200, { ...hit, idempotent: true }); }
    const result = await data.createRow(key, body, user.username);
    if (ck) idemSet(ck, result);
    send(res, 200, result);
  } catch (e) { send(res, 400, { error: e.message }); }
}
async function updateHandler(req, res, key, id, perm) {
  const user = await requirePerm(req, res, perm);
  if (!user) return;
  try { send(res, 200, await data.updateRow(key, id, await readBody(req), user.username)); } catch (e) { send(res, 400, { error: e.message }); }
}
async function deleteHandler(req, res, key, id, perm) {
  const user = await requirePerm(req, res, perm);
  if (!user) return;
  try { send(res, 200, await data.deleteRow(key, id, user.username)); } catch (e) { send(res, 400, { error: e.message }); }
}
// 表格批量新增：body = { rows: [ {字段:值}, ... ] }
async function batchCreateHandler(req, res, key, perm) {
  const user = await requirePerm(req, res, perm);
  if (!user) return;
  try {
    const body = await readBody(req);
    const rid = String(body.request_id || '').trim();
    const ck = rid ? `${user.username}|${key}|batch|${rid}` : '';
    if (ck) { const hit = idemGet(ck); if (hit) return send(res, 200, { ...hit, idempotent: true }); }
    const result = await data.batchCreateRows(key, body.rows, user.username);
    if (ck) idemSet(ck, result);
    send(res, 200, result);
  } catch (e) { send(res, 400, { error: e.message }); }
}

// ---------- 路由匹配 ----------
function matchRoute(method, urlPath) {
  for (const key of Object.keys(ROUTES)) {
    const [m, pattern] = key.split(' ');
    if (m !== method) continue;
    const patParts = pattern.split('/');
    const urlParts = urlPath.split('/');
    if (patParts.length !== urlParts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < patParts.length; i++) {
      if (patParts[i].startsWith(':')) params[patParts[i].slice(1)] = decodeURIComponent(urlParts[i]);
      else if (patParts[i] !== urlParts[i]) { ok = false; break; }
    }
    if (ok) return { handler: ROUTES[key], params };
  }
  return null;
}

// ---------- 静态文件 ----------
const TEXT_EXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt']);
const gzCache = new Map(); // 按「文件路径:长度」缓存 gzip 结果，避免重复压缩
function sendAsset(req, res, filePath, buf) {
  const ext = path.extname(filePath).toLowerCase();
  const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
  // HTML / JS / CSS / JSON 每次都要校验（走 304），避免部署文案或脚本更新后浏览器仍用旧缓存；
  // 图片、字体等二进制资源仍走短缓存
  const isAppAsset = String(req.url || '').startsWith('/app') || String(req.url || '').startsWith('/shop');
  const mustRevalidate = ext === '.html' || ext === '.js' || ext === '.css' || ext === '.json';
  headers['Cache-Control'] = (mustRevalidate || isAppAsset) ? 'no-cache' : 'public, max-age=600';
  // ETag 用内容摘要（不再只看长度，避免长度相同但内容变化时误判未更新）
  headers['ETag'] = `"${require('crypto').createHash('sha1').update(buf).digest('hex').slice(0, 20)}"`;
  if (String(req.headers['if-none-match'] || '') === headers['ETag']) {
    delete headers['Content-Type'];
    res.writeHead(304, headers);
    res.end();
    return;
  }
  if (TEXT_EXT.has(ext) && buf.length > 2048 && wantsGzip(req)) {
    const key = `${filePath}:${buf.length}`;
    let gz = gzCache.get(key);
    if (!gz) { gz = zlib.gzipSync(buf, { level: 6 }); gzCache.set(key, gz); }
    headers['Content-Encoding'] = 'gzip';
    headers['Vary'] = mergeVary(res, 'Accept-Encoding');
    headers['Content-Length'] = gz.length;
    res.writeHead(200, headers);
    res.end(gz);
    return;
  }
  headers['Content-Length'] = buf.length;
  res.writeHead(200, headers);
  res.end(buf);
}
function serveStatic(req, res, urlPath) {
  let rel = urlPath === '/' ? '/index.html' : urlPath;
  if (urlPath === '/app') rel = '/app/index.html';
  // 氧芙商城：单页 H5，/shop 与 /shop/ 都落到 shop/index.html（路由走 #/xxx）
  if (urlPath === '/shop' || urlPath === '/shop/') rel = '/shop/index.html';
  const filePath = path.join(PUBLIC_DIR, rel);
  if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      if (urlPath.startsWith('/app')) {
        return fs.readFile(path.join(PUBLIC_DIR, 'app/index.html'), (e2, b2) => {
          if (e2) { res.writeHead(404); return res.end('not found'); }
          sendAsset(req, res, path.join(PUBLIC_DIR, 'app/index.html'), b2);
        });
      }
      if (urlPath.startsWith('/shop')) {
        return fs.readFile(path.join(PUBLIC_DIR, 'shop/index.html'), (e2, b2) => {
          if (e2) { res.writeHead(404); return res.end('not found'); }
          sendAsset(req, res, path.join(PUBLIC_DIR, 'shop/index.html'), b2);
        });
      }
      res.writeHead(404); return res.end('not found');
    }
    sendAsset(req, res, filePath, buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const urlPath = url.pathname;
  // 安全响应头
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (IS_PROD) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  // CORS：默认仅同源；跨域来源必须命中白名单（生产）或本地开发地址（开发）
  const origin = req.headers.origin || '';
  if (origin && originAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  }
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (urlPath.startsWith('/api/')) {
    const matched = matchRoute(req.method, urlPath);
    if (matched) {
      try {
        const p = matched.params || {};
        const first = p.id !== undefined ? p.id : p.type;
        await matched.handler(req, res, first, p);
      }
      catch (e) { send(res, 500, { error: e.message }); }
    } else {
      send(res, 404, { error: '接口不存在' });
    }
    return;
  }
  serveStatic(req, res, urlPath);
});

// 启动策略：先保证服务能起来（静态页面与 /api/health 可用），再完成依赖飞书的初始化。
// 原因：初始化强依赖飞书接口，飞书不可用时若直接 process.exit(1)，systemd 会反复重启并在
// StartLimitBurst 后彻底停服，连官网静态页都打不开。这里改为后台按退避重试初始化，
// 初始化完成前业务接口可能返回错误，这是明确且可观测的降级，不伪装成功。
function listen() {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`氧芙森林工作台服务已启动，监听 0.0.0.0:${PORT}`);
  });
}

function afterSeeded() {
  data.repairSourceDictAndInbounds('system').catch((e) => console.error('repair failed:', e.message));
  data.repairSubtotals('system').catch((e) => console.error('repair subtotals failed:', e.message));
}

function bootstrap() {
  return data.seedUsers().then(afterSeeded);
}

if (lark.RUNTIME.readOnly) {
  console.log(`数据环境 ${lark.RUNTIME.environment} 为只读，跳过种子写入与启动修复任务`);
  listen();
} else {
  bootstrap()
    .then(() => listen())
    .catch((e) => {
      console.error('初始化失败（飞书接口不可用），服务仍将启动并提供静态页面与健康检查：', e.message);
      listen();
      let delay = 30000;
      const retry = () => {
        bootstrap().then(() => {
          console.log('初始化重试成功，业务接口恢复可用');
        }).catch((err) => {
          console.error(`初始化重试失败，${Math.round(delay / 1000)}s 后继续：`, err.message);
          setTimeout(retry, delay).unref();
          delay = Math.min(delay * 2, 10 * 60 * 1000);
        });
      };
      setTimeout(retry, delay).unref();
    });
}
