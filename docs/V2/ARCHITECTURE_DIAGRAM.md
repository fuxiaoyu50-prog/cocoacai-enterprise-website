# V2 架构图与商城履约时序

## 1. 阅读约定

以下均为 T0 目标设计，不表示已经部署。
实线表示同步调用，虚线表示异步事件、缓存或过渡同步。
知识中心是 `apps/web` 的后续功能域，T6 才建设，不是现有独立系统。
PostgreSQL 是切换后的业务事实源；飞书仅保留协同、只读镜像及迁移适配。

## 2. 总体架构图

```mermaid
flowchart LR
  subgraph Clients["前端应用"]
    Web["apps/web<br/>官网与公开H5<br/>中英i18n"]
    Knowledge["产业知识中心<br/>apps/web 功能域 · T6"]
    Shop["apps/shop<br/>B2B商城<br/>手机与桌面"]
    Admin["apps/admin<br/>内部工作台<br/>商城后台"]
    Web --> Knowledge
  end

  Edge["Nginx / CDN<br/>TLS、静态资源、限流、反向代理"]

  subgraph API["apps/api · TypeScript 模块化单体"]
    Routes["路由与契约层<br/>DTO、认证、RBAC、幂等、requestId"]
    Services["应用服务层<br/>用例编排、事务、审计、Outbox"]
    Domain["packages/domain<br/>库存、计价、状态机、单位换算"]

    subgraph Modules["领域模块"]
      IAM["身份与权限"]
      Catalog["产品与商城"]
      Sales["销售与客户订单"]
      Fulfill["发货与样品"]
      Inventory["三仓库存"]
      Production["生产记录"]
      Content["内容与知识"]
      Notify["通知与文件"]
    end

    Repo["数据访问层<br/>Repository、SQL迁移、分页、行锁"]
    Outbox["事务Outbox / 后台任务"]
    Routes --> Services
    Services --> Domain
    Services --> Modules
    Modules --> Domain
    Services --> Repo
    Services --> Outbox
  end

  PG[("PostgreSQL<br/>业务主库、审计、迁移映射")]
  Redis[("Redis<br/>限流、短缓存、会话辅助")]
  OSS[("独立OSS<br/>公开资产与私有文件")]
  Lark["飞书适配器<br/>OpenAPI、导出、镜像、协同"]
  Feishu[("飞书多维表格 / 素材库<br/>过渡数据源与只读镜像")]
  SMTP["SMTP / 微信<br/>外部通知"]

  Web --> Edge
  Shop --> Edge
  Admin --> Edge
  Edge --> Routes
  Repo --> PG
  Services -.短缓存/限流.-> Redis
  Notify --> OSS
  Outbox -.异步通知.-> SMTP
  Outbox -.过渡同步.-> Lark
  Lark --> Feishu

  Shared["packages/shared<br/>DTO、错误码、常量、校验Schema"]
  UI["packages/ui<br/>无业务共享组件"]
  Shared -.共享契约.-> Web
  Shared -.共享契约.-> Shop
  Shared -.共享契约.-> Admin
  UI -.共享组件.-> Web
  UI -.共享组件.-> Shop
  UI -.共享组件.-> Admin
```

## 3. 关键数据边界

- 浏览器只访问 Nginx 与 API，不直接访问 PG、Redis、飞书或私有 OSS。
- 领域模块不自行拼接 HTTP 响应，也不直接调用飞书；数据访问和外部适配由应用服务组装。
- Redis 只保存可重建状态，库存、订单、金额和权限事实以 PostgreSQL 为准。
- OSS 上传完成不直接改变订单状态，必须在 API 校验归属并登记 `file_objects` 后推进用例。
- 飞书镜像失败不拖垮已提交的 PG 事务，通过 Outbox 重试并纳入对账告警。

## 4. 商城下单到发货时序图

```mermaid
sequenceDiagram
  autonumber
  actor C as 商城客户
  participant S as apps/shop
  participant A as apps/admin
  actor O as 后台/仓管
  participant API as apps/api
  participant D as 领域服务
  participant DB as PostgreSQL
  participant F as OSS/Outbox
  participant L as 飞书镜像

  C->>S: 注册并提交公司资料
  S->>API: POST /shop/customers/register
  API->>DB: 保存客户，状态=待审核
  O->>A: 审核客户并设置客户等级
  A->>API: POST /admin/shop/customers/{id}/approve
  API->>DB: 状态=已通过，记录审核审计

  C->>S: 登录并选择商品数量
  S->>API: GET /shop/products
  API->>D: 按客户等级过滤阶梯价
  D-->>S: 返回可见价格与起订量
  C->>S: 提交购物车与收货信息
  S->>API: POST /shop/orders + Idempotency-Key
  API->>API: 校验客户已审核、归属及幂等键
  API->>D: 服务端重算数量档位、单价、小计、总额
  API->>DB: 事务写订单与明细价格快照，状态=待付款
  API-->>C: 返回订单号与应付总额

  C->>S: 上传付款水单
  S->>API: POST /shop/orders/{id}/proof
  API->>F: 校验文件后写入私有OSS并登记元数据
  API->>DB: 状态=待确认收款，写审计与通知Outbox
  O->>A: 核对到账并确认收款
  A->>API: POST /admin/shop/orders/{id}/confirm-payment
  API->>DB: 校验状态后置为已付款

  O->>A: 已付款订单转发货
  A->>API: POST /admin/shop/orders/{id}/transfer-to-fulfillment
  API->>DB: 按明细创建发货申请及来源关联
  API->>DB: 写Outbox；履约状态=待处理
  API-->>A: 返回发货申请号集合

  O->>A: 处理发货，填写仓库与物流信息
  A->>API: POST /fulfillment/shipments/{id}/complete
  API->>D: 判断是否销售出库已扣库存/是否样品
  alt 普通采购且尚未扣库存
    D->>DB: 锁批次、校验可用量、写出库事实并更新物化库存
  else 已有销售出库记录
    D->>DB: 仅关联来源，禁止二次扣减
  else 样品
    D->>DB: 只写发样历史，不扣主库存
  end
  API->>DB: 同事务完成申请并汇总商城履约状态
  API->>F: 提交后发送站内/微信通知
  F-->>L: 异步更新只读镜像，可重试
  API-->>C: 查询可见实际物流状态
```

## 5. 状态兼容说明

V1 商城状态为待付款、待确认收款、已付款、已发货、已完成、已取消。
V1 的“转发货”会创建发货申请并把商城订单写为“已发货”，实际物流处理仍在发货模块完成。
V2 数据模型应拆分 `paymentStatus` 与 `fulfillmentStatus`，以全部发货申请实际完成作为真实“已发货”。
迁移时为 V1 兼容视图保留旧状态映射，同时记录真实履约状态，避免把“已转发货”误当“物流已完成”。

## 6. 时序验收要点

1. 商品价格只由服务端按客户等级和数量计算，前端金额不得作为入账依据。
2. 同一幂等键重复下单、重复确认收款、重复转发货均不得产生重复业务记录。
3. 多商品订单的每个发货申请必须关联原商城订单和订单明细。
4. 销售出库已经生成库存事实时，发货只补物流信息，绝不能再次扣库存。
5. 任一库存不足时，该次发货事务整体失败，不出现部分库存已扣但申请仍待处理。
6. 飞书镜像、SMTP 或微信通知失败不得回滚已提交的商城及库存事务。
