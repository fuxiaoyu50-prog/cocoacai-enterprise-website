# T0.1 现有系统审计报告（AUDIT_REPORT）

日期：2026-12-26 ｜ 范围：官网 / shop 商城 / app 工作台 / server 后端 / 部署与仓库
方法：通读核心源码 + 两个并行只读审计代理 + 数据流追踪 + Git 历史扫描。本报告基于实际代码行号，不按目录推测。

## 1. 系统总体形态

- 零第三方依赖 Node（http 模块）单体后端：`server/server.js` 负责路由、鉴权、静态资源、上传；`server/data.js` 承载全部业务规则与飞书存取；`server/lark.js` 封装飞书 OpenAPI（tenant token 缓存、5s 读缓存、inflight 单飞、batchCreate 分片 500、uploadMedia）。
- 前端无框架：官网静态三件套；工作台 `app/app.js`（数千行单文件）；商城 `shop/shop.js`；H5 `app/order.*`。
- 数据层：飞书多维表格 16 张业务表 + 商城 5 表；附件存飞书素材库。
- 构建/部署：`build.sh` 拷贝到 `dist/public`，`run.sh` 启动，`trae-deploy` 托管（function-web），线上 https://cocoacai.traesite.cn。
- 仓库：GitHub `fuxiaoyu50-prog/cocoacai-enterprise-website`，本地 Git 可推送（凭据管理器）。

## 2. 接口与鉴权（数据流核实）

| 分组 | 鉴权 | 说明 |
|---|---|---|
| `/api/public/*`（验证码、产品、客户下单、订单查询） | 无登录，验证码 + IP 限流（captcha.rateLimited） | H5 索样/采购下单 |
| `/api/login`、`/api/me`、`/api/permissions` | 登录签发 JWT（12h） | 工作台入口 |
| 仓储/销售/发货/生产/统计等 `/api/*` | `requireAuth` / `requirePerm(key)` | 服务端逐接口校验 |
| `/api/shop/*` | `requireShop`（商城客户 JWT） | 价格按登录+审核状态+客户等级下发 |
| `/api/admin/shop/*` | `requirePerm('shop')` | 商品/订单/客户审核 |
| 上传：`/api/sales-records/:id/agreement`、`/api/shop/orders/:id/proof` | 分别 `sales` 权限、商城登录 | 原始字节流 ≤20MB |

## 3. 核心业务数据流（已追踪）

1. **H5 下单（样品/采购）**：验证码 → `POST /api/public/orders` → `createCustomerOrder` 写 orders 表（样品必填样品说明）→ 工作台待处理。
2. **出库即销售**：出库记录（pickup/shanghai_out/supp_out）`用途=销售` → `createSalesFromOutbound` 生成销售记录 + 待处理采购订单（来源记录ID 幂等去重）→ 库存实时相减。
3. **发货链路**：待处理发货需求 → `handleShipRequest`（`findSalesForShip` 命中已扣减记录则跳过二次扣减）→ 发货历史 → 销售记录。
4. **商城交易**：注册（验证码）→ 后台审核 → 登录见阶梯价 → `createShopOrder`（订单+明细+通知+审计）→ 上传水单 → 后台确认收款 → 转发货（复用第 3 条链路）。
5. **库存口径**：入库−出库记录实时聚合，`stockKeyOf`=货柜号+产品名称+批次号+产品规格+规格单位；发样不扣库存。
6. **生产**：生产记录产出入库到指定仓库，不再生成代工厂产出出库行。

## 4. 数据与集成

- 飞书表即"数据库"：无事务、无唯一约束、关联靠冗余字段（来源记录ID/订单号），多表写入存在部分失败窗口。
- 读缓存 5s + 写后按表精确清缓存；批量写用 batchCreate；取单条用 getRecord（符合既定工程规范）。
- 邮件 SMTP（找回密码）、微信模板消息（发货通知）均为环境变量配置，未配置时降级。

## 5. 环境变量与密钥现状

- `exec.example.json` 全部为占位符；真实 `exec.json`、`deployment.local.json` 未入库（.gitignore 已排除 exec.json）。
- Git 全历史扫描：未发现密钥/`.env`/凭据文件；仅存开发占位 `ChangeMe@123`、`dev-insecure-secret-change-me`（本次已加生产禁用逻辑）。
- 飞书 `LARK_APP_SECRET` 仅走环境变量（lark.js:5），无硬编码回退。

## 6. 主要结论

1. 业务功能完整、链路可用，**保留业务逻辑**，仅做安全加固与架构演进，不重写。
2. 核心风险集中在：飞书当交易库（事务/约束/限流）、鉴权与默认配置的加固（已在 T0.2 修复）、前端单文件与 innerHTML 注入面、缺少自动化测试与 CI。
3. 详细模块清单见 `EXISTING_MODULES.md`，数据依赖见 `DATA_DEPENDENCIES.md`，债务分级见 `TECHNICAL_DEBT.md`。
