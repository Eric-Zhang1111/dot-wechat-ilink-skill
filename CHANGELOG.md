# 更新记录

[简体中文](README.md) · [English](README.en.md) · [测试与排障](docs/verification.md)

## 试用版 · 2026-12-29

- [v1.7.0-preview.1](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/blob/5fb352cf47bdb7ec078e0dc5305e2319e93bdf33/docs/verification.md#v17)　微信任务中心和可选的 24 轮、7 天记忆。已包含 RC2 的修复，可直接从 v1.5.0 或 v1.6.0-rc.1 升级。
- [v1.6.0-rc.2](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/blob/46daa4ccafd3c3526fb278c9a7c7f436cb7c1604/docs/verification.md#v16)　修复 RC1 在短句连发期间过早结束合并的问题。针对空页、重复游标和间隔两秒的三条消息完成离线回归。微信端连发效果仍待复测，主动附件并发仅做过离线验证。

## [v1.5.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.5.0) · 2026-12-28

### 微信派工与成果交付

- 新增 [派工配置和示例](docs/delivery.md)。用 `/dot` 指定 Dot 内部后台子代理。由原 Dot 汇总实际分工，无法调用时停止。语音与文字混在同一条来信时，要求单独发文字再派工。
- 本人授权后，可以选择已连接电脑上的现有 Codex 项目、续办线程、查进度和结果。独立跟踪可在任务结束后另发一次通知。
- 主动交付从 12 种格式扩展到 21 种。新增受限 ZIP、MP4、MOV、WebM、MP3、M4A、WAV、OGG、FLAC。每份新格式最多 20 MiB。
- 支持在电脑生成成果清单、发送前预检及发送时复核原件 SHA-256。私有站点仅为最近 12 次主动附件处理保留时间、阶段、格式和校验状态。
- [原地升级](README.md#upgrade)兼容 v1.4.0、delivery-1 及 v1.5.0-rc.1。保留绑定、订阅和既有授权。新权限须由本人明确开启。

### 验证范围

24 套测试通过，包含两个 Worker 运行时、170 项交付检查和 131 项 ZIP 检查。[微信实测](docs/verification.md#v15)使用带 delivery-1 的私有站点。测试者转述原 Dot 报告，三个内部子代理并行，未另开 Work 或 Codex。站点无法独立核实代理活动和实际扣量。ZIP、MP4、WAV 分别通过校验，微信接口各接受一次，手机端确认解压内容、视频与音频正常。其他新增格式完成预检和模拟发送。

## [v1.4.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.4.0) · 2026-12-28

从 v1.2 正式版或 v1.3、v1.4 预览版[原地升级](README.md#upgrade)。保留已绑定的微信、原来信任务和收信器，按需开启新增能力。

- **聊天** · 连续对话可保留最近 6 轮新纯文字问答，24 小时过期。支持短句合并、正在输入提示和引用文字。修复空白项阻断索引、重复的局部编号使整条消息失去匹配的问题。引用只在提供原文或编号可核实时生效。
- **图片和文档** · 可比较同轮最多 3 张图片，支持任务生图后回传。图片和文档的传输上限分别为 12 MiB 和 20 MiB。支持表格、演示文稿和分页文本。
- **语音** · 支持微信随附转写、按需读取原声和波形测量。有语音合成能力的任务可回复 MP3 或 PCM16 WAV 文件。
- **运行与诊断** · 支持前台与云端两种接入、订阅刷新记录、逐张读图和对话历史回执、附件发送故障分类。包含[电脑状态的权限检查方法](references/device-status.md)，不会自动启用设备访问。
- [发布验证](docs/verification.md#v14)包括 20 套测试。引用、语音文件、原声理解、生成图片和云端部署有平台或客户端条件，详见[功能表](README.md#features)。

## [1.4.0-preview.2](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.4.0) · 预览版

- 按来信顺序排列对话记忆，修复回复先后次序不同造成的错位。
- 多图合并能跳过末尾的重复消息和一次只有游标推进的空批次。缺图保留原位置，避免误认第二张为第一张。
- [引用](references/quotes.md)兼容只有外层内容项带时间的来信，以及同一消息中的多段纯文字。只按可核实的原文或编号匹配。
- 修复大附件上传时过早判断写入失败的问题。区分超时、网络、写入和 HTTP 错误，发送结果不明时不重发。
- 「收发记录」显示返回的记忆条数、多图各位置的读取结果和引用记录版本。[20 套检查](docs/verification.md#v14)覆盖上述改动。原地升级保留已保存的权限和任务。

## [1.4.0-preview.1](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/4c7be47ce6272433078fdd0194500df176f785bd) · 预览版

- 私有页面把绑定和收信状态放在首屏。进阶功能、收发记录、测试工具、连接管理与帮助分开显示。授权说明仅根据已保存的选项生成。
- 按需开启连续对话记忆，同一私聊加密保留最多 6 轮新纯文字问答，每条 500 字符以内，最长 24 小时，可清空。
- 多图合并支持同一轮 5 秒内最多 3 张照片和提问，按顺序读取，共用一次回复。
- 新增 [语音文件回复](references/voice-reply.md)。仅在明确要求时尝试发送当前任务合成的 MP3 或 PCM16 WAV。支持 [WAV/PCM 发声段与停顿测量](references/audio.md)。
- 修复[引用只携带编号时被当成非文字](references/quotes.md)的问题。多处引用冲突或选段无法验证时保留缺失说明。
- 记录平台续订次数、刷新时间与到期时间。部分临时验证失败重试一次。修复取消或解绑时迟到的回调影响新订阅的问题。
- 新增的三项权限默认关闭。[本版验收](docs/verification.md#v14)覆盖 19 套自动化测试。真实收发与平台跨期续订需另行核验。

## [1.3.0-preview.2](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.3.0) · 预览版

- 改进[引用文字](docs/verification.md#quotes)处理，区分原文、摘要、选段和缺失原因。微信只提供编号时，可用短期匹配功能查询同一私聊里的新文字。最多 32 条，每条 500 字符，24 小时过期，关闭时清除。
- 图片传输上限从 8 MiB 提高到 12 MiB，文档从 10 MiB 提高到 20 MiB。支持分块解密文档、固定长度流式上传大附件和分块验证大型纯文本。内联输入、完整文档资源仍限 3 MiB，Office 解压预算不变。已用模拟网络在 Worker 运行时验证两个传输上限。[限制与验收](docs/verification.md#sizes)
- 新增[生成图片回复](docs/verification.md#generated)。当来信任务能生成图片并提供本轮实际文件时，可向原消息回复一张 PNG 或 JPEG。需同时开启图片权限。
- 新增[原声读取](docs/verification.md#audio)，支持部分 WAV、MP3 和格式参数明确的 PCM。音频限 3 MiB 和 60 秒。SILK 仅作为资源提供给另行授权的[本地转换流程](references/audio.md)。
- 设置页按已保存的新功能生成可复制的任务说明。支持在本机生成随机敲击声 WAV 盲测。18 套测试通过，含 43 个模拟收发场景。
- 短期匹配、原声和生成回图默认关闭。原有设置与订阅保留。后续一个账号确认收到了生成图片，引用仍失败，任务未能直接听音。[当时的正式版 v1.2.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.2.0)。

## [1.3.0-preview.1](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/4efce0ffdbdd484dcdd9949472d2d0016a0c7ef5) · 上一版预览

- 图片上限提高到每张 8 MiB。来图新增部分静态 WebP 和 GIF，支持优先读取缩略图。回复仍限 JPEG 和 PNG。
- 文档上限提高到每份 10 MiB。文本每页最多 12,000 个字符，可按返回的偏移量继续读取。较大 PDF 尝试提取简单文字层。超过 3 MiB 的发送请使用 ChatGPT 文件附件，内联输入和完整文档资源仍限 3 MiB。
- 在文档权限上增加独立的扩展格式开关，支持 XLSX、PPTX 和 UTF-8 的 TXT、MD、LOG、CSV、TSV、JSON。私有页面新增表格和幻灯片示例。
- 对已授权、已识别且声明超限的文档，仅保留超限提示，允许按原消息提醒拆分。过大的图片没有可用预览时报告 `image_size`。
- 可选读取微信随新消息提供的引用文字，最多 500 个字符。可选在自动任务接收事件后请求微信显示「正在输入」。扩展格式、引用和输入状态均默认关闭。
- 回复附件时，若用户在发送前关闭了原消息的语音、文档或图片权限，后续传输会停止。主动附件预留发送时再次核对授权。订阅回调返回 410 时尝试取消输入状态。
- 16 套测试通过，含 38 个模拟收发场景和两套 Worker 运行测试。
- 后续一位用户反馈，试过的新功能中只有引用文字未成功。该反馈未逐项覆盖所有格式和容量边界。

## [v1.2.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.2.0) · 2026-12-27

- 已在一个真实账号上验证图文合并、微信语音转写和文档读取。支持按原消息回复 PDF 或 DOCX，以及本人授权的单份附件提醒。一个账号已在微信收到并打开文档回复。主动附件已通过模拟测试，尚待真机收件验收。
- 修复附件在准备阶段失败后仍显示旧回执的问题。单独显示附件提醒状态，兼容缺省文件名和通用 MIME，并保留文件内容校验、按主题去重和不自动重试。
- 新增收信诊断和[安装助手](references/deploy.md#installation-helper)。云端最近完成查收时，打开的页面只刷新状态。后台长时间没有响应时，前台可以接手。
- 15 套测试通过，含 29 个集成场景。[升级和真机验证](docs/verification.md#v12)无需重建仍有效的绑定。

## [1.2.0-preview.1](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.2.0) · 2026-12-27

- 私聊图片或文档可和相邻文字合并，共用一次回复。启用语音后可用微信提供的转写文字，不下载录音。
- 增加 PDF 和 DOCX 收发、私有页测试文件、指定图片或文档提醒。新权限默认关闭。文字和附件提醒共用去重记录。
- 收信诊断区分前台查收、云端成功查收、后台长时间无响应、微信登录、队列和事件投递问题。云端正常时，页面不再竞争查收。
- 提供只读安装检查和可重复执行的安装脚本。已有原版站点只替换 Worker，定制项目需核对。打开页面后 90 秒内收到订阅确认也可自动出码。
- [预览版验收](docs/verification.md#v12)列出本地覆盖范围和真机步骤。正式版仍为 v1.1.0。

## [v1.1.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.1.0) · 2026-12-27

### 本次更新

- 支持微信私聊看图、按原消息回图、连续短句合并和指定主题的主动提醒。三项进阶设置默认关闭。文字与图片共用一次回复机会。
- 提醒只发给本人。移除项目原有的 4 小时窗口和每小时 3 次上限。仍需在 ChatGPT 授权具体任务，微信可能拒绝过期的会话。
- 基础安装会一并检查来信订阅。支持的客户端可以试用对话内扫码卡片。需要关页后继续收信时，可选用自己账号下的 Cloudflare Worker。
- 私有页和 `wechat_status` 分别记录最近一次文字回复、图片回复和主动提醒的时间与结果。遇到矛盾回执或发送超时，不自动重发。自测图上传和回读分开报告。

### 实测与升级

在一个真实账号上读取了微信原图并完成连发合并。收件人确认收到主动提醒，且能打开 Dot 回复的图片。回图和对话内扫码仍为实验功能，隔夜送达待验证。固定测试图上传后立即回读可能返回 HTTP 400，[请单独核对实际回图](docs/verification.md#outbound)。

[原地升级](references/deploy.md#existing-installations)会沿用已有站点、绑定、数据库、密钥、订阅和收信器。绑定有效时无需重扫。旧版本的发送总数不会拆分为各类记录。

## [1.1.0-preview.3](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/wechat-features#preview) · 隔夜提醒与图片诊断

- 移除主动提醒的本地 4 小时窗口和每小时 3 次上限，保留本人授权、主题限制和重复发送保护。是否送达仍取决于具体任务和微信。
- 改进手机照片读取，增加分阶段错误信息和缩略图回退。已在真实私聊读取到原图。测试图上传后直接回读仍可能返回 HTTP 400，回图需要单独验收。
- 已通过 14 组离线集成测试。[查看预览版测试说明](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/blob/8d738cacc17a27b21b2d734b4f41e7a737022cca/docs/verification.md#preview)。预览期间主分支仍使用原有文字收发版本。

## [1.1.0-preview.2](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/wechat-features#preview) · 独立预览分支

- 新增对话内扫码卡片，私有页面可继续用于绑定和额外验证。
- 可选开启私聊图片、连续短句合并和本人指定主题的提醒。已有用户可在原站点升级，保留微信绑定和云端收信器。
- 通过 11 组离线集成测试、本地 Worker 测试与旧版升级模拟。尚待[真机验证](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/blob/28d2bb9f15477ae99eba0072a41e2103373522ad/docs/verification.md#preview)。主分支的文字收发逻辑保持不变。

## 主分支 · 基础与进阶安装

- 首页分别提供基础接入和进阶云端收信指令，并说明 Muse 后台任务与 Dot 事件订阅各负责什么。
- 增加[进阶部署助手](scripts/cloud-setup.mjs)，核对私有站点、目标云账号和已有收信器。预检通过并取得授权后，才能创建新的收信器。
- 将部署完成、后台持续查收和微信实际收到回复分开验证。已有用户保留原绑定与订阅。

## 主分支 · 可选后台收信更新

- 独立 Cloudflare Worker 每分钟启动一轮连续查收，兼容已有的 0.1.1 和 1.0.0 站点。
- 修复旧版定时器的 Workers 兼容日期，保留拒绝重定向的检查。已按旧配置部署的用户请[更新后台程序](references/deploy.md#runtime-compatibility)。
- 安装与来信订阅在同一次请求中处理。自动出码页面单独在 [v1.1 预览分支](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/one-step-setup) 测试。

## [v1.0.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.0.0) · 2026-12-27

首个正式版支持本人给微信 ClawBot 发文字，由已有的 ChatGPT Dot 在原私聊回复。默认保持私有页面打开。手动查收也可用，关页后的定时收信仍属实验功能。

### 相比 0.1.1

- 按消息编号读取时，传入空值或未知编号会返回空列表。手动查看收件箱仍然可用。
- 绑定页增加了核对已有订阅和处理队列已满的提示。
- 新增 7 组离线测试，覆盖服务重启、事件重试、并发回复、订阅续期、退订重订和过期处理。

### 已有用户

能正常收发的 0.1.1 站点可以继续使用。更新仓库不会改变你的私有站点。需要升级时，让 Dot 在原项目中保留数据库、密钥和订阅，再核对版本与收发状态。无需重建数据库或重新扫码。[查看升级步骤](references/deploy.md#existing-installations)

## 0.1.1

- 修复连接器回调域名校验，增加脱敏的订阅诊断。
- 新订阅不再自动重放此前已入库的待回复消息。

## 0.1.0

- 提供私有站点模板、微信扫码绑定、本人私聊文字收发和可选定时器。
