<p align="center"><img src="docs/connection.svg" width="246" alt="WeChat ClawBot and ChatGPT Dot"></p>

<h1 align="center">Your Dot in WeChat</h1>

<p align="center">V2 private text preview · No terminal access for Dot · Receive messages after closing the page</p>

[简体中文](README.md) · [Setup and troubleshooting in Chinese](docs/cloud-v2.md) · [Security](SECURITY.md) · [Stable v1.8.0](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.8.0)

## Set up your own receiver

Check that you can add a custom MCP server in [ChatGPT Plugins](https://chatgpt.com/plugins) and your Dot can subscribe to events. You need a Cloudflare account, a Git provider and a WeChat account with ClawBot. If you already have a working connection, keep it unless you are ready to pause the old receiver and task. Signing in again may invalidate that login.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v2-cloud)

1. Confirm you are deploying the v2-cloud template. Allow Cloudflare to copy it to your Git account. Create a new Worker and a dedicated D1 database. Generate and save a fresh random 32-character alphanumeric password for the OWNER_KEY secret.
2. Open your deployed workers.dev page. Copy its MCP URL into ChatGPT as a custom server and select OAuth discovery. Confirm the hostname matches your Worker before entering the same password on the consent page. Never send any credentials to Dot.
3. Copy the setup prompt from the page to your existing Dot with the new plugin selected. After the subscription is verified, scan the QR in the card or use the fallback on the Worker page.
4. Close all pages. Send two distinct private texts to ClawBot at least two minutes apart. Check for one matching reply to each.

## Preview coverage

Version 2.0.0-alpha.2 supports the owner's private text only. One cron invocation per minute runs a bounded series of long polls. Latency and usage vary. The real bundle passed isolated tests with simulated WeChat and ChatGPT endpoints. The live Cloudflare form recognized the branch, D1 binding and owner secret. Actual deployment and live delivery still need testing.

This independent Worker replaces the Site for this trial. It does not import existing credentials or enable media, reminders or computer tasks. Do not follow legacy instructions that transfer a Site credential outside the issuing Site.
