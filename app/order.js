(function () {
  'use strict';

  var state = { captchaId: '' };
  var PROFILE_KEY = 'cocoacai_customer_profile';
  var OPENID_KEY = 'cocoacai_openid';

  function isWeChat() { return /MicroMessenger/i.test(navigator.userAgent); }

  function getOpenid() {
    try { return localStorage.getItem(OPENID_KEY) || ''; } catch (e) { return ''; }
  }

  // 微信回调带 code：换取 openid 并清理地址栏，避免重复授权
  function handleWxCallback() {
    var params = new URLSearchParams(location.search);
    var code = params.get('code');
    if (!code) return false;
    params.delete('code');
    params.delete('state');
    var clean = location.pathname + (params.toString() ? '?' + params.toString() : '');
    try { history.replaceState(null, '', clean); } catch (e) { /* ignore */ }
    fetch('/api/public/wx/openid?code=' + encodeURIComponent(code))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (d && d.openid) {
          try { localStorage.setItem(OPENID_KEY, d.openid); } catch (e) { /* ignore */ }
        }
      })
      .catch(function () { /* 授权失败不阻断下单 */ });
    return true;
  }

  // 微信内首次进入：静默授权（snsapi_base，用户无感）
  function ensureOpenid() {
    if (!isWeChat() || getOpenid()) return;
    if (handleWxCallback()) return;
    fetch('/api/public/wx/config')
      .then(function (r) { return r.json(); })
      .then(function (cfg) {
        if (!cfg || !cfg.enabled || !cfg.appid) return;
        var redirect = encodeURIComponent(location.href.split('#')[0]);
        location.href = 'https://open.weixin.qq.com/connect/oauth2/authorize?appid=' +
          cfg.appid + '&redirect_uri=' + redirect +
          '&response_type=code&scope=snsapi_base&state=1#wechat_redirect';
      })
      .catch(function () { /* ignore */ });
  }

  var $ = function (id) { return document.getElementById(id); };
  var formWrap = $('form-wrap');
  var doneView = $('done');
  var errEl = $('err');

  // ---------- 客户信息记忆：下次下单自动填充 ----------
  var PROFILE_FIELDS = [
    ['company', '品牌公司'],
    ['receiver', '收货人'],
    ['phone', '联系电话'],
    ['address', '收货地址'],
    ['purpose', '用途'],
    ['sales-manager', '服务销售经理']
  ];

  function loadProfile() {
    var p = null;
    try { p = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'); } catch (e) { p = null; }
    if (!p) return false;
    var filled = false;
    PROFILE_FIELDS.forEach(function (pair) {
      var val = p[pair[0]];
      if (val) {
        $(pair[0]).value = val;
        filled = true;
      }
    });
    if (filled) $('profile-tip').classList.remove('hidden');
    return filled;
  }

  function saveProfile() {
    var p = {};
    PROFILE_FIELDS.forEach(function (pair) { p[pair[0]] = $(pair[0]).value.trim(); });
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (e) { /* 隐私模式忽略 */ }
  }

  function clearProfile() {
    try { localStorage.removeItem(PROFILE_KEY); } catch (e) { /* ignore */ }
    PROFILE_FIELDS.forEach(function (pair) { $(pair[0]).value = ''; });
    $('profile-tip').classList.add('hidden');
  }

  $('profile-clear').addEventListener('click', clearProfile);

  function flashBtn(btn, text, origin) {
    btn.textContent = text;
    btn.disabled = true;
    setTimeout(function () {
      btn.textContent = origin;
      btn.disabled = false;
    }, 1600);
  }

  $('profile-save').addEventListener('click', function () {
    if (!$('company').value.trim() && !$('receiver').value.trim() && !$('phone').value.trim()) {
      showErr('请先填写品牌/公司、收货人或电话后再保存');
      return;
    }
    showErr('');
    saveProfile();
    $('profile-tip').classList.remove('hidden');
    flashBtn(this, '已保存', '保存我的信息');
  });

  $('profile-reset').addEventListener('click', function () {
    clearProfile();
    flashBtn(this, '已清空', '清空');
  });

  function showErr(msg) {
    errEl.textContent = msg || '';
    if (msg) errEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  // 本页只处理样品申请（索样），不再提供采购下单
  function loadCaptcha() {
    var box = $('cap-img');
    box.textContent = '加载中';
    fetch('/api/public/captcha')
      .then(function (r) { return r.json(); })
      .then(function (d) {
        state.captchaId = d.id;
        box.innerHTML = d.svg;
      })
      .catch(function () {
        box.textContent = '点击重试';
      });
  }
  $('cap-img').addEventListener('click', loadCaptcha);

  $('phone').addEventListener('input', function (e) {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 11);
  });
  $('cap-code').addEventListener('input', function (e) {
    e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
  });

  $('order-form').addEventListener('submit', function (e) {
    e.preventDefault();
    showErr('');
    var note = $('sample-note').value.trim();
    if (!note) { showErr('请填写需求概述'); return; }
    var body = {
      '订单类型': '样品',
      '样品说明': note,
      '服务销售经理': $('sales-manager').value.trim(),
      '用途': $('purpose').value.trim(),
      '品牌公司': $('company').value.trim(),
      '收货人': $('receiver').value.trim(),
      '联系电话': $('phone').value.trim(),
      '收货地址': $('address').value.trim(),
      captcha_id: state.captchaId,
      captcha_code: $('cap-code').value.trim(),
      openid: getOpenid()
    };

    var btn = $('submit-btn');
    btn.disabled = true;
    btn.textContent = '提交中…';

    fetch('/api/public/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
      .then(function (r) {
        return r.json().then(function (d) { return { ok: r.ok, data: d }; });
      })
      .then(function (res) {
        if (!res.ok) {
          showErr(res.data.error || '提交失败，请稍后重试');
          btn.disabled = false;
          btn.textContent = '提交申请';
          $('cap-code').value = '';
          loadCaptcha();
          return;
        }
        $('done-no').textContent = res.data['订单号'] || '';
        saveProfile();
        formWrap.classList.add('hidden');
        doneView.classList.remove('hidden');
        window.scrollTo(0, 0);
      })
      .catch(function () {
        showErr('网络异常，请检查网络后重试');
        btn.disabled = false;
        btn.textContent = '提交申请';
      });
  });

  $('again').addEventListener('click', function () {
    $('order-form').reset();
    doneView.classList.add('hidden');
    formWrap.classList.remove('hidden');
    loadProfile();
    loadCaptcha();
    window.scrollTo(0, 0);
  });

  ensureOpenid();
  loadProfile();
  loadCaptcha();
})();
