# T1-P1 第二批（进行中）：飞书备份体系 + 复核整改 1–6

- 分支：`feat/t1-p1-public-security`（未合并 PR、未改 main、未动 DNS）
- 本文件记录两件事：P0-5 备份体系落地情况；复核评估中第 1–6 项的修复
- 小程序相关整改（原评估第 10 项）按用户要求**暂不执行**，等后续单独下达需求
- 所有验证均为本机 + 桩飞书接口，**不是 ECS 实测，也不构成生产验收**

## 一、复核整改 1–6

| # | 问题 | 处理 | 文件 |
| --- | --- | --- | --- |
| 1 | 审计表存完整 PII（收货地址、手机号原样落库） | 新增 `auditDetail()`：`联系电话 / 手机号 / 收货地址 / 地址 / 收货信息 / 身份证 / 密码哈希 / 营业执照` 只留头尾（如 `13***01`），其余字段原样保留；9 处审计写入全部切换 | `server/data.js` |
| 2 | `monitor.sh` 按 PostgreSQL `*.dump` 判断备份新鲜度，飞书备份会一直误报 | 改为按 `/var/backups/cocoacai/feishu/feishu-*` 快照 + `manifest.json` mtime 判断；新增「manifest 是否标记失败/必需表缺失」检查（用 node 解析，ECS 必有 node） | `ops/deploy/monitor.sh` |
| 3 | 幂等缓存无上限，长期运行内存只增不减 | 新增 `rememberRequest()`，订单/商城两个 `request_id` 缓存各限 2000 条，超出淘汰最旧；表内「请求ID」仍是最终兜底 | `server/data.js` |
| 4 | 恢复演练只对账行数与关键字段，`record_id` 关系（`来源记录ID`/`关联记录ID`）恢复后失效 | 恢复时记录 `old→new` 映射并写 `id-map-<表>.json`，再做第二轮把关联字段按映射重挂，报告输出 `relinked_records` 与 `id_maps` | `ops/backup/restore-verify.js` |
| 5 | 生产表结构会在发布后「首位客户下单」时自动变更 | 新增发布前预检 `ops/deploy/preflight-fields.js`：按 `data.TABLES` 检查并补建 `服务销售经理 / 请求ID / 通知状态`（订单表、商城订单表）；`03-deploy.sh` 切软链后自动执行，失败只告警不阻断；`build.sh` 一并打包 | `ops/deploy/preflight-fields.js`、`ops/deploy/03-deploy.sh`、`build.sh` |
| 6 | CI 只在 `main` push 与 PR 触发，分支代码没有流水线覆盖 | `on: push` 改为全分支触发（语法检查 + 单测 + gitleaks） | `.github/workflows/ci.yml` |

## 二、P0-5 飞书备份体系现状

已具备（代码完成）：

- `ops/backup/feishu-backup.js`：逐表导出原始记录（保留附件 `file_token`、多选原值、`created_time` / `last_modified_time`），产出 `<快照>/<表>.jsonl` + `manifest.json`（行数、字节、sha256、字段数、附件数）+ `attachments.jsonl`；含运行锁、保留天数清理、可选 `ossutil` 冷备
- `ops/backup/alert.js`：飞书群机器人 Webhook 告警（地址只放 `/etc/cocoacai/backup.env`）
- `ops/backup/restore-verify.js`：仅 staging + `RESTORE_CONFIRM=1` + 目标表必须不同于来源表，恢复后对账并重挂关联
- systemd：`cocoacai-feishu-backup.service` / `.timer`（每日 03:30，Persistent 补跑）；`03-deploy.sh` 安装单元、建 `/var/backups/cocoacai/feishu`（700）、首次生成 `backup.env` 模板（600）

本机桩验证（`STUB` 替换 `listRecordsRaw/batchCreate/updateRecord`，不连真实飞书）：

- 备份：13 张表 → 26 行 → 13 条附件索引，`errors: 0`
- 恢复：`orders` 恢复 2 行、关键值 2/2 一致、`relinked: 1`（`来源记录ID` 已按映射改挂）、生成 `id-map-orders.json`、`ok: true`

**尚未完成（阻塞项）**：

- 真实飞书导出与恢复演练未执行 —— 缺只读应用凭据（`LARK_BASE_TOKEN / LARK_APP_ID / LARK_APP_SECRET`）
- OSS 冷备未启用 —— 缺目标前缀、`ossutil` 安装确认与 `oss:PutObject` 权限
- 告警通道未验证 —— 缺飞书群机器人 Webhook
- 恢复演练改为「只恢复部分表」时，跨表关联只能部分重挂（映射是全表通用的，未恢复的表其记录仍是旧 id，属预期）

## 三、测试与校验

- `node --test`：**137 项全部通过**（新增 `tests/audit-mask.test.js` 3 项：审计脱敏、空值/短值、缓存上限）
- `node --check`：改动过的 JS 全部通过
- `bash -n`：`build.sh`、`ops/deploy/03-deploy.sh`、`ops/deploy/monitor.sh` 全部通过
- 备份/恢复桩测试见上

## 四、结论（A~F）

- **A. 公开查询安全已修复** —— 是（第一批）
- **B. 小程序不再信任客户端 openid** —— 是（第一批）
- **C. 订单幂等** —— 是（第一批；缓存已加上限）
- **D. 飞书数据具备独立可恢复备份** —— **否**。代码与定时任务就绪，但未用真实数据跑过导出与恢复演练，不能算完成
- **E. ECS 实机部署并通过测试** —— **否**。未开始，缺 ECS 公网 IP / 地域 / Ubuntu 版本 / 配置 / SSH 方式 / 安全组
- **F. 达到正式 DNS 切换条件** —— **否**。D、E 未完成，P1-2 OSS、P1-3 文档、P1-4 内容亦未开始
