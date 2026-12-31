# T1-P1 第一批（P0-1 ~ P0-4）实施与验收记录

- 分支：`feat/t1-p1-public-security`（从 main `0f918ee` 拉出，未直接改 main，未合并 PR）
- 范围：P0-1 公开订单查询枚举、P0-2 小程序身份认证、P0-3 下单幂等、P0-4 预览/生产数据隔离
- 环境说明：本文件中的接口验证均为**本机 Node 进程 + 桩飞书接口**，不是 ECS 实测，也不能当作生产验收

## 一、P0-1 公开订单查询枚举修复

代码：`server/data.js`（`queryCustomerOrders()`、`queryCustomerOrder()`）、`server/server.js`（`GET /api/public/my-orders`）

| 要求 | 实现 |
| --- | --- |
| 完整编码精确匹配 | 订单号 / 发货单号一律 `===` 精确匹配，删除原 `includes()` 子串匹配 |
| 禁止公共前缀命中 | 编码片段长度 < 4 直接拒绝；`KH`/`FH`/日期片段查不到任何订单 |
| 尾号查询需配手机号 | 后缀匹配只在「本人范围」内进行，前置条件为同时提供下单手机号或已验证的小程序身份 |
| FH 发样单号需身份校验 | 发货表直查分支同样要求手机号命中收货信息，或该单由本人小程序提交 |
| 不返回敏感字段 | 不快照收货地址、不返回完整联系电话；收货人统一脱敏（如 `张**`） |
| 最小长度校验 | `ORDER_CODE_TAIL_MIN = 4`，低于此长度按无效输入处理 |
| IP 限流 + 异常查询记录 | 保留 20 次/分钟 IP 限流；新增 `recordAbnormalQuery()`：内存保留最近 200 条（已脱敏）+ 审计表落库（每 10 秒最多 1 条，防刷放大） |
| 查询失败统一处理 | 未命中统一 `{orders: [], count: 0}`；输入非法统一 400 通用文案，不透露订单是否存在 |
| 旧入口兼容 | 官网弹窗、H5 `app/order-status.js`、小程序状态页均改为「完整编码或手机号」口径，文案同步更新 |

附带修复：`server/auth.js` 的 `verifyJWT()` 在签名长度不符时会抛出 `timingSafeEqual` 异常（返回 400 且泄露内部报错），已改为长度校验 + 异常兜底返回 `null`，现统一返回 401。

## 二、P0-2 小程序身份认证整改

代码：`server/consumer-token.js`（新增）、`server/server.js`、`miniprogram/utils/api.js`、`miniprogram/app.js`、`miniprogram/pages/*`、`app/order.js`、`script.js`

- `wx.login` 的 code 只由后端兑换：`POST /api/public/wx/mini-session` 服务端换 openid，**响应不再返回 openid**，只返回短期签名 Token（`{token, expires_in: 7200}`）
- Token 由服务端密钥签发（HS256，payload `{scope:'consumer', openid, iat, exp}`），公众号静默授权 `/api/public/wx/openid` 同样改为返回 Token
- 后续查询/下单统一 `Authorization: Bearer <token>`，后端 `readConsumerOpenid()` 从 **已验签** 的 Token 读取 openid
- 不再信任客户端提交的 openid：`?openid=` 参数与请求体 `openid` 一律忽略，并记一条 `client_openid_ignored` 异常查询记录
- 订单归属只由后端身份写入：`createCustomerOrder(payload, identity)`，`fields.openid` 只取 `identity.openid`
- Token 只在 Authorization 头传递，不写日志；管理端 JWT（无 `consumer` scope）无法当消费者身份使用
- 小程序登录未配置时：`/api/public/wx/mini-session` 仍返回 503 `{enabled:false}`，普通索样与按编码/手机号查询照常可用，「我的记录」需完整编码或手机号
- Token 过期或被篡改：接口返回 401，小程序端清空本地 Token，下次进入页面重新 `wx.login`

## 三、P0-3 下单幂等

- 客户端提交 `request_id`（`^[A-Za-z0-9_-]{8,64}$`），官网弹窗、H5 下单页、小程序下单页均已生成并透传
- 订单表新增 `请求ID`、`通知状态` 两个字段（`ensureOrderExtraFields()` 首次使用时自动补齐，幂等）
- 同一 `request_id` 重复提交返回原订单号（`duplicated: true`），不重复建单；并发重复提交由进程内 pending Map 合并
- 进程重启后仍可去重：以订单表内 `请求ID` 兜底查询，不依赖内存缓存
- 通知失败不再导致「已创建订单返回失败」：通知独立 try/catch，失败写 `通知状态=待补发` 并记录审计
- 新增补发接口 `POST /api/orders/:id/resend-notify`（需 `ship_apply` / `ship_handle` / `sample` 权限），只补通知不建单
- 商城订单同规则：`SHOP_ORDER_FIELDS` 追加 `请求ID`、`通知状态`，`createShopOrder()` 具备同 `request_id` 幂等；订单明细与通知解耦，通知/审计失败不影响已创建订单的返回结果
- 样品申请评估：客户侧索样走 `createCustomerOrder()`，已具备幂等；后台「发样申请」（`createShipRequest()`）为内部人员显式操作、单号 `FH+时间戳` 唯一，不做幂等（避免误把两次真实发样合并），已在代码注释说明

## 四、P0-4 预览 / 生产数据隔离

修复点：`server/data.js` 的商城表 ID 原为硬编码生产表 ID 兜底，预览环境未配置时会直接写生产商城表；现改为**仅 production 环境**才使用硬编码兜底，非生产环境未显式配置则留空，由 `ensureShopTable()` 走「字典找表 → 自动建表」，配合只读默认值不会误写生产表。

环境标识：`lark.RUNTIME` 只读 `COCOACAI_ENV` / `APP_ENV` + `DATA_ACCESS_MODE`，客户端无法通过任何请求参数影响；环境缺失/非法/生产标识与 `NODE_ENV` 不匹配时一律只读。

### 本机接口验证结果（桩飞书，非 ECS 实测）

启动参数：`COCOACAI_ENV=staging`、`DATA_ACCESS_MODE=readwrite`、`NODE_ENV=production`、独立 `TABLE_*` 测试表 ID，飞书写接口全部桩替换（无任何真实飞书请求）。

| 用例 | 结果 |
| --- | --- |
| `GET /api/health` | 200 `{ok:true, environment:"staging", dataAccess:"readwrite"}` |
| `?no=KH` | 400 `请输入完整订单编码，或同时填写下单手机号` |
| `?no=FH` | 400 同上 |
| `?no=1798529873`（短时间戳） | 200 `{count:0}` |
| `?no=KH20261220100000123`（完整编码） | 200 `{count:1}` |
| `?no=KH20261220100000123&phone=13900000002` | 200 `{count:0}` |
| `?no=000123`（尾号无手机号） | 200 `{count:0}` |
| `?no=000123&phone=13800000001` | 200 `{count:1}` |
| `?openid=oid-a`（客户端直传） | 400 `请输入订单号或下单手机号`（openid 被忽略） |
| `?no=FH1798321093842`（FH 无身份） | 400 `该编码需要同时填写下单手机号才能查询` |
| `?no=FH1798321093842&phone=13800000001` | 200 `{count:1}` |
| 伪造 Bearer Token | 401 `登录状态已失效，请重新进入页面后再查询` |
| 有效 Token（openid=oid-a） | 200 仅返回 `KH20261220100000123` |
| 另一身份 Token（openid=oid-b） | 200 仅返回 `KH20261219100000456` |
| `GET /api/orders`（后台，无登录） | 401 |

## 五、测试结果

`node --test`：**134 项全部通过**（0 失败）。新增/重写用例：

- `tests/public-query.test.js`：KH/FH 前缀拒绝、短时间戳不命中、完整编码可查、完整编码+错误手机号不命中、尾号必须配手机号、不得跨客户部分匹配、FH 需身份校验、openid 身份只能看本人、异常查询记录（含脱敏）、脱敏与字段收敛
- `tests/consumer-token.test.js`：正常签发/读回、篡改 payload/签名/畸形 Token 拒绝、过期拒绝、换密钥拒绝、后台 Token 不能当消费者身份、缺 Bearer 前缀返回空
- `tests/order-idempotency.test.js`：重复提交只建一单且返回原单号、并发重复提交合并、进程重启后按表内 `请求ID` 去重、通知失败仍返回成功并标 `待补发`、通知成功标 `已通知` 且可补发不建单、请求体 openid 被忽略、非法 request_id 拒绝
- `tests/data-isolation.test.js`：非生产不回落生产商城表、生产沿用既有表 ID、预览显式配置独立表、环境缺失/未知默认只读

`node --check` 对改动过的服务端与前端脚本全部通过；`scripts/security-check.js` 对线上站点基线检查 7 PASS / 0 FAIL / 2 SKIP（上传类需登录 token，未验证）。

## 六、本批未覆盖 / 风险

- 所有验证均为本机桩环境，未在 ECS 上跑过（P1-1 未开始，缺少 ECS 公网 IP、地域、Ubuntu 版本、配置、SSH 方式与安全组信息）
- 生产飞书订单表会在首个下单请求时自动新增 `请求ID`、`通知状态` 字段（与既有 `服务销售经理` 同一机制），需在发布窗口内确认表结构变更可接受
- 后台订单页面暂未展示 `通知状态`，补发依赖接口调用；界面入口可在下一批补
- 已登录用户（小程序）2 小时 Token 到期后需重新进入页面换取，未做静默续期（当前策略是 401 → 清 Token → 下次进入重登）

## 七、结论（A~F）

- **A. 公开订单查询安全问题是否已彻底修复？** 是。改为完整编码精确匹配 + 尾号必须配手机号 + FH 单号需身份校验 + 结果脱敏 + 失败统一空结果，并有 12 项本机接口验证与单元测试佐证。
- **B. 小程序身份验证是否已经不再信任客户端直接提交的 openid？** 是。openid 只从服务端验签 Token 读取，`?openid=` 与请求体 openid 均被忽略并记录。
- **C. 订单重复提交是否具备幂等保护？** 是。客户订单与商城订单均以 `request_id` 幂等，且通知失败不再影响下单结果。
- **D. 飞书数据是否具备独立可恢复备份？** 尚未。属于第二批 P0-5，未开始。
- **E. ECS 是否已实机部署并通过测试？** 尚未。属于第二批 P1-1，需先提供 ECS 基础信息与 SSH 凭据。
- **F. 当前是否达到正式 DNS 切换条件？** 否。P0-5 备份恢复、P1-1 ECS 实机部署、P1-2 OSS 接入、P1-3 文档统一、P1-4 内容栏目均未完成。
