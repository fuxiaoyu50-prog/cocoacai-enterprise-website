'use strict';
// 小程序登录配置自检：不需要真实 wx.login 的 code 也能判断 AppID/Secret 是否生效
// 用法：node scripts/mini-config-check.js [站点地址]
// 原理：微信对「AppID/Secret 正确但 code 无效」返回 40029 invalid code；对错误凭据返回 40013/40125。
// 所以只要拿到 invalid code，就说明后端已经正确读到小程序的 AppID 与 Secret。

const BASE = (process.argv[2] || process.env.COCOACAI_SITE || 'https://cocoacai.traesite.cn').replace(/\/+$/, '');

function explain(status, data, raw) {
  const msg = String((data && (data.errmsg || data.error)) || raw || '');
  if (status === 503) {
    return {
      ok: false,
      text: '未配置：后端 WX_MINI_APPID / WX_MINI_SECRET 为空。填好这两个变量并重新部署后再跑一次。',
    };
  }
  if (status === 429) return { ok: false, text: '请求过于频繁（触发了限流），稍后再试。' };
  if (status === 400 && /invalid code|code been used|invalid grant/i.test(msg)) {
    return { ok: true, text: '已生效：微信认可当前的 AppID 与 Secret（code 无效属预期，本自检用的就是假 code）。' };
  }
  if (/invalid appid|40013/i.test(msg)) {
    return { ok: false, text: 'AppID 无效：WX_MINI_APPID 填错，或与小程序的 AppID 不一致。' };
  }
  if (/invalid appsecret|40125|secret/i.test(msg)) {
    return { ok: false, text: 'Secret 无效：WX_MINI_SECRET 填错，请到小程序后台重置后重新填写。' };
  }
  return { ok: false, text: '未识别的返回，请人工核对：' + msg.slice(0, 160) };
}

(async () => {
  const url = BASE + '/api/public/wx/mini-session';
  console.log('检查地址：' + url);
  let res;
  let raw = '';
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'config-check' }),
    });
    raw = await res.text();
  } catch (e) {
    console.error('请求失败：' + (e && e.message ? e.message : e));
    process.exitCode = 2;
    return;
  }
  let data = {};
  try {
    data = JSON.parse(raw);
  } catch (_) {
    data = {};
  }
  const out = explain(res.status, data, raw);
  console.log('HTTP ' + res.status + '  ' + (raw || '').slice(0, 200));
  console.log((out.ok ? '[通过] ' : '[未通过] ') + out.text);
  if (!out.ok) process.exitCode = 1;
})();
