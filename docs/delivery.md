# 微信派工与文件交付

[首页](../README.md) · [English](#english) · [稳定版 v1.6.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.6.0) · [两条微信验收指令](verification.md#v15)

在微信里让原来的 Dot 分头调研，或让已授权电脑上的 Codex 接着做已有项目。你可以查进度，也可以让 Dot 在任务结束后单独发来简报和文件。**派工、完成通知和文件交付都需要事先在 ChatGPT 授权。** 安装或升级不会打开电脑权限，也不会增加平台尚未提供的工具。

## 先选执行方式

| 在本人微信里说 | 谁来做 | 需要什么 |
| --- | --- | --- |
| `/dot 用两个子代理分别查公开资料、核对出处，合成一页摘要。` | 当前 Dot 内部的后台子代理 | 微信来信任务能调用这些代理。不可用时说明情况，禁止改派 Work、Codex 或电脑 |
| `让 Windows 上的 Codex 在日历项目修复导出空白页，跑本地测试。` | 指定电脑的已有项目内新任务 | 已连接的电脑在线、项目唯一、具备对应授权 |
| `继续任务 T42AF09，保留原布局，只改打印页边距。` | 原电脑、原线程的新一轮运行 | 能查到短号对应的原生任务。查不到时先询问 |
| `T42AF09 进度如何？` | 原 Dot 查询执行记录 | 读取最新状态，不重跑 |
| `把 T42AF09 这次生成的 PDF 和演示 MP4 发给我。` | 独立获准的完成跟踪流程 | 对应格式已获准且该流程能拿到原件 |

`/dot` 是本项目的微信文字约定。也可写「只用 Dot 子代理」。站点在完整、独立的新文字开头识别到这些表达时，返回 `routeHint=dot_background_only`。若文字混入语音，请另发一条独立的文字指令。执行限制要由原 Dot 的任务遵守。此标记不授予权限，不能从站点层面封锁其他产品，也不能证明用了几个代理。

**额度**　按 [OpenAI 当前说明](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits)，Dot 自己承担的工作目前不扣 ChatGPT 与 Codex 共享额度，另行创建的 ChatGPT 或 Codex 任务会计入。后台子代理和新建 Work 线程是[不同的执行方式](https://learn.chatgpt.com/docs/dots/tasks-and-memory)。本站看不到实际扣量，账号仍受各自限制。

<a id="tasks"></a>

## 微信任务中心 · v1.7 预览

[升级](../README.md#upgrade)后，在私有页面 **进阶功能 → 任务与提醒** 开启「微信任务中心」。点「保存设置」，核对页内变更后点「确认保存」。确认「已保存」显示任务中心已开。复制页面生成的「给 Dot 的授权说明」，或只把以下文字发给 ChatGPT 中原来的 Dot。

```text
请核对 v1.7.0-preview.2 和 taskCenter，按 references/project-work.md 更新原微信来信任务。
我授权你记录本人微信新派工。仅在已有派工权限、单条新纯文字 taskEligible 且原生任务真实受理后，
用当前 ref 在回复前调用 wechat_task_update 登记，回复短号。
只有已授权的原跟踪流程可私下保管 token 并按原生记录更新。勿泄露凭据、标题、路径或原始编号。
/tasks、/task 短号和进度提问先查 wechat_tasks，再核对原生记录。只查询，不派工、不重发。
不新增订阅或跟踪任务，不扩大电脑、派工和发件权限。请读回核对。
```

- 在微信发 `/tasks` 查看最近登记的任务，或问「哪些任务还在跑？」。不会扫描已有电脑项目。
- 发 `/task T42AF09` 查某项任务，用开工回复里的实际短号替换示例。原生记录不可用时，只能看到最近登记的状态和时间。
- 本站为当前绑定加密保留最多 50 条、每条最多 30 天。清空或关闭会删除本站记录，原生任务继续运行。[登记、更新与清除规则](../references/project-work.md#task-center)

## 在原来的 Dot 中一次设置

先按[首页](../README.md#basic)接好本人微信，已有用户可[原地升级](../README.md#upgrade)。只聊天可以跳过本节。下面三段按需选择，均发给 **ChatGPT 中原来的 Dot**。请先替换示例中的设备、项目、提醒主题和文件范围。

### 1. 只用 Dot 子代理

```text
请核对原微信助手当前版本和工具，沿用已安装的 v1.6.0 正式版或 v1.7.0-preview.2 预览版。
在同一版本阅读 AGENTS.md、SKILL.md 和 references/project-work.md。
保留密钥、绑定、收信器、订阅和已有权限。需要升级时另行确认。
我授权本人微信新私聊明确派工时使用你自己的后台子代理，直到我撤销。
收到 /dot 或“只用 Dot 子代理”时，限你的内部代理，不得转交 ChatGPT Work、Codex 或电脑。
无法确认执行来源时直接说明。实际接单后用原消息回复短号和分工，允许我查进度和结果。
保存并读回原任务，检查 outputSupport=delivery-1 和实际可用工具。不要另建订阅或测试任务。
```

### 2. 可选 · 电脑上的 Codex 项目

在 ChatGPT 桌面版的原 Dot 个人资料中查看 **Computers**，核对目标设备的权限。需要在本机工作时保持电脑在线、ChatGPT 运行。详见[设备范围](../references/device-status.md)和[官方操作示例](https://developers.openai.com/training/walkthroughs/dots/work-and-codex)。

```text
在原任务中追加以下持续授权，直到我撤销。
本人微信明确要求时，可让已连接的 Windows 在已有的“日历”项目创建或续办 Codex 任务，
读取、修改该项目常规代码、构建、跑本地测试和查询进度。保留未提交改动。
同名项目或会话不明确时在微信问我。保留高风险审批，禁止自行发布、付费或向其他人发件。
保留 /dot 只用内部子代理的规则，读回核对，不要另建订阅。
```

想覆盖所有已授权设备时可明确指定「所有已授权电脑上可访问的现有 Codex 项目」，每次只进入当前任务点名的项目。仅查看在线状态可用[只读方案](../references/device-status.md)。

### 3. 可选 · 完成通知和文件

在私有页面 **进阶功能 → 任务与提醒**（旧版为「主动提醒」）保存允许的主题，开启主动附件和对应的图片、文档权限。ZIP、音视频及扩展文档需开启 **扩展文档格式**。首次设置、变更主题或恢复后发一条新私聊。以下示例使用「项目进度」，请与页面完全一致。

```text
我授权沿用已有独立跟踪流程，直到撤销。仅跟踪本人明确委派的微信任务。
真实受理后，用原微信消息回复短号。确认本轮完成、失败或取消后，
按“项目进度”向本人绑定微信发一次独立简报。每份文件只发一次。
只交付本轮我明确要求的非敏感新成果，允许图片、文档、普通 ZIP、视频和音频。
电脑成果先验证原件，交接失败要说明。只用 Dot 时，不得另建 Work 或 Codex 任务。
没有独立跟踪能力时只保留按需查询。保留已有功能和审批，核对后告诉我哪些已生效。
```

启动回复需要真实受理回执。完成通知依赖原 Dot 能持续跟踪本轮任务，间隔由平台与现有配置决定。没有通用的即时回调保证。多次查询不会再次推送结果。

## 附件范围

| 类型 | 支持的主动附件 | 每份上限 |
| --- | --- | --- |
| 图片 | JPEG、PNG | 12 MiB |
| 文档 | PDF、DOCX、XLSX、PPTX、TXT、MD、LOG、CSV、TSV、JSON | 20 MiB |
| 压缩包 | 普通 ZIP，存储或 Deflate。仅限表内支持的非压缩包成果 | 20 MiB |
| 视频 | MP4、MOV、WebM | 20 MiB |
| 音频 | MP3、M4A、WAV、OGG、FLAC | 20 MiB |

ZIP 最多 128 个条目，累计展开不超过 24 MiB。拒绝加密、嵌套压缩包、ZIP64、可执行文件、链接及异常路径。仅支持部分常见编码和容器结构。新格式按**文件**发送，不保证手机内联播放。原语音回复、来信读取和原消息回复的权限及限制保持不变。平台、微信和客户端还可能另有限制。

## 电脑生成后，怎样送到微信

1. 让电脑任务列出本次点名的最终成果、字节数和 SHA-256。下面的本地脚本可生成清单，不上传文件。
2. 优先让已授权的跟踪流程在能读取原件的电脑使用附件工具，或通过平台支持的私有文件交接把原件交给 Dot。只有路径或清单时停止。不要公开网盘、粘贴密钥或给整台电脑部署转发服务。
3. 让跟踪流程调用 `wechat_check_output` 核对格式、长度和源文件 SHA-256。预检不发消息。确认后用相同文件、散列及唯一编号调用 `wechat_notify_media`。一份文件一次。结果不确定时不要换编号重发。

```sh
node /path/to/scripts/collect-output.mjs out/report.pdf out/demo.mp4
```

以上命令从项目根运行。清单只能辅助核对。涉及客户资料、私密文件、源码或第三方数据时，回 ChatGPT 明确审核交付范围。

## 验证和停用

- 核对 `wechat_status.outputSupport` 为 `delivery-1`，`outboundFormats` 列出当前格式。该值取决于当前权限。若工具列表仍是旧版，让原 Dot 刷新工具后再核对。无需重新扫码或订阅。
- `outputHistory` 最多保留最近 12 条主动附件记录，包含时间、阶段及可用的格式和校验标志。`verified:true` 表示文件与提交的 SHA-256 相符，`stage:accepted` 表示微信接口接受请求。此记录不含任务号、设备、路径、文件名、散列或手机打开情况。
- 按[收发记录说明](verification.md#v16)步骤，单独核对 `outbound.textReminder` 和 `outbound.mediaReminder`。主动附件上传时，同一绑定的新私聊可以更新会话凭据。收件人、任务和文件保持不变。
- **v1.5 子代理实测**　根据测试者转述的原 Dot 完成报告，3 个内部子代理并行执行，未另开 Work 或 Codex。站点无法独立核实代理记录，本次实际用量未知。
- **v1.5 文件实测**　9 种新增格式已通过私有站点预检。ZIP、MP4、WAV 各有一次 SHA-256 校验通过且获微信接口接受的记录。测试者另在手机确认 ZIP 解压内容正确、视频按红绿蓝播放、音频有两声提示。详见[分步验收](verification.md#v15)。
- 在 ChatGPT 对原 Dot 说「关闭微信派工和交付，保留普通聊天」。停止接新任务和后续发件。若还需取消运行中的任务或撤销电脑访问，请分别明确指出。

<a id="english"></a>

## English

Both [stable v1.6.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.6.0) and [v1.7.0-preview.2](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.7.0) support optional project work and file delivery. Ask the original Dot in ChatGPT to review the installed revision and verify its version and `outputSupport=delivery-1`. Keep the existing binding, receiver, subscription and approvals. Authorize each workflow separately in ChatGPT.

- **Dot only.** Authorize internal agents once. Send `/dot Have two internal agents research the options and check the sources.` If unavailable, stop without switching to Work or Codex. [Usage rules](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits) depend on where work runs.
- **Task center (v1.7 preview).** Enable 微信任务中心 under 进阶功能 → 任务与提醒. Approve the [tracking rules](../references/project-work.md#task-center) with the original Dot. Send `/tasks`, ask which jobs are running or use `/task T42AF09` with a real job ID. Dot checks the index first, then the native task if authorized. No project scan or new dispatch. The encrypted index holds up to 50 entries for 30 days each. Clearing or disabling it leaves native work running.
- **Connected computer.** Separately authorize selected existing Codex projects and operations. Ask for a new run or identify the exact thread to resume. Check progress using the short job ID.
- **Delivery.** Approve a specific topic, triggers, outputs and the bound owner as sole recipient. After a real acceptance, reply once to the initial message. Use independent authorized tracking for one terminal report. Verify the actual file against the source SHA-256 before sending. A computer path alone cannot transfer files.
- **Limits.** JPEG and PNG up to 12 MiB. Supported documents, restricted ZIP, MP4, MOV, WebM, MP3, M4A, WAV, OGG and FLAC up to 20 MiB each. Audio and video travel as files. Revoke project work and delivery in the original Dot chat.
- **v1.5 live tests.** A tester relayed Dot’s completion report of three internal agents running in parallel with no separate Work or Codex task. Actual usage is unknown. The Site cannot independently verify agent counts, usage or the source computer. WeChat accepted one ZIP, one MP4 and one WAV, each matching its supplied SHA-256. The tester separately confirmed the extracted text, red-green-blue video sequence and two audio tones on the phone.
