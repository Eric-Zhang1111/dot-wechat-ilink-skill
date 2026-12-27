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
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="#cloud">Cloud receiver</a> · <a href="#muse">Muse comparison</a> · <a href="#verification">Verification</a> · <a href="references/deploy.md">Deployment</a> · <a href="SECURITY.md">Security</a>
</p>

> **[Try the v1.1 preview](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/wechat-features#preview)** for in-chat QR sign-in, image messages, text grouping and opt-in reminders. The bridge has read a full-size incoming photo. [Live checks](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/blob/8d738cacc17a27b21b2d734b4f41e7a737022cca/docs/verification.md#preview) for outbound images and overnight delivery are pending. The setup below uses main.

## Choose how to receive messages

Both options use your existing **ChatGPT Dot**. Choose one prompt and paste it into the Dot you want to connect.

| | [Basic](#basic) | [Advanced cloud receiver](#cloud) |
| --- | --- | --- |
| Best for | Trying the integration with a page open | Receiving messages after closing the page |
| What initiates polling | Your open binding page | A dedicated Worker in your Cloudflare account |
| What Dot sets up | Your private Site and event subscription | The same Site and subscription, plus the receiver |
| What you authorize | Plugin access and WeChat sign-in | Also Cloudflare access and Site credential storage |

You need WeChat ClawBot and a ChatGPT account with private Sites, plugins and MCP Events. The installation request includes the subscription step.

<a id="basic"></a>

## Basic setup

```text
Connect my WeChat to you with private text replies using dot-wechat-ilink-skill.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill
Follow the repository instructions, deploy or reuse my private Site, subscribe to messages and send me the QR sign-in page.
```

1. Open the private page on a second screen. Select **生成微信二维码** and scan with your own WeChat account.
2. Check for **已绑定** (bound) and **事件已订阅** (subscribed). Keep the page open. Send “Reply with blueberry 739” to ClawBot and check for exactly one matching answer.

Closing the page or putting the device to sleep can interrupt reception. Ask Dot to run `wechat_check` for an occasional manual check.

<a id="cloud"></a>

## Advanced setup · Private Site and cloud receiver

Use this prompt for a new connection or to upgrade an existing installation. An active binding can be reused.

```text
Install or upgrade dot-wechat-ilink-skill for private WeChat text replies with the page closed.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill
Follow the advanced setup to deploy my private Site and a cloud receiver in my Cloudflare account. Reuse existing resources. Ask me for authorization or QR sign-in as needed, then verify background reception and a real reply.
```

- **You authorize** Cloudflare access and storage of the Site service credential as an encrypted Worker secret. This credential grants access to private Site service routes. Keep passwords, tokens and login codes out of chat.
- **Dot checks and deploys** your own Site, subscription and receiver. The maintainer runs no shared inbox. Existing installations keep their binding.
- **Verify with all pages closed.** Wait for sustained background checks, send a fresh text in WeChat and confirm exactly one matching reply in the original conversation.

> [!NOTE]
> Advanced deployment is experimental. Dot needs a supported deployment environment, protected credential handling and Cloudflare Workers access. Basic mode remains available without them. Account quotas and charges can apply. Scheduling and model response times vary.

[Deployment and shutdown](references/deploy.md#optional-unattended-delivery) · [Verification](docs/verification.md#background) · [Setup helper](scripts/cloud-setup.mjs)

<a id="muse"></a>

## How this differs from Muse

WeChat iLink expects a client to keep requesting new messages. The [Muse integration](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill/blob/369a9061897c60ad459dc9deecf831251b1ea07c/SKILL.md#L74-L82) uses a background hook in its runtime about every five seconds. That interval describes scheduling. Reply latency varies.

Here, the private Site polls WeChat when prompted by the open page or by your cloud receiver. The receiver starts a round of sequential checks every minute. Once the Site receives a message, it uses [MCP Events](https://developers.openai.com/plugins/build/mcp-events) to notify Dot. Dot reads only the matching text and replies in the original chat. Empty polls require no model calls. Polling frequency and task quotas are independent. This project places no two-per-hour cap on ordinary replies. Grouping messages in the preview can reduce event count. Platform limits still apply.

Use the current branch for the receiver. The v1.0.0 archive predates the runtime compatibility fix. [v1.1.0-preview.3](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/wechat-features#preview) retains automatic QR generation on a subscribed, unbound private page. Images, text grouping and reminders start disabled. This preview removes the four-hour cutoff and three-attempt hourly limit for reminders. WeChat can still reject delivery.

## Verification

One private 0.1.1 installation completed QR sign-in, manual messaging, MCP event subscription and an automatic reply in the original WeChat conversation. Version 1.0.0 retains this flow and prevents an empty message reference from listing unrelated pending messages. Its offline tests cover 41 checks and seven lifecycle scenarios, including restarts, retries and renewal. A clean build and an upgrade from 0.1.1 were also simulated. The updated optional receiver on main has since recorded live background polls, event acknowledgment and a successful send. Use the current timer configuration when upgrading from the v1.0.0 archive. The new deployment helper passed simulated account tests and a Wrangler dry run. A fresh install on an independent account and extended uptime still need testing.

If you see **等待订阅** (waiting for subscription), check the saved tasks and `wechat_status` before retrying. Do not repeat the login unless the binding has expired. If delivery is uncertain, inspect the original chat before sending anything else.

For background operation, close all binding pages. Look for two post-close `timer` readings at least two minutes apart with an advancing `poll` and no errors. Then confirm one real round trip in WeChat. A webhook acknowledgment alone does not confirm delivery.

## Privacy

On main, only the bound owner's direct text messages to ClawBot are processed. Images are skipped and proactive messaging is disabled. The bridge does not access contacts, group conversations, Moments or unrelated chats. Your private Site encrypts login credentials and pending text at rest. It removes the message body after a successful send. Pending messages expire after 24 hours and are pruned on subsequent writes.

Never publish the Site, login QR, callback URLs, credentials or private chat logs. To disconnect, pause polling, stop the ChatGPT subscription and any timer, select **解除绑定** on the private page, and revoke ClawBot in WeChat.

## Development

Node.js 22.13 or newer. No dependency installation or live credentials required.

```bash
git clone https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/verify.mjs
node scripts/lifecycle.mjs
node scripts/timer-pump.mjs
node scripts/cloud-setup-test.mjs
```

[Agent instructions](AGENTS.md) · [Skill](SKILL.md) · [Bridge](assets/bridge.mjs) · [Security](SECURITY.md) · [Issues](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

## Credits and license

Inspired by [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill). Thanks to [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge), [Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) and [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) for sharing their work.

Independent community project, unaffiliated with Tencent, WeChat or OpenAI. Original code is [MIT licensed](LICENSE). See the QR encoder's [MIT notice](references/qr-mit.txt) and [Apache 2.0 license](references/qr-apache.txt).
