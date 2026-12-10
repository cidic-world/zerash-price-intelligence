# Zerash Price Intelligence

Ecommerce pricing intelligence for Shopify and WooCommerce, with competitor monitoring, explainable price recommendations, alerts and owner-approved price updates.

## MVP status

This first milestone is a responsive, interactive dashboard prototype using clearly labelled synthetic data. It is not connected to a live store and does not change real prices.

## Design direction

The dashboard follows the Zerash glass-dashboard language: deep navy surfaces, restrained blue/violet accents, translucent panels, Inter UI typography and Space Grotesk headings. It is responsive for desktop and mobile.

## Core product rule

**A recommendation is never a store update.** In the MVP, every proposed price change enters an approval queue. A store update may only be attempted after an authenticated store owner explicitly approves the exact product, currency and new price. No background job, model, webhook or pricing rule may bypass this approval boundary.

## Dashboard modules

- Overview
- Product Intelligence
- Competitor Intelligence
- Pricing Engine
- Price Control Centre
- Alerts Centre
- Price History
- Reports
- Store Integrations
- Settings

## Run locally

Open `index.html` in a browser, or serve this folder with a static development server:

```bash
python -m http.server 5500
```

Then visit `http://localhost:5500`.

No build step is required for this prototype.

## Architecture target

See [ARCHITECTURE.md](ARCHITECTURE.md) for the planned production architecture, data model, approval state machine, integration boundaries and security requirements.

## MVP stages

1. **Dashboard prototype (this commit):** layout, navigation, synthetic product/competitor signals, pricing examples, local approval queue and CSV export.
2. **Core backend:** tenant-aware Firebase Auth/Firestore data model, Cloudflare Worker API, server-side pricing engine and audit events.
3. **Store connections:** Shopify OAuth and WooCommerce REST API, least-privilege scopes, encrypted credentials and product import.
4. **Approval execution:** owner approval records, fresh-price revalidation, bounded updates and platform response logging.
5. **Intelligence and alerts:** authorized competitor/data sources, freshness metadata, scheduled evaluations, notifications and reports.

## Data and compliance principles

- Only use public, user-provided, official API or properly licensed competitor and market data. Respect source terms and rate limits; do not bypass authentication or access controls.
- Show source, observation time, freshness and confidence for market signals.
- Do not use competitor intelligence to coordinate pricing with competitors or share confidential competitor data.
- Do not personalize prices using sensitive personal data.
- Apply tax, shipping, currency and regional pricing rules explicitly.
- Keep sample data visually labelled and separate from production data.

## Security

Never put Shopify tokens, WooCommerce consumer secrets, Firebase service credentials or encryption keys in frontend code, repository files, logs or chat. Production credentials must be stored server-side using a managed secret/encryption facility. Each tenant's store connections and records must be isolated.
