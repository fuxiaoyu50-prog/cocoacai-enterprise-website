# T0.2 安全整改说明（SECURITY_REMEDIATION）

提交：`346661f`（main）。改动 5 文件，+196/-9。未改动任何业务规则、页面与数据。

## 改动清单

| 文件 | 内容 |
|---|---|
| `server/security.js`（新增） | `createLoginLimiter`（失败计数/锁定/自动解锁/内存上限）、`makeOriginAllowed`（CORS 白名单）、`assertUpload`（扩展名+MIME+20MB） |
| `server/server.js` | ① 生产缺 JWT_SECRET 或长度<32 拒绝启动；② 工作台登录与商城登录接入限流（429 提示剩余分钟）；③ CORS 由 `*` 改为白名单+同源；④ 两个上传接口接入 `assertUpload`；⑤ 全站安全响应头 |
| `server/data.js` | ① `isSuperUser` 仅按 `是否超管` 字段；② `seedUsers` 生产环境强制 ADMIN_PWD/BONDED_PWD，不再回退默认密码 |
| `tests/security.test.js`（新增） | 8 项测试（见下） |
| `exec.example.json` | 环境变量示例新增 `NODE_ENV=production`、`CORS_ORIGINS`（无真实密钥） |

## 测试

命令（本机 Node 为 Trae 内置）：

```bash
node --test tests/
```

结果：8 passed / 0 failed。覆盖：scrypt 哈希与篡改拒绝、JWT 签名/过期/篡改、限流锁定与成功清零、锁定期满解锁、CORS 生产/开发判定、上传类型与大小、超管仅权限记录、生产缺 JWT_SECRET 退出码 1。

## 部署前置条件（必须按序执行，否则服务无法启动或超管失效）

1. 飞书 users 表确认傅小渝 `是否超管=是`。
2. `exec.json` 增补：`NODE_ENV=production`、`CORS_ORIGINS=https://cocoacai.traesite.cn`；确认 `JWT_SECRET` 为 ≥32 位随机串（建议 `openssl rand -hex 32` 重新生成并同步轮换）。
3. 按常规 trae-deploy 流程发布；发布后验证：登录正常、错误密码 5 次出现锁定提示、上传 `.exe` 被拒、跨域非白名单 Origin 无 CORS 头。
4. 回滚：重新部署上一版（dep_6b2e36c8ea01c629016ec9a9 之后最近一版）即可，代码无数据结构变更、无数据迁移，回滚零成本。

## 未整改/转计划项

- 前端 innerHTML 统一转义与组件化 → V2 T2/T3/T4。
- 登录/审核等审计增强、日志脱敏中间件 → V2 T1。
- 商城注册短信验证与密码强度 → V2 T3。
