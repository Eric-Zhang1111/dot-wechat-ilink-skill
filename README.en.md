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

**v1.1 preview** · This branch adds automatic QR generation and an optional cloud receiver. [v1.0.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.0.0) remains the stable release.

Paste this in the **Dot conversation you want to use**.

```text
Follow AGENTS.md and SKILL.md at https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/one-step-setup to connect my WeChat, enable private text replies and set up cloud reception. Reuse my existing connection and ask me only for authorization or QR sign-in.
```

1. Approve the private plugin as needed. Background polling also needs your own Cloudflare account and permission for a dedicated Worker to store the private Site service credential.
2. Open the private link on another screen. Once subscribed, a fresh preview Site generates a QR automatically. Scan it in WeChat. Skip this step if already bound.
3. Verify one real private text reply. To test background delivery, close all binding pages and verify two background polls in separate minutes before sending another test.

## Receiving messages

| Mode | How it works |
| --- | --- |
| Foreground | The open page polls WeChat. Closing it or putting the device to sleep can stop polling. |
| On demand | Ask Dot to run `wechat_check` once. This also works when the page is closed. |
| Background (experimental) | An [optional Cloudflare Worker](references/deploy.md#optional-unattended-delivery) starts a round of sequential long polls every minute. It requires your own account and may introduce delays. |

You need a WeChat account with ClawBot and a ChatGPT environment with private Sites and plugins. Automatic replies also require a working MCP Events subscription. ChatGPT usage and infrastructure limits or charges may apply.

## Verification

One private 0.1.1 installation completed QR sign-in, manual messaging, MCP event subscription and an automatic reply in the original WeChat conversation. Version 1.0.0 retains this flow and prevents an empty message reference from listing unrelated pending messages. Its offline tests cover 41 checks and seven lifecycle scenarios, including restarts, retries and renewal. A clean build and an upgrade from 0.1.1 were also simulated. The preview receiver has since recorded live background polls, an event acknowledgment and a successful send on the same installation. Independent accounts and long-running sessions still need testing.

If you see **等待订阅** (waiting for subscription), check the saved tasks and `wechat_status` before retrying. Do not repeat the login unless the binding has expired. If delivery is uncertain, inspect the original chat before sending anything else.

For background operation, close all binding pages. Verify that both `timer` and `poll` advance across two separate minutes with no error. Then confirm one real round trip in WeChat. A webhook acknowledgment alone does not confirm delivery.

## Privacy

Only the bound owner's direct text messages to ClawBot are processed. Images are skipped and proactive messages are disabled. The bridge does not access contacts, group conversations, Moments or unrelated chats. Your private Site encrypts login credentials and pending text at rest. It removes the message body after a successful send. Pending messages expire after 24 hours and are pruned on subsequent writes.

Never publish the Site, login QR, callback URLs, credentials or private chat logs. To disconnect, pause polling, stop the ChatGPT subscription and any timer, select **解除绑定** on the private page, and revoke ClawBot in WeChat.

## Development

Node.js 22.13 or newer. No dependency installation or live credentials required.

```bash
git clone --branch preview/one-step-setup https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/verify.mjs
node scripts/lifecycle.mjs
node scripts/onboarding.mjs
node scripts/timer-pump.mjs
```

[Agent instructions](AGENTS.md) · [Skill](SKILL.md) · [Bridge](assets/bridge.mjs) · [Security](SECURITY.md) · [Issues](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

## Credits and license

Inspired by [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill). Thanks to [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge), [Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) and [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) for sharing their work.

Independent community project, unaffiliated with Tencent, WeChat or OpenAI. Original code is [MIT licensed](LICENSE). See the QR encoder's [MIT notice](references/qr-mit.txt) and [Apache 2.0 license](references/qr-apache.txt).
