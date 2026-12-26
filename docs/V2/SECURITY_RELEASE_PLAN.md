# 安全整改发布方案（SECURITY_RELEASE_PLAN）

日期：2026-12-26 ｜ 分支：`release/security-t0` ｜ 状态：**已按本方案完成生产发布（2026-12-26），线上回归通过**

## 0. 发布执行记录（2026-12-26）

| 项 | 内容 |
|---|---|
| 首次部署 | `dep_6b2f57990960da255995ba91`（构建成功，但打包时误排除子目录 `index.html`，`/shop`、`/app` 返回 404） |
| 修正部署 | `dep_6b2f582f16179bad23147362`（补齐全部入口页，构建成功）— **当前线上版本** |
| 生产环境变量 | 新增 `NODE_ENV=production`、`CORS_ORIGINS=https://cocoacai.traesite.cn`、`TRUST_PROXY=1`；`JWT_SECRET` 已轮换为 64 位随机串 |
| 影响 | 所有旧登录态失效，工作台与商城客户需重新登录；密码不变 |

线上回归结果（curl/Node 实测）：

| 项目 | 结果 |
|---|---|
| `/api/health` | 200 `{"ok":true}` |
| `/`、`/shop`、`/app`、`/app/order.html` | 200（修正版后全部正常） |
| 安全响应头 | 含 `X-Content-Type-Options: nosniff`、`X-Frame-Options: SAMEORIGIN`、`Referrer-Policy` |
| CORS | 非白名单 Origin 无放行头；白名单 Origin 正确返回 |
| 登录（超管） | 200，`is_super=true`，14 项权限 |
| 登录限流 | 连续 5 次错误后第 6 次返回 429「请 10 分钟后再试」 |
| 上传校验 | 伪装 `.jpg` → 拒绝（无法识别内容）；`.exe` → 拒绝；合法 jpg 通过校验（后续因测试记录不存在报飞书记录错误，属预期） |
| 商城价格 | 未登录返回 `priceVisible=false`、`priceFrom=null`、`tiers=[]`，无价格泄露 |
| 业务数据接口 | `/api/bonded`(16)、`/api/bonded-stock`(10)、`/api/orders`(10)、`/api/shipping`(6)、`/api/sales-records`(5)、`/api/admin/shop/products`(1) 全部 200 |

后续待办：`github.com` 直连恢复后，用 `git fetch origin && git reset --soft origin/main` 消除本地与远程的提交号差异（需负责人确认）。

## 0.1 T0 收尾修复发布（2026-12-26 稍后）

| 部署 | 内容 | 结果 |
|---|---|---|
| `dep_6b2f5d7b98a6ec2940683847` | F1 改取 XFF 最后一跳、F2 忘记密码限流、F4 Vary 合并与 HSTS | 构建成功，页面与登录正常，HSTS 已生效 |
| `dep_6b2f5e05c9cc3dfc98f9448d` | 实测确认平台不追加 XFF 后，关闭 `TRUST_PROXY`，IP 回落连接地址 | 构建成功，**当前线上版本** |

修复后线上复测：`/`、`/shop`、`/app`、`/app/order.html` 均 200；HSTS 存在；超管登录 200（is_super=true，14 权限）；未登录商城 `priceVisible=false`。

**未解决（如实记录）**：F3 进程内限流在多实例下失效——同一账号连续 8 次错误登录仍无 429。该问题本次未修复，列入 T1 强制项，详见 `SECURITY_AUDIT.md` 与 `T0_FINAL_ACCEPTANCE.md`。

## 0.2 商城密码强度发布（2026-12-26，负责人确认项落地）

| 部署 | 内容 | 结果 |
|---|---|---|
| `dep_6b2f605e04e1728079edee3e` | 商城客户密码规则提升为「≥8 位且同时含字母和数字」，覆盖注册、客户改密、后台代改密；前端提示与校验同步 | 构建成功，**当前线上版本**；37 个环境变量与上一版完全一致未变动 |

线上实测（真实请求，未创建任何客户记录）：

| 项目 | 结果 |
|---|---|
| `/`、`/shop`、`/app`、`/api/shop/products` | 200 |
| `/shop/shop.js` | 含新提示「至少 8 位，含字母和数字」，旧「至少 6 位」已不存在 |
| 注册提交 `abc123` | 400 `{"error":"密码至少 8 位"}`（数据未写入） |
| 注册提交 `abcdefgh` | 400 `{"error":"密码需同时包含字母和数字"}`（数据未写入） |
| 业务接口回归 | `/api/bonded`(16)、`/api/bonded-stock`(10)、`/api/orders`(10)、`/api/shipping`(6)、`/api/sales-records`(5)、`/api/admin/shop/products`(2) 均 200 |
| HSTS | `max-age=31536000` 仍存在 |

回滚目标：`dep_6b2f5e05c9cc3dfc98f9448d`。

## 1. 发布内容

- commit 346661f：JWT 生产强制密钥、超管纯权限记录、生产禁默认密码、登录限流、CORS 白名单、上传白名单、安全响应头。
- commit d8d6a4a：上传真实签名校验（magic bytes）、octet-stream 判定规则、TRUST_PROXY 客户端 IP、限流多实例说明。
- 无数据结构变更、无数据迁移、无页面/业务逻辑改动。

## 2. 发布前备份

1. 记录当前生产 deployment id，保留上一版作为回滚目标。
2. 飞书 users 表导出备份（记录 ID、用户名、角色、是否超管、权限 JSON；**密码哈希不导出到报告**）。
3. 全量业务表本就在飞书，代码发布不触碰数据；无需额外迁移备份。

## 3. 环境变量清单（exec.json 必须项）

| 变量 | 要求 | 说明 |
|---|---|---|
| NODE_ENV | production | 触发全部生产安全校验 |
| JWT_SECRET | ≥32 位随机串，本次新生成 | 见第 4 节轮换 |
| CORS_ORIGINS | https://cocoacai.traesite.cn | 跨域白名单；同源访问本就不需要 CORS |
| TRUST_PROXY | 1（托管平台为反向代理） | 否则限流把全部用户识别为同一代理 IP，会互相锁定 |
| ADMIN_PWD / BONDED_PWD | 强密码（仅首次初始化需要） | 用户表已有数据时不会触发初始化 |
| 其余 LARK_*/TABLE_*/SMTP_*/WX_* | 沿用现值 | 不变 |

## 4. JWT 密钥轮换与旧 Token 失效

1. 生成新随机密钥（如 `openssl rand -hex 32`），只写入部署环境变量。
2. 发布即旧 JWT 全部验签失败 → **所有工作台与商城登录态即时失效**（旧 Token 失效策略=密钥轮换强制失效）。
3. 用户重新登录策略：提前在内部群通知"发布后需重新登录"；登录页无需改动；商城客户同样重新登录。
4. 管理员密码：负责人已线下修改超管密码；建议发布后将 6 位数字密码升级为强密码（工作台→修改密码）。

## 5. 回归测试清单（发布后逐项打勾）

- [ ] 工作台正常登录；错误密码连续 5 次出现"已临时锁定"提示（429）。
- [ ] 傅小渝账号为超管（users 表 是否超管=是，已核实补写）。
- [ ] 商城客户登录、未登录不显示价格、阶梯价正常。
- [ ] 上传：真实 jpg/png/pdf 成功；`.exe`、改扩展名伪装文件、HTML 内容均被拒。
- [ ] 发货链路：处理一条测试发货申请成功（验证业务未受影响）。
- [ ] 跨域：非白名单 Origin 的跨域请求无 CORS 放行头；官网/工作台/商城同源功能正常。
- [ ] 响应头含 nosniff / X-Frame-Options / Referrer-Policy。
- [ ] 限流 IP 正确（TRUST_PROXY=1 时不同用户不互相锁定）。

## 6. 发布失败回滚

1. 触发条件：启动失败（如缺 JWT_SECRET）、登录不可用、业务接口异常。
2. 操作：用上一版 deployment id 重新部署回滚（代码无数据变更，回滚零数据成本）。
3. 回滚后环境变量可保留新值（旧代码不识别 NODE_ENV/TRUST_PROXY，不影响运行；JWT_SECRET 新旧均可用）。
4. 回滚验证：登录 + 一条业务流程。

## 7. 发布后验证与留档

- `/api/health` 200；线上 app.js/css/shop 静态资源版本标记核对。
- 本方案第 5 节清单全部通过后，在 T0 验收报告记录"已发布 + deployment id + 日期"。
- 若负责人暂不批准发布：本分支与文档保持现状，生产继续运行旧版（风险已在 SECURITY_AUDIT 标注）。
