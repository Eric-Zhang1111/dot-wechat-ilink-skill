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
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.2.0"><img alt="Release v1.2.0" src="https://img.shields.io/badge/release-v1.2.0-0969da?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-13795b?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="#cloud">Cloud receiver</a> · <a href="#muse">Muse comparison</a> · <a href="#verification">Verification</a> · <a href="references/deploy.md">Deployment</a> · <a href="SECURITY.md">Security</a>
</p>

**[1.4.0-preview.2](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.4.0)** · [v1.2.0 stable release](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.2.0) · [Upgrade in place](#features) · [v1.4 checks](docs/verification.md#v14)

## What's new in v1.4

Ask a follow-up, compare three photos or request a spoken answer. The private Site now puts connection status first and groups optional settings under **进阶功能**.

| Try this | How it works |
| --- | --- |
| Continue a conversation | Opt in to remember up to six recent plain-text exchanges in the same chat for 24 hours. Clear them with **清空对话记忆**. |
| Compare photos | Enable images, merging and **多图一起看**. Send up to three photos and your question within five seconds. Dot can compare them when they arrive together under one message reference. |
| Ask for a [voice reply](references/voice-reply.md) | If the task can synthesize speech and attach its output, Dot sends one playable MP3 or PCM16 WAV file, up to 60 seconds and 3 MiB. Native voice bubbles remain unreliable. |
| Check automatic renewal | The Site shows the last refresh and expiry, and retries verification once on selected transient errors. ChatGPT initiates renewal. If the subscription expires, ask the original Dot to check its task. |

**What changed.** Photos keep their positions even when one fails to load. Conversation history follows arrival order, and [quotes](references/quotes.md) support more text formats. One account recorded a successful subscription refresh and a voice file accepted by WeChat on the previous preview. Check individual photo reads, history and recent quotes under **收发记录**. [How to verify](docs/verification.md#v14).

> [!IMPORTANT]
> The prompts below install **1.4.0-preview.2**. Upgrades preserve existing settings and the subscription. New memory, multi-photo grouping and voice replies start off. For stable instructions, see [v1.2.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.2.0).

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
Connect my WeChat to you with private text replies using dot-wechat-ilink-skill 1.4.0-preview.2.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.4.0
Follow the repository instructions, deploy or reuse my private Site, subscribe to messages and give me a private sign-in link if needed.
```

1. Open the private page and scan with your WeChat account. A subscribed, unbound Site requests a code automatically if none is active. Compatible clients can also show an experimental sign-in card.
2. Check for **微信已绑定** (bound) and **已订阅** (subscribed). Keep the page open. Send “Reply with blueberry 739” to ClawBot and check for exactly one matching answer.

Closing the page or putting the device to sleep can interrupt reception. Ask Dot to run `wechat_check` for an occasional manual check.

<a id="cloud"></a>

## Advanced setup · Private Site and cloud receiver

Use this prompt for a new connection or to upgrade an existing installation. An active binding can be reused.

```text
Install or upgrade to dot-wechat-ilink-skill 1.4.0-preview.2 for private WeChat text replies with the page closed.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.4.0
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

Here, the private Site polls WeChat when prompted by the open page or by your cloud receiver. The receiver starts a round of sequential checks every minute. Once the Site receives a message, it uses [MCP Events](https://developers.openai.com/plugins/build/mcp-events) to notify Dot. Dot reads the matching text or authorized media and replies in the original chat. Empty polls require no model calls. Polling frequency and task quotas are independent.

Use the receiver included with the reviewed checkout. Keep the existing v1.2.0 receiver when it is healthy. Already bound accounts skip QR generation.

<a id="features"></a>

## Features and upgrades

Ask your original Dot to [upgrade the existing private Site](references/deploy.md#existing-installations) to [1.4.0-preview.2](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.4.0). Keep the binding, key, database, subscription and healthy receiver. Verify the new tools. Save the options you want under **进阶功能**. Review **给 Dot 的授权说明** and send it to your original Dot to authorize changes to that same task.

| Feature | Behavior and limits |
| --- | --- |
| Sign-in card · experimental | Compatible private MCP Apps chats offer a temporary QR. Basic reception still needs an open Site. |
| Short messages and captions | Combine up to six parts and 3,500 characters within one intake. Text has a three-second window, attachments and captions five seconds. Separate references stay separate. |
| [Quoted text](docs/verification.md#quotes) | Use a supplied excerpt, selection or summary. With separate permission, match an exact ID to a recent excerpt. A missing or ambiguous reference may still require you to paste the text. |
| Typing indicator | Requested after ChatGPT accepts a message event. Visibility depends on WeChat. |
| Images | Up to **12 MiB** each. Receive JPEG, PNG and selected static WebP or GIF files. Dot can request a thumbnail. Vision support depends on the task. |
| [Image replies](docs/verification.md#outbound) | Reply with JPEG or PNG. [Generated replies](docs/verification.md#generated) require both image permissions, an image generator and the real file from this run. Each pending message allows one response across all formats. |
| Voice transcripts | Read WeChat's transcript without downloading the recording. Ask for text if the transcript is missing. |
| [Original audio](docs/verification.md#audio) | Separately authorized WAV, MP3 or identified PCM up to 3 MiB and 60 seconds require an audio-capable client. [Waveform analysis](references/audio.md) works on PCM16 WAV and supported PCM only. It cannot recognize speech or sound sources. SILK needs separately authorized offline decoding. |
| Documents | Exchange PDF or DOCX up to **20 MiB**. Read up to 12,000 characters per page. Large PDFs need a simple text layer. Send scans as images. |
| Extended documents | Enable XLSX, PPTX and UTF-8 TXT, MD, LOG, CSV, TSV or JSON. No macros or formulas run. The Site offers four sample documents. |
| Receiver | After a 130-second gap the open page tries foreground polling. Use [diagnostics](references/deploy.md#receiver-diagnostics) to check the receiver. |
| Setup | [install.mjs](scripts/install.mjs) inspects a dedicated Site. Review unknown or customized builds before applying changes. |
| Reminders | Enable a topic, send a new message and authorize a separate scheduled ChatGPT task. For attachments, also enable the file type and rich reminders, then authorize one specific file per occurrence. |

**[File limits](docs/verification.md#sizes).** Use ChatGPT attachments for larger sends. Inline base64 and complete document resources allow 3 MiB of file data. Office archives must fit within 12 MiB expanded and 4 MiB per XML part. Host or WeChat limits may be lower.

**Timing.** The receiver only polls WeChat. The bridge imposes no two-per-hour limit on ordinary replies and no four-hour cutoff or hourly cap on reminders. WeChat can reject an old context. Platform quotas still apply.

## Verification

On one account, Dot read an original image, grouped captions, used transcripts and read documents. The owner confirmed a text reminder and opened both image and document replies. Proactive attachments, overnight reminders, in-chat QR sign-in and exact size limits still need phone checks.

[Run the v1.4 checks](docs/verification.md#v14) for memory, photo comparisons, voice files, renewal and quotes. The local WAV test estimates activity and the longest pause. The offline tests cover all 14 knock patterns. A correct estimate alone cannot establish that a model heard the recording.

Check `wechat_status.outbound` for recent text, image, generated image, voice file, document and reminder attempts. **Accepted** records the upstream response. Confirm delivery in WeChat. Never retry an uncertain send.

<details>
<summary>Image diagnostics</summary>

Dot reads images under the original pending reference, starting at index 0. A labeled thumbnail may replace an unavailable original. An oversized image with no usable thumbnail returns `image_size`. Check `wechat_status.lastImage`. With image access enabled, the owner can request `wechat_media_test`. It uploads a synthetic PNG to WeChat's CDN and attempts to download and decrypt it without accessing stored photos or sending messages. Immediate readback may return HTTP 400 even when `wechat_status.mediaTest.uploaded` is true.

</details>

<details>
<summary>Earlier versions and test scope</summary>

A private v0.1.1 installation completed QR sign-in, manual messaging, event subscription and automatic replies. v1.0.0 added safeguards for empty references and offline lifecycle tests. The optional receiver later recorded background polls, event acknowledgment and a send. Use the current timer configuration for a v1.0.0 upgrade. The deployment helper passed simulations and a Wrangler dry run. Fresh installation on an independent account and extended uptime still need testing.

</details>

If you see **待订阅** (waiting for subscription), check the saved tasks and `wechat_status` before retrying. Do not repeat the login unless the binding has expired. If delivery is uncertain, inspect the original chat before sending anything else.

For background operation, close all binding pages. Look for two post-close `timer` readings at least two minutes apart with an advancing `poll` and no errors. Then confirm one real round trip in WeChat. A webhook acknowledgment alone does not confirm delivery.

## Privacy

Only the bound owner's direct messages to ClawBot are processed. Text is the default. Only eligible photos, documents, quoted excerpts, original audio and voice transcripts sent after opt-in can be accessed. The bridge does not access contacts, group conversations, Moments or unrelated chats. Your private Site encrypts login credentials and pending text at rest. It removes the pending message after a successful send. Pending messages expire after 24 hours and are pruned on subsequent writes.

Optional conversation memory stores up to six confirmed plain-text exchanges in encrypted storage for 24 hours, with up to 500 characters per message. It excludes attachments, transcripts and quotes. Clearing memory leaves the separate quote index intact. Pausing clears both.

If you enable short-term matching, the Site also keeps an encrypted index of new text messages in this chat, including eligible text replies with a WeChat message ID. It holds up to 32 excerpts of 500 characters each. Entries expire after 24 hours. Turning off matching clears the index. The Site does not import chat history.

When reminders are enabled, the Site retains the most recent eligible DM context separately in encrypted storage. Changing topics, pausing reception or disconnecting clears it. Send one new DM after enabling or changing topics, resuming or upgrading a Site that already discarded its context. No morning check-in is required while that context remains usable. The bridge keeps the latest 4,096 topic/ID digests per binding to discourage duplicate sends.

Never publish the Site, login QR, callback URLs, credentials or private chat logs. To disconnect, pause polling, stop the ChatGPT subscription and any timer, select **解除绑定** on the private page, and revoke ClawBot in WeChat.

## Development

Node.js 22.13 or newer. No dependency installation or live credentials required.

```bash
git clone --branch preview/v1.4.0 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/doctor.mjs
node scripts/test.mjs
```

[Agent instructions](AGENTS.md) · [Skill](SKILL.md) · [Bridge](assets/bridge.mjs) · [Security](SECURITY.md) · [Issues](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

## Credits and license

Inspired by [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill). Thanks to [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge), [Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) and [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) for sharing their work.

Independent community project, unaffiliated with Tencent, WeChat or OpenAI. Original code is [MIT licensed](LICENSE). See the QR encoder's [MIT notice](references/qr-mit.txt) and [Apache 2.0 license](references/qr-apache.txt).
