<p align="center">
  <img src="docs/connection.svg" width="246" alt="微信 ClawBot 通过 iLink 连接 ChatGPT Dot">
</p>

<h1 align="center">把 Dot 接进微信</h1>

<p align="center">
  <strong>V2 多媒体试用版</strong>　发照片、语音和文档，关掉网页后继续聊。<br>
  Dot 无需终端权限，电脑可以关机。
</p>

<p align="center">
  <a href="docs/cloud-v2.md">试装指南</a>　·　<a href="README.en.md">English</a>　·　<a href="SECURITY.md">隐私与安全</a>　·　<a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.8.0">v1.8.0 正式版</a>
</p>

<a id="basic"></a>
<a id="cloud"></a>

## 已经装了 V2，只能聊文字？

先让 Dot 查 `wechat_status.version`。**alpha.2 请[原地升级](docs/upgrade-v2.md)，不用再建一个 Worker。** alpha.3 可在原插件重新授权时勾选「开启多媒体」，然后刷新工具，更新原来信任务。等 Dot 确认生效，再发一张新照片。

## 第一次使用

先在 [ChatGPT 网页版](https://chatgpt.com/plugins) 确认能添加自定义 MCP 服务器，并让你的 Dot 确认能订阅来信事件。准备好自己的 Cloudflare、Git 账号和支持 ClawBot 的微信。已经在用旧版的用户，请先看[切换说明](docs/cloud-v2.md)。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v2-cloud)

1. **部署**　按提示连接 Git，创建自己的 Worker 和 D1。为 `OWNER_KEY` 生成并保存一份全新的 32 位随机密码。
2. **连接**　打开部署后的助手页，复制地址，在 ChatGPT 添加自定义 MCP 服务器并授权。确认是自己的部署网址，按需勾选「开启多媒体」，输入刚才的密码。
3. **扫码**　点「复制接入指令」，发给原来的 Dot。订阅成功后，用本人微信扫码确认。没有卡片时可在助手页扫码。

不要把管理密码、微信二维码或任何站点凭据发给 Dot。无需创建 ChatGPT Site、转交旧凭据或单独注册 OAuth 应用。

<a id="verification"></a>

## 怎么确认成功

关掉所有网页，在微信给 ClawBot 发「请只回复 A 收到」。至少两分钟后再发「请只回复 B 收到」。两条各回复一次，才算通过本次试用。

[安装与排障](docs/cloud-v2.md) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

<a id="features"></a>
<a id="work"></a>
<a id="muse"></a>
<a id="upgrade"></a>

## 试用范围

**v2.0.0-alpha.3** 默认只收发本人私聊文字，勾选授权后可在同一对话中收发多媒体。

| 在微信里做什么 | 支持范围 |
| --- | --- |
| 发图提问 | 单图、图文合并、最多 3 张图片一起看 |
| 发语音 | 优先使用微信转写。原声取决于音频格式与 Dot 的听音能力 |
| 读文件 | PDF、DOCX、XLSX、PPTX、TXT、MD、CSV、TSV、JSON、LOG |
| 要求发回附件 | 每条消息选一种回复，可回图片、文档、生成图或可播放的音频文件。生成和文件传递需任务本身支持 |

后台每分钟启动一轮微信长轮询，延迟取决于网络、云额度和 Dot 响应。已核对 Cloudflare 真实部署表单，并在本地验证打包、授权、模拟扫码和连续收发。跨账号安装及微信时延仍待验证。

已有 [v1.8.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.8.0) 用户可以继续使用原连接。V2 试用版暂不迁移 v1.8 的绑定、主动提醒或电脑派工，不要让两个收信器同时查收同一个机器人。旧版将站点凭据交给外部收信器的步骤已停用，详见[安全说明](SECURITY.md)。
