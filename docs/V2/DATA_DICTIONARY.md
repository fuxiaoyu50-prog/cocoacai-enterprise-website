# V2 数据字典与飞书迁移映射

## 1. 通用约定

- 本字典描述 PostgreSQL 目标字段；完整约束和状态枚举见 `DATABASE_DESIGN.md`。
- `uuid` 为主键/外键常用类型；金额为 `numeric(18,2)`，数量/重量为 `numeric(18,3)`。
- 所有主表包含：`created_at timestamptz` 创建时间、`updated_at timestamptz` 更新时间、`deleted_at timestamptz` 软删除时间。
- 流水和审计采用只追加规则；中文名是显示名，英文字段才是稳定程序契约。

## 2. 身份与权限核心字段

| 中文名 | 字段 | 类型 | 说明 |
|---|---|---|---|
| 用户.用户ID | User.id | uuid | 主键 |
| 用户.登录名 | User.username | varchar(64) | 有效记录忽略大小写唯一 |
| 用户.密码哈希 | User.password_hash | text | scrypt 结果，禁止接口返回 |
| 用户.显示名 | User.display_name | varchar(100) | 页面与审计展示 |
| 用户.账号状态 | User.status | text | ACTIVE/DISABLED/LOCKED |
| 用户.令牌版本 | User.token_version | integer | 改密/停用时使旧令牌失效 |
| 角色.角色编码 | Role.code | varchar(50) | 稳定唯一编码 |
| 角色.角色名称 | Role.name | varchar(100) | 中文显示名 |
| 权限.权限编码 | Permission.code | varchar(100) | 如 sales_order.approve |
| 权限.资源 | Permission.resource | varchar(50) | 模块资源名 |
| 权限.动作 | Permission.action | varchar(30) | 读/写/审批等动作 |
| 用户角色.用户 | UserRole.user_id | uuid | 外键 User |
| 用户角色.角色 | UserRole.role_id | uuid | 外键 Role |
| 用户角色.范围类型 | UserRole.scope_type | varchar(20) | ALL/WAREHOUSE/ASSIGNED/SELF/CUSTOMER/NONE |
| 用户角色.仓库范围 | UserRole.warehouse_code | varchar(50) | 可空的仓库限定值 |
| 角色权限.角色 | RolePermission.role_id | uuid | 外键 Role |
| 角色权限.权限 | RolePermission.permission_id | uuid | 外键 Permission |

## 3. 客户、供应商与商品核心字段

| 中文名 | 字段 | 类型 | 说明 |
|---|---|---|---|
| 客户.客户ID | Customer.id | uuid | 行级隔离根键 |
| 客户.客户编号 | Customer.customer_no | varchar(40) | 唯一业务编号 |
| 客户.门户用户 | Customer.portal_user_id | uuid | 可空，外键 User |
| 客户.公司名称 | Customer.company_name | varchar(200) | 企业主体名称 |
| 客户.审核状态 | Customer.review_status | text | PENDING/APPROVED/REJECTED/DISABLED |
| 客户.等级 | Customer.level_code | varchar(30) | 用于匹配等级阶梯价 |
| 供应商.供应商编号 | Supplier.supplier_no | varchar(40) | 唯一业务编号 |
| 供应商.名称 | Supplier.name | varchar(200) | 供应商主体 |
| 产品.产品编号 | Product.product_code | varchar(50) | 唯一产品主数据编码 |
| 产品.产品名称 | Product.name | varchar(200) | 不含具体包装差异的通用名称 |
| 产品.分类 | Product.category | varchar(100) | 官网/商城分类 |
| 产品.上架状态 | Product.status | text | DRAFT/ACTIVE/INACTIVE |
| SKU.SKU编码 | SKU.sku_code | varchar(60) | 唯一可交易规格编码 |
| SKU.所属产品 | SKU.product_id | uuid | 外键 Product |
| SKU.规格 | SKU.spec | varchar(100) | 如每包重量等规格快照来源 |
| SKU.包装 | SKU.package | varchar(100) | 包装描述 |
| SKU.数量单位 | SKU.unit | varchar(20) | 包/箱/袋等 |
| SKU.每单位千克 | SKU.kg_per_unit | numeric(18,6) | 库存重量换算基准 |
| SKU.起订量 | SKU.min_order_qty | numeric(18,3) | 服务端下单校验 |
| 客户价.SKU | CustomerPrice.sku_id | uuid | 外键 SKU |
| 客户价.客户 | CustomerPrice.customer_id | uuid | 专属价客户，可空 |
| 客户价.客户等级 | CustomerPrice.customer_level | varchar(30) | 等级价，可空 |
| 客户价.起订量下限 | CustomerPrice.min_qty | numeric(18,3) | 达到该数量适用 |
| 客户价.单价 | CustomerPrice.unit_price | numeric(18,2) | 销售价，不是采购成本 |
| 客户价.生效区间 | CustomerPrice.effective_from/to | timestamptz | 价格有效期 |

## 4. 询价、报价与订单核心字段

| 中文名 | 字段 | 类型 | 说明 |
|---|---|---|---|
| 询价.询价编号 | Inquiry.inquiry_no | varchar(40) | 唯一编号 |
| 询价.客户 | Inquiry.customer_id | uuid | 可空，匿名需求允许为空 |
| 询价.需求 | Inquiry.requirements | text | 原始需求正文 |
| 询价.负责人 | Inquiry.owner_id | uuid | 内部销售负责人 |
| 报价.报价编号 | Quote.quote_no | varchar(40) | 唯一编号 |
| 报价.来源询价 | Quote.inquiry_id | uuid | 外键 Inquiry |
| 报价.版本 | Quote.version | integer | 同一询价可多版本 |
| 报价明细.SKU | QuoteItem.sku_id | uuid | 报价规格 |
| 报价明细.数量/单价 | QuoteItem.quantity/unit_price | numeric | 报价当时数值 |
| 销售订单.订单号 | SalesOrder.order_no | varchar(40) | 全局唯一 |
| 销售订单.客户 | SalesOrder.customer_id | uuid | 必填外键 Customer |
| 销售订单.业务状态 | SalesOrder.order_status | text | 确认、发货、完成、取消 |
| 销售订单.支付状态 | SalesOrder.payment_status | text | 未付款、水单待审、已付款等 |
| 销售订单.总额 | SalesOrder.total_amount | numeric(18,2) | 明细小计之和 |
| 销售订单.收货快照 | SalesOrder.receiver_json | jsonb | 收货人、电话、地址 |
| 销售订单.旧来源ID | SalesOrder.legacy_source_id | text | 迁移期追踪飞书记录 |
| 订单明细.所属订单 | SalesOrderItem.sales_order_id | uuid | 外键 SalesOrder |
| 订单明细.SKU | SalesOrderItem.sku_id | uuid | 交易规格外键 |
| 订单明细.名称快照 | SalesOrderItem.product_name_snapshot | varchar(200) | 防止主数据变化改历史 |
| 订单明细.规格快照 | SalesOrderItem.spec_snapshot | varchar(100) | 下单时规格 |
| 订单明细.数量 | SalesOrderItem.quantity | numeric(18,3) | 大于零 |
| 订单明细.成交单价 | SalesOrderItem.unit_price | numeric(18,2) | 下单时固定价格 |
| 订单明细.小计 | SalesOrderItem.subtotal | numeric(18,2) | 数量×成交单价 |
| 采购订单.供应商 | PurchaseOrder.supplier_id | uuid | 外键 Supplier |
| 采购明细.单位成本 | PurchaseOrderItem.unit_cost | numeric(18,2) | 采购成本，与客户价隔离 |

## 5. 批次与库存核心字段

| 中文名 | 字段 | 类型 | 说明 |
|---|---|---|---|
| 库存批次.批次ID | InventoryLot.id | uuid | 库存流水引用的实物批主键 |
| 库存批次.SKU | InventoryLot.sku_id | uuid | 外键 SKU |
| 库存批次.批次号 | InventoryLot.lot_no | varchar(100) | 不跨 SKU/货柜盲目合并 |
| 库存批次.父批次 | InventoryLot.parent_lot_id | uuid | 自引用，记录生产/拆分批谱系 |
| 库存批次.批次类型 | InventoryLot.lot_type | text | RAW_MATERIAL/FINISHED_GOOD/PACKAGING |
| 库存批次.货柜号 | InventoryLot.container_no | varchar(100) | 旧库存维度的一部分 |
| 库存批次.质量状态 | InventoryLot.quality_status | text | 待检/放行/隔离/冻结 |
| 库存流水.流水号 | InventoryMovement.movement_no | varchar(50) | 唯一编号 |
| 库存流水.批次 | InventoryMovement.lot_id | uuid | 外键 InventoryLot |
| 库存流水.生产批 | InventoryMovement.production_batch_id | uuid | 可空外键 ProductionBatch，连接投料与产出 |
| 库存流水.仓库 | InventoryMovement.warehouse_code | varchar(50) | 库存地点 |
| 库存流水.类型 | InventoryMovement.movement_type | text | 入库、出库、调拨、生产、冲销等 |
| 库存流水.方向 | InventoryMovement.direction | smallint | +1 入库，-1 出库 |
| 库存流水.数量 | InventoryMovement.quantity | numeric(18,3) | 正数，与方向配合 |
| 库存流水.重量 | InventoryMovement.weight_kg | numeric(18,3) | 正数 kg，与方向配合 |
| 库存流水.单位千克快照 | InventoryMovement.kg_per_unit | numeric(18,6) | 防止 SKU 换算变化改历史 |
| 库存流水.来源单据 | InventoryMovement.source_type/source_id | varchar/uuid | 订单、生产、发货等来源 |
| 库存流水.幂等键 | InventoryMovement.idempotency_key | varchar(100) | 唯一，防重复扣减 |

## 6. 生产、质量、文档、发货与审计核心字段

| 中文名 | 字段 | 类型 | 说明 |
|---|---|---|---|
| 生产批.生产单号 | ProductionBatch.batch_no | varchar(50) | 唯一编号 |
| 生产批.产出SKU | ProductionBatch.output_sku_id | uuid | 外键 SKU |
| 生产批.实际产量 | ProductionBatch.actual_qty | numeric(18,3) | 完成时确认 |
| 生产批.状态 | ProductionBatch.status | text | 计划/进行/完成/取消 |
| 质量记录.报告编号 | QualityRecord.report_no | varchar(60) | 唯一编号 |
| 质量记录.被检批次 | QualityRecord.lot_id | uuid | 外键 InventoryLot |
| 质量记录.检测报告 | QualityRecord.document_id | uuid | 外键 Document |
| 质量记录.结论 | QualityRecord.result | text | PENDING/PASSED/FAILED/WAIVED |
| 文档.存储键 | Document.storage_key | text | 对象存储定位，不存公开 URL |
| 文档.客户 | Document.customer_id | uuid | 客户附件隔离依据，可空 |
| 文档.校验和 | Document.sha256 | char(64) | 完整性校验 |
| 文档.可见性 | Document.visibility | text | INTERNAL/CUSTOMER/RESTRICTED |
| 发货.发货单号 | Shipment.shipment_no | varchar(50) | 唯一编号 |
| 发货.销售订单 | Shipment.sales_order_id | uuid | 外键 SalesOrder |
| 发货.客户 | Shipment.customer_id | uuid | 外键 Customer，必须与订单客户一致 |
| 发货.履约状态 | Shipment.status | text | 待处理/已发/送达/取消等 |
| 发货.物流 | Shipment.carrier/tracking_no | varchar | 承运商与运单号 |
| 审计.操作人 | AuditLog.actor_user_id | uuid | 外键 User，可空 |
| 审计.对象 | AuditLog.entity_type/entity_id | varchar/uuid | 被操作业务对象 |
| 审计.前后差异 | AuditLog.before_json/after_json | jsonb | 不含秘密和附件正文 |

## 7. 飞书旧表到新表映射示例

### 7.1 orders → SalesOrder + SalesOrderItem + Shipment

| 飞书 orders 字段 | 新字段 | 迁移说明 |
|---|---|---|
| `record_id` | SalesOrder.legacy_source_id | 保留原 ID，建迁移溯源索引 |
| `订单号` | SalesOrder.order_no | 清理空白后检查唯一性，冲突进入人工清单 |
| `品牌公司` | Customer.company_name → SalesOrder.customer_id | 先进入客户映射暂存区，不直接以名称当外键 |
| `收货人/联系电话/收货地址` | SalesOrder.receiver_json | 合并为下单时收货快照 |
| `产品名称` | SalesOrderItem.product_name_snapshot | 同时经映射表解析 SKU，不丢弃原文 |
| `数量/单位` | SalesOrderItem.quantity/unit | 校验正数和单位 |
| `状态` | SalesOrder.order_status | 待处理/已确认/已发货/已取消映射到明确枚举 |
| `提交时间` | SalesOrder.created_at | 解析后统一为 timestamptz |
| `发货单号` | Shipment.shipment_no | 关联已迁移发货，不继续作为订单内文本外键 |
| `来源记录ID` | 迁移关联暂存表 | 用于重建出库来源，不替代正式外键 |
| 无独立支付字段 | SalesOrder.payment_status | 默认 UNPAID 前必须人工核对，禁止臆造已付款 |

### 7.2 bonded → InventoryLot + InventoryMovement

| 飞书 bonded 字段 | 新字段 | 迁移说明 |
|---|---|---|
| `record_id` | InventoryMovement.idempotency_key | 可加 `bonded:` 前缀，保证只迁一次 |
| `货柜号` | InventoryLot.container_no | 与 SKU、批次共同定位批次 |
| `供应商` | Supplier → InventoryLot.supplier_id | 经供应商映射表解析，保留原名快照 |
| `产品名称` | Product/SKU 映射暂存表 | 不直接按名称合并不同规格 |
| `批次号` | InventoryLot.lot_no | 保留“无批次”等归一前的原始值供审计 |
| `产品规格/规格单位` | SKU.spec/package/unit | 需映射到唯一 SKU，并计算 kg_per_unit |
| `到货数量/数量单位` | InventoryMovement.quantity/unit | `direction=+1`，`movement_type=RECEIPT` |
| `小计(kg)` | InventoryMovement.weight_kg | 与规格×数量复算，差异进入对账表 |
| `入库日期` | InventoryMovement.occurred_at | 业务日期与系统 created_at 分开 |
| `备注` | 迁移备注/来源快照 | 不用于新库的关联匹配 |

### 7.3 shop_products → Product + SKU

| 飞书 shop_products 字段 | 新字段 | 迁移说明 |
|---|---|---|
| `record_id` | 迁移暂存表 legacy_record_id | 保留商品与 SKU 的溯源关系 |
| `商品编号` | Product.product_code 或旧编码字段 | 一行含规格，不能未经拆分就认定只是 Product |
| `商品名称` | Product.name | 相同名称先人工确认是否同一 Product |
| `分类` | Product.category | 统一分类字典 |
| `主图/简介` | Product.main_image/intro | 保留官网展示内容 |
| `规格/包装/数量单位` | SKU.spec/package/unit | 组合成可交易 SKU |
| `起订量` | SKU.min_order_qty | 默认不得小于零，空值需业务确认 |
| `排序` | SKU.sort_order | 保留商城排序 |
| `上架状态` | Product.status + SKU.status | 明确产品级和规格级上下架 |
| 关联 `shop_prices` | CustomerPrice | 按商品编号解析到 SKU，再迁起订量、单价、客户等级 |

## 8. 迁移校验与禁止事项

- 先建立“旧 record_id → 新 UUID”的映射表，再迁子表；孤儿记录进入异常清单，不静默丢弃。
- 不同批次、货柜、规格不得因产品同名而合并；同批包装换算须复核 kg_per_unit。
- 商城 `shop_orders/shop_items` 要先主后明细并在同一事务落库，保留金额快照。
- 旧 `shipping`、`sales` 的文本关联经人工/规则确认后拆为 Shipment、SalesOrder 与 Movement 关系。
- 旧密码哈希不可假设能跨算法参数直接复用；若复用 scrypt 格式需验证，否则安排安全重置。
- 切换前比较订单数、明细金额、库存批次重量、客户归属和附件数量，形成可复查对账结果。
