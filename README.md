# Zerash Price Intelligence

Ecommerce pricing intelligence for Shopify and WooCommerce, with competitor monitoring, explainable price recommendations, alerts and owner-approved price updates.

## Live website

The production website is published by the GitHub Pages Actions workflow.

The dashboard is a demo until Firebase and the API are configured. It uses illustrative sample data and does not change any live store price.

## Current milestones

- Responsive Zerash glass-dashboard prototype.
- Cloudflare Worker backend foundation with Firebase ID-token verification.
- D1 workspace/membership, store metadata, recommendations, approvals and audit tables.
- Pricing engine with margin-floor and maximum-change guardrails.
- Encrypted WooCommerce credential storage scaffold.
- GitHub Pages deployment workflow.

See [ARCHITECTURE.md](ARCHITECTURE.md) and [worker/README.md](worker/README.md) for deployment and security details.

## Manual approval rule

**A recommendation is never a store update.** This release contains no route that writes a price to Shopify or WooCommerce. The owner decision is persisted and audited; store execution will be added only after read-only connectors, revalidation, idempotency and platform-specific safeguards are tested.

## Run locally

```bash
npm test
python -m http.server 5500
```

