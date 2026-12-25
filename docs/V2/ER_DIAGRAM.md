# V2 实体关系图

## 1. 阅读说明

- 本图对应 `DATABASE_DESIGN.md` 的 PostgreSQL 目标模型，不代表飞书当前已有这些外键。
- 图中只保留识别关系所需字段；统一时间戳、软删除字段和完整属性见数据库设计与数据字典。
- `UserRole`、`RolePermission`、`QuoteItem`、`PurchaseOrderItem` 是辅助关系实体。
- `InventoryLot.parent_lot_id` 是自引用谱系；InventoryMovement 与 AuditLog 只追加。

## 2. Mermaid ER 图

```mermaid
erDiagram
  User {
    uuid id PK
    varchar username UK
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

## 4. 图中无法完整表达的约束

- 主从原子写入、库存行锁、状态迁移与幂等由数据库事务及服务层共同保证。
- 价格有效期不重叠、角色数据范围和客户隔离需 CHECK、排他约束、RLS 补充。
- Document 只保存对象存储元数据；下载仍按 customer_id 和权限检查。
- Shipment 冗余 customer_id 必须与订单客户一致，用于稳定执行行级隔离。
- `source_type + source_id` 是通用来源定位；核心主从、批次、质量、发货关系使用强外键。
- 软删除、append-only 和完整字段定义以 `DATABASE_DESIGN.md` 为准。
