<p align="center">
  <img src="docs/connection.svg" width="246" alt="微信 ClawBot 通过 iLink 连接 ChatGPT Dot">
</p>

<h1 align="center">把 Dot 接进微信</h1>

<p align="center">
  <strong>v2.0.0-rc.1 · 候选版</strong><br>
  浏览器里部署，微信扫码绑定。关掉网页后，继续和原来的 Dot 聊天。
</p>

<p align="center">
  <a href="docs/cloud-v2.md">安装指南</a>　·　<a href="docs/upgrade-v2.md">原地升级</a>　·　<a href="docs/dot-workflows-v2.md">进阶用法</a>　·　<a href="docs/rc-checks.md">真机验收</a>　·　<a href="README.en.md">English</a>
</p>

<a id="basic"></a>
<a id="cloud"></a>
<a id="upgrade"></a>

## 先选你的入口

| 你现在用的版本 | 下一步 |
| --- | --- |
| 第一次安装 | 看下方三步。Dot 无需终端权限，收信不需要电脑常开 |
| V2 alpha.2 或 alpha.3 | [更新原来的 Worker](docs/upgrade-v2.md)。保留原地址、D1、管理密钥和有效微信绑定 |
| V1.8 私有站点 | [稳定版 v1.8.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.8.0) 仍可用。想试 V2 时先读[切换说明](docs/cloud-v2.md#switch)。同一机器人只能留一个收信器 |

## 第一次安装

需要自己的 Cloudflare 和 Git 账号、支持 ClawBot 的微信，以及能添加自定义 MCP 服务器并创建事件任务的 ChatGPT 账号。请原来的 Dot 先核对这两项能力。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v2-cloud)

1. **部署。** 用上方按钮导入模板，创建自己的 Worker 和 D1。为 `OWNER_KEY` 生成并保存一个全新的 32 位随机密码。
2. **连接。** 在助手页复制地址，在 [ChatGPT 插件](https://chatgpt.com/plugins) 添加自定义 MCP 服务器。核对是自己的 Worker，再输入管理密码。想试全部功能时，同时勾选「开启多媒体」和「允许进阶设置」。
3. **扫码。** 把助手页的「复制接入指令」发给原来的 Dot，等订阅成功后在卡片或助手页扫码。已绑定可跳过。关掉网页后，间隔两分钟发两条不同的微信私聊，各收一次回复。

无需创建 ChatGPT Site、注册单独的 OAuth 应用或交出站点凭据。不要把密码、授权码、二维码发给 Dot 或项目作者。云资源与模型用量由各自账号承担。

<a id="features"></a>

## 微信里能做什么

默认只处理本人发给 ClawBot 的新私聊文字。两项授权都生效后，V2 提供 V1.8 的 21 个工具，其中两个仅供扫码卡片调用。**绑定后到「管理连接、功能与收发记录」→「功能设置」按需开启**，再把「复制进阶接入指令」发给原来的 Dot 更新已有任务。

| 你可以这样用 | 支持范围 |
| --- | --- |
| 连发短句，引用上条消息追问 | 同批短句和图文合并、引用原文或短期编号匹配、正在输入提示。微信没有提供足够信息时，可能需要重发原文 |
| 记住刚才讨论的内容 | 6 轮、24 轮或最多 100 轮，最长 30 天。只保存本私聊已确认的普通纯文字问答，切档清空旧记忆 |
| 对比照片，要求画图或回语音 | 最多 3 张图片一起看，支持微信转写、可用原声、回图和音频附件。听音、生成和回传能力取决于实际任务 |
| 阅读或回复文件 | PDF、DOCX、XLSX、PPTX、TXT、MD、LOG、CSV、TSV、JSON，长文档可分页 |
| 发提醒和交付成果 | 自选提醒主题，支持图片、文档、受限 ZIP、视频和音频等 21 种主动附件格式。发送前可核对电脑原件摘要 |
| 排查漏回或重复 | 查看查收、订阅续期、待回复进度和文件回执。暂停、撤权、清理记忆与任务索引可分别操作 |

<a id="work"></a>

## 在微信里派工

先在原 ChatGPT 对话中[确认派工与交付范围](docs/dot-workflows-v2.md)。确认后，可以直接在微信里说下面这些话。

- `/dot 请让两个内部子代理分别评估风险和工期，最后给我一份总结。`
- `请让 Windows 的 Codex 在日历项目里修复导出空白页，跑完测试告诉我。`
- `/tasks` 查最近派工，`/task T42AF09` 查一项进度。请换成真实短号。

任务中心最多保留 50 条记录、30 天。原 Dot 需要能调用对应的原生工具，电脑派工还需要目标设备在线。开工可用原消息回复，独立完成通知和主动附件要有已授权且能持续跟踪的任务。仅凭电脑路径无法发送文件。

<a id="verification"></a>
<a id="muse"></a>

## 发布状态

本候选版已做本地运行、升级和模拟收发测试。跨账号授权、关页持续收信、真实微信引用、原生派工和手机开件仍在[真机验收](docs/rc-checks.md)。后台按分钟启动有界长轮询，网络、平台用量和排队都会影响延迟。项目无法证明原生子代理零消耗。

[测试和排障](docs/cloud-v2.md) · [隐私与安全](SECURITY.md) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)
