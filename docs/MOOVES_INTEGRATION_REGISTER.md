# Mooves integration register

| Integration | Purpose | Status | Boundary in code | Needs |
|---|---|---|---|---|
| Payment processor (e.g. Stripe Connect) | Authorise, capture, refund, payouts to drivers | REQUIRES EXTERNAL CREDENTIALS — sandbox processor in use | `PaymentProcessor` in `payments.ts` | Account, marketplace structure decision, webhook endpoint + signature verification |
| Geocoding / address search (e.g. Google Places, Mapbox, OS Places) | Real addresses and postcodes | REQUIRES EXTERNAL CREDENTIALS — 36-area London gazetteer | `Geocoder` in `geo.ts` | API key, usage terms |
| Road routing / ETA | Distance, duration, multi-stop optimisation | REQUIRES EXTERNAL CREDENTIALS — haversine × 1.35 at 22 km/h | `RouteEstimator` in `geo.ts` | API key |
| Map tiles | Interactive map | NOT IMPLEMENTED — schematic SVG map | `LondonMap` in `ui.tsx` | Provider + key |
| Identity & right-to-work checks (IDSP) | Driver verification | NOT IMPLEMENTED — manual admin review | `submitDriverOnboarding`, `reviewDriver` | Provider contract |
| Private file storage | Documents and evidence photos | NOT IMPLEMENTED — file name recorded only | `Evidence.fileName`, `documents[].reference` | Bucket with signed URLs |
| SMS / email / push | Codes, status updates | NOT IMPLEMENTED, in-app only | `notify` in `context.ts` | Twilio/SendGrid or similar |
| Environment Agency waste carrier register | Validate registration numbers | NOT IMPLEMENTED — format accepted as entered | `wasteCarrierRegistration` | Public register lookup |
| Marketplaces (Facebook, Gumtree, eBay) | Import listing details | NOT IMPLEMENTED — customer types item details | — | Only via official APIs/terms; scraping excluded |
| Third-party driver job feeds | Cross-platform jobs | NOT IMPLEMENTED | — | Partner agreements |
| Shopify / WooCommerce / ERP | Business orders | PARTLY: signed webhooks and API keys exist, no plug-ins | `modules/business.ts`, `apps/api/src/webhooks.ts` | A pilot shop |
