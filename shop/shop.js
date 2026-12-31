/* =========================================================
   氧芙森林 · 原料商城（H5 单页）
   路由：#/home #/p/:id #/cart #/checkout #/orders #/order/:id
        #/login #/register #/me
   ========================================================= */
(function () {
  'use strict';

  var TOKEN_KEY = 'cocoacai_shop_token';
  var CUST_KEY = 'cocoacai_shop_customer';
  var CART_KEY = 'cocoacai_shop_cart';
  var PROFILE_KEY = 'cocoacai_shop_profile';

  // 对公转账信息：账户资料确认后填入（为空时前台只提示联系业务经理）
  var PAY_INFO = {
    company: '',
    bank: '',
    account: '',
    tip: '下单后业务经理会与您确认对公账户；转账时请在附言中填写订单号，并在订单页上传付款水单。'
  };

  var state = {
    token: '',
    customer: null,
    cart: [],
    catalog: [],
    catalogAt: 0,
    category: '全部',
    order: null,
    navToken: 0
  };

  var $app = document.getElementById('app');
  var toastTimer = null;

  // ---------------- 顶部站头（与官网同款：品牌 + 导航，桌面/手机通用） ----------------
  function renderSiteHead() {
    var host = document.getElementById('site-head');
    if (!host) return;
    var r = currentRoute();
    var active = r.name === 'p' ? 'home' : (r.name === 'order' ? 'orders' : r.name);
    var n = cartCount();
    var links = [
      { key: 'home', label: '商城首页', hash: '#/home', pc: true },
      { key: 'orders', label: '我的订单', hash: '#/orders', pc: true },
      { key: 'cart', label: '购物车', hash: '#/cart', pc: false },
      { key: 'me', label: isLogin() ? '我的' : '登录 / 注册', hash: '#/me', pc: true }
    ];
    host.innerHTML = '<header class="site-head"><div class="sh-inner">'
      + '<a class="sh-brand" href="#/home"><span class="sh-kicker">COCOACAI</span>'
      + '<span class="sh-name">氧芙商城</span></a>'
      + '<nav class="sh-nav">'
      + '<a class="sh-link sh-pc" href="/">官网首页</a>'
      + links.map(function (l) {
        var badge = l.key === 'cart' && n > 0 ? '<span class="sh-badge">' + (n > 99 ? '99+' : n) + '</span>' : '';
        return '<a class="sh-link' + (l.pc ? ' sh-pc' : '') + (active === l.key ? ' on' : '') + '" href="' + l.hash + '">'
          + l.label + badge + '</a>';
      }).join('')
      + '</nav></div></header>';
  }

  // 返回官网：内核不支持跨文档过渡时先淡出品牌遮罩，避免整页白屏硬切
  function bindExitVeil() {
    var vt = typeof document.startViewTransition === 'function'
      && !!window.CSS && !!CSS.supports && CSS.supports('selector(::view-transition-old(root))');
    if (vt) return;
    document.addEventListener('click', function (e) {
      var t = e.target;
      var a = t && t.closest ? t.closest('a[href="/"]') : null;
      if (!a || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      var veil = document.createElement('div');
      veil.className = 'shop-veil';
      veil.innerHTML = '<div class="shop-veil-inner"><span class="shop-veil-mark">COCOACAI</span>'
        + '<span class="shop-veil-name">氧芙森林</span>'
        + '<span class="shop-veil-tip">正在返回官网…</span></div>';
      document.body.appendChild(veil);
      requestAnimationFrame(function () { veil.classList.add('on'); });
      setTimeout(function () { location.href = '/'; }, 280);
    });
  }

  // ---------------- 基础工具 ----------------
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function money(n) {
    var v = Number(n) || 0;
    return '¥' + v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function toast(msg, isErr) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.className = 'toast' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast hidden'; }, 2400);
  }
  function store(key, val) {
    try {
      if (val === null) localStorage.removeItem(key);
      else localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
    } catch (e) { /* 隐私模式忽略 */ }
  }
  function read(key) {
    try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
  }
  function readJSON(key, fallback) {
    try {
      var v = JSON.parse(localStorage.getItem(key) || 'null');
      return v == null ? fallback : v;
    } catch (e) { return fallback; }
  }
  function go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  // ---------------- 请求 ----------------
  async function api(path, opts) {
    var o = opts || {};
    var headers = o.headers || {};
    var body = o.body;
    if (state.token) headers.Authorization = 'Bearer ' + state.token;
    if (body && typeof body !== 'string') {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(body);
    }
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 20000);
    try {
      var res = await fetch(path, { method: o.method || 'GET', headers: headers, body: body, signal: ctrl.signal });
      var data = null;
      try { data = await res.json(); } catch (e) { data = null; }
      if (!res.ok) {
        if (res.status === 401 && state.token) clearAuth();
        throw new Error((data && data.error) || ('请求失败（' + res.status + '）'));
      }
      return data;
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('网络超时，请检查网络后重试');
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  function clearAuth() {
    state.token = '';
    state.customer = null;
    store(TOKEN_KEY, null);
    store(CUST_KEY, null);
  }
  function isLogin() { return !!state.token && !!state.customer; }

  // ---------------- 购物车 ----------------
  function loadCart() {
    var arr = readJSON(CART_KEY, []);
    return Array.isArray(arr) ? arr.filter(function (x) { return x && x.id; }) : [];
  }
  function saveCart() { store(CART_KEY, state.cart); }
  function cartCount() { return state.cart.reduce(function (s, x) { return s + (Number(x.qty) || 0); }, 0); }
  function findCartLine(id) { return state.cart.filter(function (x) { return x.id === id; })[0] || null; }
  function addCart(p, qty) {
    var line = findCartLine(p.id);
    var q = Math.max(Number(qty) || 0, 1);
    if (line) line.qty = Number(line.qty) + q;
    else state.cart.push({ id: p.id, code: p.code, name: p.name, unit: p.unit, spec: p.spec, minQty: p.minQty || 1, image: p.image || '', qty: q });
    saveCart();
    toast('已加入购物车');
    // 只更新购物车角标，不整页重渲染，避免与「立即跳转」抢渲染
    if (currentRoute().name === 'cart') render();
    else refreshCartBadge();
  }
  function refreshCartBadge() {
    renderSiteHead();
    var n = cartCount();
    Array.prototype.forEach.call(document.querySelectorAll('.tab[data-nav="#/cart"]'), function (b) {
      var old = b.querySelector('.dot');
      if (old) old.parentNode.removeChild(old);
      if (n > 0) {
        var s = document.createElement('span');
        s.className = 'dot';
        s.textContent = n > 99 ? '99+' : String(n);
        b.appendChild(s);
      }
    });
  }
  function setCartQty(id, qty) {
    var line = findCartLine(id);
    if (!line) return;
    var q = Math.max(1, Math.floor(Number(qty) || 1));
    if (line.minQty && q < line.minQty) q = line.minQty;
    line.qty = q;
    saveCart();
    render();
  }
  function removeCart(id) {
    state.cart = state.cart.filter(function (x) { return x.id !== id; });
    saveCart();
    render();
  }

  // ---------------- 商品目录 ----------------
  async function loadCatalog(force) {
    if (!force && state.catalog.length && Date.now() - state.catalogAt < 60000) return state.catalog;
    var list = await api('/api/shop/products');
    state.catalog = Array.isArray(list) ? list : [];
    state.catalogAt = Date.now();
    return state.catalog;
  }
  function productOf(id) {
    return state.catalog.filter(function (p) { return p.id === id; })[0] || null;
  }

  // ---------------- 布局组件 ----------------
  function topbar(title, backHash, rightHtml) {
    return '<div class="topbar">'
      + '<button type="button" class="tb-back" data-back="' + esc(backHash || '') + '">‹</button>'
      + '<div class="tb-title">' + esc(title) + '</div>'
      + (rightHtml || '')
      + '</div>';
  }
  function tabbar(active) {
    var n = cartCount();
    var ico = {
      home: '<svg viewBox="0 0 24 24"><path d="M3.5 10.6 12 3.5l8.5 7.1"/><path d="M5.8 9.6V20.5h12.4V9.6"/></svg>',
      orders: '<svg viewBox="0 0 24 24"><path d="M7 3.5h10v17l-5-3-5 3z"/></svg>',
      cart: '<svg viewBox="0 0 24 24"><path d="M3 5h2.2l2.3 10.4h9.4L19 8.2H6"/><circle cx="9.4" cy="19" r="1.3"/><circle cx="17.2" cy="19" r="1.3"/></svg>',
      me: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.2" r="3.5"/><path d="M4.8 20c1.1-3.5 4-5.3 7.2-5.3s6.1 1.8 7.2 5.3"/></svg>'
    };
    var items = [
      { key: 'home', label: '首页', hash: '#/home' },
      { key: 'orders', label: '订单', hash: '#/orders' },
      { key: 'cart', label: '购物车', hash: '#/cart' },
      { key: 'me', label: '我的', hash: '#/me' }
    ];
    return '<nav class="tabbar">' + items.map(function (it) {
      var badge = it.key === 'cart' && n > 0 ? '<span class="dot">' + (n > 99 ? '99+' : n) + '</span>' : '';
      return '<button type="button" class="tab' + (active === it.key ? ' on' : '') + '" data-nav="' + it.hash + '">'
        + '<span class="ico">' + ico[it.key] + '</span>' + it.label + badge + '</button>';
    }).join('') + '</nav>';
  }
  function emptyBox(ico, text, actionHtml) {
    return '<div class="empty"><span class="big">' + ico + '</span>' + text + (actionHtml || '') + '</div>';
  }
  function statusClass(st) {
    switch (st) {
      case '待付款': return 'st-unpaid';
      case '待确认收款': return 'st-proof';
      case '已付款': return 'st-paid';
      case '已发货': return 'st-shipped';
      case '已完成': return 'st-done';
      default: return 'st-cancel';
    }
  }
  function cardMedia(p, cls) {
    return '<div class="' + cls + '">'
      + (p.image
        ? '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '" onerror="this.style.display=\'none\';this.parentNode.classList.add(\'no-img\')" />'
        : '<span class="ph">' + esc((p.name || '·').slice(0, 2)) + '</span>')
      + '</div>';
  }
  function bindBack(root) {
    var b = root.querySelector('[data-back]');
    if (!b) return;
    b.onclick = function () {
      var target = b.getAttribute('data-back');
      if (target) go(target);
      else if (history.length > 1) history.back();
      else go('#/home');
    };
  }
  function bindNav(root) {
    Array.prototype.forEach.call(root.querySelectorAll('[data-nav]'), function (b) {
      b.onclick = function () { go(b.getAttribute('data-nav')); };
    });
  }

  // ---------------- 首页 ----------------
  async function pageHome() {
    var my = state.navToken;
    $app.innerHTML = '<div class="loading">正在加载商品…</div>';
    var list;
    try { list = await loadCatalog(true); } catch (e) {
      if (state.navToken !== my) return;
      $app.innerHTML = topbar('氧芙商城', '#/home')
        + '<div class="empty"><span class="big">!</span>' + esc(e.message)
        + '<div style="margin-top:14px"><button type="button" class="btn btn-ghost btn-sm" id="retry">重试</button></div></div>';
      bindBack($app);
      document.getElementById('retry').onclick = pageHome;
      return;
    }
    if (state.navToken !== my) return;
    var cats = ['全部'];
    list.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });
    if (cats.indexOf(state.category) < 0) state.category = '全部';
    var shown = list.filter(function (p) { return state.category === '全部' || p.category === state.category; });

    var html = ''
      + '<section class="hero">'
      + '<div class="hero-media"><img src="/assets/hero-plantation.jpg" alt="巴西莓原料产地" /></div>'
      + '<div class="hero-scrim"></div>'
      + '<div class="hero-inner">'
      + '<p class="eyebrow">Cocoacai · B2B 氧芙商城</p>'
      + '<h1>亚马逊雨林<span>巴西莓原料 · 直供</span></h1>'
      + '<p>整袋整箱 · 冷冻原浆 · 企业客户可在线下单、对公转账</p>'
      + '</div>'
      + '</section>'
      + '<div class="chips">' + cats.map(function (c) {
        return '<button type="button" class="chip' + (state.category === c ? ' on' : '') + '" data-cat="' + esc(c) + '">' + esc(c) + '</button>';
      }).join('') + '</div>'
      + '<div class="section-head"><div><div class="kicker">PRODUCTS</div><h2>主推产品</h2></div>'
      + '<div class="more">' + (isLogin() ? '价格已按您的等级显示' : '登录后查看专属价格') + '</div></div>';

    if (!shown.length) {
      html += emptyBox('·', '该分类下暂无在售商品');
    } else {
      html += '<div class="grid">' + shown.map(function (p) {
        var priceHtml = p.priceVisible && p.priceFrom != null
          ? '<div class="price">' + money(p.priceFrom) + '<small>/' + esc(p.unit || '件') + ' 起</small></div>'
          : '<div class="price locked">登录查看价格</div>';
        return '<article class="card" data-p="' + esc(p.id) + '">'
          + '<div class="card-media">'
          + (p.image
            ? '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy" onerror="this.style.display=\'none\';this.parentNode.classList.add(\'no-img\')" />'
            : '<span class="ph">' + esc((p.name || '·').slice(0, 2)) + '</span>')
          + '<span class="badge' + (p.inStock ? '' : ' book') + '">' + esc(p.stockText || '现货') + '</span>'
          + '</div>'
          + '<div class="card-body">'
          + '<div class="card-name">' + esc(p.name) + '</div>'
          + '<div class="card-meta">' + esc([p.spec, p.pack].filter(Boolean).join(' · ')) + '</div>'
          + '<div class="card-meta">起订 ' + esc(p.minQty) + esc(p.unit || '') + '</div>'
          + '<div class="card-foot">' + priceHtml
          + '<button type="button" class="add-btn" data-add="' + esc(p.id) + '" title="加入购物车">+</button>'
          + '</div></div></article>';
      }).join('') + '</div>';
    }
    html += '<div class="foot-note">氧芙森林 COCOACAI · 巴西莓原料供应<br/>企业采购请使用手机号注册，审核通过后即可查看价格</div>';
    html += tabbar('home');
    $app.innerHTML = html;
    bindNav($app);
    Array.prototype.forEach.call($app.querySelectorAll('[data-cat]'), function (b) {
      b.onclick = function () { state.category = b.getAttribute('data-cat'); pageHome(); };
    });
    Array.prototype.forEach.call($app.querySelectorAll('.card'), function (c) {
      c.onclick = function (e) {
        if (e.target.closest('[data-add]')) return;
        go('#/p/' + c.getAttribute('data-p'));
      };
    });
    Array.prototype.forEach.call($app.querySelectorAll('[data-add]'), function (b) {
      b.onclick = function (e) {
        e.stopPropagation();
        var p = productOf(b.getAttribute('data-add'));
        if (!p) return;
        addCart(p, p.minQty || 1);
      };
    });
  }

  // ---------------- 商品详情 ----------------
  async function pageProduct(id) {
    var my = state.navToken;
    $app.innerHTML = '<div class="loading">正在加载…</div>';
    var p;
    try {
      p = await api('/api/shop/products/' + encodeURIComponent(id));
    } catch (e) {
      if (state.navToken !== my) return;
      $app.innerHTML = topbar('商品详情', '#/home') + emptyBox('!', esc(e.message))
        + '<div style="padding:0 16px"><button type="button" class="btn btn-ghost btn-block" data-back="#/home">返回商城</button></div>';
      bindBack($app);
      var bk = $app.querySelector('.btn-block');
      if (bk) bk.onclick = function () { go('#/home'); };
      return;
    }
    if (state.navToken !== my) return;
    var tiers = p.tiers || [];
    var priceLine = p.priceVisible && p.priceFrom != null
      ? '<div class="detail-price"><b>' + money(p.priceFrom) + '</b><span>/' + esc(p.unit || '件') + ' 起（含税，不含运费）</span></div>'
      : '<div class="detail-price locked"><b>登录后查看专属价格</b><span>企业客户审核通过后可见</span></div>';

    var html = topbar('商品详情', '#/home')
      + cardMedia(p, 'detail-media')
      + '<div class="detail-block">'
      + '<h1 class="detail-title">' + esc(p.name) + '</h1>'
      + '<p class="detail-sub">' + esc([p.spec, p.pack, p.category].filter(Boolean).join(' · ')) + '</p>'
      + priceLine
      + '<dl class="kv">'
      + '<dt>产品规格</dt><dd>' + esc(p.spec || '—') + '</dd>'
      + '<dt>包装</dt><dd>' + esc(p.pack || '—') + '</dd>'
      + '<dt>计价单位</dt><dd>' + esc(p.unit || '—') + '</dd>'
      + '<dt>起订量</dt><dd>' + esc(p.minQty) + esc(p.unit || '') + '</dd>'
      + '<dt>供货状态</dt><dd>' + esc(p.stockText || '现货') + '</dd>'
      + '</dl>'
      + (tiers.length ? '<table class="tiers"><thead><tr><th>采购数量</th><th>单价（元/' + esc(p.unit || '件') + '）</th></tr></thead><tbody>'
        + tiers.map(function (t, i) {
          var next = tiers[i + 1];
          var range = next ? (t.min + ' ~ ' + (next.min - 1)) : (t.min + ' 以上');
          return '<tr><td>' + esc(range) + esc(p.unit || '') + '</td><td class="n">' + money(t.price) + '</td></tr>';
        }).join('') + '</tbody></table>' : '')
      + '</div>'
      + (p.selling && p.selling.length
        ? '<div class="detail-block"><h3 class="h-block-title">Selling Points</h3><ul class="sell-list">'
          + p.selling.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul></div>'
        : '')
      + (p.intro ? '<div class="detail-block"><h3 class="h-block-title">Product</h3><p class="detail-p">' + esc(p.intro) + '</p></div>' : '')
      + '<div class="detail-block"><h3 class="h-block-title">Purchase Notes</h3><p class="detail-p">'
      + '· 企业客户手机号注册，审核通过后可查看专属价格并下单\n'
      + '· 首期仅支持线下对公转账：下单 → 上传付款水单 → 我们确认到账 → 安排发货\n'
      + '· 下单不锁库存，实际发货以仓库现货与业务确认为准\n'
      + '· 需要样品或特殊规格？可回到官网「联系索样」提交需求'
      + '</p></div>'
      + '<div class="buybar">'
      + '<div class="stepper"><button type="button" data-step="-">−</button>'
      + '<input type="number" id="qty" value="' + esc(p.minQty || 1) + '" min="' + esc(p.minQty || 1) + '" inputmode="numeric" />'
      + '<button type="button" data-step="+">+</button></div>'
      + '<button type="button" class="btn btn-ghost btn-grow" id="btn-cart">加入购物车</button>'
      + '<button type="button" class="btn btn-primary btn-grow" id="btn-buy">立即购买</button>'
      + '</div>';
    $app.innerHTML = html;
    bindBack($app);
    var qty = document.getElementById('qty');
    var min = Number(p.minQty) || 1;
    Array.prototype.forEach.call($app.querySelectorAll('[data-step]'), function (b) {
      b.onclick = function () {
        var v = Math.floor(Number(qty.value) || min);
        v += b.getAttribute('data-step') === '+' ? 1 : -1;
        qty.value = Math.max(min, v);
      };
    });
    qty.onblur = function () {
      var v = Math.floor(Number(qty.value) || min);
      qty.value = Math.max(min, v);
    };
    document.getElementById('btn-cart').onclick = function () { addCart(p, qty.value); };
    document.getElementById('btn-buy').onclick = function () {
      addCart(p, qty.value);
      go('#/cart');
    };
  }

  // ---------------- 购物车 ----------------
  async function pageCart() {
    var my = state.navToken;
    $app.innerHTML = '<div class="loading">正在加载…</div>';
    var hasPrice = false;
    try {
      await loadCatalog(false);
      hasPrice = state.catalog.some(function (p) { return p.priceVisible; });
    } catch (e) { /* 目录失败不阻断购物车展示 */ }
    if (state.navToken !== my) return;

    if (!state.cart.length) {
      $app.innerHTML = topbar('购物车', '#/home')
        + emptyBox('▤', '购物车还是空的<br/>去看看主推产品吧',
          '<div style="margin-top:16px"><button type="button" class="btn btn-ghost btn-sm" data-nav="#/home">去选购</button></div>')
        + tabbar('cart');
      bindBack($app);
      bindNav($app);
      return;
    }
    var total = 0;
    var linesHtml = state.cart.map(function (line) {
      var p = productOf(line.id);
      if (p) { line.name = p.name; line.unit = p.unit; line.spec = p.spec; line.minQty = p.minQty || line.minQty; line.image = p.image || line.image; }
      var unitPrice = p && p.priceVisible && p.priceFrom != null ? minTierPrice(p, line.qty) : null;
      if (unitPrice != null) total += unitPrice * line.qty;
      return '<div class="line-item">'
        + '<div class="line-thumb">' + (line.image ? '<img src="' + esc(line.image) + '" alt="" onerror="this.style.display=\'none\'" />' : '') + '</div>'
        + '<div class="line-main">'
        + '<div class="line-name">' + esc(line.name) + '</div>'
        + '<div class="line-meta">' + esc(line.spec || '') + (line.spec ? ' · ' : '') + '起订 ' + esc(line.minQty || 1) + esc(line.unit || '') + '</div>'
        + '<div class="line-foot">'
        + (unitPrice != null ? '<div class="line-price">' + money(unitPrice * line.qty) + '</div>' : '<div class="line-price" style="color:var(--muted);font-weight:400">登录后显示价格</div>')
        + '<div class="mini-stepper"><button type="button" data-minus="' + esc(line.id) + '">−</button>'
        + '<span>' + esc(line.qty) + '</span><button type="button" data-plus="' + esc(line.id) + '">+</button></div>'
        + '</div></div>'
        + '<button type="button" class="link-del" data-del="' + esc(line.id) + '">删除</button>'
        + '</div>';
    }).join('');

    $app.innerHTML = topbar('购物车', '#/home', '<button type="button" class="tb-act" id="btn-clear">清空</button>')
      + '<div class="list">' + linesHtml + '</div>'
      + '<div class="summary">'
      + '<div class="summary-row"><span>商品件数</span><span>' + esc(cartCount()) + ' 件</span></div>'
      + '<div class="summary-row total"><span>合计' + (hasPrice ? '（含税，不含运费）' : '') + '</span>'
      + (hasPrice ? '<b>' + money(total) + '</b>' : '<b style="font-size:13px;color:var(--muted)">登录后查看</b>') + '</div>'
      + '</div>'
      + '<div class="form-actions"><button type="button" class="btn btn-primary btn-block" id="btn-checkout">'
      + (isLogin() ? '去结算' : '登录后结算') + '</button></div>'
      + '<div class="foot-note">下单不锁库存，实际发货以仓库现货与业务确认为准</div>'
      + tabbar('cart');
    bindBack($app);
    bindNav($app);
    document.getElementById('btn-clear').onclick = function () {
      if (!confirm('清空购物车？')) return;
      state.cart = [];
      saveCart();
      render();
    };
    Array.prototype.forEach.call($app.querySelectorAll('[data-plus]'), function (b) {
      b.onclick = function () { var l = findCartLine(b.getAttribute('data-plus')); setCartQty(l.id, l.qty + 1); };
    });
    Array.prototype.forEach.call($app.querySelectorAll('[data-minus]'), function (b) {
      b.onclick = function () { var l = findCartLine(b.getAttribute('data-minus')); setCartQty(l.id, l.qty - 1); };
    });
    Array.prototype.forEach.call($app.querySelectorAll('[data-del]'), function (b) {
      b.onclick = function () { removeCart(b.getAttribute('data-del')); };
    });
    document.getElementById('btn-checkout').onclick = function () {
      if (!isLogin()) { go('#/login'); return; }
      go('#/checkout');
    };
  }
  // 当前数量对应的阶梯价
  function minTierPrice(p, qty) {
    var list = (p.tiers || []).slice().sort(function (a, b) { return a.min - b.min; });
    if (!list.length) return p.priceFrom != null ? p.priceFrom : null;
    var hit = null;
    list.forEach(function (t) { if (qty >= t.min) hit = t; });
    return (hit || list[0]).price;
  }

  // ---------------- 结算 ----------------
  async function pageCheckout() {
    if (!isLogin()) { go('#/login'); return; }
    if (!state.cart.length) { go('#/cart'); return; }
    var my = state.navToken;
    $app.innerHTML = '<div class="loading">正在加载…</div>';
    try { await loadCatalog(false); } catch (e) { /* 用购物车快照兜底 */ }
    if (state.navToken !== my) return;
    var profile = readJSON(PROFILE_KEY, {}) || {};
    var addresses = (state.customer && state.customer.addresses) || [];
    var total = 0;
    var rows = state.cart.map(function (line) {
      var p = productOf(line.id);
      var price = p ? minTierPrice(p, line.qty) : null;
      var name = p ? p.name : line.name;
      var unit = p ? p.unit : line.unit;
      if (price != null) total += price * line.qty;
      return '<div class="summary-row"><span>' + esc(name) + ' × ' + esc(line.qty) + esc(unit || '') + '</span>'
        + '<span>' + (price != null ? money(price * line.qty) : '—') + '</span></div>';
    }).join('');

    var addrOptions = addresses.length
      ? '<div class="field"><label>选择收货地址</label><select id="addr-pick"><option value="">手动填写</option>'
        + addresses.map(function (s, i) {
          var a = parseAddr(s);
          return '<option value="' + i + '">' + esc([a.n, a.p, a.a].filter(Boolean).join(' / ')) + '</option>';
        }).join('') + '</select></div>'
      : '';

    $app.innerHTML = topbar('确认订单', '#/cart')
      + '<div class="form">'
      + addrOptions
      + '<div class="field"><label>收货人 <em>*</em></label><input type="text" id="f-receiver" value="' + esc(profile.receiver || '') + '" placeholder="请输入收货人姓名" /></div>'
      + '<div class="field"><label>联系电话 <em>*</em></label><input type="tel" id="f-phone" value="' + esc(profile.phone || '') + '" maxlength="11" placeholder="11 位手机号" /></div>'
      + '<div class="field"><label>收货地址 <em>*</em></label><textarea id="f-address" placeholder="省 / 市 / 区 + 详细地址">' + esc(profile.address || '') + '</textarea></div>'
      + '<div class="field"><label>订单备注</label><textarea id="f-note" placeholder="如：发票信息、到货时间要求（选填）"></textarea></div>'
      + '</div>'
      + '<div class="summary">' + rows
      + '<div class="summary-row total"><span>应付金额</span><b>' + money(total) + '</b></div></div>'
      + '<div class="pay-box"><h3>PAYMENT</h3><p>' + esc(PAY_INFO.tip) + '</p></div>'
      + '<div class="form-actions"><button type="button" class="btn btn-primary btn-block" id="btn-submit">提交订单</button></div>'
      + '<div class="err" id="checkout-err" style="padding:0 16px"></div>';
    bindBack($app);

    var pick = document.getElementById('addr-pick');
    if (pick) {
      pick.onchange = function () {
        var idx = Number(pick.value);
        if (pick.value === '' || !addresses[idx]) return;
        var a = parseAddr(addresses[idx]);
        document.getElementById('f-receiver').value = a.n || '';
        document.getElementById('f-phone').value = a.p || '';
        document.getElementById('f-address').value = a.a || '';
      };
    }
    document.getElementById('f-phone').addEventListener('input', function (e) {
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 11);
    });
    var btn = document.getElementById('btn-submit');
    btn.onclick = async function () {
      var err = document.getElementById('checkout-err');
      err.textContent = '';
      var receiver = document.getElementById('f-receiver').value.trim();
      var phone = document.getElementById('f-phone').value.trim();
      var address = document.getElementById('f-address').value.trim();
      if (!receiver) { err.textContent = '请填写收货人'; return; }
      if (!/^1[3-9]\d{9}$/.test(phone)) { err.textContent = '请填写正确的 11 位手机号'; return; }
      if (address.length < 5) { err.textContent = '请填写完整的收货地址'; return; }
      btn.disabled = true;
      btn.textContent = '提交中…';
      try {
        var res = await api('/api/shop/orders', {
          method: 'POST',
          body: {
            items: state.cart.map(function (l) { return { id: l.id, qty: l.qty }; }),
            '收货人': receiver,
            '联系电话': phone,
            '收货地址': address,
            '备注': document.getElementById('f-note').value.trim()
          }
        });
        store(PROFILE_KEY, { receiver: receiver, phone: phone, address: address });
        state.cart = [];
        saveCart();
        toast('订单已提交，请完成对公转账');
        go('#/order/' + res.id);
      } catch (e) {
        err.textContent = e.message;
        btn.disabled = false;
        btn.textContent = '提交订单';
      }
    };
  }

  // ---------------- 订单列表 / 详情 ----------------
  async function pageOrders() {
    if (!isLogin()) return pageLogin('请先登录后查看订单');
    var my = state.navToken;
    $app.innerHTML = '<div class="loading">正在加载订单…</div>';
    var list;
    try { list = await api('/api/shop/orders'); } catch (e) {
      if (state.navToken !== my) return;
      $app.innerHTML = topbar('我的订单', '#/home')
        + emptyBox('!', esc(e.message), '<div style="margin-top:14px"><button type="button" class="btn btn-ghost btn-sm" data-nav="#/orders">重试</button></div>')
        + tabbar('orders');
      bindBack($app); bindNav($app);
      return;
    }
    if (state.navToken !== my) return;
    var html = topbar('我的订单', '#/home');
    if (!list.length) {
      html += emptyBox('≡', '还没有订单<br/>去挑一款主推产品吧',
        '<div style="margin-top:16px"><button type="button" class="btn btn-ghost btn-sm" data-nav="#/home">去商城</button></div>');
    } else {
      html += '<div class="list">' + list.map(function (o) {
        return '<div class="order-card" data-order="' + esc(o.id) + '">'
          + '<div class="oc-head"><span class="oc-no">' + esc(o.no) + '</span>'
          + '<span class="status ' + statusClass(o.status) + '">' + esc(o.status) + '</span></div>'
          + '<div class="oc-body"><div class="oc-summary">' + esc(o.summary) + '</div>'
          + '<div class="oc-summary" style="color:var(--muted);font-size:11.5px">' + esc(o.createdAt ? o.createdAt.replace('T', ' ').slice(0, 16) : '') + '</div></div>'
          + '<div class="oc-foot"><span class="oc-amount">' + money(o.total) + '</span>'
          + '<span class="oc-no">查看详情 ›</span></div></div>';
      }).join('') + '</div>';
    }
    html += tabbar('orders');
    $app.innerHTML = html;
    bindBack($app);
    bindNav($app);
    Array.prototype.forEach.call($app.querySelectorAll('[data-order]'), function (c) {
      c.onclick = function () { go('#/order/' + c.getAttribute('data-order')); };
    });
  }

  async function pageOrder(id) {
    if (!isLogin()) return pageLogin('请先登录后查看订单');
    var my = state.navToken;
    $app.innerHTML = '<div class="loading">正在加载订单…</div>';
    var o;
    try { o = await api('/api/shop/orders/' + encodeURIComponent(id)); } catch (e) {
      if (state.navToken !== my) return;
      $app.innerHTML = topbar('订单详情', '#/orders') + emptyBox('!', esc(e.message));
      bindBack($app);
      return;
    }
    if (state.navToken !== my) return;
    var FLOW = ['待付款', '待确认收款', '已付款', '已发货', '已完成'];
    var idx = FLOW.indexOf(o.status);
    var steps = o.status === '已取消'
      ? '<div class="steps"><div class="s on">已取消</div></div>'
      : '<div class="steps">' + FLOW.map(function (s, i) {
        return '<div class="s' + (i <= idx ? ' on' : '') + '">' + s + '</div>';
      }).join('') + '</div>';

    var canPay = o.status === '待付款' || o.status === '待确认收款';
    var itemsHtml = (o.items || []).map(function (it) {
      return '<div class="row-kv"><span class="k">' + esc(it.name) + '</span>'
        + '<span class="v" style="text-align:right">' + esc(it.qty) + esc(it.unit || '') + ' × ' + money(it.price)
        + ' = ' + money(it.subtotal) + '</span></div>';
    }).join('');

    var payHtml = '';
    if (canPay) {
      payHtml = '<div class="pay-box"><h3>BANK TRANSFER</h3>'
        + (PAY_INFO.account
          ? '<p>户名：' + esc(PAY_INFO.company) + '</p><p>开户行：' + esc(PAY_INFO.bank) + '</p><p>账号：' + esc(PAY_INFO.account) + '</p>'
          : '<p>' + esc(PAY_INFO.tip) + '</p>')
        + '<div class="file-row"><div>'
        + (o.hasProof ? '已上传：<a class="file-name" href="/api/shop/orders/' + esc(o.id) + '/proof" target="_blank" rel="noopener">' + esc(o.proofFileName || '付款水单') + '</a>' : '尚未上传付款水单')
        + '</div>'
        + '<label class="btn btn-ghost btn-sm upload-btn">' + (o.hasProof ? '重新上传' : '上传水单')
        + '<input type="file" id="proof-file" accept="image/*,application/pdf" /></label>'
        + '</div></div>';
    }

    $app.innerHTML = topbar('订单详情', '#/orders')
      + '<div class="detail-card"><div class="dc-body">'
      + '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">'
      + '<span class="oc-no">' + esc(o.no) + '</span><span class="status ' + statusClass(o.status) + '">' + esc(o.status) + '</span></div>'
      + steps
      + '</div></div>'
      + '<div class="detail-card"><div class="dc-head"><b style="font-size:13px">商品明细</b><span class="oc-no">' + esc(o.summary ? '' : '') + '</span></div>'
      + '<div class="dc-body">' + itemsHtml
      + '<div class="row-kv" style="border-top:1px solid var(--line);margin-top:8px;padding-top:10px"><span class="k">合计</span>'
      + '<span class="v" style="text-align:right;font-weight:600;color:#8A6A38">' + money(o.total) + '</span></div>'
      + '</div></div>'
      + '<div class="detail-card"><div class="dc-head"><b style="font-size:13px">收货信息</b></div><div class="dc-body">'
      + '<div class="row-kv"><span class="k">收货人</span><span class="v">' + esc(o.contact) + '</span></div>'
      + '<div class="row-kv"><span class="k">联系电话</span><span class="v">' + esc(o.phone) + '</span></div>'
      + '<div class="row-kv"><span class="k">收货地址</span><span class="v">' + esc(o.address) + '</span></div>'
      + (o.note ? '<div class="row-kv"><span class="k">备注</span><span class="v">' + esc(o.note) + '</span></div>' : '')
      + '</div></div>'
      + payHtml
      + (o.shipNo ? '<div class="detail-card"><div class="dc-body"><div class="row-kv"><span class="k">发货单号</span><span class="v">' + esc(o.shipNo) + '</span></div>'
        + '<div class="row-kv"><span class="k">发货状态</span><span class="v">已转入仓库发货流程，可在发货后向业务经理索取物流单号</span></div></div></div>' : '')
      + '<div class="form-actions">'
      + (canPay ? '<button type="button" class="btn btn-danger btn-block" id="btn-cancel">取消订单</button>' : '')
      + '<button type="button" class="btn btn-line btn-block" data-nav="#/orders" style="margin-top:10px">返回订单列表</button>'
      + '</div>'
      + '<div class="foot-note">如订单状态长时间未更新，请联系对接业务经理</div>';
    bindBack($app);
    bindNav($app);
    var fileInput = document.getElementById('proof-file');
    if (fileInput) {
      fileInput.onchange = async function () {
        var f = fileInput.files && fileInput.files[0];
        if (!f) return;
        if (f.size > 20 * 1024 * 1024) { toast('文件不能超过 20MB', true); return; }
        toast('正在上传…');
        try {
          var res = await fetch('/api/shop/orders/' + encodeURIComponent(o.id) + '/proof?filename=' + encodeURIComponent(f.name), {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + state.token, 'Content-Type': f.type || 'application/octet-stream' },
            body: f
          });
          var data = await res.json().catch(function () { return {}; });
          if (!res.ok) throw new Error(data.error || '上传失败');
          toast('水单已上传，等待确认收款');
          render();
        } catch (e) {
          toast(e.message || '上传失败', true);
        }
      };
    }
    var cancelBtn = document.getElementById('btn-cancel');
    if (cancelBtn) {
      cancelBtn.onclick = async function () {
        if (!confirm('确认取消该订单？')) return;
        cancelBtn.disabled = true;
        try {
          await api('/api/shop/orders/' + encodeURIComponent(o.id) + '/cancel', { method: 'POST', body: {} });
          toast('订单已取消');
          render();
        } catch (e) {
          toast(e.message, true);
          cancelBtn.disabled = false;
        }
      };
    }
  }

  // ---------------- 登录 / 注册 ----------------
  function pageLogin(tip) {
    $app.innerHTML = '<div class="auth-wrap">'
      + topbar('登录', '#/home')
      + '<div class="auth-head"><p class="kicker">COCOACAI B2B</p><h1>登录氧芙商城</h1>'
      + '<p>' + esc(tip || '企业客户请使用注册手机号登录，审核通过后可查看价格并下单') + '</p></div>'
      + '<div class="form">'
      + '<div class="field"><label>手机号</label><input type="tel" id="l-phone" maxlength="11" inputmode="numeric" placeholder="11 位手机号" /></div>'
      + '<div class="field"><label>密码</label><input type="password" id="l-pass" placeholder="请输入密码" /></div>'
      + '<div class="err" id="l-err"></div>'
      + '<button type="button" class="btn btn-primary btn-block" id="btn-login">登录</button>'
      + '</div>'
      + '<div class="auth-switch">还没有账号？<button type="button" data-nav="#/register">申请注册</button></div>'
      + '<div class="foot-note">忘记密码请联系对接业务经理重置</div>'
      + '</div>';
    bindBack($app);
    bindNav($app);
    var phone = document.getElementById('l-phone');
    phone.value = readJSON(PROFILE_KEY, {}).phone || '';
    phone.addEventListener('input', function (e) { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 11); });
    var btn = document.getElementById('btn-login');
    var submit = async function () {
      var err = document.getElementById('l-err');
      err.textContent = '';
      var p = phone.value.trim();
      var pw = document.getElementById('l-pass').value;
      if (!/^1[3-9]\d{9}$/.test(p)) { err.textContent = '请输入正确的手机号'; return; }
      if (!pw) { err.textContent = '请输入密码'; return; }
      btn.disabled = true;
      btn.textContent = '登录中…';
      try {
        var res = await api('/api/shop/login', { method: 'POST', body: { phone: p, password: pw } });
        state.token = res.token;
        state.customer = res.customer;
        store(TOKEN_KEY, res.token);
        store(CUST_KEY, res.customer);
        await loadCatalog(true);
        toast('已登录');
        go(state.cart.length ? '#/checkout' : '#/home');
      } catch (e) {
        err.textContent = e.message;
        btn.disabled = false;
        btn.textContent = '登录';
      }
    };
    btn.onclick = submit;
    document.getElementById('l-pass').onkeydown = function (e) { if (e.key === 'Enter') submit(); };
  }

  function pageRegister() {
    $app.innerHTML = '<div class="auth-wrap">'
      + topbar('申请注册', '#/login')
      + '<div class="auth-head"><p class="kicker">B2B ACCOUNT</p><h1>申请企业账号</h1>'
      + '<p>提交后由业务经理审核，通过后即可查看专属价格并在线下单</p></div>'
      + '<div class="form">'
      + '<div class="field"><label>公司名称 <em>*</em></label><input type="text" id="r-company" placeholder="营业执照上的公司全称" /></div>'
      + '<div class="field"><label>联系人 <em>*</em></label><input type="text" id="r-contact" placeholder="对接人姓名" /></div>'
      + '<div class="field"><label>手机号 <em>*</em></label><input type="tel" id="r-phone" maxlength="11" inputmode="numeric" placeholder="用于登录与业务联系" /></div>'
      + '<div class="field"><label>登录密码 <em>*</em></label><input type="password" id="r-pass" placeholder="至少 8 位，含字母和数字" /></div>'
      + '<div class="field"><label>营业执照编号 / 统一社会信用代码</label><input type="text" id="r-license" placeholder="选填，便于快速审核" /></div>'
      + '<div class="field"><label>验证码 <em>*</em></label><div class="captcha-row">'
      + '<input type="text" id="r-cap" maxlength="4" inputmode="numeric" placeholder="4 位数字" />'
      + '<div class="cap-img" id="r-cap-img">加载中</div></div></div>'
      + '<div class="err" id="r-err"></div>'
      + '<button type="button" class="btn btn-primary btn-block" id="btn-reg">提交注册申请</button>'
      + '</div>'
      + '<div class="auth-switch">已有账号？<button type="button" data-nav="#/login">直接登录</button></div>'
      + '</div>';
    bindBack($app);
    bindNav($app);
    var capId = '';
    var loadCap = function () {
      var box = document.getElementById('r-cap-img');
      box.textContent = '加载中';
      fetch('/api/public/captcha').then(function (r) { return r.json(); }).then(function (d) {
        capId = d.id;
        box.innerHTML = d.svg;
      }).catch(function () { box.textContent = '点击重试'; });
    };
    loadCap();
    document.getElementById('r-cap-img').onclick = loadCap;
    document.getElementById('r-phone').addEventListener('input', function (e) {
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 11);
    });
    document.getElementById('r-cap').addEventListener('input', function (e) {
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4);
    });
    var btn = document.getElementById('btn-reg');
    btn.onclick = async function () {
      var err = document.getElementById('r-err');
      err.textContent = '';
      var company = document.getElementById('r-company').value.trim();
      var contact = document.getElementById('r-contact').value.trim();
      var phone = document.getElementById('r-phone').value.trim();
      var pass = document.getElementById('r-pass').value;
      if (company.length < 2) { err.textContent = '请填写公司名称'; return; }
      if (!contact) { err.textContent = '请填写联系人'; return; }
      if (!/^1[3-9]\d{9}$/.test(phone)) { err.textContent = '请填写正确的手机号'; return; }
      if (pass.length < 8 || !/[A-Za-z]/.test(pass) || !/[0-9]/.test(pass)) { err.textContent = '密码至少 8 位，且需同时包含字母和数字'; return; }
      if (!document.getElementById('r-cap').value.trim()) { err.textContent = '请输入验证码'; return; }
      btn.disabled = true;
      btn.textContent = '提交中…';
      try {
        await api('/api/shop/register', {
          method: 'POST',
          body: {
            '公司名称': company,
            '联系人': contact,
            '手机号': phone,
            '密码': pass,
            '营业执照': document.getElementById('r-license').value.trim(),
            captcha_id: capId,
            captcha_code: document.getElementById('r-cap').value.trim()
          }
        });
        $app.innerHTML = topbar('提交成功', '#/login')
          + '<div class="auth-head"><p class="kicker">SUBMITTED</p><h1>注册申请已提交</h1>'
          + '<p>业务经理审核通过后会与您联系，届时使用手机号 ' + esc(phone) + ' 登录即可查看专属价格。</p></div>'
          + '<div class="form-actions"><button type="button" class="btn btn-ghost btn-block" data-nav="#/login">返回登录</button></div>';
        bindBack($app);
        bindNav($app);
      } catch (e) {
        err.textContent = e.message;
        btn.disabled = false;
        btn.textContent = '提交注册申请';
        loadCap();
        document.getElementById('r-cap').value = '';
      }
    };
  }

  // ---------------- 我的 ----------------
  function parseAddr(s) {
    try {
      var o = JSON.parse(s);
      if (o && (o.n || o.a)) return { n: String(o.n || ''), p: String(o.p || ''), a: String(o.a || '') };
    } catch (e) { /* 旧格式：纯地址文本 */ }
    return { n: '', p: '', a: String(s || '') };
  }

  async function pageMe() {
    if (!isLogin()) {
      $app.innerHTML = topbar('我的', '#/home')
        + '<div class="auth-head"><p class="kicker">ACCOUNT</p><h1>企业客户中心</h1>'
        + '<p>登录后查看专属价格、订单与地址簿</p></div>'
        + '<div class="form-actions"><button type="button" class="btn btn-primary btn-block" data-nav="#/login">登录</button>'
        + '<button type="button" class="btn btn-ghost btn-block" data-nav="#/register" style="margin-top:10px">申请注册</button></div>'
        + tabbar('me');
      bindBack($app);
      bindNav($app);
      return;
    }
    $app.innerHTML = '<div class="loading">正在加载…</div>';
    var my = state.navToken;
    var c;
    try { c = await api('/api/shop/me'); state.customer = c; store(CUST_KEY, c); } catch (e) { c = state.customer; }
    if (state.navToken !== my) return;
    if (!c) return pageLogin();
    var addresses = c.addresses || [];
    $app.innerHTML = topbar('我的', '#/home', '<button type="button" class="tb-act" id="btn-logout">退出</button>')
      + '<div class="profile"><div class="p-top"><div><h2>' + esc(c.company || '') + '</h2>'
      + '<p class="p-sub">' + esc(c.contact || '') + ' · ' + esc(c.phone || '') + '</p></div>'
      + '<span class="p-lv">' + esc(c.level || '普通') + '</span></div>'
      + '<div class="p-st">账号状态：<b>' + esc(c.status || '') + '</b>　客户编号：' + esc(c.code || '—') + '</div></div>'
      + '<div class="menu-list">'
      + '<div class="menu-row" data-nav="#/orders"><span>我的订单</span><span class="mr-r">查看全部 ›</span></div>'
      + '<div class="menu-row" data-nav="#/cart"><span>购物车</span><span class="mr-r">' + esc(cartCount()) + ' 件 ›</span></div>'
      + '</div>'
      + '<div class="section-head"><div><div class="kicker">ADDRESS BOOK</div><h2>收货地址</h2></div><div class="more">共 ' + esc(addresses.length) + ' 个</div></div>'
      + '<div class="menu-list" id="addr-list">'
      + (addresses.length ? addresses.map(function (s, i) {
        var a = parseAddr(s);
        return '<div class="addr-item"><div class="a-main"><div class="a-name">' + esc(a.n || '收货人')
          + '　<span style="font-weight:400;color:var(--muted)">' + esc(a.p || '') + '</span></div>'
          + '<div class="a-text">' + esc(a.a) + '</div></div>'
          + '<button type="button" class="link-del" data-deladdr="' + i + '">删除</button></div>';
      }).join('') : '<div class="addr-item"><div class="a-main a-text">还没有保存的收货地址</div></div>')
      + '</div>'
      + '<div class="form" style="margin-top:10px">'
      + '<div class="field-row">'
      + '<div class="field"><label>收货人</label><input type="text" id="a-name" placeholder="姓名" /></div>'
      + '<div class="field"><label>手机号</label><input type="tel" id="a-phone" maxlength="11" inputmode="numeric" placeholder="11 位手机" /></div>'
      + '</div>'
      + '<div class="field"><label>详细地址</label><textarea id="a-addr" placeholder="省 / 市 / 区 + 详细地址"></textarea></div>'
      + '<button type="button" class="btn btn-ghost btn-block btn-sm" id="btn-add-addr">保存为新地址</button>'
      + '</div>'
      + '<div class="section-head"><div><div class="kicker">SECURITY</div><h2>修改密码</h2></div></div>'
      + '<div class="form">'
      + '<div class="field"><label>原密码</label><input type="password" id="p-old" placeholder="请输入原密码" /></div>'
      + '<div class="field"><label>新密码</label><input type="password" id="p-new" placeholder="至少 8 位，含字母和数字" /></div>'
      + '<div class="err" id="p-err"></div>'
      + '<button type="button" class="btn btn-line btn-block btn-sm" id="btn-pwd">确认修改</button>'
      + '</div>'
      + '<div class="foot-note">氧芙森林 COCOACAI · 巴西莓原料供应</div>'
      + tabbar('me');
    bindBack($app);
    bindNav($app);
    document.getElementById('btn-logout').onclick = function () {
      clearAuth();
      toast('已退出登录');
      go('#/home');
    };
    Array.prototype.forEach.call($app.querySelectorAll('[data-deladdr]'), function (b) {
      b.onclick = async function () {
        var i = Number(b.getAttribute('data-deladdr'));
        var next = addresses.slice();
        next.splice(i, 1);
        try {
          await api('/api/shop/me', { method: 'PUT', body: { '地址簿': next } });
          toast('已删除');
          pageMe();
        } catch (e) { toast(e.message, true); }
      };
    });
    document.getElementById('a-phone').addEventListener('input', function (e) {
      e.target.value = e.target.value.replace(/\D/g, '').slice(0, 11);
    });
    document.getElementById('btn-add-addr').onclick = async function () {
      var n = document.getElementById('a-name').value.trim();
      var p = document.getElementById('a-phone').value.trim();
      var a = document.getElementById('a-addr').value.trim();
      if (!n || !a) { toast('请填写收货人与详细地址', true); return; }
      if (p && !/^1[3-9]\d{9}$/.test(p)) { toast('手机号格式不正确', true); return; }
      var next = addresses.concat([JSON.stringify({ n: n, p: p, a: a })]);
      try {
        await api('/api/shop/me', { method: 'PUT', body: { '地址簿': next } });
        toast('已保存');
        pageMe();
      } catch (e) { toast(e.message, true); }
    };
    document.getElementById('btn-pwd').onclick = async function () {
      var err = document.getElementById('p-err');
      err.textContent = '';
      var oldP = document.getElementById('p-old').value;
      var newP = document.getElementById('p-new').value;
      if (!oldP) { err.textContent = '请输入原密码'; return; }
      if (newP.length < 8 || !/[A-Za-z]/.test(newP) || !/[0-9]/.test(newP)) { err.textContent = '新密码至少 8 位，且需同时包含字母和数字'; return; }
      try {
        await api('/api/shop/password', { method: 'POST', body: { old_password: oldP, new_password: newP } });
        toast('密码已修改');
        document.getElementById('p-old').value = '';
        document.getElementById('p-new').value = '';
      } catch (e) { err.textContent = e.message; }
    };
  }

  // ---------------- 路由 ----------------
  function currentRoute() {
    var h = String(location.hash || '').replace(/^#\/?/, '');
    var parts = h.split('/');
    return { name: parts[0] || 'home', param: parts[1] || '' };
  }
  function render() {
    var r = currentRoute();
    // 页面 token：慢请求返回时若已切换路由，丢弃旧渲染结果，避免把新页面覆盖掉
    state.navToken += 1;
    renderSiteHead();
    window.scrollTo(0, 0);
    switch (r.name) {
      case 'p': return pageProduct(decodeURIComponent(r.param));
      case 'cart': return pageCart();
      case 'checkout': return pageCheckout();
      case 'orders': return pageOrders();
      case 'order': return pageOrder(decodeURIComponent(r.param));
      case 'login': return pageLogin();
      case 'register': return pageRegister();
      case 'me': return pageMe();
      default: return pageHome();
    }
  }

  // ---------------- 启动 ----------------
  async function boot() {
    state.token = read(TOKEN_KEY);
    state.customer = readJSON(CUST_KEY, null);
    state.cart = loadCart();
    if (state.token) {
      try {
        state.customer = await api('/api/shop/me');
        store(CUST_KEY, state.customer);
      } catch (e) {
        clearAuth();
      }
    }
    if (!location.hash) location.hash = '#/home';
    render();
    bindExitVeil();
  }

  window.addEventListener('hashchange', render);
  boot();
})();
