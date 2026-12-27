# Private cloud deployment

Use only the owner's resources. The templates are public. Keep each deployed Site, its configuration, credentials and data private.

## Prepare

- Use Node.js 22.13+ and run `node scripts/verify.mjs`, `node scripts/lifecycle.mjs`, `node scripts/onboarding.mjs`, `node scripts/timer-pump.mjs` and `node scripts/cloud-setup-test.mjs` inside this skill. Tests use memory-only SQLite and simulated network responses.
- Follow the current Sites workflow. Create a private, dedicated Worker ESM starter, register the Site, and persist its own project ID first. From this skill run `node scripts/prepare.mjs /absolute/path/to/new-site`. This installs the Worker, embeds the page and QR encoder, sets the MCP and DB declarations, and adds the initial D1 migration. Never point it at an unrelated or already customized project.
- Configure a fresh cryptographically random 32-byte base64 secret BRIDGE_KEY in the new Site's secret manager via protected tool input. Keep it out of files, chat and logs. Never rotate it without a data migration. Publish privately through the Site workflow using the starter build and validation commands. Check that the migration is packaged.
- Check the MCP connection and plugin installation. Site service access supports POST /health, /diagnose, /tick with X-Dot-Timer set to 1 and the platform's OAI-Sites-Authorization bearer credential sent only to that Site. No visitor credentials. /diagnose requests a disposable QR for connectivity validation only when there is no login or active QR. It returns no QR data. /health returns counters and state, never messages. Do not change Site audience or generate bypass credentials to troubleshoot.
- Check the Site root in a signed-in browser. The owner must authorize WeChat. A device showing its own QR may need a second screen. Follow SKILL.md for subscription and acceptance.

## Existing installations

A working 0.1.1 Site already supports foreground replies. Check `wechat_status` and the saved Dot task first. A repository update alone does not change a deployed Site. The timer works with either existing Site without re-binding or updating its Worker. If asked to upgrade, preserve the Site identity, access policy, D1 binding, BRIDGE_KEY and subscription. Review local customizations, update the bundled Worker and page in the same project, validate it and publish privately. Do not re-run the initial migration. Recheck the version, binding and subscription before testing a fresh owner message. Do not replay existing messages.

## Optional unattended delivery

The Site can be polled through its authenticated `/tick` service route. The optional Cloudflare Worker provides the clock. It requires the owner's own Cloudflare account and explicit permission to store the Site service credential as a Worker secret. This credential grants service access to the private Site. Never send it to an unrelated service. Keep it out of prompts, source, shell arguments, screenshots, build logs, client bundles and public repositories.

### Advanced installation

Dot coordinates the following steps for each owner. Use the native Sites workflow above for the private Site, including the initial database and its independent BRIDGE_KEY. Keep its identity and database on upgrades. The separate [cloud setup helper](../scripts/cloud-setup.mjs) handles a new receiver. It never creates a ChatGPT Site, subscribes on another Dot's behalf or changes WeChat login.

1. In the target Dot, confirm the saved event task and recent `wechat_status` for the same Site. Require an active, owner-only Site, successful binding and subscription, no pause and no current error. Check previously configured accounts, Workers, schedules and background timestamps, especially after renames. If a receiver exists, confirm its origin and verify it in place. Do not run a second polling client.
2. Use a current Wrangler v4 executable on PATH in a trusted private environment. For a new login, [device authorization](https://developers.cloudflare.com/workers/wrangler/commands/general/) is available through `wrangler login --device --browser=false --scopes account:read user:read workers_scripts:write`. The owner authorizes on Cloudflare. Confirm the intended account via `wrangler whoami --json`. If there are multiple candidates, clarify which account to use. Do not assume the first account, change billing or modify unrelated resources.
3. Run `node scripts/cloud-setup.mjs --check` with the non-secret input described below. The helper pins the account, generates a dedicated temporary Worker configuration, checks the remote name and runs a Wrangler dry run. Its default mode creates no cloud resources. The generated Worker disables public and preview endpoints.
4. Run one installation at a time for this Site. For a new receiver, explain that [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/) will hold a credential granting service access to the private Site and that usage can incur costs. Obtain explicit owner permission for this specific deployment and credential storage. With fresh metadata and protected input, run `node scripts/cloud-setup.mjs --deploy`. It rechecks the account, reads the Site's authenticated `/health`, checks the name again, deploys the receiver and provisions SITE_SERVICE through standard input. Verify the result before reporting success.
5. Finish the closed-page test below. Sign out of any temporary Wrangler session you created and remove its temporary configuration. Preserve the owner's existing login. A user who declines advanced setup can still use the basic connection.

### Protected input for the helper

The installing agent supplies a single JSON object through a protected pipe into standard input, then closes the pipe. Never ask the owner to assemble this object, paste sensitive information or upload a credentials file. Use freshly obtained provider results. Keep full tool responses, unrelated credentials, emails, message text and logs out of this object.

| Field | Source |
| --- | --- |
| `site` | Include only the `id`, `current_user_role`, `status`, `access_mode`, `current_live_url`, `platform_live_url` and the access policy fields below from the same current Sites result. |
| `site.access_policy` | Keep `project_id`, `access_mode`, `allowed_account_user_ids`, `allowed_users` (only account_user_id, role and is_external), `allowed_editors`, `allowed_groups`, `allowed_workspace_group_ids`, `allowed_tenant_group_ids` and `external_visitor_count`. Stop for any shared or unknown audience. |
| `status` | Keep only `bound`, `subscribed`, `paused`, `error` and `timer` from wechat_status. |
| `taskVerified` | Set true only after confirming the saved task belongs to the intended Dot. |
| `accountId` | Intended Cloudflare account ID confirmed above. |
| `allowServiceSecret` and `site.siwc_bypass_bearer_token` | Deploy only. Set the flag after actual consent and use only this private Site's supported service credential. Omit both for preflight. |

No secure pipe or service credential available? Leave the Site private, keep basic mode operational and explain the missing capability. Do not expose a public endpoint, move secrets through chat or generate a replacement token to work around unavailable access.

| Result | Next action |
| --- | --- |
| `ready` | Preflight passed. Nothing has been deployed. |
| `existing` | A previous timer timestamp or an existing Worker was found. Check the original account, origin, deployment and schedule. A stale timestamp or a name collision is insufficient to claim success. Do not overwrite or create a differently named duplicate. |
| `deployed_unverified` | The Worker and named secret exist. Verify background operation and actual receipt. |
| Error or partial deployment | Check the failed stage before retrying. If a Worker exists but secret setup failed, verify its identity, code, origin and account. Complete only the missing authorized step in that project. Do not blindly repeat deployment. |

### Closed-page verification and shutdown

Close all binding pages after binding. Record a baseline from `wechat_status` or `/health` and allow for [Cron propagation](https://developers.cloudflare.com/workers/configuration/cron-triggers/). Check that `timer` and `poll` advance, the binding and subscription remain active, and there is no error. Verify two distinct scheduled runs, or two successful timer timestamps after the baseline at least 120 seconds apart. A single invocation can span a minute boundary. Avoid manual checks or calling `/tick` during this test. Send no message on the user's behalf. Ask the owner to initiate a fresh, non-sensitive WeChat text and confirm exactly one matching reply.

Pause reception in the Site to stop processing new messages. For shutdown, use `node scripts/timer-config.mjs https://YOUR-PRIVATE-SITE.chatgpt.site /absolute/new-empty-timer-directory` outside the repository if the original configuration is unavailable. Verify the original account, Worker name and origin before making changes. Pin its account_id, set `triggers.crons` to `[]` and apply the schedule change with `wrangler triggers deploy`. Remove the dedicated secret with `wrangler secret delete SITE_SERVICE` and confirm timer activity stops. Do not delete the private Site or its database.

### Runtime compatibility

Keep the receiver and the Site on a Workers runtime supporting [redirect rejection](https://developers.cloudflare.com/workers/configuration/compatibility-flags/#reject-redirects-in-fetch). Use a compatibility date of at least `2026-12-22` or explicitly enable `fetch_redirect_error` on an older compatible runtime. Otherwise the Worker can fail while constructing the request, before the Site receives it. Do not switch to following redirects. To update a receiver created with a previous template, change the compatibility setting and replace the receiver script in the original dedicated project. Preserve the Site origin, secret, project name and schedule.

With a current `workerd` on PATH, run `node scripts/timer-runtime.mjs` for a separate local runtime check. This builds a temporary config with the real compatibility date and exercises the request constructor without sending network traffic.

### Timing and cost

Each minute the receiver starts a bounded run of sequential checks during a 60-second window. After a completed long poll it waits two seconds. Occupied leases back off for 3, 6 and then 12 seconds. A final request can finish in the next minute. The Site serializes polling across tabs and overlapping runs. Transport or authentication errors stop the current run. No model call is needed for an empty poll.

Budget for 1,440 scheduled invocations per day and at most 30 Site requests per invocation (43,200 per day at the maximum). Long polls normally lower the number. In addition, consider Site requests, storage operations and actual Dot usage. Scheduling jitter, provider limits, connection failures and expired subscriptions can interrupt reception. This is not an uptime or latency guarantee.

## Limits

The Site trusts the owner-private dispatch boundary. Do not expose the Worker as an unprotected server. It stores one encrypted state document, up to 50 pending messages and 512 recent identifiers. Unanswered text expires logically at 24 hours and is pruned on writes. Unknown send results are held. Pausing does not cancel an in-flight network call. A verified callback uses an explicit HTTPS hostname list with no redirects. Workers fetch cannot implement custom DNS pinning. Reject unrecognized callback hosts and verify with official documentation before changing that list. Retain both QR license files when distributing. Retain the project MIT license.
