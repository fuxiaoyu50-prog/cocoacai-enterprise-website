# V2 PostgreSQL 数据库设计

## 1. 定位与通用约定

- 本文是 **V2 目标设计**，不是当前飞书表结构的描述；当前表迁移关系见 `DATA_DICTIONARY.md`。
- PostgreSQL 为业务事实源；建议启用 `pgcrypto`，主键使用 `uuid DEFAULT gen_random_uuid()`。
- 金额使用 `numeric(18,2)`，数量与重量使用 `numeric(18,3)`，时间使用 `timestamptz`，纯业务日期使用 `date`。
- 所有主表统一含 `created_at timestamptz NOT NULL DEFAULT now()`、`updated_at timestamptz NOT NULL DEFAULT now()`、`deleted_at timestamptz`。
- `deleted_at IS NULL` 表示有效记录；主数据、订单和单据采用软删除，禁止物理删除已发生业务。
- 关联表也保留上述时间字段，以复合键保证关系唯一；流水表的例外见第 7 节。
- 业务编码、用户名等唯一约束优先采用 `WHERE deleted_at IS NULL` 的部分唯一索引。
- 状态字段使用 `text` + `CHECK` 或受控域实现下列枚举，状态迁移必须由服务端校验。
- 所有表按查询需要建立外键索引和 `(deleted_at)` 部分索引；下文只列关键约束与专用索引。

## 2. 身份、组织与主数据

### User

- 主要字段：`username varchar(64)`、`password_hash text`、`display_name varchar(100)`、`email varchar(320)`、`status text`、`is_super boolean`、`token_version integer`。
- 约束：`id` 主键；`lower(username)` 有效记录唯一；邮箱可空并建有效记录唯一索引。
- 状态：`ACTIVE / DISABLED / LOCKED`；密码哈希绝不进入普通查询 DTO。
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

- 主要字段：`sku_id uuid`、`lot_no varchar(100)`、`parent_lot_id uuid`、`lot_type text`、`supplier_id uuid`、`production_batch_id uuid`、`container_no varchar(100)`、`manufactured_on date`、`expires_on date`、`quality_status text`。
- 外键：`sku_id → SKU`、`parent_lot_id → InventoryLot` 自引用、供应商和生产批次外键可空。
- 唯一性：`(sku_id, lot_no, container_no)` 有效记录唯一；必要时增加供应商维度，禁止只靠产品名合并。
- 索引：`(lot_no)`、`(parent_lot_id)`、`(sku_id, quality_status)`。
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
- 外键：`output_sku_id → SKU`；产出批次由 `InventoryLot.production_batch_id` 指向本表，`batch_no` 唯一。
- 状态：`PLANNED / IN_PROGRESS / COMPLETED / CANCELLED`。
- 索引：`(output_sku_id, status)`、`completed_at`；投料由 InventoryMovement 关联本批次。
- 原料消耗与成品产出必须同事务写入，并以各自 lot 建立谱系。

### QualityRecord

- 主要字段：`report_no varchar(60)`、`lot_id uuid`、`production_batch_id uuid`、`document_id uuid`、`inspection_type varchar(50)`、`result text`、`inspected_at timestamptz`、`inspector_id uuid`、`remark text`。
- 外键：批次、生产批、Document、检验人 User；`report_no` 唯一。
- 状态：`PENDING / PASSED / FAILED / WAIVED`；索引 `(lot_id, inspected_at)`、`result`。
- 检测报告通过 `document_id` 强关联；放行结果驱动 InventoryLot 的质量状态，但需授权和审计。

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

## 6. 事务、状态与隔离规则

1. **订单主从事务**：SalesOrder、全部 SalesOrderItem、金额校验、初始 AuditLog 在同一事务；任一行失败整体回滚。
2. **发货事务**：锁定订单与批次，写 Shipment 和 InventoryMovement，再按实际数量更新订单履约汇总。
3. **支付独立**：上传水单仅改 `payment_status=PROOF_SUBMITTED`；财务确认后才为 PAID，不直接改履约状态。
4. **幂等**：下单、支付确认、发货、库存流水均要求幂等键；冲突返回原结果或明确 409。
5. **客户隔离**：Customer 根实体及客户域表均带 `customer_id`；查询条件由认证上下文注入，并辅以 PostgreSQL RLS。
6. **软删除**：有业务引用的记录禁止删除；软删除不抹除审计、金额、数量或批次谱系。

## 7. 库存流水的 append-only 约束

- InventoryMovement 禁止 UPDATE 和 DELETE，用触发器或仅授予 INSERT/SELECT 的数据库角色强制执行。
- 为统一审计工具可保留 `updated_at/deleted_at` 列，但二者由约束/触发器保证不可修改且 `deleted_at` 永远为空。
- 错账只能新增 `REVERSAL` 流水，并以来源字段指向原流水；不得把原数量改成新值。
- 调库必须在同一事务写 TRANSFER_OUT 与 TRANSFER_IN；生产必须成对保存消耗与产出关联。
- 扣减时锁定相关 InventoryLot/仓库余额行并复查可用量，避免并发超扣。
- AuditLog 同样只允许追加；其更正通过追加说明完成，不修改原日志。

## 8. 关键查询与一致性验收

- 库存明细查询按仓库、SKU、lot 过滤并分页，不扫描无关客户或订单数据。
- 订单列表按 `customer_id + created_at` 索引；价格按 SKU、客户/等级、数量和有效期精确匹配。
- 检测报告可从成品批反查原料批；任一产出 lot 可通过 `parent_lot_id` 和流水追溯投料。
- 金额校验为“明细小计之和=订单总额”，使用 numeric，禁止浮点金额。
- 迁移后分别核对记录数、有效状态、订单金额、批次重量和孤儿关联，再允许切换读写。
