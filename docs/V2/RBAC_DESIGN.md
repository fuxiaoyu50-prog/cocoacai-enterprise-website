# V2 RBAC 与数据权限设计

## 1. 目标与现状边界

- 本文是 V2 目标权限模型；当前系统仍是 `users.角色 + users.权限(JSON) + 是否超管`，商城客户另存于 `shop_customers`。
- 当前服务端定义 14 个权限 key：`perm_admin/user_admin/approve/register/bonded_edit/shanghai_edit/pickup/ship_apply/ship_handle/audit/stats/sales/production/shop`。
- 当前工作台 JWT 为 12 小时、商城 JWT 为 7 天；多数接口每次请求重新读取用户权限，这是应保留的“权限及时生效”目标。
- 前端 `app/app.js` 根据权限隐藏栏目只是体验控制，真正授权必须在每个 API、每个对象和每个字段上执行。

## 2. 权限模型

```mermaid
flowchart LR
  U["User"] --> UR["UserRole"]
  R["Role"] --> UR
  R --> RP["RolePermission"]
  P["Permission"] --> RP
  UR --> Scope["数据范围"]
  Scope --> All["ALL"]
  Scope --> Warehouse["WAREHOUSE"]
  Scope --> Assigned["ASSIGNED / SELF"]
  Scope --> Customer["CUSTOMER"]
  P --> API["API 动作校验"]
  Scope --> SQL["WHERE / PostgreSQL RLS"]
```

### 2.1 核心关系

- **User**：统一内部员工与商城门户登录身份；客户企业资料仍放 Customer，通过 `portal_user_id` 关联。
- **Role**：稳定职责集合，例如 `SALES`；不把中文显示名作为程序判断依据。
- **Permission**：`resource.action`，例如 `sales_order.read`、`payment.confirm`、`inventory.adjust`。
- **UserRole**：用户与角色多对多，可附 `scope_type`、`warehouse_code`、`customer_id` 和有效期。
- **RolePermission**：角色与权限多对多；有效关系唯一，变更必须写审计。
- **数据范围**：与“能否执行动作”正交；拥有 `read` 不代表能读所有企业、仓库或业务员数据。

### 2.2 数据范围枚举

| 范围 | 含义 | 典型角色 |
|---|---|---|
| `ALL` | 全部有效记录，仍受字段级敏感数据限制 | Super Admin、部分 Management |
| `WAREHOUSE` | 仅授权的 `warehouse_code` 集合 | Warehouse |
| `ASSIGNED` | 仅分配给本人/本小组的客户、询价或订单 | Sales、Procurement |
| `SELF` | 仅本人创建或本人待处理记录 | 特定操作员 |
| `CUSTOMER` | 仅当前账号绑定的 `customer_id` | Customer |
| `NONE` | 无数据范围，即使有页面入口也不可读业务行 | 默认拒绝 |

- 多角色权限动作可取并集，数据范围必须显式合并并记录来源；禁止因某角色范围为空而意外变成 ALL。
- 范围变化后应使权限缓存失效，并提升 `token_version` 或刷新服务端授权上下文。

## 3. 九个初始角色

| 角色 | 中文名 | 核心职责 | 默认禁止事项 |
|---|---|---|---|
| Super Admin（`SUPER_ADMIN`） | 超级管理员 | 系统配置、角色授权、应急处置、全量审计 | 不读取密码哈希；高危清空不走普通业务 API；授予/撤销见 3.1 |
| Management | 管理层 | 全局经营视图、订单/报价/采购等审批、授权范围内监督 | 默认不直接改库存流水、不替代财务核账 |
| Sales | 销售 | 负责客户、询价、报价、销售订单、跟进发货 | 不确认收款、不查看采购成本、不修改他人客户 |
| Procurement | 采购 | 供应商、采购订单、采购成本、到货协同 | 不查看客户专属价、不确认销售收款 |
| Warehouse | 仓库 | 授权仓库的收货、发货、调拨、批次库存与盘点 | 不改订单价格、不审批自身库存调整 |
| Production | 生产 | 生产批、投料、产出、生产进度与批次谱系 | 不做质量放行、不修改销售支付信息 |
| Quality | 质量 | 检验记录、检测报告、质量判定和批次放行 | 不修改生产数量、不执行销售发货 |
| Finance | 财务 | 水单审核、到账确认、应收与授权成本/金额报表 | 不修改商品规格、不创建库存流水 |
| Customer | 商城客户 | 查看本企业可见商品和适用价格、下单、传水单、查本企业订单物流 | 不访问其他企业数据、不进入内部工作台管理 API |

### 3.1 Super Admin（`SUPER_ADMIN`）

- V2 唯一授权事实源：系统角色 `roles.code='SUPER_ADMIN'` + `user_roles` 授予记录。
- `users.is_super` 不再是授权依据，仅作为 V1 `users` 表「是否超管」字段的迁移来源列保留，迁移完成后废弃（只读存档）。
- 消除 `is_super` 与 Super Admin 双重授权歧义：登录鉴权、页面权限、API 校验全部只查角色，不再并行判断 `is_super` 标志。

#### 授予与撤销

- 仅现有 SUPER_ADMIN 成员可授予/撤销该角色；普通管理员（含 `perm_admin`/`user_admin` 权限）不得授予、撤销 SUPER_ADMIN，也不得修改 SUPER_ADMIN 角色的权限集；系统必须始终至少保留 1 名 SUPER_ADMIN（最后一名不可被撤销）。

#### 二次确认与审计

- 高危角色变更：二次确认（操作者重新输入本人密码）+ 审计日志（操作人/对象/变更前后值/时间/IP）。

#### V1 迁移与验证

1. V1 迁移：`users.是否超管='是'` 的账号自动授予 SUPER_ADMIN。
2. 迁移后核验：名单与人数比对、逐账号登录验证、权限矩阵抽查、确认无用户名硬编码（V1 代码已完成该整改）。

### 3.2 其他角色管理约束

- 内置角色只能调整允许的权限项，不能删除其核心防越权权限；自定义角色默认 NONE。
- 用户停用、客户驳回/停用后，认证与授权均立即失败，不能仅靠 JWT 到期兜底。

## 4. 认证流程

### 4.1 内部用户

1. 客户端提交用户名和密码，服务端按 IP+账号限流。
2. 读取有效 User，使用 scrypt 参数和盐校验密码；不区分“用户不存在”和“密码错误”的外部提示。
3. 检查 `User.status=ACTIVE`，签发短效 access token 和可轮换 refresh token。
4. access token 至少含 `sub/user_id`、`token_version`、`iat/exp/iss/aud`，权限不作为长期可信的静态令牌事实。
5. 每次请求验证签名、时效、签发方、受众、用户状态和 `token_version`。
6. 服务端加载角色、权限与数据范围，形成本次请求的授权上下文。
7. 改密、停用、角色高危变更后提升 `token_version` 并撤销 refresh token。

### 4.2 商城客户

1. 注册同时形成 Customer 审核记录和受限门户 User，初始不可登录下单。
2. 审核通过后激活门户身份；登录还需 `Customer.review_status=APPROVED`。
3. 从服务端 Customer 绑定关系得到 `customer_id`，禁止接受客户端自报 customer_id 作为授权依据。
4. 商品价格由服务端按 SKU、客户等级/专属价、数量和有效期计算。
5. 登出、改密、客户停用后撤销会话；个人资料和收货地址修改也写必要审计。

## 5. 服务端校验点

| 层次 | 必做校验 | 失败处理 |
|---|---|---|
| 路由中间件 | 是否认证、是否具备精确 `resource.action` | 401 或 403 |
| 请求 DTO | 类型、长度、枚举、数量、金额、文件类型与大小 | 400，统一错误码 |
| 数据范围 | customer/warehouse/assignee 是否在授权集合 | 403；客户侧可对他人资源返回 404 |
| 对象读取 | SQL 自带范围条件，不先读全表再过滤 | 无记录或不可见 |
| 状态机 | 当前状态是否允许该动作，如已付款才能创建待发货 | 409 冲突 |
| 字段级 | 成本、售价、水单、手机号、日志是否可返回/修改 | 删除字段或脱敏 |
| 并发与幂等 | version、行锁、唯一幂等键、防重复审批 | 返回原结果或 409 |
| 审计 | actor、request_id、对象、前后差异、审批理由 | 与主业务同事务 |

- 对当前 `/api/production*` 必须先补 `production` 权限，不应等待 V2 完成。
- `GET` 也要授权和数据范围；列表、详情、导出、附件下载分别检查，不能因列表安全就默认详情安全。
- 批量接口逐行校验范围和状态，任一行越权时按明确策略整体拒绝，禁止跳过越权行后伪装成功。

## 6. 客户行级隔离

### 6.1 服务层规则

- SalesOrder、Document、客户可见 Shipment 等客户域数据必须能确定唯一 `customer_id`。
- 所有客户查询自动附加 `customer_id = auth_context.customer_id`；明细通过订单外键继承同一客户并校验。
- 创建订单时覆盖请求中的客户字段；上传/下载水单先按订单 ID **和客户 ID** 查询。
- 客户编号、订单号、文件存储键不可作为绕过授权的“知道即可访问”凭证。
- 内部员工的 ASSIGNED 范围也使用服务端负责人字段，不能由查询参数扩大范围。

### 6.2 PostgreSQL RLS 防线

- 对客户域表启用 RLS；事务开始后用 `SET LOCAL app.customer_id` 注入已认证客户。
- 客户数据库角色只允许 `USING (customer_id = current_setting('app.customer_id')::uuid)` 的可见行。
- 内部服务使用独立数据库角色和显式范围策略，不能所有请求都使用绕过 RLS 的超级用户。
- 迁移和运维账号不用于 Web 连接池；跨客户统计只能由授权内部任务执行。
- 测试必须覆盖水平越权：改订单 ID、明细 ID、发货 ID、文档 ID、分页参数和导出参数均不能越界。

## 7. 审批权限设计

| 审批事项 | 提交/执行角色 | 审批或确认角色 | 关键约束 |
|---|---|---|---|
| 内部账号注册 | 公开申请或代注册 | 具 `registration.approve` 的管理员 | 待审批才可处理，记录审批人/理由 |
| 商城客户审核 | Customer | Management 或授权人员 | 审核与商品维护、收款权限分离 |
| 报价发布 | Sales | Management/授权销售主管 | 版本唯一，已发布报价不可覆盖 |
| 销售订单确认 | Sales | 具 `sales_order.approve` 的角色 | 校验价格快照和收货信息 |
| 采购订单审批 | Procurement | Management/授权采购主管 | 金额阈值可要求更高级审批 |
| 收款确认 | Customer 传水单 | Finance | 独立 `payment.confirm`，只改支付状态 |
| 库存调整 | Warehouse | Warehouse 主管/Management | 调整与审批不得为同一人，新增冲销流水 |
| 生产完成 | Production | 依业务配置复核 | 消耗、产出和批次谱系一致；平衡差异在品类容差内可直接完成，超差须填原因并由具审批权角色确认 |
| 质量放行 | Production 提交检验 | Quality | 检验与生产职责分离，报告绑定 lot |
| 产品规格版本 | Quality 编制提交 | Management（或授权的产品发布人） | 编制人不得自审自发；已发布版本不可改只能新建版本 |
| 供应商资质 | Procurement 提交 | Procurement（授权采购主管）审核 | 提交与审核分离（提交人与审核人须为不同 PUR 用户），有效期到期自动转 EXPIRED |
| 进口单证归档 | Procurement（录入责任人） | Quality 仅查看与引用 | 单证不齐（document_id 为空）在完整性校验中判定为缺项 |
| 检测指标对外公开 | Quality 逐项勾选 `is_public` | Management 随规格版本一并发布 | 未勾选不得出现在官网/商城/公开接口 |
| 发货与取消 | Sales 创建需求 | Warehouse 执行；授权角色审批取消 | 已发货不可直接取消，需退货/冲销流程 |

- 审批记录至少含 `审批对象、动作、前后状态、审批人、时间、理由、request_id`。
- 使用对象 `version` 或状态条件更新防止双人同时审批；重复请求通过幂等键返回同一结果。
- 高风险权限授予和批量导出应要求二次认证或双人复核；高危角色变更必须按第 3.1 节执行二次确认与审计。

## 8. 现有权限 key 的迁移对照

| 当前 key | V2 建议权限 | 注意事项 |
|---|---|---|
| `perm_admin` | `role.manage / permission.manage` | 与普通用户管理分开 |
| `user_admin` | `user.read/create/update/disable` | 重置密码不等于读取哈希 |
| `approve` | `registration.approve` | 内部注册审批 |
| `register` | `registration.create` | 代注册不自动获得审批权 |
| `bonded_edit` | `inventory.read/write` + 保税仓范围 | 读写拆分为独立动作 |
| `shanghai_edit` | `inventory.read/write` + 上海/补充仓范围 | 不再同时隐含全部补充仓 |
| `pickup` | `inventory.issue` + 保税仓范围 | 与入库权限分离 |
| `ship_apply` | `shipment.read/create` | 申请人与处理人范围不同 |
| `ship_handle` | `shipment.read/ship/update` | 可再拆取消和物流修改 |
| `audit` | `audit.read/export` | 导出单独授权 |
| `stats` | `report.inventory/sales.read` | 金额和成本字段分别控制 |
| `sales` | `customer/quote/sales_order.*` | 按负责人限制数据范围 |
| `production` | `production.read/write/complete` | 完成可单独授权 |
| `shop` | `product/customer/payment/shipment` 多组权限 | 废弃一键覆盖全部商城后台的写法 |

## 9. 验收要求

- 每个 API 有声明式权限标注，无默认放行的“忘记加权限”路由。
- 九个角色均有正向与反向测试，尤其验证 Finance 不能发货、Production 不能放行质量。
- Customer A 无法通过任何 ID 或导出接口读取 Customer B 的数据。
- 权限变更、停用和改密后的旧令牌行为符合设计，并有自动化测试。
- 页面按钮、API 响应字段和数据库行范围使用同一授权事实源。
