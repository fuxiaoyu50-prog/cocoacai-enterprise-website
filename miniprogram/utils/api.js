const BASE = 'https://cocoacai.traesite.cn';

function request(path, options) {
  const opt = options || {};
  return new Promise((resolve, reject) => {
    wx.request({
      url: BASE + path,
      method: opt.method || 'GET',
      data: opt.data || undefined,
      header: { 'content-type': 'application/json' },
      timeout: 15000,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) return resolve(res.data);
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
  // 查进度：订单号 / 发样单号 / 手机号 / openid 任一即可
  queryOrders(params) {
    return request('/api/public/my-orders?' + qs(params));
  },
  // wx.login 的 code 换 openid，仅用于「自动列出我的记录」
  miniSession(code) {
    return request('/api/public/wx/mini-session', { method: 'POST', data: { code } });
  },
};
