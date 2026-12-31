# 氧芙森林 COCOACAI · 官网与内部工作台

亚马逊超级食物（巴西莓、马黛茶、针叶樱桃等）原料贸易企业的对外官网 + 内部业务工作台 + 客户自助入口。

- 线上站点：https://cocoacai.traesite.cn
- 当前分支：`fix/t1-p0-round2`
- **项目现状报告（建议先读）**：[docs/STATUS_REPORT_2026-12-31.md](docs/STATUS_REPORT_2026-12-31.md)

## 技术栈

- 后端：Node.js 原生 `http`（零生产依赖），路由/鉴权/限流/静态托管在 `server/server.js`，业务逻辑在 `server/data.js`
- 数据：飞书多维表格（27 张业务表），`server/lark.js` 为客户端封装
- 前端：原生 HTML / CSS / JavaScript，无构建步骤、无框架
- 小程序：`miniprogram/`，原生小程序语法，复用同一套后端公开接口

## 目录速览

| 路径 | 内容 |
|---|---|
| `index.html` `script.js` `styles.css` | 对外官网单页（中英双语、产品目录、索样、进度查询） |
| `app/index.html` `app/app.js` `app/app.css` | 内部工作台单页（34 个视图） |
| `app/order.html` `app/order-status.html` | 客户 H5：索样表单、进度查询 |
| `shop/` | B2B 原料商城（客户侧） |
| `server/` | 后端：路由、业务逻辑、飞书、鉴权、限流、验证码、微信、邮件 |
| `miniprogram/` | 微信小程序源码（首页 / 索样 / 进度查询） |
| `tests/` | 19 个测试文件，113 项测试 |
| `docs/V2/` | 早期架构、RBAC、迁移规划与历史验收报告 |
| `ops/` | 自建服务器部署脚本（备用方案，当前使用平台部署） |
| `scripts/` | 安全自检、小程序配置自检 |

## 快速开始

```bash
npm start        # 启动服务（默认 8000 端口）
npm test         # node --test，113 项测试
node scripts/mini-config-check.js   # 小程序 AppID/Secret 配置自检
```

环境变量见 `exec.example.json`（平台部署模板）与 `ops/deploy/api.env.example`（自建服务器模板）；真实值写在本地 `exec.json`，该文件已被 `.gitignore` 忽略，禁止提交。

## 关键约定

1. **飞书即数据库**：业务表全部在多维表格，部分扩展字段首次使用自动补齐（幂等）。
2. **权限在服务端强校验**：前端只隐藏入口，越权拦截在 `server/data.js`。
3. **双编码**：客户订单号 `KH + 时间戳 + 3 位随机`；发货/发样申请单号 `FH + 毫秒时间戳`。客户查询两者都支持。
4. **隐私口径**：客户查询接口不返回收货地址，收货人脱敏。
5. **只读守卫**：`DATA_ACCESS_MODE` 非 `readwrite` 时，所有飞书写入口在网络请求前拒绝。
6. **时区**：飞书存 UTC，前端展示与筛选统一换算北京时间。
7. **统计口径**：不同产品不可用 kg 均价混算；毛利 = 销售额 − 成本 − 运输费；订单数按「客户 + 出库日期」去重。

## 文档索引

- [项目现状报告 2026-12-31](docs/STATUS_REPORT_2026-12-31.md)：架构、模块、数据模型、权限、口径、限制与下一步
- `docs/V2/`：架构设计、RBAC、数据库设计、迁移到云、安全审计与各阶段验收报告
