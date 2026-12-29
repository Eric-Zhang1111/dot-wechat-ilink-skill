<p align="center">
  <img src="docs/connection.svg" width="246" alt="微信 ClawBot 通过 iLink 连接 ChatGPT Dot">
</p>

<h1 align="center">把 ChatGPT Dot 接进微信</h1>

<p align="center">
  聊天、看图、读文件，也能给电脑派任务，在微信收成果。<br>
  本人扫码绑定，独立私有部署，无需另配模型 API Key。
</p>

<p align="center">
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.5.0"><img alt="正式版 v1.5.0" src="https://img.shields.io/badge/stable-v1.5.0-09855e?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-536476?style=flat-square"></a>
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="#basic">开始使用</a> · <a href="#cloud">关页收信</a> · <a href="#features">全部功能</a> · <a href="#work">微信派工</a> · <a href="#upgrade">升级</a> · <a href="docs/verification.md">排障</a> · <a href="CHANGELOG.md">更新记录</a>
</p>

**[v1.5.0 正式版](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.5.0)**　现在可以在微信里让 Dot 分头调研，或让电脑上的 Codex 接着做已有项目。工作完成后，报告、压缩包、视频和音频可以直接发回原私聊。

**开发进展**　[连发合并修复与微信任务中心](#upgrade)已开放试用，默认安装仍为 v1.5.0。

<a id="basic"></a>

## 一句话安装

需要微信支持 **ClawBot**，ChatGPT 账号支持 **Dot、私有 Sites、插件和 MCP Events**。选一段复制到你想接入的 **Dot 私聊**。两种方式都安装 [v1.5.0 正式版](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.5.0)，指令已包含来信订阅。

### 基础接入 · 保持页面打开

适合先试用，无需其他云账号。关页或设备休眠后，可让 Dot 手动查收。

```text
请安装 dot-wechat-ilink-skill v1.5.0，把你接进我的微信，开启私聊文字自动回复。
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.5.0
读取此版本的 AGENTS.md 和 SKILL.md，部署或复用我的私有站点，订阅来信。
未绑定时给我扫码入口，需要本人授权时再叫我。
```

<a id="cloud"></a>

### 云端收信 · 关页后继续聊天

适合日常使用。Dot 需要能运行部署命令，你需要自己的 **Cloudflare** 账号。已有基础版也可以直接用这一段。

```text
请安装或升级到 dot-wechat-ilink-skill v1.5.0，开启关页后的微信私聊文字自动回复。
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.5.0
按此版本 AGENTS.md 和 SKILL.md 的进阶流程部署我的私有站点和 Cloudflare 收信器。
复用已有连接和任务。需要本人授权或扫码时再叫我，最后核对关页收信和微信回信。
```

[云端自动部署](references/deploy.md#optional-unattended-delivery)为实验功能。请确认使用自己的账号，并单独授权将私有站点的服务凭据保存为 Worker 加密 Secret。该凭据可调用站点服务接口。云资源和 ChatGPT 额度按各自账号计算。

### 扫码后，试发一条消息

1. 按提示批准插件权限，打开 Dot 提供的私有页面，用本人微信扫码确认。部分客户端支持在对话卡片里取码（实验）。绑定有效时跳过扫码。
2. 确认首页显示 **微信已绑定** 和 **已订阅**。基础模式保持页面打开。云端模式关闭所有绑定页，等 Dot 确认[后台持续查收](docs/verification.md#background)。
3. 在微信里给 ClawBot 发「请只回复蓝莓 739」。原私聊收到一次「蓝莓 739」就完成了。没收到先检查[订阅和收信状态](docs/verification.md#subscription)，避免重复建任务。

<a id="work"></a>

## 在微信里派工

先在 ChatGPT 向原来的 Dot [一次说明允许它做哪些事](docs/delivery.md)。可单独选择 Dot 内部子代理、电脑上的 Codex 项目、完工通知和文件交付。安装本身不会开放这些权限。

| 微信里这样说 | Dot 会怎么做 |
| --- | --- |
| `/dot 让三个子代理分别评估成本、工期和风险，最后给我一个建议。` | 仅使用 Dot 内部后台子代理。实际接单后汇报分工。不可用时停止并说明 |
| `让 Windows 上的 Codex 在日历项目修复导出空白页，跑完测试告诉我。` | 在已授权的项目派工，返回任务短号。支持已连接的 Windows 和 Mac，目标电脑需在线 |
| `A7 进度怎么样？` 或 `继续 A7，保留原来的页边距。` | 查询进度或继续原线程。已授权独立跟踪时，任务结束后另发一次结果 |
| `把 A7 新生成的报告、ZIP 和演示视频发给我。` | 拿到原件后逐一核对大小、格式和 SHA-256，通过后逐份发到本人微信 |

**主动交付支持 [21 种格式](docs/delivery.md#附件范围)**，包括 JPEG、PNG、10 种文档、受限 ZIP、MP4、MOV、WebM、MP3、M4A、WAV、OGG 和 FLAC。图片每张 **12 MiB**，其余每份 **20 MiB**。音视频以文件形式发送。仅有电脑路径时无法交付，需要跟踪流程能拿到原件。

[两条微信测试指令](docs/verification.md#v15) · [电脑权限](references/device-status.md) · [查看版本变化](CHANGELOG.md)

<a id="features"></a>

## 日常聊天与提醒

新安装默认只处理本人私聊文字。两种模式都支持以下设置。在私有页面打开 **进阶功能**，逐项勾选需要的权限并保存。需要扩大来信任务权限时，核对 **给 Dot 的授权说明**，复制到原来的 Dot 对话中确认。

| 功能 | 用法与边界 |
| --- | --- |
| 连续对话 | 等 Dot 回复后直接追问。最多记住同一私聊 6 轮已回复的纯文字问答，每条保留前 500 字符，24 小时过期，可随时清空 |
| 连发合并 | 同一轮内，3 秒内的短句或 5 秒内的附件与提问可合答。最多 6 条、共 3,500 字符。可开启「正在输入」提示，显示取决于微信 |
| [引用文字](references/quotes.md) | 引用自己或 Dot 的文字提问。微信只给编号时，可另开短期匹配。若既没有文字或摘要，也匹配不到编号，请粘贴原文 |
| [图片收发](docs/verification.md#images) | 每张最多 **12 MiB**。可读 JPEG、PNG 和部分静态 WebP、GIF，支持缩略图。实验性回图支持 JPEG、PNG |
| 多图一起看 | 开启图片、合并和「多图一起看」，一次选 2–3 张图，紧接着问「按顺序比较这几张」。同轮 5 秒内到达时可一起回答 |
| [生成图片](docs/verification.md#generated) | 开启图片和「生成图片回复」，再明确要求 Dot 画图。来信任务需有生图工具，并能把本次生成的图片作为附件发回 |
| 语音转写 | 使用微信随附的转写回答。只开启转写时，不下载录音 |
| [按需读取原声](references/audio.md) | WAV、MP3 和部分 PCM 需任务支持听音。PCM16 WAV 或 PCM 还能测时长、发声段和停顿。SILK 优先用转写，解码需另行授权 |
| [语音回复](references/voice-reply.md) · 实验 | 明确要求「用语音回答」。任务需能合成并发送 MP3 或 PCM16 WAV，微信里显示为文件。原声和语音回复均限 **60 秒、3 MiB** |
| [文档收发](references/deploy.md#file-limits-and-text-pages) | PDF、DOCX 每份最多 **20 MiB**。扩展格式支持 XLSX、PPTX 及 UTF-8 的 TXT、MD、LOG、CSV、TSV、JSON。文本可分页读取，扫描件建议发图片 |
| [主动提醒](references/deploy.md#owner-reminders) | 保存最多 5 个主题，先发一条新私聊，再在 ChatGPT 单独授权时间和内容。另开附件提醒和对应格式权限，可发送指定的[任务成果](docs/delivery.md) |
| 订阅与诊断 | 「收发记录」可查自动续订、到期时间、记忆条数、逐张读图、引用与发送状态。「功能测试」提供图片通道检查、示例文档和听音测试文件 |

每条来信或合并后的一组消息只回复一次，可选文字、图片、语音文件或文档。大文件请使用 ChatGPT 附件，内联数据和整份文档返回上限为 3 MiB。微信、任务与客户端还可能有[额外限制](docs/verification.md#sizes)。

<a id="upgrade"></a>

## 已经装过，怎么升级？

| 可选版本 | 适合谁 | 验证进度 |
| --- | --- | --- |
| [v1.6.0-rc.2 候选版](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/blob/46daa4ccafd3c3526fb278c9a7c7f436cb7c1604/README.md#upgrade) | 想解决连发三条却分别收到回复的问题。可查看每轮分组和附件回执 | 24 组离线测试通过，待微信复测 |
| [v1.7.0-preview.1 预览版](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/blob/5fb352cf47bdb7ec078e0dc5305e2319e93bdf33/README.md#upgrade) | 包含上述修复。可选用 `/tasks` 追踪新派工，或将连续对话记忆延长至 24 轮、7 天 | 27 组离线测试通过，待微信实测 |

**可以直接选一个版本升级。** 两个链接均附原地升级指令。任务中心和扩展记忆需要单独开启，切换记忆档位会清空旧记忆。以下指令用于稳定版。

从旧版、delivery-1 或 v1.5 候选版升级时，把这段话发给 **原来的 Dot**。[原地升级](references/deploy.md#existing-installations)会保留已保存的选项，新增权限默认关闭。

```text
请按 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.5.0
原地升级微信助手和私有站点到 v1.5.0。保留绑定、密钥、数据库、原订阅、提醒任务和已有收信器。
核对 wechat_status.version 为 1.5.0，检查可用工具并给我设置页。
确认 outputSupport=delivery-1、21 种主动附件及原派工权限。不要另建任务或补发旧消息。
```

<a id="muse"></a>
<a id="verification"></a>

## 常见问题

<details>
<summary>/dot 会扣 ChatGPT 或 Codex 的额度吗？</summary>

按 [OpenAI 用量说明](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits)，Dot 自己承担的工作目前不扣两者共享额度。另行启动的 ChatGPT 或 Codex 任务会计入。`/dot` 是给原 Dot 的执行限制，站点看不到实际扣量。请用原 Dot 的活动记录核对执行方。

</details>

<details>
<summary>为什么 Muse 扫码后可以直接关页？Dot 每小时只能回复两次吗？</summary>

[Muse](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill/blob/369a9061897c60ad459dc9deecf831251b1ea07c/SKILL.md#L74-L82) 通过运行环境中的后台任务查收微信。本项目由页面或云端收信器触发私有站点查收微信 iLink 消息，再由 MCP Events 唤醒 Dot。云端收信器每分钟启动一轮，轮内可以连续查收多次。空轮询无需唤醒模型。

项目没有每小时两次的回复上限，也没有给提醒设置四小时截止线。微信可能拒绝旧会话，平台调度和任务额度也会影响回复。ChatGPT 发起[自动续订](references/deploy.md#automatic-subscription-renewal)，订阅到期后请让原来的 Dot 核对已有任务。

</details>

<details>
<summary>微信里的 Dot 能查看我授权过的电脑吗？</summary>

微信助手没有内置电脑访问功能。来信任务能否查询电脑状态，取决于该任务能否调用已授权的只读状态来源，以及你是否在 ChatGPT 明确允许将指定信息发回本人微信。详见[电脑状态与任务权限](references/device-status.md)。

</details>

<details>
<summary>怎样判断收发是否成功？</summary>

在「收发记录」核对时间和结果。微信接口接受发送后，还要在手机上核对回复、图片或文件。结果不明时不要重发。[逐项验收](docs/verification.md#v15)列出了真机测试方法和模拟测试范围。

</details>

## 隐私与停用

只处理本人发给 ClawBot 的新私聊。项目不读取其他聊天、群聊、通讯录或朋友圈。事件只携带消息编号。登录凭据和待回复内容在个人站点加密保存，发送成功后移除待回复内容，未回复内容在 24 小时后过期。

连续对话与引用匹配分别授权。引用索引最多保存 32 条新文字片段，每条 500 字符，24 小时过期。暂停收信会清空两项缓存。请勿公开私有页面、登录二维码、验证码或令牌。

[安全说明](SECURITY.md) · [停用并解绑](docs/verification.md#disconnect) · [部署指南](references/deploy.md) · [反馈问题](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

<details>
<summary>开发与离线测试</summary>

使用 Node.js 22.13 或更新版本，无需登录微信。

```bash
git clone --branch v1.5.0 --depth 1 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/doctor.mjs
node scripts/test.mjs
```

[安装流程](AGENTS.md) · [Skill 定义](SKILL.md) · [微信与 MCP 实现](assets/bridge.mjs)

</details>

## 致谢与许可

灵感来自 [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill)。感谢 [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge)、[Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) 和 [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) 分享接入经验。

独立社区项目，与微信、腾讯及 OpenAI 无隶属关系。原创代码采用 [MIT](LICENSE) 许可。二维码组件另见 [MIT 声明](references/qr-mit.txt) 和 [Apache 2.0](references/qr-apache.txt)。
