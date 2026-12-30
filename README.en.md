<p align="center"><img src="docs/connection.svg" width="246" alt="WeChat ClawBot and ChatGPT Dot"></p>

<h1 align="center">Your Dot in WeChat</h1>

<p align="center">v2.0.0-rc.1 release candidate · No terminal access for Dot · Receive messages after closing the page</p>

[简体中文](README.md) · [Setup and troubleshooting in Chinese](docs/cloud-v2.md) · [Security](SECURITY.md) · [Stable v1.8.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.8.0)

## Already running alpha.2 or alpha.3?

[Update the existing Worker](docs/upgrade-v2.md). Keep the same URL, D1, secret and inbound task. Reauthorize the original plugin with the desired options checked, refresh the tools and update that task. Test a new photo. Do not deploy an additional receiver.

## Set up your own receiver

Check that you can add a custom MCP server in [ChatGPT Plugins](https://chatgpt.com/plugins) and your Dot can subscribe to events. You need a Cloudflare account, a Git provider and a WeChat account with ClawBot. If you already have a working connection, keep it unless you are ready to pause the old receiver and task. Signing in again may invalidate that login.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v2-cloud)

1. Confirm you are deploying the v2-cloud template. Allow Cloudflare to copy it to your Git account. Create a new Worker and a dedicated D1 database. Generate and save a fresh random 32-character alphanumeric password for the OWNER_KEY secret.
2. Open your deployed workers.dev page. Copy its MCP URL into ChatGPT as a custom server and select OAuth discovery. Confirm the hostname matches your Worker before entering the same password on the consent page. Select media for images, voice and documents. Select advanced settings to allow one-off checks of up to six pending DMs and configure additional features. Never send any credentials to Dot.
3. Copy the setup prompt from the page to your existing Dot with the new plugin selected. After the subscription is verified, scan the QR in the card or use the fallback on the Worker page.
4. Close all pages. Send two distinct private texts to ClawBot at least two minutes apart. Check for one matching reply to each.

## What is included

Both grants together expose the 21 tools from v1.8, including two card-only actions. Private text is the default. With media enabled, Dot can use up to three photos, WeChat transcripts, supported audio and ten document types. Each message has a single reply slot for text or an authorized file. Generation and listening depend on the original task.

Use the owner panel to review grouping, typing, quotes, memory, task records, approved topics and attachment delivery. Copy the advanced instructions to the existing Dot. Memory holds up to 100 confirmed plain-text exchanges for 30 days. Changing modes clears the previous history. Task records hold up to 50 entries for 30 days. Clear records or revoke advanced access on the same Worker.

[Workflows](docs/dot-workflows-v2.md) include native Dot agents, existing Codex projects, status queries, independent completion notices and verified ZIP, video and audio delivery. They require separate authorization in ChatGPT and the corresponding native tools. A Worker cannot provide device access, create native agents or guarantee free usage. The integration does not import Site credentials or copy V1 conversations. Pause the old receiver and task before switching.

## Validation

The packaged Worker runs against local D1 and simulated WeChat and ChatGPT services in tests. [Real-device checks](docs/rc-checks.md) are pending before stable release. A bounded series of long polls starts each minute. Latency and usage vary. Do not follow legacy instructions that transfer a Site credential outside its issuing Site.
