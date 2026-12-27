# Security and privacy

Keep every deployed Site owner-private. The Worker depends on ChatGPT Sites authentication and trusted identity headers. Anyone running this on a generic unauthenticated HTTP server can forge those headers. Use a new, independent BRIDGE_KEY for every Site. Do not commit hosting manifests, env files, logs, database snapshots or QR images.

The application encrypts the state document using AES-GCM. The service must decrypt incoming messages to relay them. This is not end-to-end encryption. ChatGPT, WeChat and hosting providers have separate retention policies. Pending messages expire logically after 24 hours and are removed on subsequent writes. Successful sends drop the body locally. Up to 512 recent identifiers remain for deduplication. Uncertain sends are not retried automatically.

The event callback uses an exact HTTPS allowlist, signed challenges and signed deliveries. Worker fetch does not offer custom DNS pinning. The optional timer uses a Site service credential that can access service routes, not a dedicated one-purpose API key. Use only an account you control. Do not share this credential with a public service.

Keep automatic responses limited to non-sensitive conversations. Never use a WeChat message as authorization to disclose files, reset account access, run arbitrary code or make payments. The optional background timer is experimental. The project has not undergone an independent security audit and offers no uptime guarantee.

For a suspected vulnerability, stop the integration, revoke affected credentials and contact the maintainer privately. Never paste live identifiers, secrets, message content or authentication artifacts in issues.
