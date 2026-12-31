const BASE = 'https://cocoacai.traesite.cn';
// 后端签发的短期身份 Token（2 小时）。openid 不再由客户端保存或提交，
// 身份只存在于 Token 内部，由后端校验后读取。
const TOKEN_KEY = 'cocoacai_consumer_token';

function getToken() {
  try { return wx.getStorageSync(TOKEN_KEY) || ''; } catch (e) { return ''; }
}

function persistToken(token) {
  try {
    if (token) wx.setStorageSync(TOKEN_KEY, token);
    else wx.removeStorageSync(TOKEN_KEY);
  } catch (e) { /* 存储失败不影响本次请求 */ }
}

let memoryToken = '';

function currentToken() {
  return memoryToken || getToken();
}

function clearToken() {
  memoryToken = '';
  persistToken('');
}

function request(path, options) {
  const opt = options || {};
  const header = { 'content-type': 'application/json' };
  const token = currentToken();
  if (token) header.Authorization = 'Bearer ' + token;
  return new Promise((resolve, reject) => {
    wx.request({
      url: BASE + path,
      method: opt.method || 'GET',
      data: opt.data || undefined,
      header,
      timeout: 15000,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(res.data);
        // Token 过期/被改：清掉本地 Token，下次进入页面会重新 wx.login
        if (res.statusCode === 401 && token) clearToken();
        const err = new Error((res.data && res.data.error) || '请求失败，请稍后重试');
        err.statusCode = res.statusCode;
        reject(err);
      },
      fail() {
        reject(new Error('网络异常，请检查网络后重试'));
      },
    });
  });
}

function qs(params) {
  const parts = [];
  Object.keys(params || {}).forEach((k) => {
    const v = params[k];
    if (v === undefined || v === null || v === '') return;
    parts.push(encodeURIComponent(k) + '=' + encodeURIComponent(v));
  });
  return parts.join('&');
}

module.exports = {
  BASE,
  getToken,
  clearToken,
  saveToken(token) {
    memoryToken = token || '';
    persistToken(token);
  },
  // 幂等键：同一次下单的重试沿用同一个 id，后端据此返回原订单号
  newRequestId() {
    return 'mp-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  },
  // 图形验证码（位图，小程序 image 直接渲染）
  getCaptcha() {
    return request('/api/public/captcha?format=png');
  },
  // 官网产品目录（与官网产品中心同一份数据，已在后台下架的不出现）
  getCatalog() {
    return request('/api/public/catalog');
  },
  // 提交索样申请：写入飞书 orders 表，工作台「待处理发货需求」可见
  submitOrder(payload) {
    return request('/api/public/order', { method: 'POST', data: payload });
  },
  // 查进度：完整订单编码 / 下单手机号；已登录时自动列出本人记录（Token 鉴权）
  queryOrders(params) {
    const q = qs(params);
    return request('/api/public/my-orders' + (q ? '?' + q : ''));
  },
  // wx.login 的 code 只能由后端兑换，兑换成功后端返回短期签名 Token
  miniSession(code) {
    return request('/api/public/wx/mini-session', { method: 'POST', data: { code } });
  },
};
