# V2 数据依赖与联动关系

## 1. 范围与原则

- 本文先描述**当前飞书实现的实际依赖**，再指出 V2 需要替换的薄弱关联。
- 飞书 `record_id`、订单号、商品编号和中文文本字段共同承担关联，没有数据库外键约束。
- `server/lark.js` 的列表缓存只降低短期请求量，不改变多数业务需要整表扫描的事实。

## 2. 总体数据流

```mermaid
flowchart LR
  Site["官网静态产品"] --> Mail["mailto 询价"]
  H5["H5 索样"] --> PublicAPI["公开订单 API"]
  Shop["商城 H5"] --> ShopAPI["商城 API"]
  Workbench["工作台"] --> AdminAPI["工作台 API"]
  PublicAPI --> Orders[("orders")]
  ShopAPI --> ShopOrders[("shop_orders / shop_items")]
  ShopAPI --> Catalog[("shop_products / shop_prices")]
  AdminAPI --> Flow["出入库 / 生产 / 销售 / 发货联动"]
  Flow --> Warehouse[("bonded / pickup / shanghai_* / supp_*")]
  Flow --> Sales[("sales")]
  Flow --> Production[("production")]
  Flow --> Shipping[("shipping")]
  Orders --> Shipping
  ShopOrders --> Shipping
  Warehouse --> Stock["Node 实时库存聚合"]
  Stock --> Stats["统计与商城现货标签"]
  Flow --> Notice[("notifications")]
  Flow --> Audit[("audit")]
```

### 2.1 入口依赖清单

| 入口 | 直接数据 | 间接依赖 | 说明 |
|---|---|---|---|
| 官网 | `script.js` 静态产品 | 无 | 与商城商品主数据分离 |
| H5 索样 | `orders` | `shipping`、`notifications` | 当前页面只提交样品申请 |
| 商城目录 | `shop_products`、`shop_prices` | 六张仓储表 | 价格按客户等级过滤；现货按产品现存 kg 判断 |
| 商城下单 | `shop_orders`、`shop_items` | 商品、价格、客户 | 服务端重新计算数量、阶梯价和总额 |
| 工作台仓储 | 六张仓储表 | `dict`、销售、生产 | 创建出库后可继续写多类下游记录 |
| 工作台统计 | 仓储、销售、发货、订单 | 短缓存 | 主要在 Node 内过滤和聚合 |

## 3. 出库到库存、销售、订单与生产的联动

```mermaid
flowchart TD
  Out["创建 pickup / shanghai_out / supp_out"] --> Check["读取入库与出库并校验可用库存"]
  Check --> Write["写出库记录"]
  Write --> Dict["补充货物来源 / 供应商字典"]
  Write --> Transfer{"收货方是仓库?"}
  Transfer -->|是| Inbound["生成或更新目标仓入库"]
  Transfer -->|否| Purpose{"用途"}
  Inbound --> Purpose
  Purpose -->|销售| Sales["生成待处理 sales"]
  Sales --> Order["生成待处理 orders"]
  Purpose -->|生产| Prod["生成待处理 production"]
  Purpose -->|样品| NoSales["不生成销售记录"]
  Write --> Stock["后续库存查询按流水相减"]
```

### 3.1 库存计算口径

- 主库存展示键为 `货柜号 + 产品名称 + 批次号 + 产品规格 + 规格单位`；补充仓另带“仓库”维度。
- `货物来源` 不参与该键：入库常表示上游/原产地，出库常表示当前所在仓库。
- 当前实现还会归一“无/—/空批次”和规格重量，并在**同一批次内部**进行包装 kg 换算。
- 不得把不同批次合并成同一库存批；不得因产品名相同就忽略货柜、规格或仓库边界。
- 保税仓为 `bonded.到货数量 - pickup.发货数量`；上海仓为 `shanghai_in - shanghai_out`；补充仓为 `supp_in - supp_out`。
- 负数展示会被压为零，但出库提交前另有可用量校验；该校验不是数据库锁，不能防止并发超扣。

### 3.2 销售出库

1. 三类出库在写入前先执行库存校验。
2. `用途=销售` 且数量非零时，以来源出库 `record_id` 检查 `sales.来源记录ID` 是否已存在。
3. 新建 `sales` 待处理记录，同时新建 `orders` 待处理采购订单。
4. 若订单表存在/可补建“来源记录ID”，订单也记录同一来源 ID。
5. 后续发货若找到对应销售出库，只完成物流动作，避免二次扣库存。
6. 删除/取消出库会尝试同步销售、订单及仓间入库；这些步骤没有统一事务。

### 3.3 生产出库与仓间流转

- `用途=生产` 时，`production.来源出库记录ID` 指向出库记录，`关联出库记录ID` 可保存归并后的多个 ID。
- 完成生产后创建 `supp_in`，并将其 `record_id` 回写 `production.产出入库记录ID`。
- 产出入库备注还包含 `生产产出（来源生产记录:<id>）`，属于文本冗余关联。
- 仓间流转通过出库字段、来源 ID 和“自动入库”备注寻找对应入库，修改/删除时尝试同步。

## 4. 发货链路依赖

```mermaid
flowchart LR
  Demand["待处理发货需求"] --> Confirm["确认 orders / 创建 shipping"]
  Confirm --> Handle["处理 shipping"]
  Handle --> StockCheck{"已有销售出库?"}
  StockCheck -->|是| Logistics["只写物流，不重复扣库存"]
  StockCheck -->|否| Deduct["创建对应仓出库记录"]
  Deduct --> Logistics
  Logistics --> OrderDone["orders 更新为已发货"]
  Logistics --> Notify["通知申请人 / 微信通知"]
  Sample["申请类型=发样"] --> SampleDone["只记样品历史，不扣主库存"]
```

- `orders.发货单号` 与 `shipping.申请单号` 是主要关联；发货处理也会反查订单。
- 销售匹配优先使用 `来源记录ID`，历史数据退化为产品、数量、单位、地址等字段匹配，存在误配风险。
- `shipping` 的申请人仅能看到自己的申请；具有 `ship_handle` 或超管身份者可查看全部。

## 5. 商城订单到发货链路

1. 注册写 `shop_customers`，后台审核通过后客户才能登录和下单。
2. 下单先读商品与价格，按客户等级和数量计算价格，再写 `shop_orders` 主记录。
3. 主记录创建后，并行写 `shop_items`、站内通知和审计；任一步失败都不会回滚其他步骤。
4. 上传水单将状态从“待付款”推进到“待确认收款”，水单文件保存在飞书媒体。
5. 后台确认收款写“已付款”和付款时间；目前同一个 `shop` 权限即可执行。
6. “转发货”逐条明细创建 `shipping`，把多个申请单号以逗号拼入 `shop_orders.发货单号`。
7. 商城订单随即标为“已发货”，实际物流仍由既有 `shipping` 处理链路继续完成，因此状态语义需要 V2 校正。
8. 客户侧订单查询按客户编号过滤订单，再按订单号过滤明细；附件下载也校验订单归属。

## 6. 飞书表间逻辑外键清单

| 来源字段 | 目标 | 当前约束与风险 |
|---|---|---|
| `sales.来源记录ID` | 三类出库 `record_id` | 文本匹配，无目标表类型字段和外键 |
| `orders.来源记录ID` | 三类出库 `record_id` | 字段可运行期补建；历史记录可能为空 |
| `production.来源出库记录ID` | 三类出库 `record_id` | 文本匹配 |
| `production.关联出库记录ID` | 多条出库记录 | 逗号拼接，无法建立复合外键 |
| `production.产出入库记录ID` | `supp_in.record_id` | 文本匹配 |
| `orders.发货单号` | `shipping.申请单号` | 业务单号关联，无唯一约束保障 |
| `shop_orders.客户编号` | `shop_customers.客户编号` | 服务端过滤实现客户隔离 |
| `shop_items.订单号` | `shop_orders.订单号` | 主从分表，无级联与事务 |
| `shop_items.商品编号` | `shop_products.商品编号` | 同时保存名称、规格、单价快照 |
| `shop_prices.商品编号` | `shop_products.商品编号` | 编辑价格时先删旧行再批量插入 |
| `shop_orders.发货单号` | 多条 `shipping.申请单号` | 逗号拼接，一对多关系未规范化 |
| `notifications.关联记录ID` | 各业务表 `record_id` | 还需“类型/关联单号”辅助解释 |
| `dict.类型=系统表ID` | 飞书表 ID | 用字符串保存生产/商城表初始化结果 |

## 7. 依赖整表扫描的功能

| 功能 | 扫描对象 | 用途 |
|---|---|---|
| 登录、用户唯一性、权限刷新 | `users` | 按用户名查找、检查重复、计算权限 |
| 注册审批 | `users`、`registrations` | 查重、定位申请、审批 |
| 密码找回 | `users`、`reset_codes` | 找账号、限流、找有效验证码 |
| 通知投递与列表 | `users`、`notifications` | 找权限接收人、按接收人过滤 |
| 三类实时库存 | 对应入库、出库及六表包装数据 | 批次匹配、包装换算、实时相减 |
| 出库校验 | 对应库存全量数据 | 校验批次和可用量 |
| 统计与商城现货 | 六张仓储表，部分还读销售/发货 | Node 内聚合 |
| 销售/订单/发货联动 | `sales`、`orders`、`shipping` | 按来源 ID、单号或历史字段匹配 |
| 生产归并与完成 | `production`、相关出入库表 | 找生产单、子项和产出入库 |
| 商城目录 | `shop_products`、`shop_prices` | 内存拼装阶梯价 |
| 商城注册/登录 | `shop_customers` | 手机号查重与认证 |
| 商城客户订单 | `shop_orders`、`shop_items` | 先全量读再按客户/订单号过滤 |
| 商城后台与价格保存 | 商品、价格、订单、明细、客户表 | 全量列表、旧价定位 |

## 8. V2 拆解要求

- 所有逻辑外键迁移为 PostgreSQL 外键；多值 ID 字符串拆为关联表或明细行。
- 订单头、订单明细、库存流水和状态事件在同一数据库事务中提交。
- 库存扣减使用 `lot_id + warehouse` 行锁或等价串行化策略，并设幂等键唯一约束。
- 列表查询按客户、状态、时间、批次在数据库过滤，禁止先拉整表再由 JavaScript 筛选。
- 缓存只做可丢弃加速层，不能承担一致性、权限或分布式锁职责。
