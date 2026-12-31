const api = require('./utils/api');

App({
  globalData: {
    // 后端签发的消费者 Token（openid 只在 Token 内，客户端不再持有/提交 openid）
    token: '',
  },

  onLaunch() {
    this.ensureLogin();
  },

  // 静默登录：换短期 Token 用于「我的记录」自动列出；失败不影响下单与按编码查询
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
              const token = (out && out.token) || '';
              if (token) {
                api.saveToken(token);
                that.globalData.token = token;
              }
              // 后端尚未配置小程序 AppID 时不要缓存失败结果，下次进页面可重试
              if (!token) that._loginPromise = null;
              resolve(token);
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
