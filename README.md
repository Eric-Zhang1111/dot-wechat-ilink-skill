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

把下面这段话发给你常用的 **Dot**。它会检查已有连接，按需部署私有站点，再把扫码入口发给你。

```text
帮我安装 dot-wechat-ilink-skill，把你接进我的微信。
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill
请按 AGENTS.md 和 SKILL.md 自行部署并订阅微信来信，复用已有的私有站点和订阅。
准备好后把扫码入口发给我，需要本人授权时再叫我。
```

1. **扫码**　用电脑打开 Dot 发来的私有页面，点击「生成微信二维码」，用本人微信扫码确认。首次连接可能需要你在 ChatGPT 确认插件权限。
2. **检查状态**　看到「已绑定」和「事件已订阅」后，保持页面打开。若显示「等待订阅」，请先看[订阅诊断](docs/verification.md#subscription)，无需重新扫码。
3. **发一句话**　在微信 ClawBot 私聊里发「请只回复蓝莓 739」。确认只收到一条「蓝莓 739」，就接好了。

> [!TIP]
> **默认需要保持绑定页打开。** 前台文字自动回复已在 0.1.1 真实账号上验证，v1.0.0 沿用这套收发流程。[查看验证范围](docs/verification.md#tested)

## 关掉页面后怎么收信？

| 使用方式 | 什么时候查收 | 需要什么 |
| --- | --- | --- |
| 页面收信 | 绑定页打开时持续查收 | 保持页面运行，设备休眠可能中断 |
| 手动查收 | 你让 Dot 查收时 | 对 Dot 说「用微信助手帮我查一次新消息」 |
| 后台收信（实验性） | 定时器计划每分钟发起一次检查 | 另行配置[自有 Cloudflare 定时器](references/deploy.md#optional-unattended-delivery)，可能有延迟 |

微信账号需要支持 ClawBot。ChatGPT 需要提供私有 Sites 和插件功能，自动回复还需要 Dot 能订阅 MCP Events。消息处理会使用你的 ChatGPT 额度，托管和定时器也可能产生费用。

## 哪些消息会交给 Dot？

只处理**你本人发给 ClawBot 的私聊文字**。项目不读取微信里的其他会话、群聊、通讯录或朋友圈，也不支持主动群发。

私有站点通过微信 iLink 收信，核对发信人后，将消息编号交给 Dot。Dot 凭编号读取相应文字，回复原会话。每个人使用自己的站点，项目作者不代管登录凭据。

- 登录凭据和待回复正文加密存放在自己的私有站点。发送成功后移除正文，未回复内容在 24 小时后过期，下次写入时清理。
- 不要公开绑定页、二维码、验证码或令牌。涉及私人资料和对外操作，请回 ChatGPT 确认。
- 临时停用可点「暂停收信」。彻底解绑请[按步骤撤销授权](docs/verification.md#disconnect)。

## 开发与验证

使用 Node.js 22.13 或更新版本。离线测试无需安装依赖，也不需要登录微信。

```bash
git clone https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/verify.mjs
node scripts/lifecycle.mjs
```

[安装流程](AGENTS.md) · [Skill 定义](SKILL.md) · [微信与 MCP 实现](assets/bridge.mjs) · [安全说明](SECURITY.md) · [反馈问题](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

## 致谢与许可

灵感来自 [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill)。感谢 [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge)、[Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) 和 [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) 分享接入经验。

独立社区项目，与微信、腾讯及 OpenAI 无隶属关系。原创代码采用 [MIT](LICENSE) 许可。二维码组件另见 [MIT 声明](references/qr-mit.txt) 和 [Apache 2.0](references/qr-apache.txt)。
