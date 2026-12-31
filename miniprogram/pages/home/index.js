Page({
  data: {
    managers: '唐浩然 15802363030 · 傅小渝 17600507301',
  },

  goOrder() {
    wx.navigateTo({ url: '/pages/order/index' });
  },

  goStatus() {
    wx.navigateTo({ url: '/pages/status/index' });
  },
});
