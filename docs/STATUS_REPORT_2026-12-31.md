# 氧芙森林（COCOACAI）官网与内部工作台 · 项目现状报告

- 报告日期：2026-12-31
- 代码分支：`fix/t1-p0-round2`
- 线上站点：https://cocoacai.traesite.cn
- 部署站点 ID：`37ko286i3l9uuqflok8`（function-web，nodejs20 运行时）
- 测试状态：`node --test` 共 113 项，全部通过

> 本文件用于让外部协作者（含 AI 助手）快速、完整地理解项目现状。若只读一份文件，读这一份即可；需要历史架构与迁移规划时再看 `docs/V2/`。

---

## 1. 项目定位

氧芙森林是一家亚马逊超级食物（巴西莓、马黛茶、针叶樱桃等）原料贸易与供应链公司。本项目同时承担三种角色：

1. **企业对外官网**（品牌展示 + 产品目录 + 索样申请 + 发货进度查询）；
2. **内部业务工作台**（库存、仓储出入库、生产、销售、发货、样品、客户 CRM、资料库、商城管理、权限与审计）；
3. **客户自助入口**（H5 索样页、H5 进度查询页、B2B 原料商城、在建的微信小程序）。

技术形态：**零第三方运行时依赖的 Node.js 原生 http 服务 + 飞书多维表格作为数据库 + 原生 JS 单页工作台**。没有 React/Vue，没有 ORM，没有 npm 生产依赖。

---

## 2. 系统架构

```
                    ┌───────────────────────────────┐
   官网首页（静态）   │ index.html + script.js        │  中英双语、产品目录、索样弹窗、进度查询
                    └──────────────┬────────────────┘
   客户 H5          ┌──────────────▼────────────────┐
   app/order.html   │ 索样表单（微信内可静默授权取 openid）
   app/order-status │ 进度查询（系统编码 / 手机号）
   商城 shop/       │ B2B 原料商城（客户注册、下单、上传付款凭证）
   小程序 miniprogram│ 首页 / 索样 / 进度查询（源码已交付，待 AppID 联调）
                    └──────────────┬────────────────┘
                                   │ HTTPS / JSON
                    ┌──────────────▼────────────────┐
   内部工作台        │ server/server.js（路由+鉴权+限流）│
   app/index.html   │ server/data.js（全部业务逻辑）   │
   app/app.js       │ server/lark.js（飞书 API 客户端） │
                    └──────────────┬────────────────┘
                                   │
                    ┌──────────────▼────────────────┐
                    │ 飞书多维表格（27 张业务表）      │
                    └───────────────────────────────┘
```

关键特征：

- **前后端分离但不跨域**：静态页面与 API 由同一个 Node 服务托管，生产环境 `CORS_ORIGINS` 只放行正式域名。
- **飞书即数据库**：所有业务表（库存、订单、发货、销售、客户、资料、商城）都是飞书多维表格；首次使用某些表时会自动补字段（幂等，进程内只尝试一次）。
- **权限在服务端强校验**：前端只负责隐藏入口，真正的越权拦截在 `server/data.js` 内逐函数判断。

---

## 3. 代码结构

| 路径 | 行数量级 | 职责 |
|---|---|---|
| `index.html` / `script.js` / `styles.css` | 489 / 1151 / 1192 | 官网单页：中英 i18n、产品系列、源头实景、服务、联系索样、进度查询弹窗 |
| `app/index.html` | 85 | 工作台壳页面 |
| `app/app.js` | 7085 | 工作台全部页面渲染与交互（34 个视图） |
| `app/app.css` | 650 | 工作台样式 |
| `app/order.html` / `app/order.js` | — | 客户 H5 索样页（微信内静默授权取 openid） |
| `app/order-status.html` / `app/order-status.js` | — | 客户 H5 进度查询页 |
| `shop/index.html` / `shop/shop.js` / `shop/shop.css` | 1022 | 独立 B2B 商城（客户侧） |
| `server/server.js` | 1329 | HTTP 路由、鉴权中间件、限流、静态托管、上传接收 |
| `server/data.js` | 5686 | 全部业务逻辑与数据口径（含权限模型、统计、库存、发货、CRM、商城） |
| `server/lark.js` | 353 | 飞书开放平台客户端（token 缓存、记录 CRUD、字段、附件、分页） |
| `server/auth.js` | 66 | 密码 scrypt 哈希与 JWT 签发/校验 |
| `server/security.js` | 134 | 上传校验、CORS、IP 识别、只读环境守卫 |
| `server/ratelimit.js` | — | 固定窗口限流 + 失败计数限流（单机内存，可替换 Redis） |
| `server/captcha.js` | — | 零依赖图形验证码：SVG（网页）+ PNG（小程序） |
| `server/wx.js` | 111 | 微信公众号 access_token 缓存与订阅通知发送 |
| `server/smtp.js` / `smtp-selftest.js` | — | 邮件（找回密码等） |
| `server/catalog-seed.js` | — | 官网产品目录初始种子（22 款产品 / 4 个系列） |
| `miniprogram/` | — | 微信小程序源码（app.js/app.json/app.wxss + 3 个页面 + utils/api.js） |
| `tests/` | — | 19 个测试文件，113 项测试 |
| `ops/` | — | 自建 ECS 部署脚本与 env 模板（当前实际使用平台部署，非 ECS） |
| `docs/V2/` | — | 早期架构、RBAC、迁移到云/PG、验收报告等文档 |
| `scripts/security-check.js` | — | 安全自检 |
| `scripts/mini-config-check.js` | — | 小程序 AppID/Secret 配置自检（用假 code 反推凭据是否生效） |

---

## 4. 数据模型（飞书多维表格）

`server/data.js` 顶部 `TABLES` 定义了表 ID 与用途，共 27 张：

| 分组 | 表 | 说明 |
|---|---|---|
| 仓储 | `bonded` / `pickup` | 保税仓入库、保税仓出库（自提/原提货） |
| 仓储 | `shanghai_in` / `shanghai_out` | 上海仓入库/出库 |
| 仓储 | `supp_in` / `supp_out` | 补充仓（其他仓库）入库/出库 |
| 仓储 | `stock_status` | 库存状态（在售/下架/封存），按「产品 + 供应商」独立 |
| 销售 | `orders` | 客户订单（官网/H5/小程序提交） |
| 销售 | `sales` | 销售记录（合同金额、销售单价、付款方式等） |
| 销售 | `shipping` | 发货/发样申请（发样历史与发货历史的唯一来源） |
| 生产 | `production` | 生产使用明细、合并生产单、产出入库 |
| 资料 | `product_docs` | 产品资料库（COA/检测报告/报关单，附件存飞书） |
| 内容 | `website_products` / `website_series` | 官网产品中心内容 |
| 商城 | `shop_products` / `shop_prices` / `shop_customers` / `shop_orders` / `shop_items` | B2B 商城 |
| 客户 | `crm_customers` / `crm_followups` | 客户档案与跟进记录（项目含阶段推进） |
| 系统 | `users` / `registrations` / `audit` / `notifications` / `reset_codes` / `dict` | 账号、注册审批、审计、通知、找回密码、字典 |

扩展字段（首次读写时自动补进表结构）：入库表 `成本单价`、出库表 `运输费`、销售表 `销售单价`、订单表 `服务销售经理`、出库表 `生产单号`、库存状态表 `供应商`。

---

## 5. 对外官网（`index.html`）

模块顺序：Hero（首屏查询入口）→ 关于我们 → 业务范围 → 产品中心 → 供应链与资质 → 源头实景 → 服务与定制 → 联系索样 → 页脚。

要点：

- **中英双语**：`script.js` 内 `I18N.zh` / `I18N.en` 两套文案，通过 `data-i18n` 替换，语言选择存 localStorage。
- **产品中心**：数据来自 `/api/public/catalog`（后台「官网内容管理」维护），4 个系列（工业端原料、成品粉剂、成品浆、冰品），22 款产品；点击系列展开代表产品与规格。
- **首屏查询**：输入系统编码或手机号即可查进度，直接调 `openTrack()` 打开查询弹窗。
- **索样弹窗**：品牌/公司、收货人、电话、地址、用途、需求、验证码、服务销售经理（选填），提交到 `/api/public/order`；成功后展示系统订单号，可复制或直接查进度。
- **进度查询**：订单号、发货单号、发样/发货单号、手机号任一即可；展示状态、承运公司、运单号、发出地点、发货时间。
- **隐私口径**：查询接口不返回收货地址；收货人脱敏（`张三丰 → 张**`）。

---

## 6. 客户自助 H5

| 页面 | 说明 |
|---|---|
| `app/order.html` | 索样表单。微信内首次进入走公众号 `snsapi_base` 静默授权拿 openid 并随订单上报，用于后续订阅通知 |
| `app/order-status.html` | 进度查询。文案统一为「系统编码（订单号 / 发样单号）」，编码或手机号任填其一 |
| `shop/index.html` | B2B 原料商城：客户注册/登录、浏览商品、下单、上传付款凭证、查看订单状态 |

---

## 7. 内部工作台（`app/app.js`，34 个视图）

导航按业务分组，**默认收缩，点开才显示**；每个入口都带权限点，无权限直接不显示。

| 分组 | 页面 |
|---|---|
| 顶部直挂 | 通知、汇总统计、产品资料 |
| 库存明细（分三仓折叠） | 仓库库存明细、入库申请及记录、出库申请及记录（保税仓 / 上海仓 / 其他仓库） |
| 生产明细 | 生产使用明细、生产数据记录、生产出库记录 |
| 销售明细 | 销售明细记录、销售数据及记录、待处理发货需求、发货历史记录 |
| 样品明细 | 已发样品统计数据、发样历史记录、发样申请 |
| 客户与项目管理 | 客户情况汇总、客户档案、跟进记录、项目详情 |
| 视觉与设计 | 官网产品中心/系列管理、商城商品/订单/客户 |
| 系统设置 | 用户管理、权限管理、代注册、注册审批、流转核查、系统 |

---

## 8. 官网商城（`shop/`）

独立的 B2B 原料商城：客户注册（管理员审批）、商品与阶梯价、下单、上传付款凭证、后台确认收款/发货/完成/取消。订单状态：待付款 → 待确认收款 → 已付款 → 已发货 → 已完成 / 已取消。商城数据与内部库存表分开记账。

---

## 9. 微信小程序（在建）

源码在 `miniprogram/`，可直接导入微信开发者工具：

| 文件 | 说明 |
|---|---|
| `app.js` | 启动静默 `wx.login` 换 openid；失败不缓存，下次进页面自动重试 |
| `app.json` / `app.wxss` | 三个页面 + 品牌样式（墨绿主色，与官网一致） |
| `utils/api.js` | 四个公开接口封装：验证码位图、目录、提交索样、查进度、小程序登录 |
| `pages/home` | 品牌首页 + 「申请样品」「查询发货进度」两个入口 |
| `pages/order` | 索样表单：产品下拉（取官网目录）、数量单位、收货信息、验证码；成功页显示系统编码，可复制、可跳查询 |
| `pages/status` | 进页面按 openid 自动列「我的记录」，也可输入编码或手机号 |

配套后端（已上线）：

- `GET /api/public/captcha?format=png`：PNG 位图验证码（纯 JS 点阵绘制 + 内置 zlib 编码 PNG，无第三方库），因为小程序 `image` 渲染 SVG 不稳定。
- `POST /api/public/wx/mini-session`：`wx.login` 的 code 换 openid，不返回 session_key；未配置 `WX_MINI_APPID` / `WX_MINI_SECRET` 时返回 503，小程序静默跳过登录。
- `GET /api/public/my-orders?openid=`：按 openid 自动列本人记录，可与手机号/编码叠加取交集。

小程序**不含价格与支付**：页面只用「申请样品 / 样品免费·运费到付」口径，避免被判定为电商交易类目。

---

## 10. 后端 API 全景

约 150 条路由，按模块归类（详见附录）：

- **认证与账号**：登录、当前用户、改密、找回密码、注册/审批、用户 CRUD、权限修改
- **仓储**：保税仓/上海仓/补充仓的库存、入库、出库、批量、自提
- **生产**：使用明细、编辑、合并、拆回、完成
- **销售与发货**：销售记录与补填、协议、订单确认/完成/取消、发货申请与处理、销售统计
- **样品**：发样申请、发样处理、发样历史、已发样品统计（与销售发货共用 `shipping` 表，靠「申请类型」区分）
- **客户 CRM**：档案、跟进、项目与阶段推进、汇总、索样自动建档与归属清理
- **资料库**：上传、列表、鉴权下载、作废
- **官网内容**：产品/系列 CRUD、图片上传、公开目录与图片输出
- **商城**：客户侧（注册、登录、商品、下单、凭证）与管理侧（商品、订单流转、客户审批）
- **公开接口**：验证码（SVG/PNG）、目录、产品名、索样提交、进度查询、微信授权、小程序登录
- **系统**：字典、库存状态、审计日志、通知、流转核查、健康检查、清库（超管）

---

## 11. 权限体系

- **22 个权限点**，分 8 组：销售明细、样品明细、客户与项目、仓储与库存、生产、资料与内容、数据与审计、系统管理。
- 每个权限点带：`label`（做什么）、`desc`（勾上之后能做什么）、`risk`（`normal` / `mid` / `high`）。高风险项在界面上明确标注，因为会影响总账、他人数据或账号安全。
- **8 个岗位**：超级管理员、内部管理员、销售、客户经理、设计师、库存管理、生产管理、合作商操作员。
- 每个岗位有默认权限（最小可用集合）；超级管理员由「是否超管」或岗位 `super` 判定，且**禁止按用户名硬编码**。
- 前端提供岗位权限模板，一键套用；权限管理页默认收缩。
- 服务端在写操作里二次校验：例如「样品管理」权限只能处理发样，不能处理销售发货；库存管理岗不能改销售记录等。

---

## 12. 核心业务闭环

**索样（客户侧）**

```
官网/H5/小程序提交 → orders（待处理）→ 工作台「待处理发货需求」
   → 确认 → 生成 shipping 申请（申请类型=发样，单号 FH…）
   → 发出 → 扣减对应仓库库存（按克重折算 kg，支持拆零）
   → 转「发样历史记录」+「已发样品统计数据」
   → （可选）公众号订阅通知客户
```

**采购发货（客户订单）**

```
客户采购订单 → 确认 → 生成发货申请（FH…）→ 处理发货
   → 回填承运公司/运单号/发出地点/完成时间 → 订单状态「已发货」
   → 同步销售记录（客户、合同金额、销售单价、付款方式、收货信息）
```

**生产**：投料登记 → 合并生产单 → 完成时自动生成产出入库，出库行可关联生产单号。

**库存口径**：入库按「产品 + 供应商 + 批次」；出库未填供应商时按批次归到对应入库供应商，避免串扣；同名不同供应商视为不同产品。

---

## 13. 统计与计算口径（最容易误解，务必按此理解）

1. **不同产品不能混算单位成本**：跨产品的汇总只能用金额口径，不可用 kg 均价平均。
2. **销售金额**：优先取合同金额；未填时按「销售单价 × 折合 kg」估算。
3. **毛利 = 销售额 − 成本 − 运输费**：成本优先取该产品最近一次入库的「成本单价」；运输费从对应出库行的「运输费」归集。
4. **订单数口径**：按「客户名 + 出库日期」去重，同客户同日多条产品行算一单，避免单均销售额被拆行摊薄。
5. **规格折算 kg**：带重量单位的规格先换算（950g/瓶 → 0.95、2吨/车 → 2000），无重量单位时取规格中第一个数值。
6. **时间口径**：飞书存 UTC ISO，前端展示、筛选、分组统一按北京时间（UTC+8）。
7. **饼图百分比**：图例百分比按扇区实际绘制值重算，不再直接使用后端的 kg 占比，避免图文不一致。

---

## 14. 安全与合规

- **鉴权**：JWT（`Authorization: Bearer`），密码 scrypt 加盐哈希；生产环境强制 `JWT_SECRET ≥ 32` 位，缺失拒绝启动。
- **限流**：公开接口按 IP 固定窗口限流（验证码、目录、下单、查询分别不同阈值）；登录失败计数限流，成功清零；内存实现有容量上限与最旧淘汰。
- **上传**：类型白名单 + 真实文件签名校验 + 大小限制 + 并发闸门。
- **只读守卫**：`DATA_ACCESS_MODE` 非 `readwrite` 时所有飞书写入口在网络请求前直接拒绝；预览/开发环境默认只读。
- **CORS**：生产只放行白名单域名，开发放行 localhost。
- **审计**：所有写操作写审计表；审计写入失败不影响主流程。
- **仓库安全**：`.gitignore` 排除 `exec.json`、`.env*`、`*.pem`、`*.key`、`*.log`、`*.zip`；仓库含 `.gitleaks.toml` 与 `scripts/security-check.js`；`.github/workflows/ci.yml` 执行测试。

---

## 15. 通知与提醒

- **站内通知**：`notifications` 表；工作台顶部角标每 **15 秒**轮询，页面重新可见或窗口获得焦点时立即刷新。
- **按岗位精准推送**：索样申请推给「样品管理」权限者，销售发货申请推给「发货历史记录」权限者，采购订单推给「待处理发货需求」权限者，不再全员广播。
- **公众号订阅通知**：`server/wx.js` 已具备能力（access_token 缓存 + 一次性订阅消息），但线上 `WX_TMPL_SHIP`（模板 ID）为空，**当前实际未发送**。

---

## 16. 部署与运维

- **平台**：`function-web` 站点，`nodejs20` 运行时，构建脚本 `build.sh`，启动脚本 `run.sh`，端口 8000。
- **发布方式**：把改动文件同步到部署源目录后执行 `trae-deploy deployments create --site-id 37ko286i3l9uuqflok8 --type function-web --source-dir <目录> --execution-config <json>`，轮询到 `status=9` 即完成。
- **环境变量**（值不入库，只列键名）：
  - 基础：`NODE_ENV`、`CORS_ORIGINS`、`PORT`、`JWT_SECRET`、`ADMIN_PWD`、`BONDED_PWD`、`TRUST_PROXY`
  - 数据开关：`DATA_ACCESS_MODE`、`ALLOW_TABLE_AUTO_CREATE`、`LARK_TIMEOUT_MS`、`LARK_CACHE_TTL_MS`、`SLOW_API_LOG_MS`
  - 飞书：`LARK_APP_ID`、`LARK_APP_SECRET`、`LARK_BASE_TOKEN`、`TABLE_*`（27 张表 ID）
  - 邮件：`SMTP_HOST` / `PORT` / `SECURE` / `USER` / `PASS` / `FROM` / `FROM_NAME`
  - 微信：`WX_APPID`、`WX_SECRET`、`WX_TMPL_SHIP`（公众号，已配前两项）；`WX_MINI_APPID`、`WX_MINI_SECRET`（小程序，**待填**）
  - 上传：`UPLOADS_ENABLED`
- **自建服务器方案**（备用，未启用）：`ops/deploy/` 提供 ECS 初始化、运行时安装、部署、回滚、Nginx、监控脚本与 `api.env.example`。
- **数据库现状**：业务数据仍在飞书多维表格；`docs/V2/` 中的 PostgreSQL 迁移方案与 `DATABASE_URL` 属规划，尚未落地。

---

## 17. 测试与质量

- `npm test` → `node --test`，**113 项全部通过**，覆盖：目录与产品边界、权限与岗位默认值、CRM 校验、资料库、库存供应商拆分、统计口径与毛利、限流、密码与 JWT、上传安全、只读守卫、客户查询脱敏、小程序验证码位图与 openid 查询等。
- 语法校验：对改动文件逐一执行 `node --check`。
- 每次上线后做线上回归：验证码（SVG/PNG）、索样提交、编码/手机号查询、小程序登录 503 降级、首页静态资源版本号。

---

## 18. 本轮迭代记录（2026 年 12 月）

1. 入库新增「成本单价」、出库新增「运输费」、销售补填新增「销售单价」，并接入毛利核算（运输费计入成本）。
2. 新增 `/api/product-costs`，按「产品 + 供应商」取最近一次入库成本。
3. 修复不同价格取件货物被平均计算的问题，改为金额口径汇总；饼图图例百分比按扇区重算。
4. 权限管理重构：分组、说明、风险徽标、岗位模板、默认收缩；权限点随栏目更新。
5. 销售明细与样品明细拆分；新增 `sample` 权限（发样申请/发样历史/已发样品统计）。
6. 索样自动建档：填了「服务销售经理」的样品订单自动进入客户档案并归属该销售；未填则仅提示、可跳过。
7. 删除账号时名下客户自动转交操作的管理员，并记录原建档人。
8. 红点提醒改为 15 秒轮询 + 可见性/焦点触发；通知按岗位精准推送。
9. 注册与代注册支持不填邮箱，后续可补。
10. 样品进度查询改为「订单号或手机号任填其一」，随后统一为「系统编码（订单号 / 发样单号）」。
11. 修复后台可见的 FH 编码查不到的问题：查询接口在未命中客户订单时，直接按发货表「申请单号」检索，并补 `已完成 → 已发货` 的状态映射。
12. 小程序立项并交付源码：3 个页面 + 位图验证码 + `mini-session` + openid 查询；AppID/Secret 配置流程与自检脚本就绪（值待填）。

---

## 19. 已知限制与技术债

| 项 | 说明 | 影响 |
|---|---|---|
| 双编码体系 | 客户订单号 `KH + 14 位时间戳 + 3 位随机`；发货/发样申请单号 `FH + 毫秒时间戳`，两套独立生成 | 查询已同时支持两者，但客户容易混淆；建议后续在成功页同时展示两种编码或统一编码 |
| openid 不通用 | 公众号 openid ≠ 小程序 openid | 小程序「我的记录」看不到历史上的 H5 订单；需绑定开放平台用 unionid 打通 |
| 订单号可遍历 | 编码基于时间戳，连续可推 | 已按 IP 限流缓解；建议加入随机段 |
| 公众号通知未启用 | `WX_TMPL_SHIP` 为空 | 客户收不到自动发货通知 |
| 小程序未上线 | 缺 AppID/Secret、request 合法域名、类目、隐私指引、备案 | 代码就绪，等资质 |
| 飞书单点依赖 | 所有业务数据在飞书；无本地备份 | 建议定期导出或推进 PostgreSQL 迁移 |
| 限流为单机内存 | 多实例部署会失效 | 当前单实例可接受，扩容前需换 Redis |
| `docs/V2/` 与现状有差异 | 早期架构与迁移规划，部分未落地 | 阅读时以本报告为准 |
| 本机 `exec.json` 含真实密钥 | 已被 `.gitignore` 忽略，未入库 | 交接时注意不要误提交 |

---

## 20. 下一步建议（按优先级）

1. **小程序落地**：填 `WX_MINI_APPID` / `WX_MINI_SECRET` → 配 request 合法域名 → 小程序后台补类目/隐私指引/备案 → 提审。
2. **打通身份**：公众号与小程序绑定同一微信开放平台，用 unionid 关联历史订单。
3. **通知补齐**：申请公众号发货通知模板 ID 并填入 `WX_TMPL_SHIP`；小程序侧改用一次性订阅消息或短信兜底。
4. **数据备份**：为飞书关键表增加定期导出（或按 `docs/V2` 推进 PG 迁移）。
5. **编码治理**：订单号增加随机段；成功页同时展示订单号与发货单号，并在文案上解释区别。
6. **可选**：在线支付（需商户号与交易类目，本期明确不做）。

---

## 21. 术语表

| 术语 | 含义 |
|---|---|
| 系统编码 | 客户可见的查询凭据，包含客户订单号（`KH…`）与发货/发样申请单号（`FH…`） |
| 索样 / 发样 | 客户申请样品；后台「发样申请」创建记录，完成后进入「发样历史记录」 |
| 申请类型 | `shipping` 表的分类：`发样` / `采购发货` / `手动` |
| 折合 kg | 把规格换算成千克（950g/瓶 → 0.95），用于库存扣减与成本分摊 |
| 拆零 | 整袋出库不足整袋时按 kg 记余量，下次继续从余量扣 |
| 归属 | 客户档案的负责人（销售），用于「只看自己客户」的数据隔离 |
| 待处理发货需求 | 客户订单进入后台后的第一站，由有 `ship_apply` 权限者处理 |

---

## 附录 A：公开接口

```
GET  /api/public/captcha                SVG 验证码
GET  /api/public/captcha?format=png     PNG 验证码（小程序）
GET  /api/public/catalog                官网产品目录
GET  /api/public/product-image/:id      产品图片
GET  /api/public/products               产品名称联想
POST /api/public/order                  提交索样/采购订单
GET  /api/public/my-orders              查进度（no / phone / openid）
GET  /api/public/wx/config              公众号授权是否可用
GET  /api/public/wx/openid              公众号网页授权换 openid
POST /api/public/wx/mini-session        小程序登录换 openid
POST /api/public/register               自助注册（待审批）
```

## 附录 B：内部接口分组

```
认证    POST /api/login · GET /api/me · POST /api/change-password · POST /api/forgot/*
账号    GET/POST/PUT/DELETE /api/users · PUT /api/users/:id/perms
审批    GET /api/registrations · POST /api/registrations/:id/{approve,reject} · POST /api/register
仓储    /api/bonded · /api/pickup · /api/shanghai-in · /api/shanghai-out · /api/supp-in · /api/supp-out
        + /api/{bonded,shanghai,supp}-stock · /api/packaging · /api/dict/:type
生产    GET /api/production · PUT /api/production/:id(/edit) · POST /api/production/merge
        POST /api/production/:id/split · POST /api/production/:id/complete
销售    GET /api/sales-records · PUT /api/sales-records/:id · POST /api/sales-records/:id/agreement
        GET /api/sales/summary · GET /api/sales/customer · GET /api/product-costs
订单    GET /api/orders · POST /api/orders/:id/{confirm,complete,cancel}
发货    POST/GET /api/shipping · POST /api/shipping/:id/handle · PUT /api/shipping/:id
客户    /api/crm/{summary,overview,customers,customers/all,followups,projects}
        POST /api/crm/projects/:id/stage · POST /api/crm/sample-auto/{cleanup,assign}
资料    GET/POST /api/docs · GET /api/docs/:id/download · POST /api/docs/:id/void
内容    /api/admin/catalog/(products|series) · POST /api/admin/catalog/products/:id/image
商城    /api/shop/*（客户侧） · /api/admin/shop/*（管理侧）
系统    /api/stats · /api/audit · /api/notifications* · /api/stock-status · /api/flow-check
        /api/stats-location · GET /api/permissions · GET /api/health · POST /api/admin/clear-business-data
```

## 附录 C：权限点（22 项）

```
销售明细   sales · ship_apply · ship_handle
样品明细   sample
客户与项目 crm_view · crm_edit
仓储与库存 stock_view · bonded_edit · shanghai_edit · pickup · stock_status
生产       production
资料与内容 doc_view · doc_edit · product_edit · shop
数据与审计 stats · audit
系统管理   perm_admin · user_admin · approve · register
```
