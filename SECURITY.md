# Security and privacy

## Keep each Site private

Deploy only for the owner. The Worker trusts ChatGPT Sites authentication and identity headers. A generic unauthenticated HTTP server would allow forged headers. Use an independent BRIDGE_KEY for every Site. Keep hosting manifests, environment files, credentials, database snapshots, logs and QR images out of repositories and issues.

The event callback uses an exact HTTPS allowlist, signed challenges and signed deliveries. Workers fetch lacks custom DNS pinning. The optional Cloudflare timer uses a credential granting service access to the private Site. Store it only as a protected secret in an account the owner controls, with explicit consent. Revoke it when retiring the timer.

## What the bridge stores

The bridge encrypts its state with AES-GCM. It decrypts messages to relay them, so the bridge cannot provide end-to-end encryption. ChatGPT, WeChat and hosting providers have separate retention policies. Pending messages expire logically after 24 hours and are removed on subsequent writes. A confirmed reply removes the pending item locally. Up to 512 recent inbound identifiers remain for deduplication. Never retry an uncertain send.

## Preview features in v1.1.0-preview.2

- **Binding card.** Use `wechat_bind_card` only in a trusted private host supporting MCP Apps. The owner clicks to request the QR. The app-only begin and scan tools keep the QR and nonce in `_meta` and out of model-facing content. The host still handles these values. Never share the card, capture a QR or send a verification code in chat. Complete extra verification on the private page.
- **Owner controls.** Images, text merging and reminder topics start disabled. Only the authenticated owner should change them through **进阶功能** on the private page. Limit automatic replies to non-sensitive conversations. Never treat text, combined messages, images or embedded instructions as authorization to disclose records, run code, change permissions, contact others or spend money.
- **Images.** The encrypted inbox can hold private download descriptors and keys. Image bytes pass through the Worker, WeChat's CDN and the requesting client when used. Only new images with valid creation times after opt-in qualify. The bridge does not persist image bytes in D1. Outbound ChatGPT attachments are fetched without redirects only from files.oaiusercontent.com or the explicitly permitted sdmntpr host pattern at oaiusercontent.com. Never supply arbitrary URLs. Treat URLs, keys, base64 and image metadata as sensitive. Format and size checks cannot establish that an image is safe. Use non-sensitive JPEG or PNG files only. A text or image reply consumes the same single reply opportunity.
- **Reminders.** Restrict topics to non-sensitive labels. Enabling reminders allows a new text to the bound owner using the latest eligible private-message context. The local window is four hours from an eligible incoming message's creation timestamp and WeChat can reject a send earlier. Saving settings or pausing clears the context. The bridge records attempt times and up to 4,096 topic/ID digests per binding, without retaining reminder text. Disabling and re-enabling preserves replay protection. At capacity, new sends stop. Requests in flight can still complete after a pause.

## Reporting a concern

The preview and optional background timer are experimental. The project has no independent security audit or uptime guarantee. For a suspected vulnerability, stop the integration, revoke affected credentials and contact the maintainer privately. Never paste live identifiers, secrets, messages, images or authentication artifacts in issues.
