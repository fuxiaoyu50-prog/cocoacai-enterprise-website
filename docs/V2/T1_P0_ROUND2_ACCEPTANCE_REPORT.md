# T1-P0 第二轮整改验收报告

日期：2026-12-26 ｜ 分支：`fix/t1-p0-round2` ｜ 整改基线：`02b83e6`（负责人审查时看到的是 `649a563`，缺一个备份脚本修复提交）

本报告只写实测到的事实；未执行的项明确标「未完成」，不用「已完成」覆盖。

## 一、触发原因与整改范围

负责人复查公开仓库后指出 5 类问题，本轮只做这 5 项，不扩大范围、不进入业务模块：

| # | 问题 | 级别 |
| --- | --- | --- |
| 1 | 限流容量淘汰逻辑错误：过期 key 不清理；固定窗口超限时 `buckets.clear()` 会清零所有计数 | P0 |
| 2 | PostgreSQL `MemoryMax=2600M` 偏高，预算未把 Redis 算入；`OOMScoreAdjust=-500` 过强；systemd 单元名未统一 | P0 |
| 3 | 备份恢复「有脚本无证据」，且脚本头注释与 ROADMAP 互相矛盾 | P1 |
| 4 | `.gitignore` 缺 `*.pem` / `*.key` / `.pgpass` / `*.dump` / `.env.*` | P1 |
| 5 | T0 文档仍写「T1 未启动，等待批准」，与 T1-P0 已批准的事实冲突 | P1 |

另说明：上一轮未按「独立分支 + 验收报告」的形式交付，工作直接提交在 `main`（`0faf911`→`02b83e6`）。本轮改为分支 + 本报告交付。

## 二、逐项整改与证据

### 1. 限流容量淘汰（P0）

**问题**：`prune()` 仅在 `hits.size > MAX_KEYS` 时执行，且只删「fails 为空且锁定已过」的记录，过期失败时间戳不会主动清理；固定窗口在超限时直接 `buckets.clear()`，把全部用户计数归零——攻击者用大量随机 key 打满容量即可解除正在生效的限流。

**修复**（`server/ratelimit.js`）：

- 失败计数限流改为两段式淘汰：周期性（每 256 次写入）按时间窗口清理过期 key；仍超 `MAX_KEYS` 时按「最近活跃时间」从旧到新淘汰，并**排除正在锁定中的 key**。
- 固定窗口限流删除 `clear()`，改为先清过期窗口、再优先淘汰「未达限流阈值且窗口最新」的 key，**已处于限流态的 key 必须保留**。
- 新增 `size()` 观测方法（测试与运维排查用）。

**证据**（`tests/ratelimit.test.js` 新增 2 个用例）：

- 「容量打满时按最旧淘汰，绝不清零其他 key 的计数」：victim 被限流后灌入 30 个随机 key，victim 仍被限流。
- 「过期 key 会被主动清理，不会永久留存」：20 个 key 全部过期后，触发周期淘汰，留存数下降。

执行结果：`node --test` → **18 项全部通过**（原 16 项 + 新增 2 项）。

**仍然成立的风险**：实现仍是进程内 Map，多实例下每个实例各算各的。**F3 未关闭**，不得对外宣称具备暴力破解防护；Redis 集中限流属 T1-P1。

### 2. 内存预算与 PostgreSQL 配置（P0）

**问题**：原配置 400(系统) + 900(Node) + 2600(PG) = 3900 MB，再叠加 Redis 约 300 MB 就超过 4096 MB，属于预算漏算；`OOMScoreAdjust=-500` 会让整机 OOM 时牺牲顺序全部推给其他进程；单元名同时出现 `postgresql.service` 与 `postgresql@16-main.service`。

**修复**：

- `ops/postgresql-memory.conf`：`MemoryMax` 2600 → **2200M**，`MemoryHigh` 2200 → 1800M，`OOMScoreAdjust` -500 → **-300**，单元名统一为 `postgresql@16-main.service`，并把预算算式写在文件头。
- 新增 `ops/redis-memory.conf`：`maxmemory 192mb` + `allkeys-lru`，cgroup `MemoryMax=300M`、`OOMScoreAdjust=100`。
- `ops/cocoacai-api.service`：`After=` 指向 `postgresql@16-main.service`，文件头补充统一前提（Ubuntu 22.04/24.04 + PostgreSQL 16 + Redis 7）与预算算式。

**证据**：预算 400 + 900 + 2200 + 300 = **3800 MB**，余约 296 MB；全仓 `grep postgresql.service` 已无残留（仅 `postgresql@16-main.service`）。

**未验证**：没有真实 ECS，这些 cgroup 参数**未在生产环境校验**，只是完成核算与统一。

### 3. 备份恢复证据（P1）

**问题**：ROADMAP 写「本机 PG 16.2 已跑通」，脚本头注释却写「尚未跑通」；且执行结果只有文字，没有可核对的日志。

**修复**：

- 脚本头注释改为分层列出：脚本完成 / 本机临时实例通过 / 生产未验证。
- 执行日志入仓：`docs/V2/evidence/pg-drill-20261226.log`，包含完整命令与输出。

**证据**（摘自立仓日志）：

```
备份完成，15198 字节
源库 3 张业务表
恢复耗时 2 秒
全部 3 张表行数一致
正向演练退出码：0
...
错误：备份文件只有 839 字节，视为失败
反证退出码：1（非 0 即为符合预期）
```

**未完成**：真实 ECS 执行、OSS 异地备份与告警、生产体量演练。另外，当前校验是**逐表行数比对**，不覆盖角色、序列、全局对象与金额/库存勾稽关系，不能等同于完整一致性验证。

### 4. Public 仓库敏感文件保护（P1）

**修复**：`.gitignore` 增加 `.env.*`（保留 `.env.example`）、`*.pem`、`*.key`、`.pgpass`、`*.dump`、`backups/`。

**证据**（`git check-ignore` 逐条验证）：

| 路径 | 结果 |
| --- | --- |
| `.env` / `.env.local` / `server/a.pem` / `cert.key` / `.pgpass` / `backup.dump` / `backups/x.sql` | 被忽略 |
| `.env.example` / `migrations/001.sql` | 仍会入库（不误伤模板与迁移脚本） |

### 5. 文档状态统一（P1）

**修复**：

- `T0_ACCEPTANCE_REPORT.md`：状态改为「有条件验收通过，设计基线冻结 v1.0；T1-P0 已批准并在整改中，T1-P1 未启动」。
- `T0_FINAL_ACCEPTANCE.md`：结论行同步；结尾段落到阶段现状（T1-P0 整改中 / T1-P1 未启动 / Redis、流式、生产库、OSS、生产备份均未完成）。

**证据**：三份文档（含 `ROADMAP.md` 0.1）口径一致，无「T1 未启动，等待批准」的过时表述。

## 三、未完成项（不得据此宣称可承载生产）

| 项目 | 状态 |
| --- | --- |
| Redis 集中限流（F3 关闭） | **未完成**，仍阻断「防暴力破解」的对外声明 |
| 真正流式上传 / OSS 直传 | **未完成**，当前为过渡方案（并发闸门 + 20MB 上限，整包进内存） |
| 生产 PostgreSQL 部署与参数实机校验 | **未完成** |
| OSS 生产文件体系 | **未完成** |
| 真实 ECS 上的备份恢复与告警 | **未完成** |
| 上传三处措辞一致性复核 | 已完成（`security.js` 注释、`CLOUD_INFRASTRUCTURE_PLAN.md` 3.4、`ROADMAP.md` 0.1） |

## 四、结论

- 本轮 5 项工程整改**全部完成并有可复核证据**（单测 18 项、`check-ignore` 结果、实跑日志、预算算式）。
- 但 **T1-P0 仍不具备「最终验收通过」条件**：F3 未关闭、上传未做真正流式、无生产环境验证。按此口径，**不建议批准 T1-P1，也不建议采购云资源前宣称系统可承载企业真实业务数据**。
- 是否接受「F3 在 T1-P1 内与 Redis 一同关闭」这一顺序，需负责人明确决定。

## 五、复核方式（可自行验证）

```bash
git checkout fix/t1-p0-round2
node --test                                   # 期望 18 项全部通过
git check-ignore -v .env server/a.pem .pgpass # 期望均被忽略
cat docs/V2/evidence/pg-drill-20261226.log    # 备份演练完整输出
grep -rn "buckets.clear\|prune()" server/ratelimit.js   # 期望无 clear() 残留
grep -rn "MemoryMax" ops/                     # 期望 2200M / 900M / 300M
```
