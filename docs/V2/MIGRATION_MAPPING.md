# V2 文件与数据迁移映射

## 1. 范围与映射口径

本文仅规划未来迁移，T0 不移动、不重命名、不删除任何现有文件。
“平移重构”指业务行为不变，拆成 TypeScript 模块并补测试；“重写”指交互和实现重新组织但保留契约。
“保留静态资产”指文件内容和相对公开 URL 在切换前保持兼容。
表中目标路径均为规划路径，当前不存在不代表遗漏。

## 2. 构建、后端逐文件映射

| 现有文件 | V2 目标位置 | 方式 | 迁移要点 |
| --- | --- | --- | --- |
| `package.json` | 根 `package.json`、`pnpm-workspace.yaml` | 重写 | 由单一零依赖包改为 workspace 脚本，不在 T0 执行 |
| `build.sh` | 根构建脚本及各 app 构建配置 | 重写 | 不再复制散文件，产出三个前端和 API 制品 |
| `run.sh` | `apps/api` 启动入口、容器 CMD | 重写 | 健康检查、迁移版本检查和优雅退出 |
| `server/server.js` | `apps/api/src/http/`、`apps/api/src/modules/*/` | 平移重构 | 拆路由、鉴权、静态服务；保留 V1 路由兼容适配 |
| `server/data.js` | `apps/api/src/modules/`、`packages/domain/`、`apps/api/src/db/` | 平移重构 | 按业务函数拆分，禁止整文件机械翻译成一个新巨石 |
| `server/lark.js` | `apps/api/src/integrations/lark/` | 平移重构 | 保留分页、token 缓存、超时；降为导出/镜像/协同适配器 |
| `server/auth.js` | `apps/api/src/modules/identity/` | 平移重构 | 兼容旧 scrypt 参数；JWT 改为访问+刷新会话 |
| `server/security.js` | `apps/api/src/http/security/` | 平移重构 | 限流改 Redis 接口；保留 CORS 白名单与上传基线 |
| `server/captcha.js` | `apps/api/src/modules/identity/captcha/` | 平移重构 | SVG 一次性验证码语义不变，存储改为可共享接口 |
| `server/smtp.js` | `apps/api/src/integrations/smtp/` | 平移重构 | 465/STARTTLS 能力保留，纳入异步通知与脱敏日志 |
| `server/smtp-selftest.js` | `apps/api/scripts/smtp-selftest.ts` | 平移重构 | 仅作运维自测，禁止输出口令和完整敏感配置 |
| `server/wx.js` | `apps/api/src/integrations/wechat/` | 平移重构 | 保留 openid 授权及发货订阅通知失败不阻断原则 |

## 3. 官网与静态资源逐文件映射

| 现有文件 | V2 目标位置 | 方式 | 迁移要点 |
| --- | --- | --- | --- |
| `index.html` | `apps/web/index.html`、页面组件 | 平移重构 | 保留 SEO 信息、锚点和现有公开 URL |
| `styles.css` | `apps/web/src/styles/` | 平移重构 | 按页面拆分，视觉基线用截图回归 |
| `script.js` | `apps/web/src/` | 平移重构 | 保留中英 i18n 文案键及语言切换行为 |
| `assets/hero-plantation.jpg` | `apps/web/public/assets/hero-plantation.jpg` | 保留静态资产 | 原文件名、哈希清单和缓存策略登记 |
| `assets/hero-plantation-sm.jpg` | `apps/web/public/assets/hero-plantation-sm.jpg` | 保留静态资产 | 继续用于小屏资源适配 |
| `assets/origin/` 内每个 jpg | `apps/web/public/assets/origin/` 同名文件 | 保留静态资产 | 目录内逐文件复制并核对字节哈希，不在文档阶段执行 |
| `assets/products/` 内每个 jpg | `apps/web/public/assets/products/` 同名文件 | 保留静态资产 | 商品图片引用替换前逐项检查，不批量改图 |

## 4. 工作台与公开 H5 逐文件映射

| 现有文件 | V2 目标位置 | 方式 | 迁移要点 |
| --- | --- | --- | --- |
| `app/index.html` | `apps/admin/index.html` | 重写 | 作为工作台应用壳，权限菜单由 RBAC 驱动 |
| `app/app.js` | `apps/admin/src/features/` | 平移重构 | 按仓储、销售、发货、生产、用户、商城拆页面 |
| `app/app.css` | `apps/admin/src/styles/` | 平移重构 | 保留密集表格工作流，抽公共组件到 `packages/ui` |
| `app/order.html` | `apps/web/src/features/customer-order/` | 平移重构 | 公开采购/样品下单，不并入需审核的商城账号体系 |
| `app/order.js` | `apps/web/src/features/customer-order/` | 平移重构 | 保留验证码、微信 openid、产品选择和提交契约 |
| `app/order.css` | `apps/web/src/features/customer-order/` | 平移重构 | 保留手机端可用性并补桌面回归 |
| `app/order-status.html` | `apps/web/src/features/order-status/` | 平移重构 | 保留独立查询 URL 的兼容重定向 |
| `app/order-status.js` | `apps/web/src/features/order-status/` | 平移重构 | 订单号+手机号双因子匹配，状态文案映射到 DTO |

## 5. B2B 商城逐文件映射

| 现有文件 | V2 目标位置 | 方式 | 迁移要点 |
| --- | --- | --- | --- |
| `shop/index.html` | `apps/shop/index.html` | 重写 | 当前实际入口是 `index.html`，不是 `shop.html` |
| `shop/shop.js` | `apps/shop/src/` | 平移重构 | 拆目录、登录、购物车、下单、水单、订单和后台 API 调用 |
| `shop/shop.css` | `apps/shop/src/styles/` | 平移重构 | 保留手机+桌面自适应并做两端截图回归 |

## 6. 其他现有文件处理

| 现有文件/目录 | 处理 | 说明 |
| --- | --- | --- |
| `exec.json`、`exec.example.json` | 部署时逐键评估后重写 | 只规划配置映射；敏感值不得复制进文档或仓库 |
| `分模块迁移方案.html`、`云资源采购清单.html` | 保留为历史方案资料 | 不进入运行制品，不由 V2 自动引用 |
| `氧芙森林企业网站项目.zip` | 保留归档，不进入 V2 构建 | 防止重复源码混入迁移范围 |
| `.gitignore` | 平移重构 | 增加未来构建、环境和迁移导出物忽略规则 |
| `docs/V2/AUDIT_REPORT.md` | 保留原文 | 本阶段不修改既有审查资料 |
| `docs/V2/SECURITY_AUDIT.md` | 保留原文 | 本阶段不修改既有安全资料 |

## 7. 飞书业务表到 PostgreSQL 映射

当前 `TABLES` 共 16 张业务/系统表，加商城 5 表，共 21 张；映射如下。
`source_table_key` 使用现有英文 key，`legacy_record_id` 保存飞书 `record_id`，二者组成唯一约束。

| 飞书 key（现有表/用途） | V2 PG 表 | 迁移说明 |
| --- | --- | --- |
| `bonded`（保税仓入库申请及记录） | `inventory_entries`、`inventory_lots` | `entryType=IN`，仓库=保税仓，保留货柜和批次 |
| `shanghai_in`（上海仓入库） | `inventory_entries`、`inventory_lots` | `entryType=IN`，不合并物理行 |
| `shanghai_out`（上海仓出库） | `inventory_entries` | `entryType=OUT`，关联批次及来源 |
| `pickup`（保税仓出库/原提货） | `inventory_entries`、`shipment_links` | 销售、移库等用途分别保留，不重复计上海入库 |
| `supp_in`（补充仓入库） | `inventory_entries`、`inventory_lots` | 保留具体仓库名称和生产产出关联 |
| `supp_out`（补充仓出库） | `inventory_entries` | 保留生产投料或销售等用途 |
| `dict`（字典、系统表 ID 等） | `dictionary_entries`、`migration_registry` | 业务字典与旧表 ID 登记分离 |
| `users`（员工账号、角色、权限 JSON、超管） | `iam_users`、`iam_roles`、`iam_user_roles`、`iam_user_permissions` | 权限数组逐 key 展开，超管布尔化，密码哈希原样受控导入 |
| `audit`（操作日志） | `audit_logs` | 保留原操作人、动作、对象、详情和时间 |
| `registrations`（员工注册申请与审批） | `access_registrations` | 状态和审批人映射到稳定枚举及用户外键 |
| `shipping`（发货申请、发样及发货历史） | `shipment_requests`、`shipment_events` | 待处理与已完成同表迁移，历史字段不丢 |
| `notifications`（站内通知） | `notifications` | 保留分类、关联单号、已读状态及接收人 |
| `reset_codes`（密码重置验证码） | `password_reset_tokens` | 原始层全留；仅未使用且未过期记录进入有效表 |
| `orders`（待处理发货需求、公开采购/样品订单） | `customer_orders`、`fulfillment_demands` | 保留订单类型、来源记录 ID、openid 和发货单号 |
| `sales`（销售记录与采购协议引用） | `sales_records` | 金额用 numeric，来源出库建立唯一关联 |
| `production`（生产记录、投料与产出） | `production_records`、`production_items` | 随仓储批迁移，保留来源出库及补充仓产出关联 |
| `shop_products`（商城商品） | `shop_products` | 商品编号唯一，图集/卖点 JSON 规范化 |
| `shop_prices`（客户等级阶梯价） | `shop_price_tiers` | 商品+等级+起订下限唯一，价格 numeric(18,2) |
| `shop_customers`（商城客户与审核） | `shop_customers`、`shop_customer_addresses` | 客户编号唯一，地址簿逐条展开并保留原文 |
| `shop_orders`（商城订单与付款水单引用） | `shop_orders`、`payment_receipts` | 总额保留订单快照，水单迁到文件元数据 |
| `shop_items`（商城订单明细） | `shop_order_items` | 单价和小计是下单快照，不按当前价格重算 |

## 8. 文件与关联键映射

- 飞书素材库中的付款水单、采购协议等先下载，再写入独立 OSS，登记 `legacyFileToken`、SHA-256、大小和 MIME。
- `shop_orders.付款水单`、`sales.采购协议` 等文本 token 不直接当新 URL，改为 `fileObjectId`。
- 商城商品主图/图集若是既有 URL 则先保留；若是飞书文件 token 则纳入附件迁移清单。
- 新表主键使用 UUID 或等价稳定 ID，旧 `record_id` 永不复用为新主键。
- 商品编号、客户编号、订单号、发货申请号等同时保留业务唯一约束。
- 所有关联先通过迁移映射表解析，再写 PG 外键；找不到上游的记录进入隔离表，不静默置空。

## 9. 重构时的行为基线

1. 库存按记录实时相减的口径不变，物化库存只是同事务查询加速。
2. `stockKey` 为货柜号+产品名称+批次号+产品规格+规格单位，不加入货物来源。
3. 用途=销售的出库生成销售记录与待处理需求，取消/更正必须沿来源键联动。
4. 发样不扣主库存，样品记录只进入发样历史和相应统计。
5. 商城按客户等级过滤价格，下单服务端计价，水单上传后由后台确认收款再转发货。
6. 飞书原始导出层、清洗层和 PG 业务层均保留 `batchId`，支持按批重跑和审计。
