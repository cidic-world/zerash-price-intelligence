# Zerash Price Intelligence API

This Worker is the first secure backend foundation. It uses Firebase ID-token verification, Cloudflare D1 tenant records, a server-side pricing calculator, approval/audit records and encrypted WooCommerce credential storage.

## Routes

- `GET /api/health` — public health check; explicitly reports `storeWritesEnabled:false`.
- `POST /api/v1/workspaces` and `GET /api/v1/workspaces` — authenticated workspace creation/listing.
- `POST /api/v1/recommendations` — create a recommendation from supplied product cost, current price, competitor reference and guardrails.
- `GET /api/v1/recommendations?workspaceId=...` — list tenant recommendations.
- `POST /api/v1/recommendations/:id/approve` — owner-only decision, bound to the exact proposed amount and currency.
- `POST /api/v1/recommendations/:id/reject` — record rejection.
- `GET /api/v1/stores?workspaceId=...` — list connection metadata, never credentials.
- `POST /api/v1/stores/woocommerce` — encrypt and store owner-supplied REST credentials server-side; status remains `pending_verification`.
- `POST /api/v1/stores/shopify/connect` — intentionally returns 503 until Shopify app OAuth credentials are configured.

## Configure and deploy

1. Create a Cloudflare D1 database named `zerash-price-intelligence` and replace the placeholder `database_id` in `wrangler.toml`.
2. Set `FIREBASE_PROJECT_ID` and `ALLOWED_ORIGINS` to the actual Firebase project and deployed site origin.
3. Set Worker secrets: `STORE_ENCRYPTION_KEY` (base64 encoding of 32 random bytes). Never commit or share the value.
4. Apply schema: `npx wrangler d1 migrations apply zerash-price-intelligence --remote`.
5. Deploy from this directory: `npx wrangler deploy`.
6. Add Firebase Authentication authorized domain and verify email/password sign-in before enabling dashboard API calls.

Firebase ID tokens are verified against Google's published Secure Token JWKs (issuer, audience, expiry, subject, key ID and RS256 signature). Tenant membership is checked on every workspace operation.

## Deliberate limitations

- No store price mutation route exists in this release. Approving a recommendation records the owner's exact decision and audit event, and returns `storePriceChanged:false`.
- Shopify OAuth and product import are not yet enabled. WooCommerce credential storage is encrypted using AES-GCM but connection testing/product import are not yet enabled.
- Do not use real store credentials until the Worker is deployed, encryption key is configured and the store owner has authorized the connection.
