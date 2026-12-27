<p align="center">
  <img src="docs/connection.svg" width="246" alt="WeChat ClawBot connects to ChatGPT Dot over iLink">
</p>

<h1 align="center">ChatGPT Dot for WeChat</h1>

<p align="center">
  Talk to your existing Dot from a private WeChat ClawBot chat.<br>
  Use your ChatGPT account without a separate model API key.
</p>

<p align="center">
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/Eric-Zhang1111/dot-wechat-ilink-skill?style=flat-square&amp;label=Stars"></a>
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.0.0"><img alt="Release v1.0.0" src="https://img.shields.io/badge/release-v1.0.0-0969da?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-13795b?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="#verification">Verification</a> · <a href="references/deploy.md">Deployment</a> · <a href="SECURITY.md">Security</a>
</p>

## Quick start

Paste this into the **Dot conversation you want to use**.

```text
Connect my WeChat to you using dot-wechat-ilink-skill.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill
Follow AGENTS.md and SKILL.md. Reuse my private Site and subscription if present.
Set up incoming messages and send me the private QR sign-in page.
Ask me when you need my authorization.
```

1. Open the private page on a second screen. Select **生成微信二维码** and scan the code with your own WeChat account.
2. Check for **已绑定** (bound) and **事件已订阅** (subscribed). ChatGPT may ask you to approve the plugin.
3. Keep the page open and send a unique test such as “Reply with blueberry 739” to ClawBot. Check that exactly one reply arrives in the same chat.

> [!TIP]
> **Foreground replies have been verified in a real WeChat chat.** Keep the private page open and the device awake. If your 0.1.1 setup works, you can keep using it.

## Receiving messages

| Mode | How it works |
| --- | --- |
| Foreground | The open page polls WeChat. Closing it or putting the device to sleep can stop polling. |
| On demand | Ask Dot to run `wechat_check` once. This also works when the page is closed. |
| Background (experimental) | An [optional Cloudflare Worker](references/deploy.md#optional-unattended-delivery) starts a round of sequential long polls every minute. It requires your own account and may introduce delays. |

You need a WeChat account with ClawBot and a ChatGPT environment with private Sites and plugins. Automatic replies also require a working MCP Events subscription. ChatGPT usage and infrastructure limits or charges may apply.

## Verification

One private 0.1.1 installation completed QR sign-in, manual messaging, MCP event subscription and an automatic reply in the original WeChat conversation. Version 1.0.0 retains this flow and prevents an empty message reference from listing unrelated pending messages. Its offline tests cover 41 checks and seven lifecycle scenarios, including restarts, retries and renewal. A clean build and an upgrade from 0.1.1 were also simulated. The updated optional receiver on main has since recorded live background polls, event acknowledgment and a successful send. Use the current timer configuration when upgrading from the v1.0.0 archive. Independent accounts and long-running sessions still need testing.

If you see **等待订阅** (waiting for subscription), check the saved tasks and `wechat_status` before retrying. Do not repeat the login unless the binding has expired. If delivery is uncertain, inspect the original chat before sending anything else.

For background operation, close all binding pages. Verify that both `timer` and `poll` advance across two separate minutes with no error. Then confirm one real round trip in WeChat. A webhook acknowledgment alone does not confirm delivery.

## Privacy

Only the bound owner's direct text messages to ClawBot are processed. Images are skipped and proactive messaging is disabled. The bridge does not access contacts, group conversations, Moments or unrelated chats. Your private Site encrypts login credentials and pending text at rest. It removes the message body after a successful send. Pending messages expire after 24 hours and are pruned on subsequent writes.

Never publish the Site, login QR, callback URLs, credentials or private chat logs. To disconnect, pause polling, stop the ChatGPT subscription and any timer, select **解除绑定** on the private page, and revoke ClawBot in WeChat.

## Development

Node.js 22.13 or newer. No dependency installation or live credentials required.

```bash
git clone https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/verify.mjs
node scripts/lifecycle.mjs
node scripts/timer-pump.mjs
```

[Agent instructions](AGENTS.md) · [Skill](SKILL.md) · [Bridge](assets/bridge.mjs) · [Security](SECURITY.md) · [Issues](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

## Credits and license

Inspired by [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill). Thanks to [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge), [Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) and [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) for sharing their work.

Independent community project, unaffiliated with Tencent, WeChat or OpenAI. Original code is [MIT licensed](LICENSE). See the QR encoder's [MIT notice](references/qr-mit.txt) and [Apache 2.0 license](references/qr-apache.txt).
