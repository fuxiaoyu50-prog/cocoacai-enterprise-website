# V2 现有模块盘点

## 1. 盘点口径

- 本文描述当前仓库实现，不把后文的 PostgreSQL / RBAC 方案当作已上线能力。
- 核实依据：`server/server.js`、`server/data.js`、`server/lark.js`、`app/app.js`、`shop/shop.js`、官网与 H5 页面。
- 当前架构为零第三方依赖的 Node.js HTTP 服务、原生 JavaScript 前端，业务数据存于飞书多维表格。
- 建议含义：**保留**为延续现有实现；**重构**为保留业务能力但更换结构；**废弃**为停止独立维护并并入其他模块。

## 2. 官网

### 2.1 企业官网与产品展示

- **当前实现**：单页中英双语官网，含关于我们、业务范围、产品中心、供应链与资质、源头实景、服务与定制、联系我们。
- **主要文件**：`index.html`、`styles.css`、`script.js`、`assets/`。
- **数据来源**：产品、文案与多语言字典直接写在 `script.js`，图片使用本地静态资源。
- **API 依赖**：产品展示无后端 API；询价表单组装 `mailto:`，不是服务端询价单。
- **业务功能**：产品分类筛选、语言切换、移动导航、滚动动画、邮件询价、跳转商城/工作台/索样页。
- **已知问题**：官网产品与商城商品没有统一主数据；`mailto:` 依赖访客本机邮件客户端，不能形成可跟踪的 Inquiry。
- **建议：重构**：保留页面视觉，将产品与询价分别接入 Product、Inquiry API。

## 3. 工作台栏目

### 3.1 登录、通知与个人密码

- **当前实现**：登录后进入侧边栏工作台；通知按接收人过滤；支持本人改密和邮箱验证码找回密码。
- **主要文件**：`app/index.html`、`app/app.js`、`server/server.js`、`server/auth.js`、`server/data.js`。
- **数据来源**：`users`、`notifications`、`reset_codes`；密码使用带随机盐的 scrypt 哈希。
- **API 依赖**：`/api/login`、`/api/me`、`/api/notifications*`、`/api/change-password`、`/api/forgot/*`。
- **业务功能**：JWT 登录、未读数、通知已读/清空、发货与商城事件通知、密码重置。
- **已知问题**：令牌保存在浏览器 `localStorage`；找回验证码明文存入飞书且使用 `Math.random()` 生成。
- **建议：重构**：保留通知能力，认证改为统一账号体系并加强令牌、验证码存储与限流。

### 3.2 汇总统计与流转核查

- **当前实现**：展示库存、销量、客户/产品排行等统计；流转核查用于发现重复流水。
- **主要文件**：`app/app.js` 的 `renderStats`、`renderFlowCheck`，`server/data.js` 的统计函数。
- **数据来源**：六张仓储流水表及 `sales`、`shipping`、`orders`。
- **API 依赖**：`/api/stats`、`/api/stats-location`、`/api/sales/summary`、`/api/sales/customer`、`/api/flow-check`。
- **业务功能**：按仓储位置或产品汇总，按时间范围查看销售和样品数据。
- **已知问题**：依赖整表读取和 Node 内存聚合；5 秒聚合缓存不能替代数据库索引与查询。
- **建议：重构**：由 SQL 视图/聚合查询承担统计，保留现有业务口径并补对账测试。

### 3.3 保税仓储明细

- **当前实现**：栏目含仓库库存明细、入库申请及记录、出库申请及记录。
- **主要文件**：`app/app.js` 的 `MODULES.bonded`、`renderPickup` 与库存渲染函数。
- **数据来源**：`bonded` 为入库，`pickup` 为出库；库存由二者实时相减。
- **API 依赖**：`/api/bonded*`、`/api/pickup*`、`/api/bonded-stock`。
- **业务功能**：按货柜、产品、批次和规格管理库存，出库前校验可用量；仓间收货方可触发下游入库。
- **已知问题**：无跨表事务与并发库存锁；页面读写主要共用 `bonded_edit`，出库另用 `pickup`。
- **建议：重构**：迁移为 InventoryLot + append-only InventoryMovement，保留批次精确核算。

### 3.4 上海仓储明细

- **当前实现**：栏目含库存、入库、出库三个页面，与保税仓采用相近表格交互。
- **主要文件**：`app/app.js` 的 `shanghai_in`、`shanghai_out`、`renderShanghaiStock`。
- **数据来源**：`shanghai_in`、`shanghai_out`。
- **API 依赖**：`/api/shanghai-in*`、`/api/shanghai-out*`、`/api/shanghai-stock`。
- **业务功能**：入出库、用途选择、销售/生产联动、库存换算与记录维护。
- **已知问题**：`shanghai_edit` 同时控制补充仓；历史发货扣减函数存在按产品汇总的旧路径，与批次模型需统一。
- **建议：重构**：统一仓储模型，并将仓库范围与读写动作拆成独立权限。

### 3.5 补充仓储明细

- **当前实现**：栏目含补充仓库存、入库、出库；记录额外携带“仓库”维度。
- **主要文件**：`app/app.js` 的 `supp_in`、`supp_out`、`renderSuppStock`。
- **数据来源**：`supp_in`、`supp_out`，仓库词条来自 `dict`。
- **API 依赖**：`/api/supp-in*`、`/api/supp-out*`、`/api/supp-stock`、`/api/dict/:type`。
- **业务功能**：多地点库存、生产产出入库、按仓库+批次核算。
- **已知问题**：权限复用 `shanghai_edit`，不能独立授权某个补充仓；仓名以文本关联。
- **建议：重构**：仓库主数据化，实施仓库级数据范围权限。

### 3.6 生产使用明细

- **当前实现**：栏目含生产记录明细、投料数据及记录、出库数据及记录，支持多批次归并、拆回与完成生产。
- **主要文件**：`app/app.js` 的生产渲染函数，`server/data.js` 的生产函数。
- **数据来源**：`production`，并关联三类出库表和 `supp_in`。
- **API 依赖**：`/api/production*` 及三类出库列表 API。
- **业务功能**：用途为“生产”的出库生成投料事项；完成后生成产出入库；保存生产单号与来源记录 ID。
- **已知问题**：生产 GET/PUT/归并/拆回/完成路由当前仅 `requireAuth`，没有服务端 `production` 权限校验。
- **建议：重构**：立即补服务端授权，再拆为 ProductionBatch、批次谱系和库存流水。

### 3.7 销售与货物发货管理

- **当前实现**：含销售明细记录、销售数据及记录、待处理发货需求、发货历史记录。
- **主要文件**：`app/app.js` 销售/发货渲染区，`server/data.js` 的 sales/orders/shipping 逻辑。
- **数据来源**：`sales`、`orders`、`shipping` 与三类出库表。
- **API 依赖**：`/api/sales-records*`、`/api/orders*`、`/api/shipping*`、`/api/sales/*`。
- **业务功能**：销售出库自动生成待处理销售记录和订单；订单确认生成发货申请；处理后补物流与协议。
- **已知问题**：多表写入无事务；历史数据靠产品、数量、单位、地址模糊补偿匹配；业务与支付状态未完全分离。
- **建议：重构**：订单主从、支付状态、Shipment 分表，所有联动使用真实外键和事务。

### 3.8 样品发货管理

- **当前实现**：含发样申请、发样历史记录明细、已发样品统计数据，并有发货申请通知视图。
- **主要文件**：`app/order.html`、`app/order.js`、`app/app.js` 的 sample/ship notify 函数。
- **数据来源**：`orders`（样品需求）、`shipping`（`申请类型=发样`）、`notifications`。
- **API 依赖**：`/api/public/order`、`/api/shipping*`、`/api/notifications*`。
- **业务功能**：公开索样、后台确认、填写承运与运单、样品运费及统计。
- **已知问题**：样品与采购共用订单/发货表；前端“已发”状态不等同独立履约状态机。
- **建议：保留**：保留“样品不扣主库存”的业务规则；**重构**其数据归属和状态机。

### 3.9 注册、用户、权限与系统设置

- **当前实现**：含代注册新操作员、注册审批、用户管理、权限管理、系统日志与超管清空业务数据入口。
- **主要文件**：`app/app.js`、`server/server.js`、`server/data.js`、`server/security.js`。
- **数据来源**：`registrations`、`users`、`audit`、`dict`。
- **API 依赖**：`/api/register`、`/api/registrations*`、`/api/users*`、`/api/permissions`、`/api/audit`、`/api/admin/clear-business-data`。
- **业务功能**：审批后开通账号；按 14 个权限 key 勾选；超管由 `是否超管=是` 判定。
- **已知问题**：角色只有 `admin`/`bonded` 两类默认模板，权限 JSON 存在用户行；清空操作虽限超管但影响范围大。
- **建议：重构**：迁移到标准 RBAC、数据范围与审批日志；高危清空改为受控运维流程。

## 4. 商城前台

- **当前实现**：`/shop` 为 hash 路由 H5 SPA，含首页、商品详情、购物车、结算、订单、登录注册和个人中心。
- **主要文件**：`shop/index.html`、`shop/shop.js`、`shop/shop.css`。
- **数据来源**：`shop_products`、`shop_prices`、`shop_customers`、`shop_orders`、`shop_items`，现货标签依赖仓储汇总。
- **API 依赖**：`/api/shop/products*`、`/api/shop/register`、`/api/shop/login`、`/api/shop/me`、`/api/shop/orders*`。
- **业务功能**：注册审核、客户等级阶梯价、起订量校验、线下对公转账提示、上传水单、取消未进入发货流程的订单。
- **已知问题**：未登录不返回价格；令牌、客户缓存和购物车均在 `localStorage`；`PAY_INFO` 的对公账户字段当前为空。
- **建议：重构**：保留 B2B 流程，以 Customer、SKU、SalesOrder 和独立支付状态替换文本关联。

## 5. 商城后台

- **当前实现**：工作台“氧芙商城”下含商城商品、商城订单、商城客户三个栏目。
- **主要文件**：`app/app.js` 的 `renderShopProducts/Orders/Customers`，`server/data.js` 商城后台函数。
- **数据来源**：商城五表；订单“转发货”写入 `shipping` 与 `notifications`。
- **API 依赖**：`/api/admin/shop/products*`、`/api/admin/shop/orders*`、`/api/admin/shop/customers*`。
- **业务功能**：商品上下架与阶梯价维护、客户审核/等级/重置密码、确认收款、转发货、完成或取消订单。
- **已知问题**：一个 `shop` 权限覆盖商品、客户审核、收款确认与发货；商品价格编辑采用先删后插，缺少原子性。
- **建议：重构**：拆分商品、客户审核、财务收款、发货权限，订单和价格在数据库事务内保存。

## 6. 独立 H5 下单与查询

- **当前实现**：`order.html` 当前只处理样品申请，不再提供采购下单；另有订单状态查询页。
- **主要文件**：`app/order.html`、`app/order.js`、`app/order-status.html`、`app/order-status.js`。
- **数据来源**：`orders`、`shipping`；浏览器本地保存客户资料与微信 openid。
- **API 依赖**：验证码、`/api/public/order`、`/api/public/order-status`、`/api/public/wx/config`、`/api/public/wx/openid`。
- **业务功能**：图形验证码、公开索样、订单号+手机号查询、微信静默授权及发货订阅通知。
- **已知问题**：服务端注明查询“页面入口暂不开放”；公开接口与商城客户订单是两套身份和订单模型。
- **建议：重构**：索样归 Inquiry/样品流程；采购统一进入商城 SalesOrder，避免双轨订单。

## 7. 认证权限与飞书集成

- **当前实现**：自研 HS256 JWT、scrypt、登录限流、CORS 白名单、上传白名单；服务端多数接口实时读取用户权限。
- **主要文件**：`server/auth.js`、`server/security.js`、`server/server.js`、`server/lark.js`、`server/data.js`。
- **数据来源**：`users`、`shop_customers`；飞书表 ID 来自环境变量，部分表有代码内默认值或自动建表逻辑。
- **API 依赖**：飞书 tenant token、多维表格 CRUD/批量 CRUD、字段与表管理、媒体上传下载。
- **业务功能**：每页 500 条拉取、10 秒列表缓存、并发请求去重、写后缓存失效、gzip 与慢请求日志。
- **已知问题**：缓存和限流均为单进程内存状态；飞书无本地外键/事务；运行期改表结构增加部署不确定性。
- **建议：重构**：飞书仅保留必要协同视图，系统事实源迁往 PostgreSQL；禁止业务请求自动改表结构。

## 8. 通知、邮件与部署

- **当前实现**：站内通知按权限批量投递；SMTP 仅用于密码找回；微信用于 H5 openid 与发货通知。
- **主要文件**：`server/smtp.js`、`server/wx.js`、`server/captcha.js`、`build.sh`、`run.sh`、`package.json`。
- **数据来源**：`notifications`、`reset_codes`，SMTP/微信/飞书密钥均由环境变量提供。
- **API 依赖**：自建零依赖 SMTP（465/STARTTLS）、微信公开接口、飞书 OpenAPI；`npm start` 启动 Node。
- **业务功能**：`build.sh` 将后端与静态文件复制到 `dist`，`run.sh` 在产物目录执行 `node server.js`。
- **已知问题**：仓库未见 CI、进程守护/容器编排与自动化迁移；邮件不是通用业务通知队列。
- **建议：重构**：保留轻量构建思路，补健康检查、迁移、测试、CI/CD、备份与可观测性。
