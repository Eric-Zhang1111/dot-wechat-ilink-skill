<p align="center">
  <img src="docs/connection.svg" width="246" alt="微信 ClawBot 通过 iLink 连接 ChatGPT Dot">
</p>

<h1 align="center">把 ChatGPT Dot 接进微信</h1>

<p align="center">
  聊天、看图、读文件，也能给电脑派任务，在微信收成果。<br>
  本人扫码绑定，独立私有部署，无需另配模型 API Key。
</p>

<p align="center">
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.8.0"><img alt="预览版 v1.8.0-preview.1" src="https://img.shields.io/badge/preview-v1.8.0--preview.1-b56a0b?style=flat-square"></a>
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.7.0"><img alt="正式版 v1.7.0" src="https://img.shields.io/badge/stable-v1.7.0-09855e?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-536476?style=flat-square"></a>
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="#basic">开始使用</a> · <a href="#cloud">关页收信</a> · <a href="#features">全部功能</a> · <a href="#work">微信派工</a> · <a href="#upgrade">升级</a> · <a href="docs/verification.md">排障</a> · <a href="CHANGELOG.md">更新记录</a>
</p>

<a id="basic"></a>

## 说一句，扫个码

日常使用推荐 [v1.7.0 正式版](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.7.0#basic)。想试 **v1.8.0-preview.1**，在 ChatGPT 私聊你要接入的 **Dot**，发下面这句话。已安装的用户请[在原私有站点升级](#upgrade)。

```text
请按 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.8.0 把你接到我的微信，自动回复文字，优先检查能否不注册 Cloudflare 就关页收信。
```

Dot [核对原站点和来信任务](docs/connect.md)，缺少时才创建。按提示授权，打开私有入口，用本人微信扫码确认。给 ClawBot 发一句「你好」，收到回复就能聊了。**已有有效绑定跳过扫码，已有收信器继续用。**

- **想开新功能**，告诉原 Dot「帮我打开微信多图对比和语音转写」。在[私有设置页](docs/preferences.md)核对变更，一次确认保存。Dot 再按你的授权核对原任务。
- **想关页收信**，告诉原 Dot「帮我检查能否不注册 Cloudflare 就关页收信」。基础模式要保持页面打开。预览版可尝试 ChatGPT 定时查收，或用[自己的常开设备](docs/connect.md#device)收信。

<a id="cloud"></a>

<details>
<summary><strong>关页收信怎么选？</strong></summary>

先让 Dot 检查现有收信器。有可用的就沿用，避免重复查收。以下两种[免注册方案](docs/background.md)均需单独授权，仍待微信真机验证。

| 方式 | 适用条件 |
| --- | --- |
| ChatGPT 定时查收 | 账号能创建定时任务，任务能调用 `wechat_receive`。按平台允许的频率，每次只查一次。可能计入任务额度，消息要等到下次查收 |
| 本人常开设备 | 通过安全管道向本人设备上的收信进程提供站点服务凭据。设备需保持联网和唤醒，进程退出或设备休眠即中断 |

另可选[自己的 Cloudflare Worker](references/deploy.md#optional-unattended-delivery)。自动部署仍在实验中，需要部署工具、云账号和单独授权。Worker 用加密 Secret 保存可访问私有站点服务接口的凭据。资源计入你的账号。

关掉所有绑定页面后，请 Dot 核对查收记录是否持续更新，再用新私聊确认只收到一次匹配的回复。

</details>

<details>
<summary>接入条件和常见问题</summary>

微信需支持 ClawBot，ChatGPT 需支持 Dot、私有 Sites、插件和 MCP Events。基础模式无需额外云账号。订阅就绪后，新用户打开私有页会自动出码。部分客户端支持实验性对话内扫码卡片，卡片本身不能持续收信。

没有二维码或回复时，先告诉原 Dot「帮我[检查微信连接](docs/verification.md#subscription)」。无需重复扫码。请勿把二维码、验证码或密钥发到聊天里。

</details>

[预览版验收与待测项](docs/verification.md#v18) · [大文件限制与原因](docs/media-limits.md) · [更新记录](CHANGELOG.md)

<a id="features"></a>

## 日常聊天与提醒

新安装默认只处理本人发给 ClawBot 的私聊文字。其余功能可在 ChatGPT 告诉原 Dot，或到私有页「进阶功能」按需开启。每条消息或合并后的一组消息最多回复一次。

| 功能 | 用法与边界 |
| --- | --- |
| [连续对话](docs/preferences.md#长记忆) | 标准档 6 轮、24 小时，扩展档 24 轮、7 天。新增可选长记忆，最多 100 轮、30 天、256 KiB。只记本私聊已回复的纯文字问答，**切档清空旧记忆** |
| 合并与[引用](references/quotes.md) | 同轮短句间隔不超过 3 秒，总跨度最多 6 秒，图文限 5 秒。最多 6 条、3,500 字。`/dot` 等命令单独处理。引用缺少原文时可另开短期编号匹配 |
| [看图](docs/verification.md#images)和[生图](docs/verification.md#generated) | 每张最多 16 MiB。可读 JPEG、PNG 和部分静态 GIF、WebP。开启多图对比后，一起发 2–3 张图，紧接着提问。生成图片需来信任务有生图工具且能回传 JPEG 或 PNG |
| [语音理解](references/audio.md)和[语音回复](references/voice-reply.md) | 只开转写时使用微信附带的文字。读取原声需另外授权和听音能力。来信任务支持时，可要求合成 MP3 或 PCM16 WAV 文件。原声和语音回复各限 60 秒、3 MiB |
| [文档](docs/media-limits.md) | PDF、DOCX 每份 20 MiB。扩展格式包括 32 MiB 的 TXT、MD、LOG 和 20 MiB 的 XLSX、PPTX、CSV、TSV、JSON。文字可分页读取 |
| [主动提醒](docs/preferences.md#提醒主题) | 在私有页手动列出允许的主题，每项 1–32 字，整份列表 8 KiB，取消五项上限。增删或替换主题后发一条新私聊，另在 ChatGPT 授权具体时间和内容 |
| [收发记录](docs/verification.md#v16) | 可查订阅续期、待回复进度、记忆、附件和引用状态。文字提醒与最近 12 次主动附件分开记录 |

长记忆每轮每方最多 3,500 字，标准和扩展各 500 字，按 UTF-16 计。每页最多读入 12,000 字，必要时按当前问题向前翻页。达到保留上限后先删最早的完整问答。不会同步其他微信聊天或 ChatGPT 全局记忆。

<a id="work"></a>

## 在微信里派工

先请原 Dot [核对权限](docs/delivery.md)。内部子代理、电脑项目、任务中心、完工通知和文件交付分别授权。

| 微信里这样说 | Dot 会怎么做 |
| --- | --- |
| `/dot 让三个子代理分别评估成本、工期和风险。` | 只用 Dot 内部子代理。实际接单后汇报分工，不可用时说明 |
| `让 Windows 上的 Codex 在日历项目修复导出空白页，跑完测试告诉我。` | 在已授权项目派工，返回任务短号。[目标电脑](references/device-status.md)（Windows 或 Mac）需在线 |
| `/tasks` 或 `/task T42AF09` | [任务中心](docs/delivery.md#tasks)查已登记的新派工，最多 50 条、30 天。用实际短号查进度，不重跑 |
| `继续 T42AF09，完成后发报告和演示视频。` | 续办原线程。独立跟踪获准并可用时，完成后发简报，核对本轮原件后逐份发回 |

[主动交付支持 21 种格式](docs/delivery.md#附件范围)。图片 16 MiB，TXT、MD、LOG 和 8 种音视频文件 32 MiB，其余文档和普通 ZIP 20 MiB。大文件请用实际文件附件，内联数据和整份文档返回限 3 MiB。仅有电脑路径无法交付。

<a id="upgrade"></a>

## 原地升级

把下面这句话发给 **原来的 Dot**。普通绑定请求不会替你升级。升级也不会自动开启新权限。

```text
请按 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.8.0 把原私有站点升级到 v1.8.0-preview.1，保留绑定、订阅、收信器、任务和权限，完成后核对版本和收发状态。
```

[升级步骤](docs/connect.md#原地安装与更新) · [预览版验收](docs/verification.md#v18) · [稳定版验收](docs/verification.md#v17)

<a id="muse"></a>
<a id="verification"></a>

## 常见问题

<details>
<summary>/dot 会消耗额度吗？</summary>

`/dot` 指定仅用 Dot 内部子代理。站点无法核实实际用量，不能保证零消耗。请核对原 Dot 的活动记录和[账号用量说明](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits)。

</details>

<details>
<summary>为什么 Muse 扫码后能关页？Dot 每小时只能回复两次吗？</summary>

[Muse](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill/blob/369a9061897c60ad459dc9deecf831251b1ea07c/SKILL.md#L74-L82) 依靠运行环境中的后台任务。这里由页面或[独立收信方式](docs/background.md)触发站点查收，收到来信后由 MCP Events 唤醒 Dot。

项目没有每小时两次的回复上限，也没有给提醒设置四小时截止线。微信可能拒绝旧会话，调度、额度和[订阅续期](references/deploy.md#automatic-subscription-renewal)也会影响回复。

</details>

<details>
<summary>怎么确认发送成功？</summary>

在「收发记录」核对时间和结果。微信接口接受后，还要在手机上核对回复或打开附件。结果不明时别重发。请按[验收指南](docs/verification.md#v18)区分模拟结果和真机反馈。

</details>

## 隐私与停用

站点不读取其他聊天、群聊、通讯录或朋友圈。来信事件只携带消息编号。凭据和待回复内容加密保存，成功回复后移除待回复内容，未回复内容 24 小时后过期。

暂停收信会清空记忆和引用缓存。引用缓存最多保留 24 小时内的 32 条文字片段。任务记录在「任务与提醒」单独清除，清除不影响原任务。

[安全说明](SECURITY.md) · [停用并解绑](docs/verification.md#disconnect) · [部署指南](references/deploy.md) · [反馈问题](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

<details>
<summary>开发与离线测试</summary>

使用 Node.js 22.13 或更新版本，无需登录微信。

```bash
git clone --branch preview/v1.8.0 --depth 1 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/doctor.mjs
node scripts/test.mjs
```

[安装流程](AGENTS.md) · [Skill 定义](SKILL.md) · [微信与 MCP 实现](assets/bridge.mjs)

</details>

## 致谢与许可

灵感来自 [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill)。感谢 [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge)、[Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) 和 [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) 分享接入经验。

独立社区项目，与微信、腾讯及 OpenAI 无隶属关系。原创代码采用 [MIT](LICENSE) 许可。二维码组件另见 [MIT 声明](references/qr-mit.txt) 和 [Apache 2.0](references/qr-apache.txt)。
