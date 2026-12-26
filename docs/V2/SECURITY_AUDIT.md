# T0.2 安全审计（SECURITY_AUDIT）

日期：2026-12-26。状态列：✅已整改（代码已提交 346661f，待部署生效）/ ⚠️待人工 / 📋列入 V2 计划。

| # | 检查项 | 审计发现 | 状态 |
|---|---|---|---|
| 1 | JWT_SECRET 默认值回退 | server.js 原 `|| 'dev-insecure-secret-change-me'`，生产若忘配则用公开弱密钥，任何人可伪造 token | ✅ 生产缺密钥或 <32 位拒绝启动（server.js:11-16） |
| 2 | 固定用户名参与超管判断 | data.js 原 `是否超管==='是' || 用户名==='傅小渝'`，用户名可被冒名注册/改名利用 | ✅ 仅认 `是否超管` 权限记录（data.js:64-67） |
| 3 | 管理员默认密码回退 | seedUsers 默认 `ChangeMe@123` | ✅ 生产环境未显式给 ADMIN_PWD/BONDED_PWD 则拒绝初始化（data.js:1238-1243）；开发保留占位 |
| 4 | 密码哈希机制 | scrypt(N=16384,r=8,p=1)+随机盐+timingSafeEqual，符合安全要求 | 保持，无需更换；V2 可平滑迁移哈希串 |
| 5 | 登录失败限制 | 原工作台登录无失败锁定；商城登录仅 IP 频率限制 | ✅ 新增 IP+账号 限流：10 分钟 5 次失败锁 10 分钟，成功清零（security.js + server.js:145-160、447-458） |
| 6 | CORS | 原 `Access-Control-Allow-Origin: *` 全放行 | ✅ 默认同源；生产仅 CORS_ORIGINS 白名单，开发放行 localhost（server.js:899-911） |
| 7 | 文件上传/下载 | 上传仅限制 20MB，无扩展名/MIME 白名单；水单/协议下载需登录或权限 | ✅ 上传白名单 jpg/jpeg/png/webp/pdf + MIME + 大小（security.assertUpload，server.js:303-305、502-504） |
| 8 | XSS / CSRF / 注入 | 无 SQL 层（飞书 SDK 参数化），注入面小；前端大量 innerHTML，shop/order-status 有 esc()，工作台存在未统一转义的渲染面；无 Cookie 会话（Bearer token），CSRF 风险低 | 📋 V2 统一转义/模板化；已加安全响应头（nosniff/X-Frame-Options/Referrer-Policy） |
| 9 | 敏感环境变量入 Git | 全历史扫描未发现 exec.json/.env/密钥；示例文件均为占位符 | ✅ 保持 .gitignore；本次示例新增 NODE_ENV/CORS_ORIGINS |
| 10 | 日志泄露 | 慢接口/失败日志只记录方法与路径，不打印密码、token、密钥 | 保持；V2 增加脱敏中间件与审计留存策略 |

## 补充发现（需负责人知晓）
- **超管数据确认（⚠️待人工，部署前必做）**：取消用户名硬编码后，生产 `users` 表中傅小渝记录必须 `是否超管=是`。seedUsers 建号时已写该字段，但需人工在飞书表核实一次，否则部署后该账号失去超管。
- **部署配置待补（⚠️待人工）**：生产 `exec.json` 需新增 `NODE_ENV=production`、`CORS_ORIGINS=https://cocoacai.traesite.cn`，且 `JWT_SECRET` 需 ≥32 位随机串，否则按新逻辑拒绝启动。
- **商城客户密码强度**：✅ 已按负责人确认提升为**至少 8 位且同时含字母和数字**（2026-12-26，`data.js#assertShopPassword`，覆盖注册/改密/后台代改密；前端提示与校验同步）。短信验证码登录仍列 V2。
- **公开仓库**：GitHub 仓库当前 Public（便于 GPT 分析）。代码无密钥，但含内部表 ID 与业务逻辑，建议分析结束后转 Private。
- **审计日志**：audit 表已记录 create/update/登录外关键操作，📋 V2 增加登录成功/失败、审核、导出等审计项与防篡改留存。

## T0 收尾复测发现（2026-12-26，均已实测，不推测）

| 编号 | 发现 | 实测证据 | 处置状态 |
|---|---|---|---|
| F1 | `X-Forwarded-For` 首跳取值可被客户端伪造，改变限流键 | 线上连续 7 次伪造不同 XFF 的错误登录，均为 401，未触发锁定 | ✅ 已修复：改为取最后一跳；进一步实测确认平台**不会**在客户端 XFF 后追加代理地址，故生产已**关闭** `TRUST_PROXY`，客户端 IP 回落到连接地址（部署 `dep_6b2f5e05c9cc3dfc98f9448d`） |
| F2 | 忘记密码接口无 IP 限流，存在邮件轰炸与验证码爆破风险 | 代码检查：`/api/forgot/request`、`/api/forgot/confirm` 原本无任何限流 | ✅ 已修复：分别加 5 次/10 分钟、10 次/10 分钟 IP 限制（部署 `dep_6b2f5d7b98a6ec2940683847`） |
| F3 | **进程内限流在多实例部署下失效** | 线上同一账号连续 8 次错误登录均 401、无 429；相同伪造 XFF 连续 8 次亦无 429。说明平台按请求分摊到多个实例，内存计数不共享 | ❌ **未修复（高风险，遗留）**。V1 内存在单实例下有效（本地单测覆盖），线上实际防护力不足。**T1 必须以 Redis 集中式限流替换**，在此之前不应宣称暴力破解防护已生效 |
| F4 | `Vary` 头被压缩逻辑覆盖，CORS 的 `Origin` 丢失；生产缺 HSTS | 代码检查：`send()`/`sendAsset()` 直接赋值 `Vary: Accept-Encoding` 覆盖前面的 `Vary: Origin`；线上无 HSTS | ✅ 已修复：新增 `mergeVary()` 合并取值；生产环境下发 `Strict-Transport-Security: max-age=31536000`（线上已验证存在） |

补充说明：F3 同时影响 `/api/public/order`（5 次/分钟）等基于 IP 的公开接口限流——在共享代理地址且多实例场景下，实际阈值不可靠。当前业务量下风险可接受，但必须作为 T1 强制项。
