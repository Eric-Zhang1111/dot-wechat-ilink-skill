<p align="center">
  <img src="docs/connection.svg" width="246" alt="微信 ClawBot 通过 iLink 连接 ChatGPT Dot">
</p>

<h1 align="center">把 ChatGPT Dot 接进微信</h1>

<p align="center">
  在微信里给 ClawBot 发消息，让你常用的 Dot 自动回复。<br>
  扫码绑定，私有部署，无需另配模型 API Key。
</p>

<p align="center">
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/Eric-Zhang1111/dot-wechat-ilink-skill?style=flat-square&amp;label=Stars"></a>
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.0.0"><img alt="Release v1.0.0" src="https://img.shields.io/badge/release-v1.0.0-0969da?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-13795b?style=flat-square"></a>
</p>

<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="CHANGELOG.md">更新记录</a> · <a href="docs/verification.md">测试与排障</a> · <a href="references/deploy.md">部署指南</a>
</p>

## 快速开始

这个分支是 **v1.1 预览版**，包含自动出码和独立云端收信程序。[v1.0.0 正式版](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.0.0) 仍可用。

把这句话发给想接入的 **Dot**。

```text
请按 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/one-step-setup 的 AGENTS.md 和 SKILL.md 把你接进我的微信，开启文字自动回复和云端收信。复用已有连接，需要我授权或扫码时再叫我。
```

1. **授权**　Dot 检查已有连接并办理订阅。按需确认插件权限。关页收信还需要你授权自己的 Cloudflare 账号，允许专用 Worker 保存私有站点服务凭据。
2. **扫码**　用电脑打开私有入口。新版站点已订阅且未绑定时，会自动显示二维码。用本人微信扫码并确认。已绑定的账号可以跳过这一步。
3. **试一句**　在微信 ClawBot 私聊里发一句新文字。确认回复来自原会话，且只到达一次。

> [!IMPORTANT]
> **先验证后台收信，再放心关页。** 首次验证时，关闭所有绑定页，让 Dot 核对连续两分钟的后台记录，再从微信发一句新文字。没有配置后台程序时，请保持页面打开。[查看验证步骤](docs/verification.md#background)

## 关掉页面后怎么收信？

| 使用方式 | 什么时候查收 | 需要什么 |
| --- | --- | --- |
| 页面收信 | 绑定页打开时持续查收 | 保持页面运行，设备休眠可能中断 |
| 手动查收 | 你让 Dot 查收时 | 对 Dot 说「用微信助手帮我查一次新消息」 |
| 后台收信（实验性） | 每分钟启动一轮，轮内连续查收 | 另行配置[自有 Cloudflare 定时器](references/deploy.md#optional-unattended-delivery)，可能有延迟 |

微信账号需要支持 ClawBot。ChatGPT 需要提供私有 Sites 和插件功能，自动回复还需要 Dot 能订阅 MCP Events。消息处理会使用你的 ChatGPT 额度，托管和定时器也可能产生费用。

## 哪些消息会交给 Dot？

只处理**你本人发给 ClawBot 的私聊文字**。纯图片会跳过，图文混合只取文字。Dot 只对待回复的消息作答，不主动发送提醒。项目不读取微信里的其他会话、群聊、通讯录或朋友圈，也不支持主动群发。

私有站点通过微信 iLink 收信，核对发信人后，将消息编号交给 Dot。Dot 凭编号读取相应文字，回复原会话。每个人使用自己的站点，项目作者不代管登录凭据。

- 登录凭据和待回复正文加密存放在自己的私有站点。发送成功后移除正文，未回复内容在 24 小时后过期，下次写入时清理。
- 不要公开绑定页、二维码、验证码或令牌。涉及私人资料和对外操作，请回 ChatGPT 确认。
- 临时停用可点「暂停收信」。彻底解绑请[按步骤撤销授权](docs/verification.md#disconnect)。

## 开发与验证

使用 Node.js 22.13 或更新版本。离线测试无需安装依赖，也不需要登录微信。

```bash
git clone --branch preview/one-step-setup https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/verify.mjs
node scripts/lifecycle.mjs
node scripts/onboarding.mjs
node scripts/timer-pump.mjs
```

[安装流程](AGENTS.md) · [Skill 定义](SKILL.md) · [微信与 MCP 实现](assets/bridge.mjs) · [安全说明](SECURITY.md) · [反馈问题](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

## 致谢与许可

灵感来自 [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill)。感谢 [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge)、[Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) 和 [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) 分享接入经验。

独立社区项目，与微信、腾讯及 OpenAI 无隶属关系。原创代码采用 [MIT](LICENSE) 许可。二维码组件另见 [MIT 声明](references/qr-mit.txt) 和 [Apache 2.0](references/qr-apache.txt)。
