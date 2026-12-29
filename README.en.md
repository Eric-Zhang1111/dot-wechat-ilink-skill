<p align="center">
  <img src="docs/connection.svg" width="246" alt="WeChat ClawBot connects to ChatGPT Dot over iLink">
</p>

<h1 align="center">ChatGPT Dot for WeChat</h1>

<p align="center">
  Chat, compare photos, read files and send work to your computer from WeChat.<br>
  Scan to link your own private Site. No separate model API key required.
</p>

<p align="center">
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.7.0"><img alt="Preview 1.7.0-preview.2" src="https://img.shields.io/badge/preview-v1.7.0--preview.2-b56a0b?style=flat-square"></a>
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.6.0"><img alt="Stable v1.6.0" src="https://img.shields.io/badge/stable-v1.6.0-09855e?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-536476?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="#basic">Get started</a> · <a href="#cloud">Cloud receiver</a> · <a href="#features">Features</a> · <a href="#work">Project tasks</a> · <a href="#upgrade">Upgrade</a> · <a href="docs/verification.md">Troubleshooting</a> · <a href="CHANGELOG.md">Changelog</a>
</p>

**[v1.7.0-preview.2](docs/verification.md#v17)**　Check tasks from WeChat or extend conversation memory to 24 turns over seven days. Both features are optional. Review both changes together and confirm once on your private page. For everyday use, follow the [stable v1.6.0 guide](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.6.0#readme).

<a id="basic"></a>

## Install with one prompt

You need **ClawBot** in WeChat and access to **Dot, private Sites, plugins and MCP Events** in ChatGPT. Paste either prompt into a private conversation with the **Dot you want to connect**. Both prompts opt in to the **preview** and include the message subscription.

### Basic setup · Keep the page open

Try the integration without another cloud account. If the page closes or your device sleeps, ask Dot to check for messages manually.

```text
Install dot-wechat-ilink-skill v1.7.0-preview.2 and reply to my private WeChat texts.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.7.0
Pin one commit and read its AGENTS.md and SKILL.md. Deploy or reuse my private Site and subscribe to messages.
Give me the private QR sign-in link if unbound. Ask me when authorization is needed.
```

<a id="cloud"></a>

### Cloud receiver · Keep chatting with the page closed

For everyday use. Dot needs deployment tools and you need your own **Cloudflare** account. This prompt also works if you already use basic setup.

```text
Install dot-wechat-ilink-skill v1.7.0-preview.2 for private replies with the page closed.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.7.0
Pin one commit and follow the advanced setup in its AGENTS.md and SKILL.md for my private Site and Cloudflare receiver.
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
| `/tasks` or `What is still running?` | List new jobs registered through WeChat. Existing computer projects are never scanned automatically. |
| `/task T42AF09` or `How is T42AF09 going?` | Look up the actual short ID. Progress checks are read-only. |
| `Continue T42AF09 and keep the original margins.` | Continue the authorized thread. An approved independent tracker can send a final update. |
| `Send the new report, ZIP and demo video from T42AF09.` | The tracker retrieves the original files, checks size, format and SHA-256, then sends them to your own chat individually. |

**[21 supported output formats](docs/delivery.md#english)** include JPEG, PNG, ten document formats, restricted ZIP, MP4, MOV, WebM, MP3, M4A, WAV, OGG and FLAC. Each image can be up to **12 MiB**, each other file up to **20 MiB**. Audio and video arrive as files. Delivery needs access to the original bytes. A computer path alone is insufficient.

[WeChat acceptance tests in Chinese](docs/verification.md#v15) · [Computer access](references/device-status.md) · [Changelog](CHANGELOG.md)

<a id="features"></a>

## Everyday chat and reminders

Fresh installs handle your private text messages only. Both modes support these options. Select and save each permission under **进阶功能** (advanced features). To grant additional permissions, review **给 Dot 的授权说明** and send it to the original Dot in ChatGPT.

| Feature | What to expect |
| --- | --- |
| [Conversation memory](docs/verification.md#v17) | Standard keeps up to 6 answered plain-text exchanges for 24 hours. Extended keeps up to 24 for 7 days. Each side gets 500 characters per turn and each lookup returns up to 12,000 characters. Switching modes clears earlier turns. |
| [Task center](docs/delivery.md#english) | Enable 微信任务中心 under 任务与提醒 and authorize your original Dot. Keep up to 50 records for 30 days. Clearing the index leaves the original jobs running. |
| Message grouping | Group up to six parts and 3,500 characters across polls within a round. Allow up to three seconds between texts and six seconds overall. Attachments and captions share five seconds. Commands such as `/dot` and `/codex` stay separate. WeChat controls the typing indicator. |
| [Quoted text](references/quotes.md) | Quote your own text or a Dot reply. Enable short-term matching when WeChat passes only an ID. Paste the text if no excerpt, summary or exact match is available. |
| [Photos](docs/verification.md#images) | Up to **12 MiB** each. Read JPEG, PNG and selected static WebP or GIF files. Thumbnails are supported. Experimental image replies use JPEG or PNG. |
| Photo comparisons | Enable images, grouping and **多图一起看**. Send two or three photos together, immediately followed by your question. Dot can compare them if they arrive in one five-second window under one reference. |
| [Image generation](docs/verification.md#generated) | Enable images and generated replies, then ask Dot to draw something. The task needs an image generator and access to the resulting attachment. |
| Voice transcripts | Use WeChat's transcript. Enabling transcripts alone skips the recording download. |
| [Original audio](references/audio.md) | Listening to WAV, MP3 or supported PCM requires an audio-capable task. PCM16 WAV and PCM also support duration, activity and pause measurements. Use transcripts for SILK unless separately authorized to decode. |
| [Voice replies](references/voice-reply.md) · experimental | Ask for a spoken answer. The task must synthesize and attach an MP3 or PCM16 WAV. WeChat displays a file. Original audio and voice replies are limited to **60 seconds and 3 MiB** each. |
| [Documents](references/deploy.md#file-limits-and-text-pages) | Exchange PDF or DOCX up to **20 MiB** each. Enable extended formats for XLSX, PPTX and UTF-8 TXT, MD, LOG, CSV, TSV or JSON. Read text in pages. Send scans as images. |
| [Reminders](references/deploy.md#owner-reminders) | Save up to five topics and send a new private message. In ChatGPT, separately authorize the timing and content. For attachments, enable rich reminders and the file type, then approve one specific file per reminder. |
| Subscription and diagnostics | [收发记录](docs/verification.md#v16) shows reply progress, renewals, history counts, photo reads, quotes and sends. Check text reminders separately from the last 12 proactive attachment attempts. |

Each message or group gets one reply in one format. Use ChatGPT attachments for large files. Inline data and complete document resources are capped at 3 MiB. WeChat, clients and tasks may impose [additional limits](docs/verification.md#sizes).

<a id="upgrade"></a>

## Upgrade an existing installation

To [upgrade in place](references/deploy.md#existing-installations) directly from v1.5.0, both v1.6.0 candidates, v1.6.0 and v1.7.0-preview.1, send this to **your original Dot**. Existing settings and permissions stay in place.

**Enable the new features** in your private Site under 进阶功能. Choose 任务与提醒 → 微信任务中心 for the task center or 对话与记忆 → 扩展 for extended memory. Select 保存设置 and review the changes before choosing 确认保存. **Changing the memory policy clears prior turns.** Check 已保存 and [verify permissions with your original Dot](docs/verification.md#v17).

```text
Upgrade my integration and private Site to v1.7.0-preview.2 in place.
https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/preview/v1.7.0
Pin one commit and read its AGENTS.md and SKILL.md.
Keep the binding, key, database, subscription, reminders, receiver and grants.
Check wechat_status.version=1.7.0-preview.2, taskStats, memoryPolicy and my enabled formats.
Keep my original memory setting. Leave the task center and extended memory off. Link my settings page.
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

Check timestamps and results in **收发记录**. Even when WeChat accepts a send, verify the reply on your phone and open any attachments. Never retry an uncertain send. [Verification steps](docs/verification.md#v16) distinguish device checks from simulations.

</details>

## Privacy and shutdown

The bridge handles only your new private messages to ClawBot. It has no access to other conversations, groups, contacts or Moments. Events carry a message reference. The Site encrypts credentials and pending content at rest. Successfully answered messages leave the pending queue. Unanswered messages expire after 24 hours.

Memory, quote matching and the task center have separate permissions. The quote index holds up to 32 new text excerpts of 500 characters each for 24 hours. Pausing clears memory and quote matching. Clear task records separately under 任务与提醒. Keep the Site, QR codes, verification codes and tokens private.

[Security](SECURITY.md) · [Disconnect](docs/verification.md#disconnect) · [Deployment guide](references/deploy.md) · [Report an issue](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

<details>
<summary>Development and offline tests</summary>

Use Node.js 22.13 or newer. No WeChat sign-in required.

```bash
git clone --branch preview/v1.7.0 --depth 1 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/doctor.mjs
node scripts/test.mjs
```

[Agent instructions](AGENTS.md) · [Skill](SKILL.md) · [Bridge](assets/bridge.mjs)

</details>

## Credits and license

Inspired by [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill). Thanks to [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge), [Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) and [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) for sharing their work.

Independent community project, unaffiliated with Tencent, WeChat or OpenAI. Original code is [MIT licensed](LICENSE). See the QR encoder's [MIT notice](references/qr-mit.txt) and [Apache 2.0 license](references/qr-apache.txt).
