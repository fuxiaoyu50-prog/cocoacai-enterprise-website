'use strict';
// 微信公众号能力：access_token 缓存 + 订阅通知发送
// 设计原则：未配置（WX_SECRET 或 WX_TMPL_SHIP 为空）时所有发送静默跳过，绝不阻断业务主流程。
// 订阅号走 /cgi-bin/message/subscribe/bizsend（一次性订阅通知），不是模板消息。

// ---------- 配置 ----------
function getConfig() {
  return {
    appid: process.env.WX_APPID || '',
    secret: process.env.WX_SECRET || '',
    tmplShip: process.env.WX_TMPL_SHIP || '',
  };
}

// 三项齐全才视为「通知可用」
function isConfigured() {
  const c = getConfig();
  return !!(c.appid && c.secret && c.tmplShip);
}

// ---------- access_token 缓存（全局，7200s 有效，提前 60s 刷新） ----------
let cachedToken = null; // { token, expireAt }

async function getAccessToken() {
  const c = getConfig();
  if (!c.appid || !c.secret) throw new Error('wx not configured (appid/secret missing)');
  const now = Date.now();
  if (cachedToken && cachedToken.expireAt > now + 60 * 1000) return cachedToken.token;
  const url = `https://api.weixin.qq.com/cgi-bin/token?grant_type=client_credential&appid=${encodeURIComponent(c.appid)}&secret=${encodeURIComponent(c.secret)}`;
  const r = await fetch(url);
  const d = await r.json();
  if (!d.access_token) throw new Error(d.errmsg || 'get access_token failed');
  cachedToken = { token: d.access_token, expireAt: now + (Number(d.expires_in) || 7200) * 1000 };
  return cachedToken.token;
}

// ---------- 发货通知字段映射 ----------
// 业务字段 -> 微信模板变量名。变量名在公众号后台「我的模板 -> 详情」里查看（如 thing1 / phrase2）。
// 任一字段为空 -> buildShipData 返回 null -> 整条通知跳过，避免发出去缺字段报错。
// 优先用环境变量覆盖，便于不发版即可调整；没配环境变量时用下面的默认占位（空）。
const SHIP_FIELD_MAP = {
  订单号: process.env.WX_TMPL_F_ORDER || '',
  状态: process.env.WX_TMPL_F_STATUS || '',
  承运公司: process.env.WX_TMPL_F_CARRIER || '',
  运单号: process.env.WX_TMPL_F_TRACKING || '',
  发出地点: process.env.WX_TMPL_F_ORIGIN || '',
  发货时间: process.env.WX_TMPL_F_TIME || '',
};

function buildShipData(order, ship) {
  const raw = {
    订单号: (order && order.订单号) || (ship && ship.申请单号) || '',
    状态: '已发货',
    承运公司: (ship && ship.承运公司) || '',
    运单号: (ship && ship.运单号) || '',
    发出地点: (ship && ship.发出地点) || '',
    发货时间: (ship && ship.完成时间) || new Date().toISOString(),
  };
  const data = {};
  let complete = true;
  for (const bizKey of Object.keys(SHIP_FIELD_MAP)) {
    const wxKey = SHIP_FIELD_MAP[bizKey];
    if (!wxKey) { complete = false; continue; }
    // thing/character_string 等类型有长度限制，统一截断到 64 字符兜底
    data[wxKey] = { value: String(raw[bizKey] || '').slice(0, 64) };
  }
  return complete ? data : null;
}

// ---------- 底层发送 ----------
async function sendSubscribeNotice(openid, tmplId, data, page) {
  if (!openid || !tmplId) return { skipped: true, reason: 'missing openid or template_id' };
  const token = await getAccessToken();
  const body = {
    touser: openid,
    template_id: tmplId,
    page: page || '', // 点击通知跳转的网页路径（站点内相对路径）
    data,
  };
  const url = `https://api.weixin.qq.com/cgi-bin/message/subscribe/bizsend?access_token=${encodeURIComponent(token)}`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  return d; // { errcode:0, errmsg:'ok' } 或具体错误
}

// ---------- 业务入口：发货完成后推送 ----------
// order: orders 表记录的 fields（含 openid / 订单号）
// ship: { 申请单号, 承运公司, 运单号, 发出地点, 完成时间 }
// 任何异常都吞掉返回 skipped，调用方无需 try/catch。
async function notifyShipDone(order, ship) {
  try {
    if (!isConfigured()) return { skipped: true, reason: 'wx not configured' };
    const openid = order && order.openid ? String(order.openid) : '';
    if (!openid) return { skipped: true, reason: 'no openid on order' };
    const data = buildShipData(order, ship);
    if (!data) return { skipped: true, reason: 'ship field map incomplete' };
    const c = getConfig();
    const page = `/app/order-status.html?order=${encodeURIComponent((order && order.订单号) || '')}`;
    const res = await sendSubscribeNotice(openid, c.tmplShip, data, page);
    return res;
  } catch (e) {
    return { skipped: true, reason: String((e && e.message) || e) };
  }
}

module.exports = {
  isConfigured,
  getAccessToken,
  notifyShipDone,
  sendSubscribeNotice,
};
