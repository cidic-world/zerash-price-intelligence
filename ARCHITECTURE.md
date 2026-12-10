# Zerash Price Intelligence — Architecture

## 1. Product boundary

Zerash Price Intelligence is a multi-tenant SaaS that helps a store owner understand market signals, create explainable price recommendations, and deliberately approve changes for their own Shopify or WooCommerce store.

The first release is **recommendation + approval**, not autonomous repricing. Scheduled jobs may collect authorized data and create recommendations, but they must never publish a price.

## 2. System architecture

```mermaid
flowchart TD
  UI[Web dashboard] --> AUTH[Firebase Authentication]
  UI --> API[Cloudflare Worker API]
  API --> DB[(Firestore)]
  API --> VAULT[Encrypted store credentials]
  API --> ENGINE[Pricing engine]
  CRON[Cloudflare Cron] --> COLLECT[Authorized data collectors]
  COLLECT --> DB
  COLLECT --> ENGINE
  ENGINE --> REC[Draft recommendations]
  REC --> DB
  OWNER[Authenticated store owner] --> UI
  UI --> REVIEW[Approval review]
  REVIEW --> GATE[Server-side approval gate]
  GATE --> SHOP[Shopify Admin API]
  GATE --> WOO[WooCommerce REST API]
  GATE --> AUDIT[Immutable decision/audit events]
  SHOP --> SYNC[Store result + reconciliation]
  WOO --> SYNC
  SYNC --> DB
  DB --> ALERTS[Alert service]
  ALERTS --> UI
```

### Recommended stack

- Frontend: HTML/CSS/JavaScript for initial MVP; can later be moved to a component framework without changing API contracts.
- Identity: Firebase Authentication.
- Tenant data: Cloud Firestore with strict tenant ownership rules.
- API and integration orchestration: Cloudflare Workers.
- Scheduled collection and recommendation runs: Cloudflare Cron Triggers / Queues.
- Secrets: Cloudflare secrets or a dedicated envelope-encryption design. Never expose store credentials to the browser.
- Notifications: in-app first, then transactional email; additional channels only after consent and provider setup.
- Source adapters: provider-independent contracts so data vendors can be changed without rewriting the pricing engine.

## 3. Data flow

1. A store owner creates a workspace and connects a store through an authorization flow.
2. The backend validates the callback/credentials, records granted scopes and encrypts credentials.
3. The backend imports products, variants, currency, current prices, cost fields (when supplied), inventory and store metadata.
4. Authorized market collectors obtain competitor observations and other configured signals. Every observation carries source, observedAt, fetchedAt, freshness, confidence and terms/licence metadata.
5. The pricing engine calculates a recommendation using store policy, product cost, current price, market range, demand and inventory context.
6. A recommendation is saved as `pending_approval`; the dashboard explains the inputs and expected margin.
7. The owner reviews the exact proposed change and explicitly approves or rejects it.
8. On approval, the backend revalidates the actor, recommendation version, current store price, source freshness, margin floor and change limits.
9. Only then does the backend call the relevant store API. It records the request, response and resulting store price.
10. A reconciliation task confirms the platform's actual value. Failures are visible and never silently retried as a new approval.

## 4. Manual approval invariant

The production API must enforce the following state machine:

```text
draft -> pending_approval -> approved -> applying -> applied
                         \-> rejected
                         \-> expired
approved/applying -> failed (with explicit recovery/re-approval policy)
```

Hard requirements:

- No route except the approval execution service can invoke a store price mutation.
- An approval is bound to one tenant, store, product/variant, currency, exact old price, exact new price, recommendation version and policy snapshot.
- Approval requires a fresh authenticated owner action and CSRF/state protections appropriate to the auth model.
- Recheck current store price immediately before applying. If it changed since review, invalidate the approval and ask for review again.
- Recheck source freshness, minimum margin, maximum permitted change, currency and product eligibility.
- Use idempotency keys and record platform request IDs to prevent duplicate writes.
- Scheduled jobs, AI, webhooks, admins and integrations cannot manufacture owner approval.
- The MVP has no auto-approve switch. A future optional automation mode would require a separate product decision and must not weaken this invariant.

## 5. Initial connectors

### Shopify

- Use Shopify's official OAuth / app authorization flow and supported Admin GraphQL API.
- Request only necessary product/read scopes initially; add write scope only when the approval execution stage is ready.
- Handle app installation, callback validation, token storage, shop domain verification, uninstall webhooks and API versioning.
- Respect Shopify API rate limits and data-use terms.

### WooCommerce

- Use the official WooCommerce REST API over HTTPS.
- Begin with read access for product import; request write capability only when price execution is implemented.
- Keep consumer key/secret server-side, encrypted and tenant-scoped.
- Validate store URL, TLS, permissions, webhook signatures and API version/compatibility.
- Respect the store owner's configured tax/currency and product/variation structure.

## 6. Core entities

| Entity | Important fields |
|---|---|
| `users` | uid, email, profile, createdAt |
| `workspaces` | ownerUid, name, plan, settings |
| `memberships` | workspaceId, uid, role, status |
| `stores` | workspaceId, platform, storeDomain, status, grantedScopes, credentialRef |
| `products` | workspaceId, storeId, externalProductId, variantId, title, sku, currency, currentPrice, cost, inventory |
| `competitor_observations` | workspaceId, productId, sourceId, observedPrice, currency, observedAt, fetchedAt, freshness, confidence |
| `market_signals` | workspaceId, type, value, sourceId, observedAt, freshness |
| `pricing_policies` | workspaceId, minMargin, maxChangePct, targetStrategy, eligibleCategories |
| `recommendations` | workspaceId, storeId, productId, oldPrice, proposedPrice, currency, rationale, inputsSnapshot, policyVersion, status, expiresAt |
| `approvals` | workspaceId, recommendationId, actorUid, decision, exactPrice, decidedAt, decisionVersion |
| `price_updates` | workspaceId, approvalId, idempotencyKey, platformRequestId, status, beforePrice, afterPrice, error |
| `audit_events` | workspaceId, actor, action, entity, before, after, timestamp, requestId |
| `alerts` | workspaceId, type, severity, message, sourceRefs, createdAt, readAt |

All tenant-owned records must be scoped by `workspaceId`. Firestore rules must deny cross-tenant access by default. Server-side code must independently verify tenant membership; client-provided workspace IDs are not authorization.

## 7. Pricing engine

Inputs:
- Current store price and currency.
- Product cost and landed cost (where available).
- Minimum gross margin and target margin.
- Authorized competitor price range and source freshness.
- Demand and inventory signals, when available.
- Tax, shipping, promotions and region-specific constraints.

Core formulas:

```text
grossMargin = (price - cost) / price
minimumPrice = cost / (1 - minimumGrossMargin)
marginAtProposedPrice = (proposedPrice - cost) / proposedPrice
changePct = (proposedPrice - currentPrice) / currentPrice * 100
```

The recommendation should explain each material input, show uncertainty and return a reason code. If cost, currency, source freshness or required policy inputs are missing, the engine should return `insufficient_data`, not fabricate a confident price.

## 8. API outline

- `GET /api/v1/workspaces/:id/overview`
- `GET /api/v1/stores`
- `POST /api/v1/stores/shopify/connect`
- `GET /api/v1/stores/shopify/callback`
- `POST /api/v1/stores/woocommerce/connect`
- `POST /api/v1/stores/:storeId/sync`
- `GET /api/v1/products`
- `GET /api/v1/products/:productId/intelligence`
- `POST /api/v1/recommendations/evaluate`
- `GET /api/v1/recommendations?status=pending_approval`
- `POST /api/v1/recommendations/:id/approve`
- `POST /api/v1/recommendations/:id/reject`
- `GET /api/v1/alerts`
- `GET /api/v1/price-history`

The approval endpoint is the only public path that can initiate a store price update. All endpoints require authentication and tenant authorization. OAuth callback routes use platform-specific state/nonce validation.

## 9. MVP delivery sequence

1. Dashboard prototype and synthetic data (current milestone).
2. Firebase authentication, workspace isolation, Firestore schema and Worker API.
3. Read-only Shopify and WooCommerce connections; product import and sync.
4. Pricing engine, policies and recommendation explanations.
5. Approval records, server-side approval gate and controlled store updates.
6. Alerts, audit/history, monitoring, rate limits and operational hardening.

## 10. Production readiness checklist

- [ ] Firebase Auth configured and email verification / recovery tested.
- [ ] Firestore security rules and tenant isolation tests.
- [ ] Shopify app configured, reviewed scopes and OAuth validation.
- [ ] WooCommerce API credential encryption and webhook validation.
- [ ] Secrets and encryption keys managed outside source control.
- [ ] Competitor/data-source permission and commercial display rights documented.
- [ ] Freshness, attribution and source outage behavior implemented.
- [ ] Approval state machine tested against replay, stale data and price races.
- [ ] Idempotency, audit trail and reconciliation tested.
- [ ] Privacy policy, retention/deletion workflow and support process reviewed.
- [ ] Security review, rate limits, monitoring and incident response.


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
