# V2 PostgreSQL 数据库设计

## 1. 定位与通用约定

- 本文是 **V2 目标设计**，不是当前飞书表结构的描述；当前表迁移关系见 `DATA_DICTIONARY.md`。
- PostgreSQL 为业务事实源；建议启用 `pgcrypto`，主键使用 `uuid DEFAULT gen_random_uuid()`。
- 金额使用 `numeric(18,2)`，数量与重量使用 `numeric(18,3)`，时间使用 `timestamptz`，纯业务日期使用 `date`。
- 所有主表统一含 `created_at timestamptz NOT NULL DEFAULT now()`、`updated_at timestamptz NOT NULL DEFAULT now()`、`deleted_at timestamptz`。
- `deleted_at IS NULL` 表示有效记录；主数据、订单和单据采用软删除，禁止物理删除已发生业务。
- 关联表也保留上述时间字段，以复合键保证关系唯一；流水表和技术表的例外见第 6、8 节。
- T1 建表规模统一为：**20 个业务实体 + 14 个新增实体 = 34 张表**，另有 `user_roles`、`role_permissions` 两张关联表，合计 36 张物理表。
- 业务编码、用户名等唯一约束优先采用 `WHERE deleted_at IS NULL` 的部分唯一索引。
- 状态字段使用 `text` + `CHECK` 或受控域实现下列枚举，状态迁移必须由服务端校验。
- 所有表按查询需要建立外键索引和 `(deleted_at)` 部分索引；下文只列关键约束与专用索引。

## 2. 身份、组织与主数据

### User

- 主要字段：`username varchar(64)`、`password_hash text`、`display_name varchar(100)`、`email varchar(320)`、`status text`、`is_super boolean`、`token_version integer`。
- 约束：`id` 主键；`lower(username)` 有效记录唯一；邮箱可空并建有效记录唯一索引。
- 状态：`ACTIVE / DISABLED / LOCKED`；密码哈希绝不进入普通查询 DTO。
- **超管唯一事实源**为 `roles.code='SUPER_ADMIN'` 与 `user_roles` 的有效授予关系；`users.is_super` 仅作为 V1 迁移来源，迁移完成后废弃，不参与 V2 运行时鉴权。
- 索引：`users_status_idx(status)`、`users_email_idx(lower(email))`。

### Role

- 主要字段：`code varchar(50)`、`name varchar(100)`、`description text`、`is_system boolean`。
- 约束：`id` 主键，`code` 有效记录唯一；`is_system` 防止误删内置角色。
- 索引：`roles_name_idx(name)`；角色不直接保存 JSON 权限数组。

### Permission

- 主要字段：`code varchar(100)`、`resource varchar(50)`、`action varchar(30)`、`description text`。
- 约束：`id` 主键，`code` 唯一；建议另设 `(resource, action)` 唯一。
- 动作至少区分 `read/create/update/delete/approve/confirm_payment/ship/export/manage`。

### UserRole / RolePermission

- `UserRole`：`user_id uuid`、`role_id uuid`、`scope_type varchar(20)`、`warehouse_code varchar(50)`、`customer_id uuid`，均按需外键；有效关系唯一。
- `RolePermission`：`role_id uuid`、`permission_id uuid` 外键，`(role_id, permission_id)` 有效关系唯一。
- `warehouse_code/customer_id` 用于限定角色授予范围；为空不等于自动获得全部范围，须由显式数据范围策略解释。
- 两表均建反向索引，支持按用户查角色、按角色查权限。

### Customer

- 主要字段：`customer_no varchar(40)`、`portal_user_id uuid`、`company_name varchar(200)`、`contact_name varchar(100)`、`phone varchar(30)`、`level_code varchar(30)`、`review_status text`、`reviewed_by uuid`。
- 外键：`portal_user_id → User` 可空且唯一，`reviewed_by → User`；不另存明文密码。
- 唯一/索引：`customer_no` 唯一，`phone` 有效记录唯一，`(company_name)`、`(review_status)` 索引。
- 状态：`PENDING / APPROVED / REJECTED / DISABLED`；`customer_id` 是客户数据隔离根键。

### Supplier

- 主要字段：`supplier_no varchar(40)`、`name varchar(200)`、`contact_name varchar(100)`、`phone varchar(30)`、`address text`、`status text`。
- 约束/索引：`supplier_no` 唯一，名称建普通索引；状态 `ACTIVE / INACTIVE`。
- 供应商与客户是不同业务主体，不复用 Customer 表。

### Product

- 主要字段：`product_code varchar(50)`、`name varchar(200)`、`category varchar(100)`、`main_image text`、`intro text`、`status text`。
- 约束/索引：`product_code` 唯一，`(category, status)`、`name` 索引。
- 状态：`DRAFT / ACTIVE / INACTIVE`；Product 表达“是什么产品”，不承载具体包装库存量。

### SKU

- 主要字段：`product_id uuid`、`sku_code varchar(60)`、`spec varchar(100)`、`package varchar(100)`、`unit varchar(20)`、`kg_per_unit numeric(18,6)`、`min_order_qty numeric(18,3)`、`sort_order integer`、`status text`。
- 外键：`product_id → Product`；`sku_code` 唯一，`product_id` 建索引。
- 唯一性：有效记录上 `(product_id, spec, package, unit)` 唯一；`kg_per_unit > 0`（确需非重量商品时另设计量策略）。
- 状态：`ACTIVE / INACTIVE`；SKU 是可报价、可下单、可核算的具体规格/包装/单位组合。

### CustomerPrice

- 主要字段：`sku_id uuid`、`customer_id uuid`、`customer_level varchar(30)`、`min_qty numeric(18,3)`、`unit_price numeric(18,2)`、`currency char(3)`、`effective_from timestamptz`、`effective_to timestamptz`、`status text`。
- 外键：`sku_id → SKU`，`customer_id → Customer` 可空；`currency` 默认 `CNY`。
- 约束：`min_qty > 0`、`unit_price >= 0`、生效结束晚于开始；客户与等级不得同时非空。
- 索引：`(sku_id, customer_id, min_qty)`、`(sku_id, customer_level, min_qty)` 和有效期索引；有效范围不得重叠。
- **客户价不是成本**：销售单价只在本表和订单快照；采购成本在 PurchaseOrderItem，不以售价反推。

## 3. 询价、报价与销售订单

### Inquiry

- 主要字段：`inquiry_no varchar(40)`、`customer_id uuid`、`company_name varchar(200)`、`contact_json jsonb`、`requirements text`、`source text`、`owner_id uuid`、`status text`。
- 外键：`customer_id → Customer` 可空（访客询价），`owner_id → User`；`inquiry_no` 唯一。
- 索引：`(customer_id, created_at)`、`(owner_id, status)`。
- 状态：`NEW / QUALIFIED / QUOTED / CLOSED / CANCELLED`；样品需求可用 `source=SAMPLE` 标识但仍保留需求正文。

### Quote / QuoteItem

- `Quote`：`quote_no` 唯一、`inquiry_id → Inquiry`、`customer_id → Customer`、`version integer`、`valid_until timestamptz`、`total_amount numeric(18,2)`、`status text`。
- 状态：`DRAFT / SENT / ACCEPTED / REJECTED / EXPIRED`；`(inquiry_id, version)` 唯一。
- `QuoteItem`：`quote_id → Quote`、`sku_id → SKU`、`quantity`、`unit_price`、`subtotal`；`(quote_id, sku_id)` 唯一。
- 索引：Quote 的 `(customer_id, created_at)`，QuoteItem 的 `quote_id`、`sku_id`。
- 报价被接受后，销售订单复制价格快照，后续报价变化不得回写历史订单。

### SalesOrder

- 主要字段：`order_no varchar(40)`、`customer_id uuid`、`quote_id uuid`、`order_status text`、`payment_status text`、`total_amount numeric(18,2)`、`receiver_json jsonb`、`remark text`、`paid_at timestamptz`、`version integer`、`legacy_source_id text`。
- 外键：`customer_id → Customer`、`quote_id → Quote` 可空；`order_no` 唯一。
- 业务状态：`DRAFT / PENDING_APPROVAL / CONFIRMED / PARTIALLY_SHIPPED / SHIPPED / COMPLETED / CANCELLED`。
- 支付状态：`UNPAID / PROOF_SUBMITTED / PAID / PARTIALLY_REFUNDED / REFUNDED`，与业务状态独立。
- 索引：`(customer_id, created_at)`、`(order_status, created_at)`、`(payment_status)`、`legacy_source_id` 部分索引。
- `version` 用于乐观锁；收货信息为下单时快照，客户改资料不得改变历史订单。

### SalesOrderItem

- 主要字段：`sales_order_id uuid`、`sku_id uuid`、`product_name_snapshot varchar(200)`、`spec_snapshot varchar(100)`、`quantity numeric(18,3)`、`unit varchar(20)`、`unit_price numeric(18,2)`、`subtotal numeric(18,2)`。
- 外键：`sales_order_id → SalesOrder`、`sku_id → SKU`；`(sales_order_id, sku_id)` 可唯一，若允许同 SKU 多行则改用行号唯一。
- 索引：`sales_order_id`、`sku_id`；检查 `quantity > 0`、`unit_price >= 0`。
- 明细保存名称、规格、单位、单价快照，不随商品档案变化。

## 4. 采购与库存

### PurchaseOrder / PurchaseOrderItem

- `PurchaseOrder`：`purchase_no` 唯一、`supplier_id → Supplier`、`order_status text`、`expected_at timestamptz`、`total_cost numeric(18,2)`、`remark text`。
- 状态：`DRAFT / PENDING_APPROVAL / APPROVED / PARTIALLY_RECEIVED / RECEIVED / CANCELLED`。
- `PurchaseOrderItem`：`purchase_order_id → PurchaseOrder`、`sku_id → SKU`、`quantity`、`unit_cost numeric(18,2)`、`subtotal_cost`。
- 索引：主表 `(supplier_id, created_at)`、状态索引；明细表采购单和 SKU 索引。
- 成本只出现在采购域及授权报表，不对 Sales/Customer 默认开放。

### InventoryLot

- 主要字段：`sku_id uuid`、`lot_no varchar(100)`、`parent_lot_id uuid`、`import_batch_id uuid`、`lot_type text`、`supplier_id uuid`、`production_batch_id uuid`、`container_no varchar(100)`、`manufactured_on date`、`expires_on date`、`quality_status text`。
- 外键：`sku_id → SKU`、`parent_lot_id → InventoryLot` 自引用、`import_batch_id → ImportBatch` 可空，供应商和生产批次外键可空。
- 唯一性：`(sku_id, lot_no, container_no)` 有效记录唯一；必要时增加供应商维度，禁止只靠产品名合并。
- 索引：`(lot_no)`、`(parent_lot_id)`、`(import_batch_id)`、`(sku_id, quality_status)`。
- `lot_type = RAW_MATERIAL / FINISHED_GOOD / PACKAGING`；`quality_status = PENDING / RELEASED / QUARANTINED / BLOCKED`。
- **SKU 不是批次**：SKU 定义可重复销售的规格；InventoryLot 定义某次收货/生产的实物批及谱系。
- **原料与成品批次分开**：二者均以 `lot_type` 区分，通过生产消耗/产出流水和 `parent_lot_id` 建立谱系，不共用同一批记录。

### InventoryMovement

- 主要字段：`movement_no varchar(50)`、`lot_id uuid`、`production_batch_id uuid`、`warehouse_code varchar(50)`、`movement_type text`、`direction smallint`、`quantity numeric(18,3)`、`unit varchar(20)`、`kg_per_unit numeric(18,6)`、`weight_kg numeric(18,3)`、`source_type varchar(40)`、`source_id uuid`、`idempotency_key varchar(100)`、`occurred_at timestamptz`、`created_by uuid`。
- 外键：`lot_id → InventoryLot`、`production_batch_id → ProductionBatch` 可空、`created_by → User`；其他来源为业务单据逻辑链接。
- 类型：`RECEIPT / ISSUE / TRANSFER_IN / TRANSFER_OUT / PRODUCTION_CONSUMPTION / PRODUCTION_RECEIPT / REVERSAL / ADJUSTMENT`。
- 约束：`direction ∈ {-1,1}`、`quantity > 0`、`weight_kg > 0`；`movement_no`、`idempotency_key` 唯一。
- 索引：`(lot_id, warehouse_code, occurred_at)`、`(warehouse_code, occurred_at)`、`(source_type, source_id)`。
- 现存库存按 `lot_id + warehouse_code` 汇总 `direction * weight_kg`，包装数量由固定 `kg_per_unit` 快照换算。

## 5. 生产、质量、文档与履约

### ProductionBatch

- 主要字段：`batch_no varchar(50)`、`output_sku_id uuid`、`processor_name varchar(200)`、`process text`、`planned_qty numeric(18,3)`、`actual_qty numeric(18,3)`、`unit varchar(20)`、`warehouse_code varchar(50)`、`status text`、`completed_at timestamptz`。
- 生产平衡相关字段：`tolerance_pct numeric(6,3)`（完成时从品类默认容差快照，快照后不随配置变化）、`balance_variance_pct numeric(9,4)`（投入与产出折算差异百分比）、`over_tolerance_reason text`、`approved_by uuid`、`approved_at timestamptz`（超差人工确认人/时间）。
- 外键：`output_sku_id → SKU`、`approved_by → User` 可空；产出批次由 `InventoryLot.production_batch_id` 指向本表，`batch_no` 唯一。
- 状态：`PLANNED / IN_PROGRESS / COMPLETED / CANCELLED`。
- 索引：`(output_sku_id, status)`、`completed_at`；结构化投料与产出分别由 ProductionInput、ProductionOutput 关联本批次。
- `output_sku_id/actual_qty` 保留为主产品计划与汇总口径，多产出的明细事实以 ProductionOutput 为准。
- 原料消耗、成品产出、库存流水和余额更新必须同事务写入，并以各自 lot 建立谱系。
- **平衡校验口径（业务已确认）**：品类默认容差在后台按品类维护（字典/品类配置维护，不在代码硬编码）；差异在容差内直接完成；超出容差必须填写 `over_tolerance_reason` 并由有审批权人员确认（写 `approved_by/approved_at`）后方可完成，确认动作记审计。

### QualityRecord

- 主要字段：`report_no varchar(60)`、`lot_id uuid`、`production_batch_id uuid`、`document_id uuid`、`inspection_type varchar(50)`、`result text`、`inspected_at timestamptz`、`inspector_id uuid`、`remark text`。
- 外键：批次、生产批、Document、检验人 User；`report_no` 唯一。
- 状态：`PENDING / PASSED / FAILED / WAIVED`；索引 `(lot_id, inspected_at)`、`result`。
- 检测报告文件通过 `document_id` 强关联；逐项检测数值由 QualityResult 保存，二者不得混为同一字段。
- 放行结果驱动 InventoryLot 的质量状态，但需授权和审计。

### Document

- 主要字段：`document_no varchar(50)`、`customer_id uuid`、`file_name varchar(255)`、`storage_key text`、`mime_type varchar(100)`、`size_bytes bigint`、`sha256 char(64)`、`visibility text`、`uploaded_by uuid`。
- 外键：`customer_id → Customer` 可空、`uploaded_by → User`；`document_no`、`storage_key` 唯一。
- 索引：`(customer_id, created_at)`、`sha256`；可见性 `INTERNAL / CUSTOMER / RESTRICTED`。
- 文件存对象存储，数据库仅存元数据；下载前再次鉴权，不公开永久 URL。

### Shipment

- 主要字段：`shipment_no varchar(50)`、`sales_order_id uuid`、`customer_id uuid`、`status text`、`warehouse_code varchar(50)`、`carrier varchar(100)`、`tracking_no varchar(100)`、`receiver_json jsonb`、`shipped_at timestamptz`、`delivered_at timestamptz`、`created_by uuid`。
- 外键：`sales_order_id → SalesOrder`、`customer_id → Customer`、`created_by → User`；`shipment_no` 唯一；客户 ID 必须与订单一致。
- 状态：`PENDING / READY / PARTIALLY_SHIPPED / SHIPPED / DELIVERED / CANCELLED`。
- 索引：`(sales_order_id, created_at)`、`tracking_no`、`(status, shipped_at)`。
- 一个订单可有多个 Shipment；商城“转发货”只创建 PENDING，不得直接等同于 SHIPPED。

### AuditLog

- 主要字段：`actor_user_id uuid`、`customer_id uuid`、`action varchar(100)`、`entity_type varchar(50)`、`entity_id uuid`、`request_id varchar(100)`、`before_json jsonb`、`after_json jsonb`、`ip inet`、`created_at timestamptz`。
- 外键：操作人和客户可空；索引 `(entity_type, entity_id, created_at)`、`(actor_user_id, created_at)`、`request_id`。
- 审计不记录密码、完整令牌、验证码或水单内容，只记录必要元数据和差异。

## 6. T0.8 新增实体设计

以下 14 张表均以 `id uuid DEFAULT gen_random_uuid()` 为主键，并遵循第 1 节通用时间字段约定；本节数值只用于状态、重试和保留策略，不预置任何真实产品规格、检测指标或产地资料。

### 6.1 技术基础

#### RefreshSession（refresh_sessions）

- **字段/主外键**：`subject_type text`、`user_id uuid`、`customer_id uuid`、`refresh_token_hash char(64)`、`expires_at timestamptz`、`replaced_by uuid`、`revoked_at timestamptz`、`device_info jsonb`、`ip inet`；`user_id → User`、`customer_id → Customer`、`replaced_by → refresh_sessions.id` 自引用外键。
- **约束/索引**：`subject_type ∈ {USER, CUSTOMER}`，CHECK 保证 User/Customer 主体恰有一个且与类型一致；`refresh_token_hash` 全局唯一，另建 `(user_id, expires_at)`、`(customer_id, expires_at)`、`(expires_at)` 清理索引。只保存刷新令牌哈希，绝不保存明文。
- **保留策略**：过期行自 `expires_at` 起保留 30 天供安全审计，再由定时任务分批物理清理；未过期但已撤销的行不得提前清理。
- **并发规则**：刷新时对原会话加行锁，校验撤销/过期状态后在同一事务创建新会话并写入 `replaced_by/revoked_at`；并发重放只能有一个成功，其余按已轮换或已撤销处理。

#### IdempotencyKey（idempotency_keys）

- **字段/主外键**：`subject_type text`、`subject_id uuid`、`route text`、`request_digest char(64)`、`response_status integer`、`response_snapshot jsonb`、`status text`、`expires_at timestamptz`；`subject_id` 是 User/Customer 的逻辑主体引用，由 `subject_type` 判别，不建立多态物理外键。
- **唯一/索引**：`(subject_type, subject_id, route, request_digest)` 唯一，即“主体 + 路由 + 请求摘要”三元唯一；建 `(status, expires_at)` 清理索引。状态为 `PROCESSING / SUCCEEDED / FAILED`，响应快照不得包含密码或完整令牌。
- **保留策略**：按路由风险设置 24—72 小时有效期，终态记录到期后分批物理清理；超时仍为 `PROCESSING` 的记录先进入恢复流程，不直接删除。
- **并发规则**：以唯一键原子插入抢占执行权；首个请求完成后，后续同键请求返回首个响应快照，首个仍在处理时返回 `409` 和可重试提示，禁止并行重复执行。

#### OutboxEvent（outbox_events）

- **字段/主外键**：`aggregate_type varchar(50)`、`aggregate_id uuid`、`event_type varchar(100)`、`payload jsonb`、`status text`、`retry_count integer DEFAULT 0`、`max_retries integer DEFAULT 8`、`next_retry_at timestamptz`、`sent_at timestamptz`、`dead_letter_reason text`；聚合根为逻辑引用，不使用多态物理外键。
- **唯一/索引**：仅 `id` 唯一，消费者以事件 ID 去重；状态为 `PENDING / SENT / FAILED / DEAD_LETTER`，CHECK `0 <= retry_count <= max_retries`，建 `(status, next_retry_at, created_at)` 投递扫描索引。
- **保留策略**：`SENT` 事件保留 30 天后分批物理清理；死信及失败上下文保留至人工处理完成，禁止随例行清理删除。
- **并发规则**：事件与业务变更在同一数据库事务写入；后台投递使用 `FOR UPDATE SKIP LOCKED` 抢占，失败按指数退避更新 `next_retry_at`，达到 `max_retries` 转死信并记录原因，由人工修复后重投。

#### InventoryBalance（inventory_balances）

- **字段/主外键**：`lot_id uuid`、`warehouse_code varchar(50)`、`quantity numeric(18,3)`、`weight_kg numeric(18,3)`、`version integer DEFAULT 0`、`last_movement_id uuid`；`lot_id → InventoryLot`、`last_movement_id → InventoryMovement`。
- **唯一/索引**：`(lot_id, warehouse_code)` 唯一；建 `(warehouse_code, updated_at)` 对账索引。现存数量/重量仅为查询缓存，事实源仍是 InventoryMovement。
- **保留策略**：有流水引用的余额行不得物理删除，零余额也保留用于并发占位与对账；可从全量流水重建，不允许以余额缓存反写历史流水。
- **并发规则**：库存流水与余额在同一事务更新，使用余额行锁或 `version` 乐观锁复查可用量；定期对账任务按 lot+仓库全量重算并输出差异，差异修复必须可审计。

### 6.2 产业供应链

#### OriginRecord（origin_records）

- **字段/主外键**：`origin_country varchar(100)`、`origin_region varchar(150)`、`raw_material_supplier_id uuid`、`processing_factory varchar(200)`、`supplier_lot_no varchar(100)`、`remark text`、`version integer DEFAULT 0`；`raw_material_supplier_id → Supplier`。
- **唯一/索引**：有效记录上 `(raw_material_supplier_id, supplier_lot_no, processing_factory)` 唯一；建 `(origin_country, origin_region)`、`(raw_material_supplier_id)` 索引。原产国、产区、加工工厂是独立字段，禁止合并为一段地址文本。
- **保留策略**：原产地记录及历史版本永久保留；已被进口批次引用后只允许软删除未使用副本，不得物理删除或级联清除谱系。
- **并发规则**：主数据修订使用 `version` 乐观锁；已被进口批次引用的关键字段更正须锁行并写审计，不得覆盖已签发单证所对应的历史事实。

#### ImportBatch（import_batches）

- **字段/主外键**：`import_batch_no varchar(60)`、`origin_record_id uuid`、`import_port varchar(150)`、`customs_declaration_no varchar(100)`、`import_date date`、`import_country varchar(100)`、`quantity numeric(18,3)`、`unit varchar(20)`、`weight_kg numeric(18,3)`、`version integer DEFAULT 0`；`origin_record_id → OriginRecord`。
- **唯一/索引**：`import_batch_no` 有效记录唯一；建 `(origin_record_id)`、`(customs_declaration_no)`、`(import_date)` 索引；数量、重量必须大于零。进口国与 `OriginRecord.origin_country` 分开保存，不得相互推导覆盖。
- **保留策略**：进口批次、数量重量和报关定位信息永久保留，有库存批次引用时禁止物理删除。
- **并发规则**：通过 `import_batch_no` 唯一约束防止重复建档，修订使用 `version` 乐观锁；与 OriginRecord、ImportDocument 的绑定及库存批次回绑须同事务校验。

#### ImportDocument（import_documents）

- **字段/主外键**：`import_batch_id uuid`、`document_type text`、`document_id uuid`、`issuing_authority varchar(200)`、`issued_on date`、`valid_until date`；`import_batch_id → ImportBatch`、`document_id → Document`。
- **唯一/索引**：`(import_batch_id, document_type, document_id)` 唯一；建 `(document_id)`、`(import_batch_id, valid_until)` 索引。`document_type = ORIGIN_CERTIFICATE / HEALTH_CERTIFICATE / CUSTOMS_DECLARATION / TEST_REPORT / OTHER`，有效期不得早于签发日期。
- **保留策略**：进口单证关联与 Document 元数据随谱系永久保留；对象存储文件替换只能新增版本/文件并保留旧关联，不得覆盖历史文件。
- **并发规则**：关联创建依赖唯一约束幂等去重；有效期和签发信息修订锁定关联行并写审计，文件上传完成前不得提交可见的单证关联。
- **维护责任（业务已确认）**：进口单证（原产地证明、卫生证明、报关单、检测报告）由**采购/进口**职责人员集中上传并与进口批次绑定；质量部只查看与引用，不负责录入。`document_id` 为空时不视为单证齐全，进口批次完整性校验据此判定。

#### SupplierQualification（supplier_qualifications）

- **字段/主外键**：`supplier_id uuid`、`qualification_type varchar(60)`、`document_id uuid`、`valid_from date`、`valid_until date`、`review_status text`、`reviewed_by uuid`、`reviewed_at timestamptz`；`supplier_id → Supplier`、`document_id → Document`、`reviewed_by → User` 可空。
- **唯一/索引**：`(supplier_id, qualification_type, document_id)` 唯一；建 `(supplier_id, review_status, valid_until)`、`(valid_until)` 索引。状态为 `PENDING / APPROVED / REJECTED / EXPIRED`。
- **保留策略**：资质审核与过期历史永久保留，过期只转状态不删除；被引用的 Document 不得物理移除。
- **并发规则**：审核采用条件更新或行锁，保证仅一个审核请求完成状态迁移；到期任务与人工审核同时执行时锁定同一资质行，避免过期任务覆盖新审核结果。
- **维护责任（业务已确认）**：供应商资质审核**由采购部负责**，提交人与审核人须为不同 PUR 用户（提交与审核分离），质量部只读并可按需引用；`reviewed_by` 记录实际审核的采购人员。

### 6.3 产品技术规格

#### ProductSpecification（product_specifications）

- **字段/主外键**：`product_id uuid`、`version_no integer`、`review_status text`、`storage_conditions text`、`shelf_life_value numeric(10,2)`、`shelf_life_unit varchar(20)`、`process_description text`、`public_info jsonb`、`prepared_by uuid`、`published_by uuid`、`published_at timestamptz`；`product_id → Product`、`prepared_by → User`（质量部编制人）、`published_by → User` 可空。
- **审核流程（业务已确认）**：质量部（Quality）编制并提交 `DRAFT → PENDING_REVIEW`；管理层（Management，或具备审批权并被授予该产品的角色）审核通过后 `PENDING_REVIEW → PUBLISHED`。禁止编制人与发布人为同一人在同一操作内合并完成（服务端按角色校验，非按字段自证）。
- **唯一/索引**：`(product_id, version_no)` 唯一；对每个产品仅允许一个 `PUBLISHED` 版本的部分唯一索引，并建 `(product_id, review_status)` 索引。状态为 `DRAFT / PENDING_REVIEW / PUBLISHED / OBSOLETE`。
- **保留策略**：所有规格版本永久保留，`OBSOLETE` 仅表示作废/被替代，不得删除已发布版本及其配料、检测项。
- **并发规则**：发布时锁定产品并校验版本，旧发布版本转 `OBSOLETE` 与新版本发布在同一事务完成；`PUBLISHED` 版本由触发器或服务层禁止 UPDATE，任何变更只能新建版本。

#### SpecIngredient（spec_ingredients）

- **字段/主外键**：`specification_id uuid`、`ingredient_name varchar(200)`、`content_ratio numeric(9,6)`、`source_description text`、`sort_order integer`；`specification_id → ProductSpecification`。
- **唯一/索引**：`(specification_id, ingredient_name)` 唯一；建 `(specification_id, sort_order)` 索引。`content_ratio` 统一以 0—1 的小数比例保存并 CHECK 范围，不在显示层混用百分数存储。
- **保留策略**：随所属规格版本永久保留；已发布版本的配料行禁止更新、删除。
- **并发规则**：仅草稿版本可编辑；保存时锁定所属规格版本并复核其状态，防止发布与配料编辑并发造成不完整快照。

#### SpecTestItem（spec_test_items）

- **字段/主外键**：`specification_id uuid`、`test_item varchar(200)`、`target_value numeric(18,6)`、`lower_limit numeric(18,6)`、`upper_limit numeric(18,6)`、`unit varchar(30)`、`test_method text`、`measurement_basis varchar(50)`、`is_public boolean DEFAULT false`；`specification_id → ProductSpecification`。
- **唯一/索引**：`(specification_id, test_item)` 唯一；建 `(specification_id, is_public, test_item)` 索引；目标值或上下限至少一项存在，下限不得大于上限。
- **四要素约束**：任何含量指标必须同时具有数值（目标值或限值）、`unit`、`test_method`、`measurement_basis`；用 CHECK 禁止任一要素为空，计量基准可表达干基/湿基等，但本文不预置具体指标。
- **保留策略/并发规则**：随规格版本永久保留；仅草稿可编辑，保存与发布共用规格版本行锁，已发布行不可变，变更只能复制到新版本。
- **对外展示规则（业务已确认）**：默认全部不对外（`is_public` 默认 false），必须逐项人工勾选；对外接口只输出「所属规格版本为 PUBLISHED 且该检测项 is_public=true」的指标，内部工作台不受此限制。未勾选项不得出现在官网、商城及任何公开接口响应中。

### 6.4 生产与质量

#### ProductionInput（production_inputs）

- **字段/主外键**：`production_batch_id uuid`、`inventory_lot_id uuid`、`quantity numeric(18,3)`、`unit varchar(20)`、`weight_kg numeric(18,3)`；分别外键 ProductionBatch、原料 InventoryLot。
- **唯一/索引**：`(production_batch_id, inventory_lot_id)` 唯一；建反向 `(inventory_lot_id, production_batch_id)` 追溯索引，数量和重量大于零，服务层校验被投料 lot 为原料类型。
- **保留策略**：生产投料谱系永久保留；已完成批次的投料行禁止修改或删除，更正须通过受控冲销与新记录完成。
- **并发规则**：投料确认、消耗流水和余额扣减在同一事务完成并锁定生产批次及余额行；唯一约束防止同批同原料重复汇总，完成状态后禁止再投料。

#### ProductionOutput（production_outputs）

- **字段/主外键**：`production_batch_id uuid`、`sku_id uuid`、`inventory_lot_id uuid`、`quantity numeric(18,3)`、`unit varchar(20)`、`weight_kg numeric(18,3)`、`loss_quantity numeric(18,3)`、`loss_weight_kg numeric(18,3)`、`output_type text`；分别外键 ProductionBatch、SKU、成品 InventoryLot。
- **唯一/索引**：`inventory_lot_id` 唯一，保证一个成品 lot 只归属一条产出记录；建 `(production_batch_id, output_type)`、`(sku_id)` 索引。`output_type = MAIN / BYPRODUCT`，产出数量/重量大于零，损耗不得为负。
- **保留策略**：多投料、多产出及主副产品谱系永久保留；已完成批次不得覆盖产出或损耗，拆分合并通过新 lot、新流水和谱系关系表达。
- **并发规则**：生产完成时锁定生产批次，同事务写产出、库存流水和余额，并按统一计量基准执行“投入 = 产出 + 损耗”平衡校验；不满足经批准的容差规则则禁止完成。任一成品 lot 可经 ProductionInput 回查全部原料 lot。

#### QualityResult（quality_results）

- **字段/主外键**：`quality_record_id uuid`、`test_item varchar(200)`、`result_value numeric(18,6)`、`unit varchar(30)`、`test_method text`、`measurement_basis varchar(50)`、`testing_organization varchar(200)`、`sample_info jsonb`、`specification_id uuid`、`spec_test_item_id uuid`、`applied_limit jsonb`、`determination_rule text`、`item_result text`、`inspector_id uuid`、`reviewer_id uuid`；外键分别指向 QualityRecord、ProductSpecification、SpecTestItem 可空、检验人 User、审核人 User 可空。
- **唯一/索引**：`id` 唯一，允许同一质量记录按抽样保存同项目多行；建 `(quality_record_id, test_item)`、`(specification_id, test_item, created_at)`、`(inspector_id)` 历史对比索引。`item_result = PASSED / FAILED / INDETERMINATE`。
- **约束**：结果数值、单位、检测方法和计量基准必填；`applied_limit` 保存检测时适用限值快照，`determination_rule` 保存判定规则，规格版本及检测项必须与当时适用版本一致。
- **保留策略**：同一批次可有多项结果及多次质量记录，全部永久保留用于历史对比；审核后结果不可改，复检或更正新建 QualityRecord/QualityResult。
- **并发规则**：结果录入和审核锁定所属 QualityRecord，审核后同时冻结结果行；检测报告文件仍由 `QualityRecord.document_id → Document` 表达，不把报告文件当作逐项结果，也不把结果 JSON 塞进 Document。

## 7. 事务、状态与隔离规则

1. **订单主从事务**：SalesOrder、全部 SalesOrderItem、金额校验、初始 AuditLog 在同一事务；任一行失败整体回滚。
2. **发货事务**：锁定订单与批次，写 Shipment 和 InventoryMovement，并在同事务更新 InventoryBalance，再按实际数量更新订单履约汇总。
3. **支付独立**：上传水单仅改 `payment_status=PROOF_SUBMITTED`；财务确认后才为 PAID，不直接改履约状态。
4. **幂等与事件**：下单、支付确认、发货、库存流水均要求 IdempotencyKey；业务写入与 OutboxEvent 同事务提交，冲突返回首个结果或明确 409。
5. **客户隔离**：Customer 根实体及客户域表均带 `customer_id`；查询条件由认证上下文注入，并辅以 PostgreSQL RLS。
6. **软删除**：有业务引用的记录禁止删除；软删除不抹除审计、金额、数量或批次谱系。

## 8. 库存流水的 append-only 约束

- InventoryMovement 禁止 UPDATE 和 DELETE，用触发器或仅授予 INSERT/SELECT 的数据库角色强制执行。
- 为统一审计工具可保留 `updated_at/deleted_at` 列，但二者由约束/触发器保证不可修改且 `deleted_at` 永远为空。
- 错账只能新增 `REVERSAL` 流水，并以来源字段指向原流水；不得把原数量改成新值。
- 调库必须在同一事务写 TRANSFER_OUT 与 TRANSFER_IN；生产必须成对保存消耗与产出关联。
- 扣减时锁定相关 InventoryLot/仓库余额行并复查可用量，避免并发超扣。
- AuditLog 同样只允许追加；其更正通过追加说明完成，不修改原日志。

## 9. 关键查询与一致性验收

- 库存明细查询按仓库、SKU、lot 过滤并分页，不扫描无关客户或订单数据。
- 订单列表按 `customer_id + created_at` 索引；价格按 SKU、客户/等级、数量和有效期精确匹配。
- 检测报告可从成品批反查原料批；任一产出 lot 可通过 ProductionOutput、ProductionInput 和流水追溯全部投料。
- 原料追溯链固定为 `InventoryLot → ImportBatch → OriginRecord`，并由 `ImportBatch → ImportDocument → Document` 取得原产地及进口单证；成品先经生产投料谱系定位原料 lot。
- 金额校验为“明细小计之和=订单总额”，使用 numeric，禁止浮点金额。
- 迁移后分别核对记录数、有效状态、订单金额、批次重量和孤儿关联，再允许切换读写。
