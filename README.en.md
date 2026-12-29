<p align="center">
  <img src="docs/connection.svg" width="246" alt="WeChat ClawBot connects to ChatGPT Dot over iLink">
</p>

<h1 align="center">ChatGPT Dot for WeChat</h1>

<p align="center">
  Chat, compare photos, read files and send work to your computer from WeChat.<br>
  Scan to link your own private Site. No separate model API key required.
</p>

<p align="center">
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.5.0"><img alt="Stable v1.5.0" src="https://img.shields.io/badge/stable-v1.5.0-09855e?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-536476?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="#basic">Get started</a> · <a href="#cloud">Cloud receiver</a> · <a href="#features">Features</a> · <a href="#work">Project tasks</a> · <a href="#upgrade">Upgrade</a> · <a href="docs/verification.md">Troubleshooting</a> · <a href="CHANGELOG.md">Changelog</a>
</p>

**[v1.5.0 is available](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.5.0)**　Delegate parallel research to Dot or continue an existing Codex project on your computer. Receive updates, reports, archives, video and audio in the same WeChat conversation.

**In testing** · [Message grouping fixes and the WeChat task center](#upgrade) are available separately. The default installation stays on v1.5.0.

<a id="basic"></a>

## Install with one prompt

You need **ClawBot** in WeChat and access to **Dot, private Sites, plugins and MCP Events** in ChatGPT. Paste either prompt into a private conversation with the **Dot you want to connect**. Both install [stable v1.5.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.5.0) and include the message subscription.

### Basic setup · Keep the page open

Try the integration without another cloud account. If the page closes or your device sleeps, ask Dot to check for messages manually.

```text
Install dot-wechat-ilink-skill v1.5.0 and reply to my private WeChat texts.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.5.0
Read AGENTS.md and SKILL.md at this tag. Deploy or reuse my private Site and subscribe to messages.
Give me the private QR sign-in link if unbound. Ask me when authorization is needed.
```

<a id="cloud"></a>

### Cloud receiver · Keep chatting with the page closed

For everyday use. Dot needs deployment tools and you need your own **Cloudflare** account. This prompt also works if you already use basic setup.

```text
Install or upgrade to dot-wechat-ilink-skill v1.5.0 for private text replies with the page closed.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.5.0
Follow the advanced setup in AGENTS.md and SKILL.md at this tag for my private Site and Cloudflare receiver.
Reuse my connection and task. Ask me for authorization or sign-in as needed, then verify background reception and a reply.
```

[Automated cloud setup](references/deploy.md#optional-unattended-delivery) is experimental. Confirm your account and separately approve storing the Site service credential as an encrypted Worker secret. This credential grants access to private Site service routes. Cloudflare usage and ChatGPT quotas apply to your own accounts.

### Link and test

1. Approve the plugin when prompted. Open the private page from Dot, scan with WeChat and confirm. Some clients also support an experimental in-chat QR card. Skip sign-in if already linked.
2. Look for **微信已绑定** (linked) and **已订阅** (subscribed). Keep the page open in basic mode. In cloud mode, close all binding pages and wait for Dot to [verify background checks](docs/verification.md#background).
3. Send “Reply only with blueberry 739” to ClawBot. Look for exactly one “blueberry 739” in that chat. If nothing arrives, [check the subscription and receiver](docs/verification.md#subscription). Avoid duplicate tasks.

<a id="work"></a>

## Delegate from WeChat

[Choose permissions once in the original Dot chat](docs/delivery.md#english). You can enable internal agents, existing computer projects, completion notifications and output delivery separately. They require the corresponding tools and your approval.

| Send a message | What happens |
| --- | --- |
| `/dot Compare cost, timeline and risk with three agents. Give me one recommendation.` | Only Dot's internal background agents can take the work. Dot reports actual assignments or explains why it stopped. |
| `Ask Codex on Windows to fix the blank export in my Calendar project and run its tests.` | Start a job in the authorized project and receive a short job ID. The selected Windows or Mac computer must be connected and online. |
| `How is A7 going?` or `Continue A7 and keep the original margins.` | Check the job or continue its thread. An approved independent tracker can send a final update. |
| `Send the new report, ZIP and demo video from A7.` | The tracker retrieves the original files, checks size, format and SHA-256, then sends them to your own chat individually. |

**[21 supported output formats](docs/delivery.md#english)** include JPEG, PNG, ten document formats, restricted ZIP, MP4, MOV, WebM, MP3, M4A, WAV, OGG and FLAC. Each image can be up to **12 MiB**, each other file up to **20 MiB**. Audio and video arrive as files. Delivery needs access to the original bytes. A computer path alone is insufficient.

[WeChat acceptance tests in Chinese](docs/verification.md#v15) · [Computer access](references/device-status.md) · [Changelog](CHANGELOG.md)

<a id="features"></a>

## Everyday chat and reminders

Fresh installs handle your private text messages only. Both modes support these options. Select and save each permission under **进阶功能** (advanced features). To grant additional permissions, review **给 Dot 的授权说明** and send it to the original Dot in ChatGPT.

| Feature | What to expect |
| --- | --- |
| Conversation memory | Ask a follow-up after a reply. Keep up to six answered plain-text exchanges from the same chat for 24 hours, up to 500 characters per message. Clear them anytime. |
| Message grouping | Combine up to six parts and 3,500 characters in one round. Text has a three-second window, attachments and captions five seconds. The optional typing indicator depends on WeChat. |
| [Quoted text](references/quotes.md) | Quote your own text or a Dot reply. Enable short-term matching when WeChat passes only an ID. Paste the text if no excerpt, summary or exact match is available. |
| [Photos](docs/verification.md#images) | Up to **12 MiB** each. Read JPEG, PNG and selected static WebP or GIF files. Thumbnails are supported. Experimental image replies use JPEG or PNG. |
| Photo comparisons | Enable images, grouping and **多图一起看**. Send two or three photos together, immediately followed by your question. Dot can compare them if they arrive in one five-second window under one reference. |
| [Image generation](docs/verification.md#generated) | Enable images and generated replies, then ask Dot to draw something. The task needs an image generator and access to the resulting attachment. |
| Voice transcripts | Use WeChat's transcript. Enabling transcripts alone skips the recording download. |
| [Original audio](references/audio.md) | Listening to WAV, MP3 or supported PCM requires an audio-capable task. PCM16 WAV and PCM also support duration, activity and pause measurements. Use transcripts for SILK unless separately authorized to decode. |
| [Voice replies](references/voice-reply.md) · experimental | Ask for a spoken answer. The task must synthesize and attach an MP3 or PCM16 WAV. WeChat displays a file. Original audio and voice replies are limited to **60 seconds and 3 MiB** each. |
| [Documents](references/deploy.md#file-limits-and-text-pages) | Exchange PDF or DOCX up to **20 MiB** each. Enable extended formats for XLSX, PPTX and UTF-8 TXT, MD, LOG, CSV, TSV or JSON. Read text in pages. Send scans as images. |
| [Reminders](references/deploy.md#owner-reminders) | Save up to five topics and send a new private message. In ChatGPT, separately authorize the timing and content. For attachments, enable rich reminders and the file type, then approve one specific file per reminder. |
| Subscription and diagnostics | **收发记录** shows renewal, expiry, history counts, individual photo reads, quotes and sends. **功能测试** provides image transfer checks, sample files and a listening test. |

Each message or group gets one reply in one format. Use ChatGPT attachments for large files. Inline data and complete document resources are capped at 3 MiB. WeChat, clients and tasks may impose [additional limits](docs/verification.md#sizes).

<a id="upgrade"></a>

## Upgrade an existing installation

| Optional build | What to try | Verification |
| --- | --- | --- |
| [v1.6.0-rc.2](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/blob/46daa4ccafd3c3526fb278c9a7c7f436cb7c1604/README.en.md#upgrade) | Group quick texts, check how they were grouped and review attachment receipts | 24 offline suites passed. Live retest pending |
| [v1.7.0-preview.1](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/blob/5fb352cf47bdb7ec078e0dc5305e2319e93bdf33/README.en.md#upgrade) | Includes the grouping fix. Track new assignments with `/tasks` or extend memory to 24 exchanges over seven days | 27 offline suites passed. Live test pending |

**Upgrade directly to either build.** Follow the instructions in the selected link. The task center and extended memory each require opt-in. Switching memory policies clears prior turns. The prompt below is for the stable release.

To upgrade from an earlier release, delivery-1 or a v1.5 release candidate, send this to **your original Dot**. [Upgrades in place](references/deploy.md#existing-installations) keep existing settings. New permissions start off.

```text
Use https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.5.0
to upgrade my WeChat integration and private Site to v1.5.0 in place.
Keep the binding, key, database, subscription, reminders and receiver.
Verify wechat_status.version is 1.5.0, check available tools and link my settings page.
Check outputSupport=delivery-1, the 21 outbound formats and my existing grants.
Do not create duplicate tasks or replay old messages.
```

<a id="muse"></a>
<a id="verification"></a>

## Common questions

<details>
<summary>Does /dot use my ChatGPT and Codex allowance?</summary>

[OpenAI's usage guide](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits) currently excludes work Dot does itself from the shared allowance. Separate ChatGPT and Codex tasks count. The original Dot must follow the `/dot` restriction. Check its activity for actual delegation. The Site has no billing data.

</details>

<details>
<summary>How does this differ from Muse? Are replies limited to two per hour?</summary>

[Muse](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill/blob/369a9061897c60ad459dc9deecf831251b1ea07c/SKILL.md#L74-L82) runs background checks in its runtime. Here, the open page or cloud receiver prompts your private Site to poll WeChat iLink. MCP Events wakes Dot when a message arrives. The receiver starts a round of sequential checks every minute. Empty polls require no model calls.

The bridge has no two-per-hour reply limit or four-hour reminder cutoff. WeChat can reject an old context. Scheduling and platform quotas still apply. ChatGPT initiates [subscription renewal](references/deploy.md#automatic-subscription-renewal). If delivery expires, ask the original Dot to check the task.

</details>

<details>
<summary>Can I check my computer from WeChat?</summary>

The bridge has no built-in computer access. The message task needs a separate, authorized read-only status source and your explicit approval in ChatGPT to share selected fields with your own WeChat. See [device status and task permissions](references/device-status.md).

</details>

<details>
<summary>How do I verify delivery?</summary>

Check timestamps and results in **收发记录**. Even when WeChat accepts a send, verify the reply on your phone and open any attachments. Never retry an uncertain send. [Verification steps](docs/verification.md#v15) distinguish device checks from simulations.

</details>

## Privacy and shutdown

The bridge handles only your new private messages to ClawBot. It has no access to other conversations, groups, contacts or Moments. Events carry a message reference. The Site encrypts credentials and pending content at rest. Successfully answered messages leave the pending queue. Unanswered messages expire after 24 hours.

Memory and quote matching have separate permissions. The quote index holds up to 32 new text excerpts of 500 characters each for 24 hours. Pausing clears both caches. Keep the Site, QR codes, verification codes and tokens private.

[Security](SECURITY.md) · [Disconnect](docs/verification.md#disconnect) · [Deployment guide](references/deploy.md) · [Report an issue](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

<details>
<summary>Development and offline tests</summary>

Use Node.js 22.13 or newer. No WeChat sign-in required.

```bash
git clone --branch v1.5.0 --depth 1 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/doctor.mjs
node scripts/test.mjs
```

[Agent instructions](AGENTS.md) · [Skill](SKILL.md) · [Bridge](assets/bridge.mjs)

</details>

## Credits and license

Inspired by [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill). Thanks to [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge), [Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) and [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) for sharing their work.

Independent community project, unaffiliated with Tencent, WeChat or OpenAI. Original code is [MIT licensed](LICENSE). See the QR encoder's [MIT notice](references/qr-mit.txt) and [Apache 2.0 license](references/qr-apache.txt).
