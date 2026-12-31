const api = require('../../utils/api');

const STATE_TEXT = {
  待处理: '已提交，待处理',
  已确认: '备货中',
  已发货: '已发货',
  已完成: '已发货',
  已取消: '已取消',
};
const STATE_CLASS = {
  待处理: 'pending',
  已确认: 'ok',
  已发货: 'done',
  已完成: 'done',
  已取消: 'cancel',
};

function fmtTime(v) {
  return v ? String(v).slice(0, 16).replace('T', ' ') : '';
}

function mapItem(o) {
  const st = o['状态'] || '';
  return {
    no: o['订单号'] || '',
    state: STATE_TEXT[st] || st || '处理中',
    cls: STATE_CLASS[st] || 'pending',
    type: o['订单类型'] || '',
    need: o['产品名称'] || o['样品说明'] || '',
    qty: o['数量'] ? String(o['数量']) + (o['单位'] || '') : '',
    receiver: o['收货人'] || '',
    submit: fmtTime(o['提交时间']),
    carrier: o['承运公司'] || '',
    waybill: o['运单号'] || '',
    place: o['发出地点'] || '',
    shipTime: fmtTime(o['发货时间']),
    hasShip: !!(o['运单号'] || o['承运公司']),
  };
}

Page({
  data: {
    no: '',
    phone: '',
    list: [],
    count: 0,
    loading: false,
    searched: false,
    err: '',
  },

  onLoad(query) {
    if (query && query.no) this.setData({ no: decodeURIComponent(query.no) });
    const app = getApp();
    (app ? app.ensureLogin() : Promise.resolve('')).then((openid) => {
      if (openid) this.query({ openid });
      else if (query && query.no) this.query({ no: this.data.no });
    });
  },

  onNoInput(e) {
    this.setData({ no: e.detail.value });
  },

  onPhoneInput(e) {
    this.setData({ phone: e.detail.value.replace(/\D/g, '').slice(0, 11) });
  },

  onQuery() {
    const no = this.data.no.trim();
    const phone = this.data.phone.trim();
    this.setData({ err: '' });
    if (!no && !phone) {
      const app = getApp();
      (app ? app.ensureLogin() : Promise.resolve('')).then((openid) => {
        if (openid) this.query({ openid });
        else this.setData({ err: '请输入系统编码或下单手机号' });
      });
      return;
    }
    if (phone && !/^1[3-9]\d{9}$/.test(phone)) {
      this.setData({ err: '请输入正确的 11 位手机号' });
      return;
    }
    this.query({ no, phone });
  },

  query(params) {
    this.setData({ loading: true, searched: true, err: '' });
    api
      .queryOrders(params)
      .then((d) => {
        const list = ((d && d.orders) || []).map(mapItem);
        this.setData({
          loading: false,
          list,
          count: (d && d.count) || list.length,
        });
      })
      .catch((e) => {
        this.setData({ loading: false, list: [], count: 0, err: e.message || '查询失败' });
      });
  },

  copyNo(e) {
    const no = e.currentTarget.dataset.no;
    if (no) wx.setClipboardData({ data: no });
  },

  goOrder() {
    wx.navigateTo({ url: '/pages/order/index' });
  },
});
