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


## Automated Cloudflare deployment

The repository includes `.github/workflows/deploy-worker.yml`. It deploys the Worker and applies the D1 migration using the GitHub Actions environment named `cloudflare-production`.

Before running it:

1. In Cloudflare, create a D1 database named `zerash-price-intelligence` and copy its database ID. Do not create a second database if the intended one already exists.
2. In GitHub, open **Settings → Environments** and create an environment named `cloudflare-production`.
3. Add these environment **secrets** (not repository files):
   - `CLOUDFLARE_API_TOKEN` — token with the minimum required Workers Scripts and D1 permissions for the correct account.
   - `CLOUDFLARE_ACCOUNT_ID` — Cloudflare account ID.
   - `D1_DATABASE_ID` — ID of the database created above.
   - `FIREBASE_PROJECT_ID` — Firebase project ID used by the app.
   - `STORE_ENCRYPTION_KEY` — base64 encoding of exactly 32 cryptographically random bytes. Generate and store it privately; never paste it into chat or commit it.
4. Open **Actions → Deploy Zerash Price Intelligence API → Run workflow**. The workflow validates the required secrets, uploads the encryption key as a Worker secret, applies migrations and deploys the Worker.
5. Check the workflow logs for success, then open `https://zerash-price-intelligence-api.<your-workers-subdomain>.workers.dev/api/health`. The response must include `"storeWritesEnabled":false`.

The Worker uses `ALLOWED_ORIGINS=https://cidic-world.github.io`, matching the browser origin for the GitHub Pages site. Keep this value limited to the exact trusted frontend origin(s). The deployment workflow does not enable Shopify OAuth, store product imports or price writes.
