# Private cloud deployment

Use only the owner's resources. The templates are public. Keep each deployed Site, its configuration, credentials and data private.

## Prepare

- Use Node.js 22.13+ and run `node scripts/verify.mjs`, `node scripts/lifecycle.mjs`, `node scripts/onboarding.mjs` and `node scripts/timer-pump.mjs` inside this skill. Tests use memory-only SQLite and simulated network responses.
- Follow the current Sites workflow. Create a private, dedicated Worker ESM starter, register the Site, and persist its own project ID first. From this skill run `node scripts/prepare.mjs /absolute/path/to/new-site`. This installs the Worker, embeds the page and QR encoder, sets the MCP and DB declarations, and adds the initial D1 migration. Never point it at an unrelated or already customized project.
- Configure a fresh cryptographically random 32-byte base64 secret BRIDGE_KEY in the new Site's secret manager via protected tool input. Keep it out of files, chat and logs. Never rotate it without a data migration. Publish privately through the Site workflow using the starter build and validation commands. Check that the migration is packaged.
- Check the MCP connection and plugin installation. Site service access supports POST /health, /diagnose, /tick with X-Dot-Timer set to 1 and the platform's OAI-Sites-Authorization bearer credential sent only to that Site. No visitor credentials. /diagnose requests a disposable QR for connectivity validation only when there is no login or active QR. It returns no QR data. /health returns counters and state, never messages. Do not change Site audience or generate bypass credentials to troubleshoot.
- Check the Site root in a signed-in browser. The owner must authorize WeChat. A device showing its own QR may need a second screen. Follow SKILL.md for subscription and acceptance.

## Existing installations

A working 0.1.1 Site already supports foreground replies. Check `wechat_status` and the saved Dot task first. A repository update alone does not change a deployed Site. The preview uses the same schema as 0.1.1 and 1.0.0. The timer works with either existing Site without re-binding or updating its Worker. If asked to upgrade, preserve the Site identity, access policy, D1 binding, BRIDGE_KEY and subscription. Review local customizations, update the bundled Worker and page in the same project, validate it and publish privately. Do not re-run the initial migration. Recheck the version, binding and subscription before testing a fresh owner message. Do not replay existing messages.

## Optional unattended delivery

The Site can be polled through its authenticated `/tick` service route. The optional Cloudflare Worker provides the clock. It requires the owner's own Cloudflare account and explicit permission to store the Site service credential as a Worker secret. This credential grants service access to the private Site. Never send it to an unrelated service. Keep it out of prompts, source, shell arguments, screenshots, build logs, client bundles and public repositories.

1. Check the Site is active, owner-private, bound, subscribed and unpaused. Check the saved Dot task, existing timer activity and prior timer deployments. Stop another independent iLink poller first. Do not replace a working timer simply because a foreground page is open.
2. Prepare a separate private directory with `node scripts/timer-config.mjs https://YOUR-PRIVATE-SITE.chatgpt.site /absolute/new-empty-timer-directory`. Use the exact hosted Site origin. Do not publish the generated directory. Its configuration disables the public endpoint and preview URLs.
3. In that directory, use a current Wrangler v4. If needed, use `wrangler login --device --browser=false --scopes account:read user:read workers_scripts:write` and have the owner authorize on Cloudflare. Verify the intended account via `wrangler whoami`. Review the generated name, check for collisions with `wrangler deployments list`, and stop on an ambiguous result. Use `wrangler deploy --dry-run` first.
4. Run `wrangler deploy` for the new Worker. The scheduler does nothing without a secret. With permission, supply the correct Site service credential to `wrangler secret put SITE_SERVICE` through protected standard input. Confirm the secret name and deployment. On a temporary machine, sign out of temporary Wrangler sessions after validation. Never change unrelated Workers, zones, plans or account settings.
5. Ask the owner to close all binding pages. Allow for [Cron propagation](https://developers.cloudflare.com/workers/configuration/cron-triggers/). Check two successful background polls across separate minutes via `wechat_status` or `/health`. Verify `timer` and `poll` advance and `error` is empty. Confirm a fresh private text reaches the right Dot and the owner receives a single matching reply. Report the observed status accurately if a check is outstanding.
6. Pause reception in the Site to stop processing new messages. For a full shutdown, set the receiver's `triggers.crons` to `[]` and redeploy, remove the Worker secret with `wrangler secret delete SITE_SERVICE`, and confirm background timestamps stop advancing. Remove the dedicated Worker when no longer needed. Do not delete the Site, database or unrelated resources.

### Runtime compatibility

Keep the receiver and the Site on a Workers runtime supporting [redirect rejection](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#reject-redirects-in-fetch). Use a compatibility date of at least `2026-12-22` or explicitly enable `fetch_redirect_error` on an older compatible runtime. Otherwise the Worker can fail while constructing the request, before the Site receives it. Do not switch to following redirects. To update a receiver created with a previous template, change the compatibility setting and replace the receiver script in the original dedicated project. Preserve the Site origin, secret, project name and schedule.

With a current `workerd` on PATH, run `node scripts/timer-runtime.mjs` for a separate local runtime check. This builds a temporary config with the real compatibility date and exercises the request constructor without sending network traffic.

### Timing and cost

Each minute the receiver starts a bounded run of sequential checks during a 60-second window. After a completed long poll it waits two seconds. Occupied leases back off for 3, 6 and then 12 seconds. A final request can finish in the next minute. The Site serializes polling across tabs and overlapping runs. Transport or authentication errors stop the current run. No model call is needed for an empty poll.

Budget for 1,440 scheduled invocations per day and at most 30 Site requests per invocation (43,200 per day at the maximum). Long polls normally lower the number. In addition, consider Site requests, storage operations and actual Dot usage. Scheduling jitter, provider limits, connection failures and expired subscriptions can interrupt reception. This is not an uptime or latency guarantee.

## Limits

The Site trusts the owner-private dispatch boundary. Do not expose the Worker as an unprotected server. It stores one encrypted state document, up to 50 pending messages and 512 recent identifiers. Unanswered text expires logically at 24 hours and is pruned on writes. Unknown send results are held. Pausing does not cancel an in-flight network call. A verified callback uses an explicit HTTPS hostname list with no redirects. Workers fetch cannot implement custom DNS pinning. Reject unrecognized callback hosts and verify with official documentation before changing that list. Retain both QR license files when distributing. Retain the project MIT license.
