# Public 仓库安全扫描报告（PUBLIC_REPOSITORY_SECURITY_REPORT）

日期：2026-12-26 ｜ 仓库：https://github.com/fuxiaoyu50-prog/cocoacai-enterprise-website（Public，经负责人批准保持公开）
范围：**全部提交历史**（`git rev-list --all` 逐提交 `git grep`）+ 当前工作区，不仅扫工作区。

## 1. 扫描项与结果

| 检查项 | 方法/模式 | 结果 |
|---|---|---|
| API Key / Token（ghp_、AKIA、私钥块） | 全历史正则 | 未发现 |
| JWT Secret | 全历史扫描 | 未发现真实值；仅代码中的开发占位 `dev-insecure-secret-change-me`（生产已强制环境变量，见 T0.2） |
| 飞书 App Secret | 全历史扫描已知特征与 secret 模式 | 未发现；`LARK_APP_SECRET` 仅环境变量读取（server/lark.js:5） |
| SMTP 凭据 | 全历史扫描 | 未发现；示例配置为空串 |
| 数据库连接串（postgres/mysql://） | 全历史扫描 | 未发现 |
| 部署 deploy_key | 全历史扫描 | 未发现；`deployment.local.json`、`exec.json` 从未入库（.gitignore） |
| 管理员/测试账号密码 | 全历史扫描 | 仅开发占位 `ChangeMe@123`（生产已禁用回退）；无任何真实密码 |
| 真实客户/供应商/业务数据 | 手机号正则 + 人工复核 | 唯一命中为订单号占位示例 `KH20261213175023450`（app/order-status.html:22），**非手机号**；无客户数据 |

结论：**未发现真实密钥与业务数据泄露，无需因仓库内容触发紧急轮换**。按 T0.2 既定计划进行的常规轮换（JWT、飞书 secret、deploy_key 等）仍建议执行，见 SECRET_ROTATION_CHECKLIST.md。
说明：本次使用模式扫描+人工复核；后续 CI 建议接入 Gitleaks 做持续阻断（已列入 T1）。

## 2. 公开性风险分类（仓库内容分级）

| 级别 | 内容 | 处置建议 |
|---|---|---|
| 低（可公开） | 官网/商城/工作台前端源码、通用后端源码、测试、构建脚本 | 保持公开 |
| 中（架构信息） | docs/V2 架构、数据库详细设计、RBAC 权限矩阵、迁移/回滚方案 | 可公开但会被了解内部结构；接受该暴露面（负责人已批准 Public） |
| 中（运维信息） | 飞书表 ID、部署站点 ID、域名、业务规则细节 | 表 ID 本身不可读写数据（仍需凭证），保持关注；不新增任何 ID+凭证组合 |
| 高（禁止入库） | 任何密钥、密码、Token、真实客户/供应商数据、生产备份 | .gitignore + CI Gitleaks 阻断；入库即轮换 |

## 3. 约束执行确认

- 未删除任何文件、未改变仓库可见性。
- 报告不打印任何完整疑似密钥（本次亦无真实命中）。
- 后续新增文档/代码继续遵守：真实密钥只存部署环境。
