

## 11. Implemented backend foundation (December 2026)

The repository now includes a Cloudflare Worker and D1 schema under `worker/`:

- Firebase ID-token verification using Google's published Secure Token JWKs.
- Workspace creation/listing and membership checks on tenant-scoped requests.
- A deterministic pricing engine with minimum gross-margin and maximum-change limits; missing or impossible inputs return `insufficient_data`.
- Persisted pending recommendations, owner-only approve/reject decisions and audit events.
- WooCommerce credential storage scaffold using AES-GCM encryption; connection remains `pending_verification` until a read-only API handshake is implemented.
- Shopify OAuth route intentionally remains disabled until app credentials and callback validation are configured.

**Important:** this milestone has no store-price mutation endpoint. Approvals record a decision only and explicitly return `storePriceChanged:false`. The static dashboard is still a synthetic-data demo and is not yet wired to Firebase or this API.

Deployment instructions and required environment values are in [worker/README.md](worker/README.md). The GitHub Pages workflow publishes only the three static frontend files, not backend source or migrations.
