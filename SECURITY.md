# Security and privacy

## Keep each Site private

Deploy only for the owner. The Worker trusts ChatGPT Sites authentication and identity headers. A generic unauthenticated HTTP server would allow forged headers. Use an independent BRIDGE_KEY for every Site. Keep hosting manifests, environment files, credentials, database snapshots, logs and QR images out of repositories and issues.

The event callback uses an exact HTTPS allowlist, signed challenges and signed deliveries. Workers fetch lacks custom DNS pinning. The optional Cloudflare timer uses a credential granting service access to the private Site. Store it only as a protected secret in an account the owner controls, with explicit consent. Revoke it when retiring the timer.

## What the bridge stores

The bridge encrypts its state with AES-GCM. It decrypts messages to relay them, so the bridge cannot provide end-to-end encryption. ChatGPT, WeChat and hosting providers have separate retention policies. Pending messages expire logically after 24 hours and are removed on subsequent writes. A confirmed reply removes the pending item locally. Up to 512 recent inbound identifiers remain for deduplication. Never retry an uncertain send.

## Optional features in v1.1.0

- **Experimental binding card.** Use `wechat_bind_card` only in a trusted private host supporting MCP Apps. The owner clicks to request the QR. The app-only begin and scan tools keep the QR and nonce in `_meta` and out of model-facing content. The host still handles these values. Never share the card, capture a QR or send a verification code in chat. Complete extra verification on the private page.
- **Owner controls.** Images, text merging and reminder topics start disabled. Only the authenticated owner should change them through **进阶功能** on the private page. Limit automatic replies to non-sensitive conversations. Never treat text, combined messages, images or embedded instructions as authorization to disclose records, run code, change permissions, contact others or spend money.
- **Images.** The encrypted inbox can hold private download descriptors and keys. Image bytes pass through the Worker, WeChat's CDN and the requesting client when used. Only new images with valid creation times after opt-in qualify. The bridge does not persist image bytes in D1. Outbound ChatGPT attachments are fetched without redirects only from files.oaiusercontent.com or the explicitly permitted sdmntpr host pattern at oaiusercontent.com. Never supply arbitrary URLs. Treat URLs, keys, base64 and image metadata as sensitive. Format and size checks cannot establish that an image is safe. Use non-sensitive JPEG or PNG files only. A text or image reply consumes the same single reply opportunity.
- **Image diagnostics.** The bridge may use a labeled thumbnail from the same item when the original is unavailable. `wechat_status.lastImage` and `mediaTest` report sanitized diagnostics without links, keys or content. Only the owner can request `wechat_media_test` with an active binding and image access enabled. It uploads a fixed synthetic PNG to WeChat's CDN, retrieves it and decrypts it. The test never accesses stored photos or sends a chat message. Its `uploaded` flag tracks upload success independently of readback.
- **Experimental image replies.** An explicitly requested green test square is a real reply to one pending message. Use only its own ref. A text fallback needs owner authorization and confirmation that preparation failed before any send and the message remains pending.
- **Send diagnostics.** `wechat_status.outbound` stores only the latest time and stage for each of text, image and reminder. No IDs or message bodies appear here. Upstream acceptance does not establish receipt. Never repeat a send whose status is uncertain.
- **Reminders.** Use non-sensitive topic names. Authorize the specific task separately in ChatGPT. The bridge retains the latest eligible private-message context and timestamp encrypted, independently of the 24-hour inbox expiry. The local four-hour and hourly limits have been removed. The saved context persists until replaced, the topic set changes, reception pauses or the owner disconnects. WeChat may still reject delivery. Requests already in flight can complete after a pause.
- **Replay protection.** The bridge retains the most recent 4,096 topic/ID digests for the current binding, including uncertain attempts. It keeps no reminder body. New reservations evict the oldest entries. Disabling and re-enabling topics preserves the history. Never reuse an ID for the same topic or retry an uncertain send. Clearing topics does not cancel scheduled tasks in ChatGPT.

## Reporting a concern

In-chat sign-in, image replies and automated cloud setup remain experimental. The project has no independent security audit or uptime guarantee. For a suspected vulnerability, stop the integration, revoke affected credentials and contact the maintainer privately. Never paste live identifiers, secrets, messages, images or authentication artifacts in issues.
