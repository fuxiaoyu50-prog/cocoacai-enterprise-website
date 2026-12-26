# T0 阶段验收报告（T0_ACCEPTANCE_REPORT）

日期：2026-12-26 ｜ 阶段：T0（审计、安全整改、总体设计）｜ 状态：**有条件验收通过，设计基线冻结 v1.0**；T1-P0 已获批准并在整改中（详见 `ROADMAP.md` 0.1 与 `T1_P0_ROUND2_ACCEPTANCE_REPORT.md`），T1-P1 未启动

## 1. 实际完成的任务

| 任务 | 结果 | 交付物 |
|---|---|---|
| T0.0 前置检查 | main 分支、工作区无未提交代码（仅用户 ZIP 未跟踪）、最近提交已核对；Git 全历史无密钥文件 | — |
| T0.1 完整审计 | 通读核心源码 + 2 个只读审计代理 + 数据流追踪（下单/出库销售/发货/商城/库存/生产） | AUDIT_REPORT.md、EXISTING_MODULES.md、DATA_DEPENDENCIES.md、TECHNICAL_DEBT.md |
| T0.2 安全审计与整改 | 10 项检查完成；7 项代码整改提交 `346661f`；人工项单列 | SECURITY_AUDIT.md、SECURITY_REMEDIATION.md、SECRET_ROTATION_CHECKLIST.md |
| T0.3 总体架构 | 模块化单体 / TS / PostgreSQL / RBAC / OSS；旧文件→新目录映射，未移动任何文件 | ARCHITECTURE.md、ARCHITECTURE_DIAGRAM.md、MIGRATION_MAPPING.md |
| T0.4 数据库设计 | 20 实体、约束/索引/软删除/订单事务/库存 append-only/批次谱系/客户隔离 | DATABASE_DESIGN.md、ER_DIAGRAM.md、DATA_DICTIONARY.md |
| T0.5 权限体系 | 9 角色 RBAC + 页面/API/读写/审批/敏感数据矩阵 | RBAC_DESIGN.md、PERMISSION_MATRIX.md |
| T0.6 迁移与部署 | 分批迁移、飞书过渡关系、三环境 Docker、备份、逐批回滚 | DEPLOYMENT_PLAN.md、DATA_MIGRATION_PLAN.md、ROLLBACK_PLAN.md |
| T0.7 路线图 | T1–T7 每阶段含目标/依赖/功能/范围/测试/验收/风险回滚 | ROADMAP.md |

## 2. 未完成的任务（明确保留）

- 未部署生产：安全整改仅在代码层生效，需按 SECURITY_REMEDIATION.md「部署前置条件」执行后发布。
- 未迁移任何数据、未新建 PostgreSQL 实例、未移动目录（T0 约束）。
- 前端 innerHTML 注入面、商城注册短信验证、审计增强：列入 V2 对应阶段。
- 测试目前仅覆盖安全模块；业务回归测试在 T1 建设。

## 3. 修改的文件

代码（commit `346661f`，5 文件，+196/-9）：
`server/security.js`(新)、`server/server.js`、`server/data.js`、`tests/security.test.js`(新)、`exec.example.json`。

文档（本次提交，19 份）：`docs/V2/` 下 AUDIT_REPORT / EXISTING_MODULES / DATA_DEPENDENCIES / TECHNICAL_DEBT / SECURITY_AUDIT / SECURITY_REMEDIATION / SECRET_ROTATION_CHECKLIST / ARCHITECTURE / ARCHITECTURE_DIAGRAM / MIGRATION_MAPPING / DATABASE_DESIGN / ER_DIAGRAM / DATA_DICTIONARY / RBAC_DESIGN / PERMISSION_MATRIX / DEPLOYMENT_PLAN / DATA_MIGRATION_PLAN / ROLLBACK_PLAN / ROADMAP / 本报告。

未删除或重写任何现有页面、API、表与业务逻辑；未覆盖用户未提交修改。

## 4. 测试结果

- `node --test tests/`：**8 passed / 0 failed**（密码哈希、JWT、登录限流×2、CORS、上传校验、超管判断、生产缺密钥拒绝启动）。
- `node --check server/server.js server/data.js server/security.js`：语法通过。
- 文档敏感串扫描：无真实密钥（命中项均为占位符说明）。

## 5. 已知风险

1. 生产未部署前，旧风险（弱 JWT 默认、CORS*、无登录锁定）仍在线存在。
2. 超管改为纯权限记录后，若生产 users 表傅小渝 `是否超管≠是`，部署后其失去超管（部署前置条件第 1 条）。
3. 飞书表无事务/唯一约束，多表写入仍有部分失败窗口（V2 根本解决）。
4. GitHub 仓库 Public：无密钥但含内部架构信息，建议 GPT 分析结束后转 Private。
5. 工作台 app.js 单文件过大、缺少 CI，后续迭代回归风险高。

## 6. 需要负责人决策的问题

1. **发布时机**：是否现在按前置条件部署安全整改（含 JWT 轮换，全员需重新登录）？
2. **云资源采购**：按《云资源采购清单》方案 A 还是 B 下单（T1 前置）。
3. **数据库确认**：V2 核心库定为 PostgreSQL（此前沟通为 MySQL，本方案按任务书采用 PG，请确认）。
4. **仓库可见性**：Public 保持还是转 Private。
5. **T1 启动批准**：审查本批文档后是否进入 T1。

## 7. T1 启动建议（批准后才执行）

1. 采购云资源并创建 dev/staging/prod；部署 PG/Redis/OSS，接通备份。
2. 搭建 `apps/api` TS 骨架 + `packages/shared/domain`，接入统一认证与 RBAC（沿用 scrypt 哈希平滑迁移账号）。
3. 按 DATABASE_DESIGN 建库建表；以商城 5 表为首批做 飞书→PG 迁移演练（导出/清洗/导入/对账/回退各跑一次）。
4. 建立 CI（单测 + gitleaks + 构建），补齐核心链路回归测试。
5. 生产发布本次安全整改（独立于 T1，可先行）。

**T0 到此暂停，等待审查批准。**

---

## 补充（2026-12-26 同日第二批）

- T0.8 架构一致性与产业数据模型补充已完成：见 `T0_8_REVIEW_REPORT.md`（超管单一事实源、14 张新表、34+2 建表规模、安全测试 11/11）。
- 安全发布准备已完成（未部署）：`SECURITY_RELEASE_PLAN.md`、`PUBLIC_REPOSITORY_SECURITY_REPORT.md`，工作分支 `release/security-t0`。
- 云资源方案：`CLOUD_INFRASTRUCTURE_PLAN.md`（未采购）。
- 阶段汇总：`PHASE_0_EXECUTION_REPORT.md`。负责人已确认：PostgreSQL、仓库 Public、安全整改优先部署（待窗口）、云资源暂不采购、T1 待 T0.8 复审后启动。

## 发布状态（2026-12-26 已上线）

- 生产已发布安全整改：当前版本 `dep_6b2f582f16179bad23147362`（首次 `dep_6b2f57990960da255995ba91` 因打包误排除子目录入口页已修正）。
- 线上验证：健康检查、三大入口页、安全响应头、CORS 白名单、超管登录、登录限流（第 6 次 429）、上传真实签名校验、商城价格隐藏、核心业务接口读取 —— 全部通过。
- 全员登录态已因 JWT 密钥轮换失效，需重新登录（密码不变）。
- 详见 `SECURITY_RELEASE_PLAN.md` 第 0 节。
