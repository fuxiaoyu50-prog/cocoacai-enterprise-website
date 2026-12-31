const api = require('../../utils/api');

const PHONE_RE = /^1[3-9]\d{9}$/;

Page({
  data: {
    products: [],
    productNames: [],
    productIndex: -1,
    form: {
      company: '',
      receiver: '',
      phone: '',
      address: '',
      purpose: '',
      product: '',
      qty: '',
      unit: '',
      note: '',
      manager: '',
    },
    captchaId: '',
    captchaImg: '',
    captchaCode: '',
    err: '',
    submitting: false,
    done: false,
    orderNo: '',
  },

  onLoad() {
    this.loadProducts();
    this.refreshCaptcha();
    const app = getApp();
    if (app) app.ensureLogin();
  },

  // 产品目录来自官网「产品中心」，已在后台下架的产品不会出现
  loadProducts() {
    api
      .getCatalog()
      .then((c) => {
        const products = ((c && c.products) || []).map((p) => ({
          name: p.name || '',
          spec: p.spec || '',
        }));
        this.setData({
          products,
          productNames: products.map((p) => (p.spec ? p.name + ' · ' + p.spec : p.name)),
        });
      })
      .catch(() => {});
  },

  onProductChange(e) {
    const i = Number(e.detail.value);
    const p = this.data.products[i];
    this.setData({ productIndex: i, 'form.product': (p && p.name) || '' });
  },

  onInput(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ ['form.' + key]: e.detail.value });
  },

  onCaptchaInput(e) {
    this.setData({ captchaCode: e.detail.value });
  },

  refreshCaptcha() {
    api
      .getCaptcha()
      .then((d) => this.setData({ captchaId: d.id, captchaImg: d.image, captchaCode: '' }))
      .catch(() => this.setData({ err: '验证码加载失败，点图片重试' }));
  },

  validate(f) {
    if (!f.purpose.trim()) return '请填写用途';
    if (!f.company.trim()) return '请填写品牌 / 公司名称';
    if (!f.receiver.trim()) return '请填写收货人姓名';
    if (!PHONE_RE.test(f.phone.trim())) return '请填写正确的 11 位手机号码';
    if (f.address.trim().length < 5) return '请填写完整的收货地址';
    if (!f.product.trim() && !f.note.trim()) return '请选择产品，或填写需求概述';
    if (!/^\d{4}$/.test(this.data.captchaCode.trim())) return '请输入 4 位验证码';
    return '';
  },

  async submit() {
    if (this.data.submitting) return;
    const f = this.data.form;
    const msg = this.validate(f);
    if (msg) {
      this.setData({ err: msg });
      return;
    }
    this.setData({ submitting: true, err: '' });
    try {
      const app = getApp();
      // 静默登录换取后端签发的短期 Token（订单归属只由后端从 Token 读取，客户端不传 openid）
      if (app) await app.ensureLogin();
      // 幂等键：同一次提交的重试沿用同一个 id，避免网络抖动导致重复建单
      if (!this._requestId) this._requestId = api.newRequestId();
      const res = await api.submitOrder({
        订单类型: '样品',
        品牌公司: f.company.trim(),
        收货人: f.receiver.trim(),
        联系电话: f.phone.trim(),
        收货地址: f.address.trim(),
        用途: f.purpose.trim(),
        产品名称: f.product.trim(),
        数量: Number(f.qty) || 0,
        单位: f.unit.trim(),
        样品说明: f.note.trim(),
        服务销售经理: f.manager.trim(),
        request_id: this._requestId,
        captcha_id: this.data.captchaId,
        captcha_code: this.data.captchaCode.trim(),
      });
      this._requestId = '';
      this.setData({
        submitting: false,
        done: true,
        orderNo: (res && res['订单号']) || '',
      });
    } catch (e) {
      this.setData({ submitting: false, err: e.message || '提交失败，请稍后重试' });
      this.refreshCaptcha();
    }
  },

  copyOrderNo() {
    wx.setClipboardData({ data: this.data.orderNo });
  },

  goStatus() {
    wx.redirectTo({ url: '/pages/status/index?no=' + encodeURIComponent(this.data.orderNo) });
  },

  again() {
    // 新的一次下单用新的幂等键，避免沿用上次的 id 直接返回旧订单
    this._requestId = '';
    this.setData({
      done: false,
      orderNo: '',
      productIndex: -1,
      form: {
        company: '', receiver: '', phone: '', address: '', purpose: '',
        product: '', qty: '', unit: '', note: '', manager: '',
      },
    });
    this.refreshCaptcha();
  },
});
