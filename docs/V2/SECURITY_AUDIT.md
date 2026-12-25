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
- **商城客户密码强度**：当前注册仅最基础校验，📋 V2 增加强度与短信验证。
- **公开仓库**：GitHub 仓库当前 Public（便于 GPT 分析）。代码无密钥，但含内部表 ID 与业务逻辑，建议分析结束后转 Private。
- **审计日志**：audit 表已记录 create/update/登录外关键操作，📋 V2 增加登录成功/失败、审核、导出等审计项与防篡改留存。
