> **v2.0.0-alpha.1 development branch** · [Browser-based Cloudflare setup pilot](docs/cloud-v2.md)
>
> A prepared private Site can deploy the receiver without a shell or Wrangler on Dot. The OAuth integration has only been tested with simulated accounts. Public enrollment is closed. The instructions below still install [stable v1.8.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.8.0).

<p align="center">
  <img src="docs/connection.svg" width="246" alt="WeChat ClawBot connects to ChatGPT Dot over iLink">
</p>

<h1 align="center">ChatGPT Dot for WeChat</h1>

<p align="center">
  Chat, compare photos, read files and send work to your computer from WeChat.<br>
  Scan to link your own private Site. No separate model API key required.
</p>

<p align="center">
  <a href="https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/releases/tag/v1.8.0"><img alt="Stable v1.8.0" src="https://img.shields.io/badge/stable-v1.8.0-09855e?style=flat-square"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-536476?style=flat-square"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong> · <a href="#basic">Get started</a> · <a href="#cloud">Close the page</a> · <a href="#features">Features</a> · <a href="#work">Project tasks</a> · <a href="#upgrade">Upgrade</a> · <a href="docs/verification.md">Troubleshooting</a> · <a href="CHANGELOG.md">Changelog</a>
</p>

<a id="basic"></a>

## Ask Dot, then scan

Send this to **your Dot in a private ChatGPT chat**. Use the same message to [upgrade an existing connection](#upgrade).

```text
Use https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.8.0 to connect to my WeChat and reply to my texts. If already connected, upgrade in place and keep my settings. Check whether I can close the page without a Cloudflare account.
```

- **First time?** Dot [checks and prepares your private Site and task](docs/connect.md). Approve the prompts, open your private link and scan with your own WeChat account. Say “Hi” to ClawBot and check for a reply.
- **Already connected?** Use your original Dot. An active binding skips the scan. Existing receivers stay in place.
- **Want different settings?** Ask Dot to enable photo comparisons and voice transcripts, for example. Review the [proposed changes](docs/preferences.md) on your private page and confirm once. Dot checks the task against your approvals.

**Basic reception requires the binding page to stay open.** Scheduled ChatGPT checks and an always-on device are two alternatives that require no Cloudflare account. Both need separate approval and have only been tested locally.

<a id="cloud"></a>

<details>
<summary><strong>How can I receive messages with the page closed?</strong></summary>

Dot reuses an existing receiver first. If none is available, consider these [Cloudflare-free options](docs/background.md). Both still need live WeChat tests.

| Method | Requirements |
| --- | --- |
| ChatGPT scheduled checks | Your account must support scheduled tasks with access to `wechat_receive`. Each run checks once at a supported interval. Tasks may consume quota. Messages wait until the next check. |
| [Your own device](docs/connect.md#device) | A secure pipe must pass the Site service credential to the receiver process. Keep the device awake and online. Closing the process or putting the device to sleep stops reception. |

An optional [Cloudflare Worker](references/deploy.md#optional-unattended-delivery) needs deployment tools, your own cloud account and separate consent. Automated setup is experimental. The Worker stores a credential with access to private Site service routes as an encrypted secret. Your account covers resource usage.

Close all binding pages, ask Dot to confirm that checks continue and verify a single matching reply to a new WeChat message.

</details>

<details>
<summary>Requirements and troubleshooting</summary>

You need ClawBot in WeChat and access to Dot, private Sites, plugins and MCP Events in ChatGPT. Basic setup needs no other cloud account. Once subscribed, a new user's private page requests a QR code automatically. Some clients support an experimental in-chat QR card. The card alone cannot check for messages continuously.

If the code or reply is missing, ask the same Dot to [check the connection](docs/verification.md#subscription) before scanning again. Keep QR images, codes and keys out of chat.

</details>

[v1.8.0 checks and troubleshooting](docs/verification.md#v18) · [File limits explained](docs/media-limits.md) · [Changelog](CHANGELOG.md)

<a id="features"></a>

## Chat and reminders

Fresh installs handle only your new private text messages to ClawBot. Ask your Dot to prepare optional settings, or use **进阶功能** on your private page. Each message or group gets at most one reply.

| Feature | What to expect |
| --- | --- |
| [Conversation memory](docs/preferences.md#长记忆) | Standard keeps 6 turns for 24 hours. Extended keeps 24 for 7 days. Optional long memory holds up to 100 turns, 30 days or 256 KiB. Only answered plain-text exchanges from this chat qualify. **Switching modes clears earlier turns.** |
| Grouping and [quotes](references/quotes.md) | Group up to 6 parts and 3,500 characters within one round. Texts allow 3 seconds between parts and 6 overall. Attachments and captions share 5 seconds. Commands stay separate. Optional short-term matching can find quoted text by ID. |
| [Photos](docs/verification.md#images) and [generation](docs/verification.md#generated) | Read JPEG, PNG and selected static WebP or GIF files up to 16 MiB each. To compare photos, enable grouping and comparisons, send 2–3 together and ask immediately. Generating images needs an image tool and access to the resulting JPEG or PNG. |
| [Audio](references/audio.md) and [voice replies](references/voice-reply.md) | Transcripts use WeChat's text. Original audio needs consent and a task that can listen. Request an MP3 or PCM16 WAV reply if synthesis is available. Original audio and voice replies are limited to 60 seconds and 3 MiB each. |
| [Documents](docs/media-limits.md) | PDF and DOCX up to 20 MiB. Extended formats add TXT, MD and LOG up to 32 MiB and XLSX, PPTX, CSV, TSV and JSON up to 20 MiB. Text supports pagination. |
| [Reminders](docs/preferences.md#提醒主题) | Manually list allowed topics on your private page. Each name allows 1–32 characters. An 8 KiB list budget replaces the five-topic limit. After changing topics, send a fresh message and approve the timing and content separately in ChatGPT. |
| [Diagnostics](docs/verification.md#v16) | **收发记录** shows renewals, reply progress, memory, attachments and quotes. Text reminders have their own receipt alongside the last 12 proactive attachment attempts. |

Long memory keeps up to 3,500 UTF-16 code units per side per turn. Standard and extended keep 500. Each page returns up to 12,000 units. Dot can request earlier turns when needed. The oldest complete exchanges expire first. Other WeChat chats and global ChatGPT memory stay separate.

<a id="work"></a>

## Delegate from WeChat

[Review permissions with your original Dot](docs/delivery.md#english) for internal agents, computer projects, task history, completion updates and file delivery separately.

| Send a message | What happens |
| --- | --- |
| `/dot Use three agents to assess cost, timeline and risk.` | Only Dot's internal background agents can take the work. Dot reports assignments or explains why it stopped. |
| `Ask Codex on Windows to fix the blank export in my Calendar project and run its tests.` | Start an authorized job and get a short ID. Your [Windows or Mac](references/device-status.md) must be connected and online. |
| `/tasks` or `/task T42AF09` | Check registered jobs without rerunning them. Use the actual short ID. The task center keeps up to 50 records for 30 days. |
| `Continue T42AF09 and send the final report and demo video.` | Resume the original thread. An authorized independent tracker can report completion and verify each new file before delivery. |

[21 output formats](docs/delivery.md#english) include images up to 16 MiB, TXT, MD, LOG and eight audio or video formats up to 32 MiB, and other documents and restricted ZIP up to 20 MiB. Use real attachments for large files. Inline data and complete document resources are capped at 3 MiB. A computer path alone cannot transfer a file.

<a id="upgrade"></a>

## Upgrade in place

Send the [message above](#basic) to your original Dot. It checks the installed version and upgrades your private Site in place, keeping the binding, subscription, receiver, tasks and permissions. An upgrade alone leaves long memory and computer access unchanged.

Dot checks that the live version is `1.8.0` and skips deployment if you are already up to date. Your next ordinary message can verify replies.

[Upgrade steps](docs/connect.md#原地安装与更新) · [Version and feature checks](docs/verification.md#v18)

<a id="muse"></a>
<a id="verification"></a>

## Common questions

<details>
<summary>Does /dot use my allowance?</summary>

`/dot` restricts work to Dot's own agents. The Site cannot measure usage or promise zero cost. Check the original Dot's activity and [account usage rules](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits).

</details>

<details>
<summary>How does this differ from Muse? Are replies limited to two per hour?</summary>

[Muse](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill/blob/369a9061897c60ad459dc9deecf831251b1ea07c/SKILL.md#L74-L82) checks for messages in its background runtime. Here, the page or an [independent receiver](docs/background.md) triggers a Site check. MCP Events wakes Dot on new messages.

The bridge has no two-per-hour reply limit or four-hour reminder cutoff. WeChat can reject an old context. Scheduling, platform quotas and [subscription renewals](references/deploy.md#automatic-subscription-renewal) also affect replies.

</details>

<details>
<summary>How do I verify delivery?</summary>

Check timestamps and results in **收发记录**. Even when WeChat accepts a send, verify the reply on your phone and open any attachments. Avoid retrying uncertain sends. [Verification steps](docs/verification.md#v18) distinguish device checks from simulations.

</details>

## Privacy and shutdown

The Site has no access to other conversations, groups, contacts or Moments. Events carry a message reference. Credentials and pending content are encrypted at rest. Successfully answered messages leave the pending queue. Unanswered messages expire after 24 hours.

Pausing clears memory and the quote cache. The cache holds up to 32 text excerpts for 24 hours. Clear task records separately under **任务与提醒**. Clearing leaves the original jobs running.

[Security](SECURITY.md) · [Disconnect](docs/verification.md#disconnect) · [Deployment guide](references/deploy.md) · [Report an issue](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/issues)

<details>
<summary>Development and offline tests</summary>

Use Node.js 22.13 or newer. No WeChat sign-in required.

```bash
git clone --branch v1.8.0 --depth 1 https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill.git
cd dot-wechat-ilink-skill
node scripts/test.mjs --setup
node scripts/test.mjs
```

[Agent instructions](AGENTS.md) · [Skill](SKILL.md) · [Bridge](assets/bridge.mjs)

</details>

## Credits and license

Inspired by [Muse WeChat iLink Skill](https://github.com/samirlindskog538-web/muse-wechat-ilink-skill). Thanks to [WeChat iLink Muse Bridge](https://github.com/gfydfhcf/wechat-ilink-muse-bridge), [Weixin Agent Bridge](https://github.com/devinqiu888/weixin-agent-bridge) and [Dot WeChat Bridge](https://github.com/Fanch-hui/dot-wechat-bridge) for sharing their work.

Independent community project, unaffiliated with Tencent, WeChat or OpenAI. Original code is [MIT licensed](LICENSE). See the QR encoder's [MIT notice](references/qr-mit.txt) and [Apache 2.0 license](references/qr-apache.txt).
