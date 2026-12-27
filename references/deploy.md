# Private cloud deployment

Use only the owner's resources. The templates are public. Keep each deployed Site, its configuration, credentials and data private.

## Prepare

- Use Node.js 22.13+ and run `node scripts/verify.mjs` and `node scripts/lifecycle.mjs` inside this skill. Tests use memory-only SQLite and simulated network responses.
- Follow the current Sites workflow. Create a private, dedicated Worker ESM starter, register the Site, and persist its own project ID first. From this skill run `node scripts/prepare.mjs /absolute/path/to/new-site`. This installs the Worker, embeds the page and QR encoder, sets the MCP and DB declarations, and adds the initial D1 migration. Never point it at an unrelated or already customized project.
- Configure a fresh cryptographically random 32-byte base64 secret BRIDGE_KEY in the new Site's secret manager via protected tool input. Keep it out of files, chat and logs. Never rotate it without a data migration. Publish privately through the Site workflow using the starter build and validation commands. Check that the migration is packaged.
- Check the MCP connection and plugin installation. Site service access supports POST /health, /diagnose, /tick with X-Dot-Timer set to 1 and the platform's OAI-Sites-Authorization bearer credential sent only to that Site. No visitor credentials. /diagnose requests a disposable QR for connectivity validation only when there is no login or active QR. It returns no QR data. /health returns counters and state, never messages. Do not change Site audience or generate bypass credentials to troubleshoot.
- Check the Site root in a signed-in browser. The owner must authorize WeChat. A device showing its own QR may need a second screen. Follow SKILL.md for subscription and acceptance.

## Existing installations

A working 0.1.1 Site already supports foreground replies. Check `wechat_status` and the saved Dot task first. A repository update alone does not change a deployed Site. An upgrade to 1.0.0 needs no schema change or re-binding. If asked to upgrade, preserve the Site identity, access policy, D1 binding, BRIDGE_KEY and subscription. Review local customizations, update the bundled Worker and page in the same project, validate it and publish privately. Do not re-run the initial migration. Recheck the version, binding and subscription before testing a fresh owner message. Do not replay existing messages.

## Optional unattended delivery

This mode is experimental. The default installation uses the open binding page.

A private Site has no built-in always-on listener here. One Worker Cron invocation each minute can run one long poll. This has gaps and is not guaranteed real-time. It requires a separate user-controlled Cloudflare account, outbound access, and permission to store the private Site service credential as a Worker secret. Explain the credential grants Site service access and the timer consumes requests. Do not transfer it without authorization or put it in a prompt, repository, browser bundle or shell arguments.

1. Create the timer project with `node scripts/timer-config.mjs https://YOUR-PRIVATE-SITE.chatgpt.site /absolute/new-empty-timer-directory`. Use the exact hosted Site origin. Check the generated name for collisions and confirm the intended Cloudflare account before writing.
2. In that directory use Wrangler v4 interactive login if needed and verify the account. Run `wrangler deploy` then `wrangler secret put SITE_SERVICE` via protected stdin. Use only a credential the user has authorized for their own timer and this specific Site. If unavailable do not claim background service. No public inbound endpoint is required. No model should run just to keep the timer alive.
3. Close the page after binding. Confirm /health has fresh timer and poll timestamps over two separate minutes, and confirm an actual private text round trip. To stop, change crons to [] and redeploy, remove SITE_SERVICE and verify no more timer activity. Do not delete unrelated projects.

## Limits

The Site trusts the owner-private dispatch boundary. Do not expose the Worker as an unprotected server. It stores one encrypted state document, up to 50 pending messages and 512 recent identifiers. Unanswered text expires logically at 24 hours and is pruned on writes. Unknown send results are held. Pausing does not cancel an in-flight network call. A verified callback uses an explicit HTTPS hostname list with no redirects. Workers fetch cannot implement custom DNS pinning. Reject unrecognized callback hosts and verify with official documentation before changing that list. Retain both QR license files when distributing. Retain the project MIT license.
