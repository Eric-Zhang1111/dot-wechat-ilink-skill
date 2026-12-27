# dot-wechat-ilink-skill

让你已有的 ChatGPT Dot 在个人微信 ClawBot 里回复文字。每个人部署自己的私有连接，不需要把微信登录信息交给项目作者，也不需要额外的模型 API Key。

**实验版 0.1.0** · 非微信或 OpenAI 官方项目 · 仅支持本人的一对一文字消息

## 发给你的 Dot

> 帮我安装 dot-wechat-ilink-skill，把你接进我的微信。请自己读取 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill 的 AGENTS.md 和 SKILL.md，检查并复用已有连接，没有就部署到我自己的私有 ChatGPT Site，订阅微信来信并回复。完成后给我一个私有扫码入口。需要我本人授权时再叫我，不要公开我的站点或凭据。

请在**你想连接的那个 Dot** 里发送。扫码页面只在你的账号下打开。用电脑显示二维码，手机微信扫码确认，然后给微信 ClawBot 发一条带随机数字的测试消息，例如「请回复蓝莓 739」。核对是否只收到一次对应回复。不要将二维码、登录状态、确认码、令牌或聊天记录发到公开 Issue。

## 现在能做什么

| 环节 | 范围 |
| --- | --- |
| 扫码 | 通过微信 iLink 请求登录二维码，站内本地编码。微信可能要求额外验证 |
| 收信 | 默认需要保持绑定页打开。关闭页面后可让 Dot 手动查收 |
| 自动回复 | 需在目标 Dot 对话中成功订阅事件，插件显示已安装不代表已订阅 |
| 后台收信 | 可选的独立 Cloudflare Worker，每分钟发起一次检查。要有自己的 Cloudflare 账号和额外授权。可能存在收信间隔 |
| 隐私 | 仅处理绑定账号发给 ClawBot 的私聊文字，不读取通讯录、朋友圈、群聊或其他聊天 |
| 费用 | 使用现有 ChatGPT 权限与用量。托管、存储、定时器可能产生资源消耗 |

需要微信账号支持 ClawBot，以及可创建私有 Sites、插件和 MCP 事件订阅的 ChatGPT 环境。某些环境会要求确认安装、登录或工具权限。当前不能承诺所有用户只扫一次码就能全天在线。没有插件事件权限时请先试手动模式。

## 验证进度

已有私有站点部署、云端微信取码与编码、ChatGPT 插件工具发现和状态查询记录。已通过 26 项离线检查，使用模拟微信和事件回调、内存 SQLite。真实扫码后自动回复与关页后台模式尚待端到端验证。一次实际事件订阅尝试未成功，原因尚未确认。请在验证通过之前仅使用非敏感测试内容。

## 本地检查

使用 Node.js 22.13 或更新版本，无需安装依赖。

```bash
node scripts/verify.mjs
```

阅读 [代理安装步骤](AGENTS.md)、[Skill](SKILL.md)、[部署细节](references/deploy.md) 和 [安全说明](SECURITY.md)。项目提供 Worker 模板，不能当作无鉴权的普通公网服务独立暴露。安装脚本不会请求微信密码，也不会自动部署付费资源。

## 原理

微信 iLink 通过长轮询把消息交给私有站点。站点按扫码绑定的用户标识过滤消息，将正文加密保存，通过签名事件把消息编号交给订阅的 Dot。Dot 读取对应文字，按编号回复原私聊。仅打开插件无法让外部消息自动到达。

- [OpenAI MCP Events](https://developers.openai.com/plugins/build/mcp-events)
- [ChatGPT Sites 插件托管说明](https://help.openai.com/en/articles/20001547-hosting-a-plugin-with-chatgpt-sites)
- [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

## 停用

点击「暂停收信」可暂时停用。完全停用时，在 ChatGPT 停止订阅，关闭可选定时器，在私有页面选择「解除绑定」，并在微信端撤销 ClawBot 授权。解绑无法撤回已发送的消息或清理其他平台保存的记录。

## 来源与许可

感谢 [Muse 微信接入方案](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill)、[iLink 协议实践](https://github.com/gfydfhcf/wechat-ilink-muse-bridge)、[Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) 和 [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) 提供的公开实现参考。本项目独立实现连接逻辑。原创部分采用 [MIT](LICENSE)，二维码组件的许可与改动见 [第三方说明](references/qr-mit.txt) 和 [Apache 2.0](references/qr-apache.txt)。
