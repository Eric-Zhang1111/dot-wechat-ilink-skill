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

**[1.3.0-preview.2](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.3.0)** · [v1.2.0 stable release](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.2.0) · [Upgrade in place](#features) · [Live checks](#verification)

## What to try in this preview

Quote a message to ask a follow-up, send a spreadsheet, or ask Dot to draw a postcard. Choose the options in **进阶功能** on your private Site, then authorize your original Dot in ChatGPT to update the same task.

| Feature | What to expect |
| --- | --- |
| Quoted text | Use the text or summary WeChat supplies. If WeChat sends only an ID, optional short-term matching can look up a recent text from the same conversation. [Test quotes](docs/verification.md#quotes). |
| Generated image replies · experimental | Enable both images and generated replies. The task must have an image generator and be able to pass the resulting PNG or JPEG as a real file from this run. [Test image generation](docs/verification.md#generated). |
| Original audio · experimental | Separate from transcripts. Selected WAV, MP3 and explicitly identified PCM inputs up to 3 MiB and 60 seconds can reach a compatible audio client. SILK needs separately authorized offline processing. [Test audio](docs/verification.md#audio). |
| Larger images | Up to **12 MiB** each. Dot can request a thumbnail first. Incoming images can be JPEG, PNG or supported static WebP and GIF files. Replies use JPEG or PNG. |
| Longer documents | Up to **20 MiB** each, with up to 12,000 characters per text page. PDF and DOCX use the existing document permission. Large PDFs need a simple text layer. Send scans as clear images. |
| More formats | Enable extended formats for XLSX, PPTX and UTF-8 TXT, MD, LOG, CSV, TSV or JSON. The bridge runs no formulas or macros. |
| Typing indicator | The Site requests it after the task accepts an event. Visibility depends on WeChat. |

For larger sends, use a ChatGPT file attachment. Inline base64 and complete document resources are limited to 3 MiB of file data. Office archives must fit within 12 MiB expanded and 4 MiB per XML part. WeChat and host limits may be lower. [Limits and troubleshooting](docs/verification.md#sizes).

> [!IMPORTANT]
> The prompts below install this preview. Upgrades preserve settings and the existing subscription. Short-term quote matching, original audio and generated replies start disabled. For stable instructions, see [v1.2.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.2.0).

One tester of the previous preview reported that only quoted text failed among the features they tried. File types and size limits were not individually verified on a phone. The new quote matching, original audio and generated replies still need [live checks](docs/verification.md#v13).

After saving a new option, review and copy the generated instructions to your original Dot. With audio enabled, the private page can generate a local WAV with randomized knocks so you can test sound recognition without sharing a personal recording.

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
Connect my WeChat to you with private text replies using dot-wechat-ilink-skill 1.3.0-preview.2.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.3.0
Follow the repository instructions, deploy or reuse my private Site, subscribe to messages and give me a private sign-in link if needed.
```

1. Open the private page and scan with your WeChat account. A subscribed, unbound Site requests a code automatically if none is active. Compatible clients can also show an experimental sign-in card.
2. Check for **已绑定** (bound) and **事件已订阅** (subscribed). Keep the page open. Send “Reply with blueberry 739” to ClawBot and check for exactly one matching answer.

Closing the page or putting the device to sleep can interrupt reception. Ask Dot to run `wechat_check` for an occasional manual check.

<a id="cloud"></a>

## Advanced setup · Private Site and cloud receiver

Use this prompt for a new connection or to upgrade an existing installation. An active binding can be reused.

```text
Install or upgrade to dot-wechat-ilink-skill 1.3.0-preview.2 for private WeChat text replies with the page closed.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.3.0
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

Use the v1.1.0 receiver or a reviewed update from main. The v1.0.0 archive predates the runtime compatibility fix. Already bound accounts skip QR generation.

<a id="features"></a>

## Features and upgrades

Ask your original Dot to [upgrade the existing private Site](references/deploy.md#existing-installations) to [1.3.0-preview.2](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.3.0). Keep the same binding, key, database, subscription and cloud receiver. Verify the new tools. Images, text merging and reminders are off until the owner selects **进阶功能** on the private page.

| Feature | Behavior and limits |
| --- | --- |
| Sign-in card · experimental | In a compatible MCP Apps private chat, click to request a temporary QR. Basic reception still needs an open Site. |
| Incoming images | Dot can request up to three new images per message, each at most 12 MiB. Client vision support varies. |
| Image replies · experimental | The owner can request a single image response to a pending DM. Choose a single text, image or document response. [Test image replies](docs/verification.md#outbound). |
| Merge short messages | Combine up to six consecutive texts and 3,500 characters within three seconds in the same intake. The optional second poll can add two seconds. |
| Captions | One attachment-bearing message can share a reply with adjacent text over five seconds in one intake. After media, the extra poll can take four seconds. Published refs stay separate. |
| Voice | With transcription alone, Dot reads only WeChat's transcript and never downloads the recording. Ask for text if missing. |
| Documents | Exchange one permitted file up to 20 MiB. The private page offers PDF, DOCX, XLSX and PPTX samples. Use the returned offset to continue reading a long text before replying. |
| Receiver | After a 130-second gap the open page tries foreground polling. Check the existing receiver using [diagnostics](references/deploy.md#receiver-diagnostics). No separate outage push is scheduled. |
| Setup | Run [install.mjs](scripts/install.mjs) to inspect a dedicated Site before applying changes. Unknown or customized builds require review. |
| Attachment reminders | Enable the topic, matching file type and rich reminders, then authorize one specific ChatGPT attachment per occurrence separately. |
| Owner reminders | Save a topic, send a new DM and authorize the specific task in ChatGPT. The bridge can attempt overnight delivery without a local four-hour cutoff or hourly cap. WeChat can still reject the saved context. |

Read each image before replying, using its own pending ref and index 0 for the first picture. If the original fails, Dot may receive a labeled thumbnail from that same item. An oversized image with no usable thumbnail returns `image_size`. Inspect `wechat_status.lastImage` and the safe error stage first. The owner can request `wechat_media_test` with an active binding and image access enabled. It uploads a tiny synthetic PNG to WeChat’s CDN, downloads it and decrypts it. It reads no stored photos and sends no chat message. Even if `wechat_status.mediaTest.uploaded` is true, immediate readback can return HTTP 400. Check image delivery separately.

The reminder tool has no scheduler. The cloud receiver only polls WeChat. Scheduled reminders need a separate authorized task. Ordinary replies have no built-in two-per-hour limit. Merging can reduce event count. Platform limits still apply.

## Verification

On one account, Dot read an original image, grouped captions, used voice transcripts and read documents. The owner confirmed receiving a text reminder. The owner received and opened a document reply in WeChat. Proactive attachments still need phone confirmation. In an earlier live test the owner received and opened an image reply in WeChat. The send counter increased by one. A separate test that immediately fetches an uploaded image may still return HTTP 400. Overnight reminder delivery and in-chat sign-in still need confirmation.

Check `wechat_status.outbound` for the latest text, image, generated image, document, reminder and attachment reminder attempts. **Accepted** records the upstream response. Confirm receipt in WeChat. Never retry an uncertain result.

<details>
<summary>Earlier versions and test scope</summary>

One private 0.1.1 installation completed QR sign-in, manual messaging, MCP event subscription and an automatic reply in the original WeChat conversation. Version 1.0.0 retains this flow and prevents an empty message reference from listing unrelated pending messages. Its offline tests cover 41 checks and seven lifecycle scenarios, including restarts, retries and renewal. A clean build and an upgrade from 0.1.1 were also simulated. The updated optional receiver on main has since recorded live background polls, event acknowledgment and a successful send. Use the current timer configuration when upgrading from the v1.0.0 archive. The new deployment helper passed simulated account tests and a Wrangler dry run. A fresh install on an independent account and extended uptime still need testing.

</details>

If you see **等待订阅** (waiting for subscription), check the saved tasks and `wechat_status` before retrying. Do not repeat the login unless the binding has expired. If delivery is uncertain, inspect the original chat before sending anything else.

For background operation, close all binding pages. Look for two post-close `timer` readings at least two minutes apart with an advancing `poll` and no errors. Then confirm one real round trip in WeChat. A webhook acknowledgment alone does not confirm delivery.

## Privacy

Only the bound owner's direct messages to ClawBot are processed. Text is the default. Only eligible photos, documents, quoted excerpts, original audio and voice transcripts sent after opt-in can be accessed. The bridge does not access contacts, group conversations, Moments or unrelated chats. Your private Site encrypts login credentials and pending text at rest. It removes the message body after a successful send. Pending messages expire after 24 hours and are pruned on subsequent writes.

If you enable short-term matching, the Site also keeps an encrypted index of new text messages in this chat, including eligible text replies with a WeChat message ID. It holds up to 32 excerpts of 500 characters each. Entries expire after 24 hours. Turning off matching clears the index. The Site does not import chat history.

When reminders are enabled, the Site retains the most recent eligible DM context separately in encrypted storage. Changing topics, pausing reception or disconnecting clears it. Send one new DM after enabling or changing topics, resuming or upgrading a Site that already discarded its context. No morning check-in is required while that context remains usable. The bridge keeps the latest 4,096 topic/ID digests per binding to discourage duplicate sends.

Never publish the Site, login QR, callback URLs, credentials or private chat logs. To disconnect, pause polling, stop the ChatGPT subscription and any timer, select **解除绑定** on the private page, and revoke ClawBot in WeChat.

## Development

Node.js 22.13 or newer. No dependency installation or live credentials required.

```bash
git clone --branch preview/v1.3.0 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/doctor.mjs
node scripts/test.mjs
```

[Agent instructions](AGENTS.md) · [Skill](SKILL.md) · [Bridge](assets/bridge.mjs) · [Security](SECURITY.md) · [Issues](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

## Credits and license

Inspired by [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill). Thanks to [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge), [Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) and [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) for sharing their work.

Independent community project, unaffiliated with Tencent, WeChat or OpenAI. Original code is [MIT licensed](LICENSE). See the QR encoder's [MIT notice](references/qr-mit.txt) and [Apache 2.0 license](references/qr-apache.txt).
