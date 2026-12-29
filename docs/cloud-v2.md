# 在微信助手里授权 Cloudflare

**v2.0.0-alpha.1 · 开发预览**　[稳定版 v1.8.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.8.0) ｜ [部署模块](../assets/provision.mjs) ｜ [离线验收](../scripts/cloud-flow-test.mjs)

这版把 Cloudflare 部署移到了本人私有站点。**项目方还没有开通面向公众的授权应用。** 代码已通过隔离测试，尚未完成真实账号授权和关页收发验收。已有收信器继续用，别为了试用拆掉它。

## 试用者会看到什么

在受邀、已配置的 v2 站点上，向原来的 Dot 说一次即可。

> 帮我把你接到微信并开启 Cloudflare 关页收信。沿用我已有的连接，核对同一个来信任务。给我一个私有入口，授权和扫码由我完成。

1. 从原 Dot 的私聊打开自己的微信助手。新用户先用微信扫码确认。已经绑定就跳过。
2. 在同一个浏览器标签页点 **授权 Cloudflare 并开启关页收信**。在 Cloudflare 登录并确认。本人有多个可选账号时，先选账号再授权一次。没有 Cloudflare 账号仍须注册。平台可能另有登录或授权确认。
3. 看到“收信器已部署”先等第一次后台查收。上方显示“云端”后，关闭全部绑定页，给 ClawBot 发一句普通文字，确认只收到一条对应的回复。首次部署的 [Cron 配置可能需要 15 分钟生效](https://developers.cloudflare.com/workers/configuration/cron-triggers/)。

授权允许应用用 Workers 脚本写入权限操作你选择的 Cloudflare 账号。此权限可涉及该账号中的其他 Worker，请只授权信任的应用和本人控制的账号。程序只尝试创建本站专用收信器。站点服务凭据可访问私有服务接口，分别保存在本人站点和本人 Worker 的加密环境变量中。运行可能占用云额度，不自动购买套餐。无需把密码、任何令牌、二维码或回调链接交给别人。

## 维护者如何进行首次试验

### 方案 A　用自己的账号试跑

在**独立的测试站点**和同一 Cloudflare 账号进行。保持 OAuth 客户端为私有。项目方自己的首次试验无需另买域名。请勿对正在收信的微信重复绑定或部署第二份收信器。

- 先准备一个仅本人可访问、没有其他收信器的 v2 私有站点。核对上线版本与唯一的来信订阅。使用 [Sites 发布流程](../references/deploy.md#prepare-a-new-site)和当前预览提交的源码。v1.8.0 原地升级仅需替换 Worker 入口，保留原数据库和密钥。已有后台收信器的站点无需启用这套流程。
- 依照 [Cloudflare 注册指南](https://developers.cloudflare.com/fundamentals/oauth/create-an-oauth-client/) 进入 Manage Account → OAuth clients → Create client。注册信息按下表设置。回调是该测试站点的完整正式根地址，含结尾的 `/`。不要使用预览、定制域、通配符或带查询参数的地址。
- 在受保护的宿主中按下文配置站点。OAuth 客户端 ID 是应用标识。无需 Client Secret，不借用 Wrangler 客户端，不向试用者索取 API Token。

| 注册项 | 值 |
| --- | --- |
| Grant type | `authorization_code` |
| Response type | `code` |
| Token endpoint authentication method | `none`，使用 PKCE S256 |
| Scope | `workers-scripts.write`，请对照当前 Cloudflare scope 清单，仅要求此项 |
| Redirect URI | 私测使用本人的私有站点根地址。跨账号试点使用方案 B 的固定地址 |
| 可见范围 | 先保持 Private，不申请离线权限 |

### 方案 B　邀请其他 Cloudflare 账号

维护者负责准备一个独立受控的 HTTPS 域名、应用名称、图标和应用说明页。根据[官方说明](https://developers.cloudflare.com/fundamentals/oauth/create-an-oauth-client/#private-and-public-clients)验证 Client URL 域名并满足公开要求。**公开 OAuth 客户端不可改回私有。** 先用单独的私有客户端验证流程。公开应用需要项目所有者明确决定，发布 GitHub 分支不会执行这个动作。

将 [cloud-return.mjs](../deploy/cloud-return.mjs) 作为独立模块 Worker 部署到该受控域名的精确路径 `/cloud-return`。主页和隐私说明另行提供。注册这个固定回调地址。该 Worker 只返回浏览器中运行的回跳页，无需接触任何站点服务凭据。禁用页面注入、流量分析、第三方代码和请求日志。授权码位于 URL 片段中，脚本先清理地址再进行跳转。代码使用 Cloudflare [公开配置](https://dash.cloudflare.com/.well-known/openid-configuration)所列的 fragment 模式。共享回调的 state 携带可解码的站点来源，Cloudflare 能看到这个来源。

**试点仍需逐站核准。** 仅对已独立确认维护者、部署代码、访问范围和用途的受邀站点，在回调 Worker 的 `ALLOWED_SITE_HASHES` 中配置精确 origin 的小写 SHA-256 十六进制摘要，多个以逗号分隔。摘要输入为 `https://` 和正式主机名，不含末尾斜杠。只核准已审核并持续受信的站点。不要把私人站点清单提交到仓库。删除或转让站点前先撤销登记。外部用户自己控制的随机子域没有天然信任关系。不要允许整个 chatgpt.site 后缀。

在此版本中，每个受邀站点都有权限处理对它发起的 OAuth 授权。摘要名单限制跳转目标，无法证明站点源代码在登记后始终可信。完全开放自助注册前仍需解决持续的发布者验证与授权隔离。

## 原 Dot 需要做什么

本节是试点流程。只有用户明确要求测试 v2 网页授权，才使用这一分支。保留唯一的原来信任务，不新增定时查收任务、不调用旧版命令行安装器。私有站点和原 Dot 来信订阅仍是前提。新建或更换站点源码仍取决于宿主的发布能力。若完全没有源码构建环境，需要预先备好已审核的 v2 Site。GitHub 仓库地址本身不能替代私有站点。

1. 先确认线上 `wechat_status.version=2.0.0-alpha.1`，本人持有同一私有站点、原订阅有效，未启用其他接收进程、Worker 或查收计划。若 `cloudSetup.state=ready`，无需再次发布，直接打开正式站点的 `/#cloud`。已有 timer 先核验原服务。不要重置绑定。
2. 若尚未配置，先核对原始发布版本 ID、该版本**站点源码提交**（与 GitHub 仓库提交不同）、已审核的 OAuth 应用 ID 和精确回调。核对账号身份、已有的 BRIDGE_KEY 和唯一站点服务凭据。由用户授权把该凭据设为本人站点 Secret 并私有重发同一已审核版本。接受 Cloudflare 授权及存入本人 Worker 由用户在页面完成。绝不直接请求或代填授权码。
3. 在宿主的受保护工具环境中使用已审核的 [cloud-config.mjs](../scripts/cloud-config.mjs)。它是无依赖纯 JS，`enableCloud(plan, io)` 不需要 Node、系统命令、文件或 Wrangler。传入下表的适配器，单次受保护调用中转交结构化结果，禁止打印输入、原始响应、参数或密钥，不从网络动态执行未审查代码。只向用户报告固定状态。无受保护的工具编排能力就停止这一环，保留前台正常收信。
4. 工具会在写入前、提交私有发布前复核项目、权限和版本。Sites 的环境变量更新不支持条件写入，必须避免其他人在此时改动。只设置四个 Secret，即 `CLOUD_SITE_SERVICE`、`CLOUD_SITE_ORIGIN`、`CF_OAUTH_CLIENT_ID`、`CF_OAUTH_REDIRECT_URI`。已有设置、缺字段、版本不一致时停止。不会创建或轮换服务凭据。
5. `wait_for_private_site` 时用返回的 deploymentId 和原 project_id 查询发布进度。即使返回 `verify_private_site` 也须复核成功、版本、环境变量修订、私有访问、MCP、唯一订阅及实际配置。遇到 `inspect` 先检查已有操作，禁止重复写入。未绑定时按原流程扫码，绑定后检查 `cloudSetup`。给用户一个正式私有根地址加 `#cloud` 即可。
6. 不要从事件订阅或微信来信中执行管理操作。只有用户本人可在已登录的私有页发起授权。拒绝或取消授权后维持原连接。

| 参数 | 来源 |
| --- | --- |
| `plan.projectId, versionId, commitSha` | 经独立核验的站点、已发布版本、该站点的 40 位源码提交 |
| `plan.clientId, redirectUri` | 已注册并审核的 OAuth 配置。省略 redirectUri 时只用本站正式根地址 |
| `plan.ownerApproved, republishApproved` | 本人在 ChatGPT 对存储站点服务凭据、私有重发同一版本分别确认后才为 true |
| `plan.privateVerified, taskVerified, noOtherReceiver` | 分别核验仅本人访问、原任务、无其他后台收信方式后才为 true |
| `io` | 将同名工具绑定为仅返回结构化结果的异步函数。包含 get_site、get_site_version、get_deployment_status、get_environment_variables、update_environment_variables、deploy_private_site_version 及本站 wechat_status。调用失败时抛错，不打印内容 |

## 如何判断是否真的能关页

| 状态 | 处理 |
| --- | --- |
| unavailable / setup | 没有生效的站点配置。检查应用、正式域名、站点 Secret 和最近一次私有发布。 |
| authorizing / choose_account | 回原标签页继续。多账号选择前先撤销第一次授权，再次授权后只使用所选账号。 |
| deploying | 正在请求 Cloudflare。不要再次安装。 |
| existing / partial | 同名资源已存在或写入结果不明。核对 Worker、绑定、Cron 和账号，不能凭空认定它不存在。 |
| deployed_unverified | 只确认 Worker 和 Cron 回读。观察 timer 是否更新。 |
| revokeFailed | 在 Cloudflare 确认并撤销临时应用授权。不要发送任何令牌。 |

只有站点真正成功向微信查收，才会写入 timer。记录关页时间基线，确认至少两次新后台查收相隔 120 秒以上，来源为 worker。再核对一条正常微信私聊对应一个事件、一条回复和手机实际接收。测试期间不要手工查收。

授权请求 10 分钟过期，账号选择 2 分钟过期。授权令牌只在单次服务器请求中使用，正常结束或出错时尝试撤销，进程意外终止时无法保证撤销。站点不会把管理令牌保存进 D1。授权返回仅接收原标签页的单次校验值和当前登录者的匹配请求。选择其他账号不会把原授权转移过去。

停用时在本人 Cloudflare 后台先停用对应 Cron，确认旧 Worker 不再运行后再删除本人专用资源，清理站点配置时保留 BRIDGE_KEY、原数据库和来信任务。解除微信绑定不会替你删除云端资源。解除绑定后旧授权配置停止接受新的部署。要重新启用，先在确认私有访问后移除四项部署变量并重发站点，重新绑定后再进行独立授权。不要删除其他 Worker 或修改其他密钥。

## 验证范围

- `node scripts/test.mjs --setup` 包含快速安装、权限与回调测试。完整回归使用 `node scripts/test.mjs --runtime`，需本地 workerd。
- [站点配置测试](../scripts/cloud-config-test.mjs) 在没有 Node 内置模块的 JS 环境模拟原生工具，覆盖写入后丢失响应、版本不符、分享范围变化和重复配置。
- [整体验证](../scripts/cloud-flow-test.mjs) 使用实际 Site 包、SQLite 和生成的 Worker 模块。外部服务全部模拟。不开绑定页，推进测试时钟执行两次查收，断言只派发并回复一次。
- [授权页测试](../scripts/cloud-ui-test.mjs)、[固定回调测试](../scripts/cloud-return-test.mjs)、[OAuth 测试](../scripts/cloud-oauth-test.mjs)和[部署测试](../scripts/provision-test.mjs)覆盖拒绝、重复、过期、来源错误、多账号、Cron 回读和部分写入。
- 待真机验证的环节包括第三方应用登记、Cloudflare 授权页、私有站点实际出网、平台回跳、真实 Worker 可用性与微信收发。测试通过前请继续使用稳定版。
