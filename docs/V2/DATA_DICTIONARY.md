# V2 数据字典与飞书迁移映射

## 1. 通用约定

- 本字典描述 PostgreSQL 目标字段；完整约束和状态枚举见 `DATABASE_DESIGN.md`。
- `uuid` 为主键/外键常用类型；金额为 `numeric(18,2)`，数量/重量为 `numeric(18,3)`。
- 所有主表包含：`created_at timestamptz` 创建时间、`updated_at timestamptz` 更新时间、`deleted_at timestamptz` 软删除时间。
- 流水和审计采用只追加规则；中文名是显示名，英文字段才是稳定程序契约。
- T1 建表规模为 **20 个业务实体 + 14 个新增实体 = 34 张表**，另有 `user_roles`、`role_permissions` 两张关联表，合计 36 张物理表。

## 2. 身份与权限核心字段

| 中文名 | 字段 | 类型 | 说明 |
|---|---|---|---|
| 用户.用户ID | User.id | uuid | 主键 |
| 用户.登录名 | User.username | varchar(64) | 有效记录忽略大小写唯一 |
| 用户.密码哈希 | User.password_hash | text | scrypt 结果，禁止接口返回 |
| 用户.显示名 | User.display_name | varchar(100) | 页面与审计展示 |
| 用户.账号状态 | User.status | text | ACTIVE/DISABLED/LOCKED |
| 用户.是否超管（V1） | User.is_super | boolean | 仅作 V1“是否超管”迁移来源；迁移后废弃，不参与 V2 鉴权 |
| 用户.令牌版本 | User.token_version | integer | 改密/停用时使旧令牌失效 |
| 角色.角色编码 | Role.code | varchar(50) | 稳定唯一编码；SUPER_ADMIN 是超管角色唯一事实编码 |
| 角色.角色名称 | Role.name | varchar(100) | 中文显示名 |
| 权限.权限编码 | Permission.code | varchar(100) | 如 sales_order.approve |
| 权限.资源 | Permission.resource | varchar(50) | 模块资源名 |
| 权限.动作 | Permission.action | varchar(30) | 读/写/审批等动作 |
| 用户角色.用户 | UserRole.user_id | uuid | 外键 User |
| 用户角色.角色 | UserRole.role_id | uuid | 外键 Role |
| 用户角色.范围类型 | UserRole.scope_type | varchar(20) | ALL/WAREHOUSE/ASSIGNED/SELF/CUSTOMER/NONE |
| 用户角色.仓库范围 | UserRole.warehouse_code | varchar(50) | 可空的仓库限定值 |
| 用户角色.客户范围 | UserRole.customer_id | uuid | 可空，外键 Customer；超管由 SUPER_ADMIN 有效授予判定 |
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
| 库存批次.进口批次 | InventoryLot.import_batch_id | uuid | 可空外键 ImportBatch，连接原料来源与进口单证 |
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

## 7. 技术基础新增字段

| 中文名 | 字段 | 类型 | 说明 |
|---|---|---|---|
| 刷新会话.会话ID | RefreshSession.id | uuid | 主键 |
| 刷新会话.主体类型 | RefreshSession.subject_type | text | USER/CUSTOMER，与主体外键二选一匹配 |
| 刷新会话.用户 | RefreshSession.user_id | uuid | 可空，外键 User；员工会话主体 |
| 刷新会话.客户 | RefreshSession.customer_id | uuid | 可空，外键 Customer；客户会话主体 |
| 刷新会话.刷新令牌哈希 | RefreshSession.refresh_token_hash | char(64) | 全局唯一，只存哈希，不存明文令牌 |
| 刷新会话.过期时间 | RefreshSession.expires_at | timestamptz | 到期后不可再刷新，过期行保留 30 天 |
| 刷新会话.轮换后继会话 | RefreshSession.replaced_by | uuid | 自引用外键，指向轮换后的新会话 |
| 刷新会话.撤销时间 | RefreshSession.revoked_at | timestamptz | 非空表示会话已撤销 |
| 刷新会话.设备信息 | RefreshSession.device_info | jsonb | 必要的设备元数据，不保存敏感秘密 |
| 刷新会话.登录IP | RefreshSession.ip | inet | 会话建立或核验使用的网络地址 |
| 幂等键.记录ID | IdempotencyKey.id | uuid | 主键 |
| 幂等键.主体类型 | IdempotencyKey.subject_type | text | User/Customer 等受控主体类型 |
| 幂等键.主体ID | IdempotencyKey.subject_id | uuid | 逻辑主体引用，与主体类型共同定位调用方 |
| 幂等键.路由 | IdempotencyKey.route | text | 被幂等保护的接口路由 |
| 幂等键.请求摘要 | IdempotencyKey.request_digest | char(64) | 规范化请求的摘要；主体+路由+摘要三元唯一 |
| 幂等键.响应状态码 | IdempotencyKey.response_status | integer | 首个请求完成后的 HTTP 状态快照 |
| 幂等键.响应快照 | IdempotencyKey.response_snapshot | jsonb | 用于同键重放的首个响应，不含秘密 |
| 幂等键.处理状态 | IdempotencyKey.status | text | PROCESSING/SUCCEEDED/FAILED |
| 幂等键.过期时间 | IdempotencyKey.expires_at | timestamptz | 按路由保留 24—72 小时，终态到期清理 |
| Outbox事件.事件ID | OutboxEvent.id | uuid | 主键，同时供消费者去重 |
| Outbox事件.聚合类型 | OutboxEvent.aggregate_type | varchar(50) | 产生事件的业务聚合类型 |
| Outbox事件.聚合ID | OutboxEvent.aggregate_id | uuid | 业务聚合根逻辑引用 |
| Outbox事件.事件类型 | OutboxEvent.event_type | varchar(100) | 稳定事件名称 |
| Outbox事件.事件载荷 | OutboxEvent.payload | jsonb | 投递所需数据快照 |
| Outbox事件.投递状态 | OutboxEvent.status | text | PENDING/SENT/FAILED/DEAD_LETTER |
| Outbox事件.已重试次数 | OutboxEvent.retry_count | integer | 当前已执行重试次数 |
| Outbox事件.最大重试次数 | OutboxEvent.max_retries | integer | 默认 8，达到上限转死信 |
| Outbox事件.下次重试时间 | OutboxEvent.next_retry_at | timestamptz | 指数退避后的下次可投递时间 |
| Outbox事件.发送时间 | OutboxEvent.sent_at | timestamptz | 成功投递时间 |
| Outbox事件.死信原因 | OutboxEvent.dead_letter_reason | text | 转死信的错误上下文，供人工处理 |
| 库存余额.余额ID | InventoryBalance.id | uuid | 主键 |
| 库存余额.库存批次 | InventoryBalance.lot_id | uuid | 外键 InventoryLot，与仓库共同唯一 |
| 库存余额.仓库 | InventoryBalance.warehouse_code | varchar(50) | 余额所在仓库 |
| 库存余额.现存数量 | InventoryBalance.quantity | numeric(18,3) | 查询缓存，可由库存流水重算 |
| 库存余额.现存重量 | InventoryBalance.weight_kg | numeric(18,3) | kg 查询缓存，可由库存流水重算 |
| 库存余额.乐观锁版本 | InventoryBalance.version | integer | 并发更新版本号 |
| 库存余额.最后库存流水 | InventoryBalance.last_movement_id | uuid | 外键 InventoryMovement，定位最近汇总水位 |

## 8. 产业供应链新增字段

| 中文名 | 字段 | 类型 | 说明 |
|---|---|---|---|
| 原产地记录.记录ID | OriginRecord.id | uuid | 主键 |
| 原产地记录.原产国 | OriginRecord.origin_country | varchar(100) | 原料原产国家，独立于进口国 |
| 原产地记录.产区 | OriginRecord.origin_region | varchar(150) | 原料产区，独立于原产国和加工工厂 |
| 原产地记录.原料供应商 | OriginRecord.raw_material_supplier_id | uuid | 外键 Supplier |
| 原产地记录.加工工厂 | OriginRecord.processing_factory | varchar(200) | 原料加工工厂，不与产区合并 |
| 原产地记录.供应商原料批次号 | OriginRecord.supplier_lot_no | varchar(100) | 供应商侧原料批次标识 |
| 原产地记录.备注 | OriginRecord.remark | text | 补充说明，不替代结构化产地字段 |
| 原产地记录.乐观锁版本 | OriginRecord.version | integer | 主数据修订并发控制 |
| 进口批次.进口批次ID | ImportBatch.id | uuid | 主键 |
| 进口批次.进口批次号 | ImportBatch.import_batch_no | varchar(60) | 有效记录唯一的业务编号 |
| 进口批次.原产地记录 | ImportBatch.origin_record_id | uuid | 外键 OriginRecord |
| 进口批次.进口口岸 | ImportBatch.import_port | varchar(150) | 办理进口的口岸 |
| 进口批次.报关单号 | ImportBatch.customs_declaration_no | varchar(100) | 报关定位编号，按业务资料录入 |
| 进口批次.进口日期 | ImportBatch.import_date | date | 纯业务日期 |
| 进口批次.进口国 | ImportBatch.import_country | varchar(100) | 进口目的国，独立于原产国 |
| 进口批次.进口数量 | ImportBatch.quantity | numeric(18,3) | 大于零的进口数量 |
| 进口批次.数量单位 | ImportBatch.unit | varchar(20) | 进口数量计量单位 |
| 进口批次.进口重量 | ImportBatch.weight_kg | numeric(18,3) | 大于零的进口重量 kg |
| 进口批次.乐观锁版本 | ImportBatch.version | integer | 进口批次修订并发控制 |
| 进口单证.关联ID | ImportDocument.id | uuid | 主键 |
| 进口单证.进口批次 | ImportDocument.import_batch_id | uuid | 外键 ImportBatch |
| 进口单证.单证类型 | ImportDocument.document_type | text | 原产地证明/卫生证明/报关单/检测报告/其他 |
| 进口单证.文件 | ImportDocument.document_id | uuid | 外键 Document，定位私有对象存储元数据 |
| 进口单证.签发机构 | ImportDocument.issuing_authority | varchar(200) | 单证签发主体 |
| 进口单证.签发日期 | ImportDocument.issued_on | date | 单证签发业务日期 |
| 进口单证.有效期至 | ImportDocument.valid_until | date | 不得早于签发日期 |
| 供应商资质.资质ID | SupplierQualification.id | uuid | 主键 |
| 供应商资质.供应商 | SupplierQualification.supplier_id | uuid | 外键 Supplier |
| 供应商资质.资质类型 | SupplierQualification.qualification_type | varchar(60) | 受控资质类别 |
| 供应商资质.资质文件 | SupplierQualification.document_id | uuid | 外键 Document |
| 供应商资质.有效期起 | SupplierQualification.valid_from | date | 资质有效开始日期 |
| 供应商资质.有效期至 | SupplierQualification.valid_until | date | 到期任务据此处理过期状态 |
| 供应商资质.审核状态 | SupplierQualification.review_status | text | PENDING/APPROVED/REJECTED/EXPIRED |
| 供应商资质.审核人 | SupplierQualification.reviewed_by | uuid | 可空，外键 User |
| 供应商资质.审核时间 | SupplierQualification.reviewed_at | timestamptz | 完成审核的时间 |

## 9. 产品技术规格新增字段

以下表格只定义字段语义，不填入氧芙森林任何真实产品规格、配料比例或检测指标。

| 中文名 | 字段 | 类型 | 说明 |
|---|---|---|---|
| 产品规格版本.规格ID | ProductSpecification.id | uuid | 主键 |
| 产品规格版本.产品 | ProductSpecification.product_id | uuid | 外键 Product，与版本号共同唯一 |
| 产品规格版本.版本号 | ProductSpecification.version_no | integer | 同一产品内的规格版本序号 |
| 产品规格版本.审核状态 | ProductSpecification.review_status | text | DRAFT/PENDING_REVIEW/PUBLISHED/OBSOLETE |
| 产品规格版本.储存条件 | ProductSpecification.storage_conditions | text | 经审核的储存条件说明 |
| 产品规格版本.保质期数值 | ProductSpecification.shelf_life_value | numeric(10,2) | 结构化保质期数值，不预置业务默认值 |
| 产品规格版本.保质期单位 | ProductSpecification.shelf_life_unit | varchar(20) | 保质期数值的时间单位 |
| 产品规格版本.加工工艺说明 | ProductSpecification.process_description | text | 经审核的加工工艺说明 |
| 产品规格版本.对外展示信息 | ProductSpecification.public_info | jsonb | 允许公开的展示字段集合 |
| 产品规格版本.发布人 | ProductSpecification.published_by | uuid | 可空，外键 User；业务确认由管理层执行发布 |
| 产品规格版本.编制人 | ProductSpecification.prepared_by | uuid | 外键 User；业务确认由质量部编制并提交审核 |
| 产品规格版本.发布时间 | ProductSpecification.published_at | timestamptz | 已发布版本的发布时间 |
| 生产批次.容差百分比 | ProductionBatch.tolerance_pct | numeric(6,3) | 完成时从品类默认容差快照，后台按品类维护，代码不硬编码 |
| 生产批次.平衡差异百分比 | ProductionBatch.balance_variance_pct | numeric(9,4) | 投入与产出折算差异，超容差需人工确认 |
| 生产批次.超差原因 | ProductionBatch.over_tolerance_reason | text | 超出容差时必填的说明 |
| 生产批次.超差确认人 | ProductionBatch.approved_by | uuid | 可空外键 User，超差人工确认人 |
| 生产批次.超差确认时间 | ProductionBatch.approved_at | timestamptz | 超差人工确认时间，记审计 |
| 规格配料.配料行ID | SpecIngredient.id | uuid | 主键 |
| 规格配料.所属规格版本 | SpecIngredient.specification_id | uuid | 外键 ProductSpecification |
| 规格配料.配料名称 | SpecIngredient.ingredient_name | varchar(200) | 同一规格版本内唯一 |
| 规格配料.含量比例 | SpecIngredient.content_ratio | numeric(9,6) | 以 0—1 小数比例存储，展示时再换算百分数 |
| 规格配料.来源说明 | SpecIngredient.source_description | text | 配料来源的补充说明 |
| 规格配料.排序 | SpecIngredient.sort_order | integer | 规格内配料展示顺序 |
| 规格检测项.检测项ID | SpecTestItem.id | uuid | 主键 |
| 规格检测项.所属规格版本 | SpecTestItem.specification_id | uuid | 外键 ProductSpecification |
| 规格检测项.检测项目 | SpecTestItem.test_item | varchar(200) | 同一规格版本内唯一 |
| 规格检测项.目标值 | SpecTestItem.target_value | numeric(18,6) | 可空；目标值或上下限至少一项存在 |
| 规格检测项.下限 | SpecTestItem.lower_limit | numeric(18,6) | 可空的适用下限，不得大于上限 |
| 规格检测项.上限 | SpecTestItem.upper_limit | numeric(18,6) | 可空的适用上限，不得小于下限 |
| 规格检测项.数值单位 | SpecTestItem.unit | varchar(30) | 含量指标四要素之一，必填 |
| 规格检测项.检测方法 | SpecTestItem.test_method | text | 含量指标四要素之一，必填 |
| 规格检测项.计量基准 | SpecTestItem.measurement_basis | varchar(50) | 干基/湿基等基准，含量指标四要素之一，必填 |
| 规格检测项.是否对外展示 | SpecTestItem.is_public | boolean | 默认不公开，仅已发布且允许公开的项可展示 |

## 10. 生产与质量新增字段

| 中文名 | 字段 | 类型 | 说明 |
|---|---|---|---|
| 生产投料.投料行ID | ProductionInput.id | uuid | 主键 |
| 生产投料.生产批次 | ProductionInput.production_batch_id | uuid | 外键 ProductionBatch |
| 生产投料.原料库存批次 | ProductionInput.inventory_lot_id | uuid | 外键原料 InventoryLot；与生产批次共同唯一 |
| 生产投料.投料数量 | ProductionInput.quantity | numeric(18,3) | 大于零 |
| 生产投料.投料单位 | ProductionInput.unit | varchar(20) | 投料数量计量单位 |
| 生产投料.投料重量 | ProductionInput.weight_kg | numeric(18,3) | 大于零，投入产出平衡使用统一 kg 口径 |
| 生产产出.产出行ID | ProductionOutput.id | uuid | 主键 |
| 生产产出.生产批次 | ProductionOutput.production_batch_id | uuid | 外键 ProductionBatch |
| 生产产出.产出SKU | ProductionOutput.sku_id | uuid | 外键 SKU |
| 生产产出.成品库存批次 | ProductionOutput.inventory_lot_id | uuid | 唯一外键成品 InventoryLot，可回查全部投料 |
| 生产产出.产出数量 | ProductionOutput.quantity | numeric(18,3) | 大于零 |
| 生产产出.产出单位 | ProductionOutput.unit | varchar(20) | 产出数量计量单位 |
| 生产产出.产出重量 | ProductionOutput.weight_kg | numeric(18,3) | 大于零，参与生产平衡校验 |
| 生产产出.损耗数量 | ProductionOutput.loss_quantity | numeric(18,3) | 非负，按产出单位记录损耗 |
| 生产产出.损耗重量 | ProductionOutput.loss_weight_kg | numeric(18,3) | 非负，参与投入=产出+损耗校验 |
| 生产产出.产出类型 | ProductionOutput.output_type | text | MAIN/BYPRODUCT，主产品或副产品 |
| 质量结果.结果ID | QualityResult.id | uuid | 主键 |
| 质量结果.质量记录 | QualityResult.quality_record_id | uuid | 外键 QualityRecord，一条质量记录可有多项结果 |
| 质量结果.检测项目 | QualityResult.test_item | varchar(200) | 检测项目名称，可按批次与规格历史对比 |
| 质量结果.结果数值 | QualityResult.result_value | numeric(18,6) | 逐项检测的数值结果 |
| 质量结果.单位 | QualityResult.unit | varchar(30) | 检测结果数值单位，必填 |
| 质量结果.检测方法 | QualityResult.test_method | text | 本次实际检测方法，必填 |
| 质量结果.计量基准 | QualityResult.measurement_basis | varchar(50) | 本次结果适用计量基准，必填 |
| 质量结果.检测机构 | QualityResult.testing_organization | varchar(200) | 实施检测的机构 |
| 质量结果.抽样信息 | QualityResult.sample_info | jsonb | 抽样时间、样本标识等结构化快照 |
| 质量结果.适用规格版本 | QualityResult.specification_id | uuid | 外键 ProductSpecification，固定检测时适用版本 |
| 质量结果.适用规格检测项 | QualityResult.spec_test_item_id | uuid | 可空外键 SpecTestItem，连接具体规格项目 |
| 质量结果.适用限值快照 | QualityResult.applied_limit | jsonb | 检测时适用上下限等限值快照，不随后续版本改变 |
| 质量结果.判定规则 | QualityResult.determination_rule | text | 本次单项结论使用的判定规则 |
| 质量结果.单项结论 | QualityResult.item_result | text | PASSED/FAILED/INDETERMINATE |
| 质量结果.检验人 | QualityResult.inspector_id | uuid | 外键 User |
| 质量结果.审核人 | QualityResult.reviewer_id | uuid | 可空外键 User，审核后结果不可改 |

质量结果与检测报告文件是两个概念：逐项数值存 `quality_results`，报告文件元数据仍由 `QualityRecord.document_id` 关联 `Document`。

## 11. 飞书旧表到新表映射示例

### 11.1 orders → SalesOrder + SalesOrderItem + Shipment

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

### 11.2 bonded → InventoryLot + InventoryMovement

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

### 11.3 shop_products → Product + SKU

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

### 11.4 users「是否超管」→ SUPER_ADMIN + UserRole

| 飞书 users 字段 | 新字段 | 迁移说明 |
|---|---|---|
| `是否超管` / `is_super` | `roles.code='SUPER_ADMIN'` + `user_roles` | 仅将 V1 明确为真的记录映射为 SUPER_ADMIN 有效授予；否定或空值不得自动授予，异常值进入人工清单 |
| V1 刷新凭证（如存在） | 不迁移到 RefreshSession | 不迁移明文刷新令牌；V2 登录后新建仅含哈希的会话 |

V2 超管唯一事实源为 `roles.code='SUPER_ADMIN'` 与 `user_roles` 的有效关系。`users.is_super` 只保留上述迁移溯源语义，迁移完成后废弃，任何运行时鉴权不得再读取它。

## 12. 迁移校验与禁止事项

- 先建立“旧 record_id → 新 UUID”的映射表，再迁子表；孤儿记录进入异常清单，不静默丢弃。
- 不同批次、货柜、规格不得因产品同名而合并；同批包装换算须复核 kg_per_unit。
- 商城 `shop_orders/shop_items` 要先主后明细并在同一事务落库，保留金额快照。
- 旧 `shipping`、`sales` 的文本关联经人工/规则确认后拆为 Shipment、SalesOrder 与 Movement 关系。
- 旧密码哈希不可假设能跨算法参数直接复用；若复用 scrypt 格式需验证，否则安排安全重置。
- 切换前比较订单数、明细金额、库存批次重量、客户归属和附件数量，形成可复查对账结果。
