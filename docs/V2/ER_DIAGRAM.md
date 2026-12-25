# V2 实体关系图

## 1. 阅读说明

- 本图对应 `DATABASE_DESIGN.md` 的 PostgreSQL 目标模型，不代表飞书当前已有这些外键。
- 图中只保留识别关系所需字段；统一时间戳、软删除字段和完整属性见数据库设计与数据字典。
- `UserRole`、`RolePermission`、`QuoteItem`、`PurchaseOrderItem` 是辅助关系实体。
- `InventoryLot.parent_lot_id` 是自引用谱系；InventoryMovement 与 AuditLog 只追加。
- T1 建表规模为 **20 个业务实体 + 14 个新增实体 = 34 张表**，另有 `user_roles`、`role_permissions` 两张关联表，合计 36 张物理表。
- 超管仅由 `Role.code='SUPER_ADMIN'` 与有效 UserRole 判定；`User.is_super` 只保留为 V1 迁移来源，迁移后废弃。

## 2. Mermaid ER 图

```mermaid
erDiagram
  User {
    uuid id PK
    varchar username UK
    boolean is_super
    integer token_version
  }
  Role {
    uuid id PK
    varchar code UK
  }
  Permission {
    uuid id PK
    varchar code UK
  }
  UserRole {
    uuid user_id PK,FK
    uuid role_id PK,FK
    varchar scope_type
    uuid customer_id FK
  }
  RolePermission {
    uuid role_id PK,FK
    uuid permission_id PK,FK
  }
  Customer {
    uuid id PK
    varchar customer_no UK
    uuid portal_user_id FK
  }
  Supplier {
    uuid id PK
    varchar supplier_no UK
  }
  Product {
    uuid id PK
    varchar product_code UK
  }
  SKU {
    uuid id PK
    uuid product_id FK
    varchar sku_code UK
  }
  CustomerPrice {
    uuid id PK
    uuid sku_id FK
    uuid customer_id FK
    numeric unit_price
  }
  Inquiry {
    uuid id PK
    uuid customer_id FK
    uuid owner_id FK
  }
  Quote {
    uuid id PK
    uuid inquiry_id FK
    uuid customer_id FK
    integer version
  }
  QuoteItem {
    uuid id PK
    uuid quote_id FK
    uuid sku_id FK
  }
  SalesOrder {
    uuid id PK
    varchar order_no UK
    uuid customer_id FK
    text order_status
    text payment_status
  }
  SalesOrderItem {
    uuid id PK
    uuid sales_order_id FK
    uuid sku_id FK
    numeric unit_price
  }
  PurchaseOrder {
    uuid id PK
    uuid supplier_id FK
    text order_status
  }
  PurchaseOrderItem {
    uuid id PK
    uuid purchase_order_id FK
    uuid sku_id FK
  }
  InventoryLot {
    uuid id PK
    uuid sku_id FK
    varchar lot_no
    uuid parent_lot_id FK
    uuid import_batch_id FK
    uuid production_batch_id FK
  }
  InventoryMovement {
    uuid id PK
    uuid lot_id FK
    uuid production_batch_id FK
    smallint direction
    numeric weight_kg
  }
  ProductionBatch {
    uuid id PK
    varchar batch_no UK
    uuid output_sku_id FK
  }
  Document {
    uuid id PK
    uuid customer_id FK
    text storage_key UK
  }
  QualityRecord {
    uuid id PK
    uuid lot_id FK
    uuid production_batch_id FK
    uuid document_id FK
  }
  Shipment {
    uuid id PK
    uuid sales_order_id FK
    uuid customer_id FK
    text status
  }
  AuditLog {
    uuid id PK
    uuid actor_user_id FK
    uuid customer_id FK
    varchar action
  }
  RefreshSession {
    uuid id PK
    text subject_type
    uuid user_id FK
    uuid customer_id FK
    char refresh_token_hash UK
    uuid replaced_by FK
    timestamptz expires_at
    timestamptz revoked_at
  }
  IdempotencyKey {
    uuid id PK
    text subject_type
    uuid subject_id
    text route
    char request_digest
    text status
    timestamptz expires_at
  }
  OutboxEvent {
    uuid id PK
    varchar aggregate_type
    uuid aggregate_id
    varchar event_type
    text status
    integer retry_count
    integer max_retries
    timestamptz next_retry_at
  }
  InventoryBalance {
    uuid id PK
    uuid lot_id FK
    varchar warehouse_code
    numeric quantity
    numeric weight_kg
    integer version
    uuid last_movement_id FK
  }
  OriginRecord {
    uuid id PK
    varchar origin_country
    varchar origin_region
    uuid raw_material_supplier_id FK
    varchar processing_factory
    varchar supplier_lot_no
  }
  ImportBatch {
    uuid id PK
    varchar import_batch_no UK
    uuid origin_record_id FK
    varchar import_port
    varchar customs_declaration_no
    varchar import_country
  }
  ImportDocument {
    uuid id PK
    uuid import_batch_id FK
    text document_type
    uuid document_id FK
    date issued_on
    date valid_until
  }
  SupplierQualification {
    uuid id PK
    uuid supplier_id FK
    varchar qualification_type
    uuid document_id FK
    text review_status
    uuid reviewed_by FK
    date valid_until
  }
  ProductSpecification {
    uuid id PK
    uuid product_id FK
    integer version_no
    text review_status
    text storage_conditions
    numeric shelf_life_value
    varchar shelf_life_unit
  }
  SpecIngredient {
    uuid id PK
    uuid specification_id FK
    varchar ingredient_name
    numeric content_ratio
    integer sort_order
  }
  SpecTestItem {
    uuid id PK
    uuid specification_id FK
    varchar test_item
    numeric target_value
    numeric lower_limit
    numeric upper_limit
    varchar unit
    text test_method
    varchar measurement_basis
  }
  ProductionInput {
    uuid id PK
    uuid production_batch_id FK
    uuid inventory_lot_id FK
    numeric quantity
    numeric weight_kg
  }
  ProductionOutput {
    uuid id PK
    uuid production_batch_id FK
    uuid sku_id FK
    uuid inventory_lot_id FK
    numeric quantity
    numeric weight_kg
    numeric loss_weight_kg
    text output_type
  }
  QualityResult {
    uuid id PK
    uuid quality_record_id FK
    varchar test_item
    numeric result_value
    varchar unit
    uuid specification_id FK
    uuid spec_test_item_id FK
    text item_result
    uuid inspector_id FK
    uuid reviewer_id FK
  }

  User ||--o{ UserRole : "获得"
  Role ||--o{ UserRole : "授予"
  Role ||--o{ RolePermission : "包含"
  Permission ||--o{ RolePermission : "被包含"
  User |o--o| Customer : "门户账号"
  Customer o|--o{ UserRole : "客户范围"
  Product ||--|{ SKU : "定义规格"
  SKU ||--o{ CustomerPrice : "配置价格"
  Customer o|--o{ CustomerPrice : "专属价"
  Customer o|--o{ Inquiry : "提交"
  User o|--o{ Inquiry : "负责"
  Inquiry o|--o{ Quote : "形成"
  Customer ||--o{ Quote : "接收"
  Quote ||--|{ QuoteItem : "包含"
  SKU ||--o{ QuoteItem : "报价对象"
  Customer ||--o{ SalesOrder : "下达"
  Quote o|--o{ SalesOrder : "转为"
  SalesOrder ||--|{ SalesOrderItem : "订单明细"
  SKU ||--o{ SalesOrderItem : "销售对象"
  Supplier ||--o{ PurchaseOrder : "供应"
  PurchaseOrder ||--|{ PurchaseOrderItem : "采购明细"
  SKU ||--o{ PurchaseOrderItem : "采购对象"
  SKU ||--o{ InventoryLot : "批次规格"
  InventoryLot o|--o{ InventoryLot : "父批谱系"
  Supplier o|--o{ InventoryLot : "来源"
  ProductionBatch o|--o{ InventoryLot : "产出"
  SKU ||--o{ ProductionBatch : "计划产出"
  InventoryLot ||--o{ InventoryMovement : "库存流水"
  ProductionBatch o|--o{ InventoryMovement : "生产来源"
  InventoryLot ||--o{ QualityRecord : "被检验"
  ProductionBatch o|--o{ QualityRecord : "生产检验"
  Document o|--o{ QualityRecord : "检测报告"
  Customer o|--o{ Document : "客户文件"
  SalesOrder ||--o{ Shipment : "分批发货"
  Customer ||--o{ Shipment : "客户隔离"
  User o|--o{ AuditLog : "操作人"
  Customer o|--o{ AuditLog : "客户上下文"
  User o|--o{ RefreshSession : "员工会话"
  Customer o|--o{ RefreshSession : "客户会话"
  RefreshSession o|--o| RefreshSession : "轮换"
  InventoryLot ||--o{ InventoryBalance : "仓库余额"
  InventoryMovement o|--o{ InventoryBalance : "最后流水"
  Supplier ||--o{ OriginRecord : "原料供应"
  OriginRecord ||--o{ ImportBatch : "原料来源"
  ImportBatch ||--o{ ImportDocument : "进口单证"
  Document ||--o{ ImportDocument : "单证文件"
  ImportBatch o|--o{ InventoryLot : "进口批次"
  Supplier ||--o{ SupplierQualification : "供应商资质"
  Document ||--o{ SupplierQualification : "资质文件"
  User o|--o{ SupplierQualification : "资质审核"
  Product ||--o{ ProductSpecification : "技术规格版本"
  User o|--o{ ProductSpecification : "规格发布"
  ProductSpecification ||--o{ SpecIngredient : "配料明细"
  ProductSpecification ||--o{ SpecTestItem : "检测项目"
  ProductionBatch ||--o{ ProductionInput : "多投料"
  InventoryLot ||--o{ ProductionInput : "原料批"
  ProductionBatch ||--o{ ProductionOutput : "多产出"
  SKU ||--o{ ProductionOutput : "产出规格"
  InventoryLot |o--o| ProductionOutput : "成品批"
  QualityRecord ||--o{ QualityResult : "逐项结果"
  ProductSpecification ||--o{ QualityResult : "适用规格"
  SpecTestItem o|--o{ QualityResult : "适用检测项"
  User o|--o{ QualityResult : "检验与审核"
```

## 3. 必须保持的关系语义

- Product 与 SKU 是一对多；报价、订单、价格、批次引用 SKU，而不是只引用产品名称。
- SalesOrder 与 SalesOrderItem 是一对多且同事务创建；Quote、PurchaseOrder 的主从关系同理。
- SalesOrder 的 `order_status` 与 `payment_status` 独立；Shipment 只负责履约，不承担收款状态。
- 一个 SalesOrder 可有多个 Shipment；实际库存变化由 InventoryMovement 关联来源单据。
- InventoryMovement 必须指向 InventoryLot，数量方向由 `direction` 表达，历史不被覆盖。
- 原料批与成品批以 `lot_type` 区分；`parent_lot_id` 与生产流水共同形成谱系。
- QualityRecord 通过 `lot_id` 绑定被检批，通过 `document_id` 绑定检测报告。
- CustomerPrice 可属于 Customer 或客户等级；历史订单只使用 SalesOrderItem 价格快照。
- Inquiry 允许匿名，所以 customer_id 可空；正式 SalesOrder 必须有 Customer。
- Customer 与门户 User 分离，客户企业资料和内部员工身份不混为一体。
- RefreshSession 对 User/Customer 使用二选一强外键，令牌仅保存哈希；IdempotencyKey 与 OutboxEvent 的主体/聚合根为受控逻辑引用，不使用多态物理外键。
- InventoryBalance 按 lot+仓库唯一，是可由 InventoryMovement 全量重算的缓存，不是独立库存事实源。
- 原料追溯链为 `InventoryLot → ImportBatch → OriginRecord`，单证经 `ImportDocument → Document` 获取；成品先经 ProductionOutput/ProductionInput 回查全部原料 lot。
- ProductSpecification 以产品+版本保存配料和检测项；已发布版本不可改，SpecTestItem 必须保存数值、单位、方法、计量基准四要素。
- ProductionInput/ProductionOutput 支持多投料、多产出及主副产品；QualityResult 是逐项结果，QualityRecord.document_id 指向的 Document 是检测报告文件。

## 4. 图中无法完整表达的约束

- 主从原子写入、库存行锁、状态迁移与幂等由数据库事务及服务层共同保证。
- 价格有效期不重叠、角色数据范围和客户隔离需 CHECK、排他约束、RLS 补充。
- Document 只保存对象存储元数据；下载仍按 customer_id 和权限检查。
- Shipment 冗余 customer_id 必须与订单客户一致，用于稳定执行行级隔离。
- `source_type + source_id` 是通用来源定位；核心主从、批次、质量、发货关系使用强外键。
- 软删除、append-only 和完整字段定义以 `DATABASE_DESIGN.md` 为准。
- 刷新令牌轮换、幂等首个请求抢占、Outbox 重试/死信、库存余额行锁与生产投入产出平衡由事务和任务共同保证。
- OriginRecord 的原产国、产区、加工工厂以及 ImportBatch 的进口国为不同字段；不得因图中简化而合并。
