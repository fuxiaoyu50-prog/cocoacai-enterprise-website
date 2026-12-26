# T0.8 架构一致性与产业数据模型补充审查报告（T0_8_REVIEW_REPORT）

日期：2026-12-26 ｜ 分支：release/security-t0 ｜ 状态：已完成，待负责人复审；未启动 T1、未迁移数据、未改生产数据

## 1. 本次修改内容

1. **统一超管模型**：V2 唯一授权事实源 = `roles.code='SUPER_ADMIN'` + `user_roles`；`users.is_super` 仅作 V1「是否超管」迁移来源列，迁移后废弃；授予/撤销仅现有超管、最后一名保护、二次确认（重输本人密码）+ 审计；V1 迁移与核验步骤成文。消除 is_super 与角色双重授权歧义。
2. **技术基础 4 表**：refresh_sessions（只存哈希/轮换/撤销/30 天清理）、idempotency_keys（主体+路由+请求摘要三元唯一/并发首个结果或 409）、outbox_events（同事务写入/指数退避/最大重试 8 次/死信人工处理）、inventory_balances（行锁/乐观锁，可由流水全量重算对账）。
3. **产业供应链 4 表**：origin_records / import_batches / import_documents / supplier_qualifications；原产国、产区、加工地、进口国分字段；追溯链 InventoryLot → ImportBatch → OriginRecord + ImportDocument（原产地证/卫生证/报关单/检测报告）；资质含有效期与审核状态。
4. **产品技术规格 3 表**：product_specifications（版本+审核状态，已发布不可改只能新版本）/ spec_ingredients / spec_test_items（检测指标四要素：数值+单位+方法+计量基准）。
5. **生产 2 表**：production_inputs / production_outputs，多原料投料、多 SKU 产出、损耗、主/副产品、拆分合并谱系、完成平衡校验、库存变动同事务。
6. **质量 1 表**：quality_results（项目/数值/单位/方法/机构/抽样/规格版本/限值判定/检验与审核人）；检测结果与检测报告文件（Document）分概念，支持同批次多项与历史对比。
7. **安全测试边界**：上传真实签名校验（magic bytes）、octet-stream 规则明确（不信 MIME，仅凭扩展名+签名）、TRUST_PROXY 客户端 IP 策略、限流多实例方案（V1 进程内 Map 过渡 → T1 Redis 集中式）。

## 2. 修改文件列表

文档：ARCHITECTURE / DATABASE_DESIGN / ER_DIAGRAM / DATA_DICTIONARY / RBAC_DESIGN / PERMISSION_MATRIX / DATA_MIGRATION_PLAN / ROADMAP（8 份修订）+ 本报告。
代码（commit d8d6a4a）：server/security.js、server/server.js、tests/security.test.js。
未修改：任何生产数据、现有目录结构、现有业务逻辑。

## 3. 新增实体清单（14）

refresh_sessions、idempotency_keys、outbox_events、inventory_balances、origin_records、import_batches、import_documents、supplier_qualifications、product_specifications、spec_ingredients、spec_test_items、production_inputs、production_outputs、quality_results。

**规模口径（全文档已统一）**：20 既有业务实体 + 14 新增 = 34 张主表，另 user_roles / role_permissions 两张关联表，合计 36 张物理表；V1 迁移源仍为 21 张飞书表。

## 4. 数据关系变化

- User/Customer 1—N refresh_sessions；库存 lot+仓库 1—1 inventory_balances，且与 movements 对账。
- InventoryLot 增加 import_batch_id：库存批次可追巴西原料与全部进口单证。
- Product 1—N product_specifications（版本）1—N spec_ingredients / spec_test_items。
- ProductionBatch 1—N production_inputs（原料 lot）/ production_outputs（成品 lot+SKU），形成可查询谱系。
- QualityRecord 1—N quality_results；报告文件仍走 Document 关联。
- SUPER_ADMIN 经 Role/UserRole 授予，users.is_super 退出授权判断。

## 5. 安全测试结果

`node --test tests/`：**11 passed / 0 failed**。新增：JWT_SECRET 短于 32 生产拒启动、生产缺 ADMIN_PWD/BONDED_PWD 拒初始化、扩展名与真实签名不匹配拒传、octet-stream 规则、TRUST_PROXY 下 X-Forwarded-For 识别。

## 6. 尚未解决的问题

- 真实产品规格/检测指标/产地数据：待企业提供后录入，设计阶段未代填任何数值。
- V1 限流为单实例进程内实现，多实例必须等 T1 Redis。
- 新表仅在文档层，未建库未迁移。

## 7. 对 T1 的影响

- T1 建表范围锁定 34+2；迁移依赖顺序：主数据/原产地进口 → 库存批次 → 流水与余额 → 生产/质量。
- T1 必须交付 Redis 集中限流、Outbox 投递与死信处理、库存余额对账任务。
- 超管迁移核验清单成为 T1 验收硬指标。

## 8. 需要负责人确认的业务事项（已于 2026-12-26 确认并落地）

| # | 事项 | 确认结论 | 落地位置 |
|---|---|---|---|
| 1 | 进口单证（原产地证/卫生证/报关单/检测报告）录入责任 | **采购/进口职责人员集中上传**并与进口批次绑定；质量部只查看与引用；`document_id` 为空视为单证不齐 | DATABASE_DESIGN ImportDocument「维护责任」；PERMISSION_MATRIX「原产地与进口单证」行 |
| 2 | 产品技术规格版本审核发布责任人 | **质量部编制并提交，管理层发布**；编制人不得自审自发；已发布版本不可改只能新建版本 | DATABASE_DESIGN ProductSpecification（新增 prepared_by + 审核流程）；DATA_DICTIONARY；PERMISSION_MATRIX「产品规格版本」行 |
| 3 | 检测指标对外展示范围 | **默认全部内部，逐项勾选 is_public 才对外**；对外接口只输出「PUBLISHED 版本 + is_public=true」的指标 | DATABASE_DESIGN SpecTestItem「对外展示规则」；DATA_DICTIONARY |
| 4 | 生产投料产出平衡校验容差 | **按品类设默认容差（后台维护，不硬编码）**，容差内直接完成；超差须填原因并由有审批权人员确认（记录确认人与时间、记审计），容差在批次完成时快照 | DATABASE_DESIGN ProductionBatch（新增 5 个字段 + 平衡校验口径）；DATA_DICTIONARY；PERMISSION_MATRIX「生产完成」「品类容差配置」行 |

| 5 | 供应商资质审核默认责任方 | **由采购部负责审核**（非质量部）；提交人与审核人须为不同 PUR 用户（提交与审核分离），质量部只读 | RBAC_DESIGN 审批表「供应商资质」行；PERMISSION_MATRIX「供应商资质」行；DATABASE_DESIGN SupplierQualification「维护责任」 |

以上 5 项业务口径均已确认并同步到设计文档；质量部（QA）在供应商资质上仅保留只读与到货引用能力。
