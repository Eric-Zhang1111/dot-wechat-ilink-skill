# 关掉网页，继续用微信找 Dot

**v2.0.0-alpha.3 · 多媒体试用**　已有 alpha.2 请先[更新原来的 Worker](upgrade-v2.md)。已有 v1.8.0 可以继续使用原连接。

本版只处理本人发给微信 ClawBot 的新私聊。默认只开文字，可在授权页选择图片、语音和文档。

[部署到自己的 Cloudflare](https://deploy.workers.cloudflare.com/?url=https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v2-cloud)　·　[查看模板](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v2-cloud)　·　[安全说明](../SECURITY.md)

## 开始前

1. 打开网页版 [ChatGPT 插件](https://chatgpt.com/plugins)，确认能添加自定义 MCP 服务器。让原来的 Dot 确认能创建事件触发任务。缺少任一能力就先停在这里，单独授权 Cloudflare 无法补上。
2. 准备能使用 ClawBot 的微信、自己的 Cloudflare 和 Git 账号。建议在电脑浏览器操作，手机扫码。无需购买域名、安装命令行、提供模型 API Key 或给 Dot 终端权限。
3. **已有旧版时**，先确认是否要切换。切换前在原环境暂停旧收信器、关闭所有旧绑定页并停用对应任务。不要删除旧数据。V2 独立登录，可能使原登录失效，没有自动迁移或无损回退。无法停止旧端时请先保留旧版。

## 第一次连接

### 1. 部署自己的微信助手

点上方部署链接。确认导入本项目的 `v2-cloud`。已在 Cloudflare 实际打开此模板，表单会自动填入项目、数据库和构建命令。

| 部署页选项 | 建议操作 |
| --- | --- |
| Git account | 首次点 New GitHub connection 或 New GitLab connection，授权复制模板，勾选 Create private Git repository。副本的生产分支推送会触发部署，请限制写入权限。 |
| Project name | 保留 `dot-wechat-cloud`，重名时换个新名字。 |
| Select D1 database | 保留 Create new 和自动区域。默认数据库名为 `dot-wechat-private`，重名时换个新名字。不要复用已有数据库。 |
| Build command / Deploy command | 保留 `npm run build` 和 `npm run deploy`。 |
| Enable Preview builds | 试用期间建议关闭，避免无关分支触发预览构建。 |
| Protect with Cloudflare Access | 保持关闭。ChatGPT 需要通过 HTTPS 访问插件入口和授权发现接口，私聊操作由助手自身的 OAuth 保护。 |

在 `OWNER_KEY` 一栏，用密码管理器生成并保存一个全新的 **32 位随机字母数字串**。它是这台助手的管理密码。只填在 Cloudflare 的 Worker Secret 和自己核对过的部署页面，不要发给 Dot、项目作者或任何其他人。不要使用任何账号的登录密码、令牌或旧站点凭据。

确认部署后，打开该 Worker 的正式 `https://…workers.dev` 地址。应看到「用微信和你的 Dot 聊天」。如果导入错误、看到旧版、Hello World 或没有数据库选项，先停下。不要把密码填进陌生网页。

### 2. 在 ChatGPT 里连接一次

在助手页点「复制地址」。到 [ChatGPT 插件](https://chatgpt.com/plugins) 点「＋」，添加自定义 MCP 服务器。粘贴以 `/mcp` 结尾的地址，选 OAuth 自动发现，客户端 ID 和客户端密钥留空。按提示安装和连接。

确认授权页面和刚刚部署的 Worker **域名完全一致**。需要图片、语音和文件时，勾选「开启多媒体」。输入刚才保存的管理密码，点「允许连接」。同一个浏览器完成跳转。请勿将密码粘贴到 ChatGPT 聊天框。

### 3. 让原来的 Dot 接收消息

回助手页点「复制接入指令」，在原 Dot 私聊里选择刚安装的插件，粘贴发送。指令会要求 Dot 先检查有无重复任务，确认订阅 `wechat.message.received`，再显示绑定卡片。请核对事件任务的处理范围与刚才的授权一致。不要为多媒体重复建任务。

用手机微信扫卡片里的二维码，按微信提示确认。没有卡片时，展开助手页底部「管理多媒体、备用扫码和收信状态」，输入管理密码查看状态，确认已订阅后再点「生成微信二维码」。等页面显示已绑定再关闭。如果微信要求额外确认码，仅在本人的绑定界面输入。

## 多媒体能做什么

- **图片**　可把相邻图片和问题合并，一次最多看三张。原图超过 16 MiB 时仅在有可用缩略图的情况下尝试读取。
- **语音**　优先使用微信自带的转写。原声上限为 60 秒、3 MiB。部分 SILK 录音或没有听音能力的模型任务无法直接理解原声。没有转写且无法听音时应说明原因。
- **文件**　支持 PDF、DOCX、XLSX、PPTX、CSV、TSV、JSON，最大 20 MiB。UTF-8 文本 TXT、MD、LOG 最大 32 MiB。大文档可能分页，扫描件不保证能读出文字。
- **回复**　默认回文字。本人明确要求时可改回一份图片、文档、已生成的图片或 MP3、WAV 文件。音频以附件形式发送。生成工具及文件传递需当前 Dot 任务支持。模板中的大小上限不保证客户端、云端 CPU 和网络都能处理相同大小。

在助手页「设置图片、语音与文件」可查看状态和关闭多媒体。关闭会清除待答多媒体引用和转写，不会解除微信绑定。再次开启需在管理页先打开开关，再重新授权和刷新原插件。历史附件不补读。

## 怎么知道关页后真的能用？

关闭所有助手页、扫码卡片和 ChatGPT 页面。不要在聊天里手动让 Dot 查收。

1. 微信发「关页测试 A，请只回复 A 收到」。
2. 至少两分钟后再发「关页测试 B，请只回复 B 收到」。
3. 两条各得到一次对应回复，再记录大致延迟。只扫码成功、只看到订阅或只收到一次，都不足以证明连续收信。

如已开启多媒体，请再用[三条小测试](upgrade-v2.md#test)核对。

每分钟由 Cloudflare 触发一次后台任务，纯文字每轮最多查收 4 次，启用合并时最多 3 次，每次还可短暂等待相邻消息。已有长轮询可较快拿到消息。空档、微信网络、Cloudflare CPU 额度和 Dot 排队都可能增加延迟。新触发器生效可能需要几分钟。按各平台账号计量，不保证秒回、无限免费或免用量。

## 卡住了看这里

| 看到的情况 | 下一步 |
| --- | --- |
| 部署链接读不到模板，或只读了 main | 不要部署旧版。可在 GitHub 网页 Fork 本仓库，取消只复制 main，在自己的副本把默认分支设为 v2-cloud，再把部署链接中 `?url=` 后的内容换成自己仓库的根网址。若仍失败，请反馈导入阶段。 |
| 提示配置 OWNER_KEY | 先确认仓库副本确有 `cloud/index.mjs`、`wrangler.jsonc` 和 `DB`。在 Worker 设置中添加名为 `OWNER_KEY` 的 Secret 并重新部署。密码须为 24–128 个无空格可见 ASCII 字符，至少 8 种不同字符。勿填写普通明文变量。 |
| 找不到自定义服务器或事件任务 | 检查账号、工作区策略和原 Dot 可用能力。扫码无法解决这一步。不要转交旧站点凭据。 |
| 授权回跳失败 | 用同一浏览器重启插件连接，核对正式域名和 `/mcp`，允许该页面的 Cookie。不要手工拼接回调或反复提交旧表单。 |
| 显示还没有有效订阅 | 请原 Dot 检查插件连接及已有来信任务。若已经有另一个有效订阅，先核实归属，避免新建重复任务。 |
| 已绑定但没有回复 | 在助手页查看最近云端查收。没有新时间时核对 Worker 的每分钟 Cron、D1 和执行错误。已有查收时，让 Dot 核对最近收到、投递和回复的时间，先不要重发。 |
| 曾经能用，后来中断 | 先检查授权、订阅续期及微信登录。重新连接后核对或恢复原任务。有效的微信登录可继续使用。订阅由 ChatGPT 发起续订，不能靠收信器自行延长。 |

反馈只需提供卡住的步骤、可公开的错误短句、相对延迟和回复次数。请遮住网址、账号、消息正文、二维码、授权参数和密钥。

## 暂停和退出

- 临时停用可在助手页打开管理区点「暂停收信」。恢复后核对最近查收时间。已经在途的请求可能完成。
- 永久解除时，先在自己的页面「解除绑定」并二次确认，清除当前微信状态和本站授权。再在 ChatGPT 停用对应任务、断开插件，并在微信核对 ClawBot 授权。彻底停用还需在 Cloudflare 删除该专用触发器、Worker 和数据库，以停止后续资源消耗。各平台已有聊天和备份按各自规则保留。
- 不要在运行期间随意替换管理密码。它参与保护本机数据，直接覆盖可能导致原数据无法读取。怀疑泄露时先停用服务，再查看[安全说明](../SECURITY.md)。

## 这版做了什么

每人一份 Worker 和 D1。浏览器用于授权和绑定，关闭后由 Worker 直接向微信 iLink 查收。它向 ChatGPT 的已验证回调发送带签名的消息引用，Dot 用该引用读取相应的文字及获准的附件，向原私聊回复一次。微信状态在 Worker 内加密后保存在 D1，授权元数据另存。安装者控制的云环境会处理消息，原 Dot 和 ChatGPT 会收到用于回答的文字和获准的多媒体内容。

此版本不创建 ChatGPT Site，不接收旧站点凭据。旧版本的外部凭据部署步骤已停用。已有用户可参考[原站点收信方式](background.md)。v1.8 的主动提醒、独立交付和电脑派工未接入本次 V2 试用。

**本地验证范围**　使用实际打包产物、Cloudflare 本地运行时和本地 D1，测试了授权及刷新、订阅验证、扫码卡片和网页备选入口、两轮后台查收、去重、并发回复、暂停、撤销、恢复、解绑、原地升级及多媒体收发。微信以及 ChatGPT 回调均为测试替身。真实部署页已识别试用分支、D1 和密钥配置。尚未提交云端部署。跨账号授权、微信扫码、真实订阅续期、持续时延及免费额度仍需实测。

<details>
<summary>开发者复现</summary>

使用 Node.js 24，在仓库根目录运行。以下命令只做本地测试和模拟打包。

```sh
npm ci
npm test
npm run deploy -- --dry-run --outdir dist
node scripts/cloud-test.mjs --artifact --media --long
PATH="$PWD/node_modules/.bin:$PATH" NODE_PATH="$PWD/node_modules" node scripts/test.mjs --runtime
```

[部署按钮](https://developers.cloudflare.com/workers/platform/deploy-buttons/) · [Cron](https://developers.cloudflare.com/workers/configuration/cron-triggers/) · [Worker 限额](https://developers.cloudflare.com/workers/platform/limits/) · [ChatGPT 授权](https://developers.openai.com/plugins/build/auth) · [MCP 事件](https://developers.openai.com/plugins/build/mcp-events)

</details>
