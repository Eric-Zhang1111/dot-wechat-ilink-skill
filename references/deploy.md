# Private cloud deployment

Use only the owner's resources. The templates are public. Keep each deployed Site, its configuration, credentials and data private.

## Preflight

Use the [v1.1.0 tag](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/v1.1.0) for a reproducible installation or a reviewed commit on [main](https://github.com/Eric-Zhang1111/dot-wechat-ilink-skill/tree/main). Keep all files on the same revision. With Node.js 22.13+ run the offline suite at the repository root before installation or upgrade.

```sh
node scripts/test.mjs
```

These checks use simulated services. With a current `workerd` on PATH, also run `node scripts/site-runtime.mjs` to check the Site locally. The single Worker bundle imports `node:crypto` and `node:buffer` even when images are off. Validate those imports and the build in the target Sites runtime before publishing. If validation fails, keep the working version live.

## Prepare a new Site

- Follow the current Sites workflow. Create a private, dedicated Worker ESM starter, register the Site, and persist its own project ID first. From this skill run `node scripts/prepare.mjs /absolute/path/to/new-site`. This installs the Worker, embeds the page and QR encoder, sets the MCP and DB declarations, and adds the initial D1 migration. Never point it at an unrelated or already customized project.
- Configure a fresh cryptographically random 32-byte base64 secret BRIDGE_KEY in the new Site's secret manager via protected tool input. Keep it out of files, chat and logs. Never rotate it without a data migration. Publish privately through the Site workflow using the starter build and validation commands. Check that the migration is packaged.
- Check the MCP connection and plugin installation. Site service access supports POST /health, /diagnose, /tick with X-Dot-Timer set to 1 and the platform's OAI-Sites-Authorization bearer credential sent only to that Site. No visitor credentials. /diagnose requests a disposable QR for connectivity validation only when there is no login or active QR. It returns no QR data. /health returns counters and state, never messages. Do not change Site audience or generate bypass credentials to troubleshoot.
- Check the Site root in a signed-in browser. The owner must authorize WeChat. A device showing its own QR may need a second screen. Follow SKILL.md for subscription and acceptance.

## Existing installations

Check `wechat_status` and the saved Dot task first. Existing foreground and cloud receivers can keep working on earlier versions. Updating the repository alone leaves the live Site unchanged.

1. If an upgrade is requested, confirm the original owner-private project and preserve its Site identity, access policy, D1 binding, BRIDGE_KEY, subscription and any existing receiver. Save the previous source privately and review local customizations.
2. From the reviewed checkout, run `node scripts/bundle.mjs /path/to/site/worker/index.js` with the existing project's actual entry point. This replaces **only that Worker source**, including the embedded page. It performs no migration or publication. Review the diff and reconcile customizations. Skip `prepare.mjs` and the initial migration on upgrades.
3. Run the Site build and validation, publish privately, then check `version`, binding, subscription, saved task and the available MCP tools. Verify one fresh owner message without replaying pending messages. If the upgrade fails, restore and validate the previous Worker source in the same project.

## Optional features

For an unbound, subscribed account, try the experimental `wechat_bind_card` in the owner's private conversation on a host supporting MCP Apps. The owner clicks to request the QR. Only the app should call `wechat_bind_begin` and `wechat_bind_scan`. The QR and nonce travel in the tool result's `_meta`. If the card is unavailable or WeChat requests a code, use the private Site to generate a new QR and complete verification. Basic reception still needs the Site page open.

The owner controls **进阶功能** on the private page. Its authenticated `POST /settings` saves `images`, `merge` and `topics`. Defaults are `false`, `false` and `[]`. Keep them off unless requested. These choices are independent of the optional cloud receiver.

| Setting | Behavior to check with fresh owner input |
| --- | --- |
| `images` | Only new messages with a valid timestamp after image opt-in qualify. Before replying, call `wechat_image(ref,index)` with the image's own pending ref and index 0 for its first picture. Do not substitute a later text's ref. The tool may return a labeled thumbnail from that same item if the original fails. Up to three JPEG or PNG images per DM, each at most 3 MiB. Use `wechat_reply` for text. An authorized experimental image reply can use `wechat_reply_image(ref,data,mimeType)` once per ref. Alternatively, use `wechat_reply_image(ref,file)` with a [ChatGPT file input](https://developers.openai.com/plugins/reference). Supply just one format. File inputs require a direct, supported HTTPS download URL. Test host attachment support separately. |
| `merge` | Group adjacent pure texts within three seconds by `create_time_ms`, up to six messages and 3,500 characters. One additional poll may wait up to two seconds. A merged group has one ref and one reply. Handle separate refs individually. |
| `topics` | Up to five owner-approved topics. After first enabling topics, changing the topic set or resuming, wait for a new eligible private message. `wechat_notify(topic,id,text)` sends a single text of up to 500 characters to that owner. Give each event a stable ID within its topic. The bridge has no local context age or hourly send cap. WeChat decides whether to accept the saved context. Never retry an uncertain send. Clearing topics disables reminders. This tool creates no schedule. |

Topic names are 1–32 characters and start with a letter or number. They can also contain spaces, underscores and hyphens. Use an ID of 1–80 ASCII characters, starting with a letter or digit and continuing with letters, digits, `.`, `_`, `:` or `-`. Never change the ID to repeat a send.

An upgrade retains any eligible context still present and the latest 4,096 topic/ID digests. The history rolls forward and includes uncertain attempts. A context deleted by an earlier version cannot be recovered from the inbox. In that case, wait for one new eligible DM. Changing only images or merging preserves the context. Check `wechat_status.notifications.ready` and the requested topic when the separately authorized task runs. A true value cannot guarantee delivery.

For image troubleshooting, use the sanitized `image_<stage>` error and `wechat_status.lastImage` (at, stage, thumbnail). Only when the owner explicitly requests a live media test, confirm an active binding and image opt-in, then run `wechat_media_test`. It uploads a fixed synthetic PNG to WeChat's CDN, downloads it and decrypts it. The test reads no stored photos and sends no chat message. Inspect `wechat_status.mediaTest` for the latest result. Its fields are `at`, `stage`, `thumbnail` and `uploaded`. An immediate readback may return HTTP 400 after a successful upload. A separate real image reply was received and opened in one personal test. Check real incoming pictures separately.

### Test an image reply

Only if the owner explicitly requests a green test square, verify that image access is enabled and a specific new DM is pending. Call `wechat_reply_image` once with its own `ref` and `sample: "green"`. Omit the file and base64 inputs. This sends a real reply. Never use an unrelated message for the test or follow it with an extra text. A text fallback is possible only if the owner authorized it, the tool explicitly reports an image preparation failure before sending, and the same ref is still pending.

Inspect `wechat_status.outbound` for `text`, `image` and `reminder`. Each field is null or an object with only `at` and `stage`. Check the time because these snapshots contain no message IDs. For images a stage can describe an early preparation error. A stage of `accepted` means upstream acceptance. Ask the owner to confirm receipt in WeChat. An `uncertain` attempt may already have reached WeChat. Do not retry it.

See [release acceptance checks](../docs/verification.md#features) before reporting any live capability.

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

Budget for 1,440 scheduled invocations per day and at most 30 Site requests per invocation (43,200 per day at the maximum). Long polls normally lower the number. In addition, consider Site requests, storage operations and actual Dot usage. Receiver frequency and Dot task limits are independent. Scheduling jitter, provider limits, connection failures and expired subscriptions can interrupt reception. Uptime and latency can vary.

## Limits

The Site trusts the owner-private dispatch boundary. Do not expose the Worker as an unprotected server. It stores one encrypted state document, up to 50 pending messages and 512 recent identifiers. Unanswered text expires logically at 24 hours and is pruned on writes. Unknown send results are held. Pausing does not cancel an in-flight network call. A verified callback uses an explicit HTTPS hostname list with no redirects. Workers fetch cannot implement custom DNS pinning. Reject unrecognized callback hosts and verify with official documentation before changing that list. Retain both QR license files when distributing. Retain the project MIT license.
