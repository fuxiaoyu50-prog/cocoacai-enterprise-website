const api = require('./utils/api');

App({
  globalData: {
    openid: '',
  },

  onLaunch() {
    this.ensureLogin();
  },

  // 静默登录：拿 openid 用于「我的记录」自动列出；失败不影响下单与查询
  ensureLogin() {
    if (this._loginPromise) return this._loginPromise;
    const that = this;
    that._loginPromise = new Promise((resolve) => {
      wx.login({
        success(res) {
          if (!res.code) {
            that._loginPromise = null;
            return resolve('');
          }
          api
            .miniSession(res.code)
            .then((out) => {
              if (out && out.openid) that.globalData.openid = out.openid;
              // 后端尚未配置小程序 AppID 时不要缓存失败结果，下次进页面可重试
              if (!that.globalData.openid) that._loginPromise = null;
              resolve(that.globalData.openid || '');
            })
            .catch(() => {
              that._loginPromise = null;
              resolve('');
            });
        },
        fail() {
          that._loginPromise = null;
          resolve('');
        },
      });
    });
    return that._loginPromise;
  },
});
