# Mooves implementation register

Statuses: NOT STARTED · INVESTIGATING · PLANNED · IN DEVELOPMENT · IMPLEMENTED · INTEGRATION TESTING · ACCEPTANCE TESTING · PRODUCTION READY · BLOCKED. Nothing is PRODUCTION READY.

| WP | Module | Status | Evidence | Next or blocker |
|---|---|---|---|---|
| WP-00 | Audit | IMPLEMENTED | `MOOVES_TECHNICAL_AUDIT.md` | — |
| WP-01 | Monorepo, strict types, tests | IMPLEMENTED | `pnpm test`, `pnpm typecheck` | CI pipeline |
| WP-02 | Services: 7 instant, 3 by offers | INTEGRATION TESTING | core tests, browser journeys | Waste and freight rules need legal input |
| WP-03 | Pricing, versioned rate cards, access | INTEGRATION TESTING | `pricing.test.ts`, `extended.test.ts` | Founder's real prices, contract pricing |
| WP-04 | Booking, sentence reader, reschedule, bulk, repeat | INTEGRATION TESTING | `understand.test.ts`, journeys | Real addresses |
| WP-05 | Job lifecycle, proof, extra items, disputes | INTEGRATION TESTING | core tests, journeys | Multi-stop |
| WP-06 | Dispatch, timed offers, manual assignment | INTEGRATION TESTING | core tests | Batching, route planning |
| WP-07 | Payments | IMPLEMENTED (sandbox) | core tests | BLOCKED on a payment account |
| WP-08 | Ledger, refunds, payouts | INTEGRATION TESTING | core and API tests | Reconcile with a processor |
| WP-09 | Identity, roles, teams, suspension, closing | INTEGRATION TESTING | API and core tests | Email verification, reset, two-step sign-in for staff |
| WP-10 | API | INTEGRATION TESTING | `api.test.ts` | OpenAPI file |
| WP-11 | Customer app | ACCEPTANCE TESTING | sandbox and server journeys | People outside the team |
| WP-12 | Driver app | ACCEPTANCE TESTING | sandbox and server journeys | Native app, GPS, offline |
| WP-13 | Operations | ACCEPTANCE TESTING | sandbox and server journeys | Staff permissions |
| WP-14 | Maps | IMPLEMENTED (drawn, not live) | — | BLOCKED on a maps account |
| WP-15 | Postgres | PLANNED | database doc | D-003 |
| WP-16 | Hosting, monitoring, backups | NOT STARTED | — | D-003 |
| WP-17 | Marketplace for providers | ACCEPTANCE TESTING | sandbox journeys | Provider agreement |
| WP-18 | Business platform | ACCEPTANCE TESTING | sandbox journeys | Invoicing on account |
| WP-19 | API keys and webhooks | INTEGRATION TESTING | `api.test.ts` | Developer docs, shop plug-ins |
| WP-20 | Language model assistant | NOT STARTED | rules reader is in place | D-010 |
| WP-21 | SMS, email, push | NOT STARTED | in-app only | Provider choice |
| WP-22 | Website | ACCEPTANCE TESTING | sandbox journeys | Legal text |
| WP-23 | Design system and artwork | IMPLEMENTED | design system doc, axe run | Founder approval |

**Recommended next slice:** a hosted pilot. Postgres, a payment account in test mode, real addresses and routing, email verification, and the same journeys passing there.
