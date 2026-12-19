# Mooves implementation register

Statuses: NOT STARTED · INVESTIGATING · PLANNED · IN DEVELOPMENT · IMPLEMENTED · INTEGRATION TESTING · ACCEPTANCE TESTING · PRODUCTION READY · BLOCKED. Nothing is PRODUCTION READY.

| WP | Module | Requirement | Status | Evidence | Next / blocker |
|---|---|---|---|---|---|
| WP-00 | Audit | Inspect repo, write audit | IMPLEMENTED | `MOOVES_TECHNICAL_AUDIT.md` | — |
| WP-01 | Monorepo & tooling | Workspaces, strict TS, tests | IMPLEMENTED | `pnpm test`, `pnpm typecheck` | Add CI workflow |
| WP-02 | Service engine | Catalogue, vehicles, evidence rules | INTEGRATION TESTING | core tests | Storage/freight/task/recycling workflows |
| WP-03 | Pricing engine | Itemised, VAT, driver split | INTEGRATION TESTING | `pricing.test.ts` | Pricing rules in DB, versioned; contract pricing |
| WP-04 | Booking engine | Quotes, expiry, idempotent confirm, cancel | INTEGRATION TESTING | `journey.test.ts` | Scheduled/recurring bookings |
| WP-05 | Job engine | State machine, events, evidence | INTEGRATION TESTING | `workflow.test.ts`, journey | Disputes case management |
| WP-06 | Dispatch | Eligibility, ranking, atomic accept, re-dispatch | INTEGRATION TESTING | dispatch tests | Offer expiry timers, batching, multi-stop |
| WP-07 | Payments | Port + sandbox | IMPLEMENTED | journey tests | BLOCKED on processor account (Stripe Connect) |
| WP-08 | Ledger | Double-entry, immutable, payouts, refunds | INTEGRATION TESTING | ledger assertions, DB triggers | Reconciliation against processor reports |
| WP-09 | Identity | Users, roles, scrypt, sessions | INTEGRATION TESTING | `api.test.ts` | Password reset, MFA for admins, organisations |
| WP-10 | API | HTTP, auth, rate limit, ops | INTEGRATION TESTING | `api.test.ts` | OpenAPI document, versioning policy, structured request IDs |
| WP-11 | Customer web | Book, pay, track, cancel, review | ACCEPTANCE TESTING (sandbox) | e2e journey | Saved addresses, receipts PDF, messaging |
| WP-12 | Driver web | Onboard, offers, active job, earnings | ACCEPTANCE TESTING (sandbox) | e2e journey | Native app, offline mode, GPS |
| WP-13 | Ops console | Verify, jobs, dispatch reasons, refunds, ledger, audit | ACCEPTANCE TESTING (sandbox) | e2e journey | Live map, incidents, permissions per staff role |
| WP-14 | Maps | Gazetteer + estimate + schematic map | IMPLEMENTED | — | BLOCKED on maps provider key |
| WP-15 | Postgres | Relational schema + migration | PLANNED | DB doc | Needs hosting decision D-003 |
| WP-16 | Deployment | Hosting, CI, monitoring, backups | NOT STARTED | — | Needs hosting decision |
| WP-17 | ProviderHub | Org onboarding, capacity, quotes | NOT STARTED | — | After WP-15 |
| WP-18 | Business platform | Orgs, bulk/CSV dispatch, invoicing | NOT STARTED | — | After WP-15 |
| WP-19 | Developer platform | API keys, scopes, webhooks | NOT STARTED | — | After WP-10 OpenAPI |
| WP-20 | AI orchestration | Tool calling over `operations` with confirmation | NOT STARTED | Contract ready | After WP-10 |
| WP-21 | Communications | SMS/email/push | NOT STARTED | — | Provider choice |
| WP-22 | Storage/freight/tasks/recycling | Service workflows | NOT STARTED | — | — |

## Dependency graph (next 4 slices)
```
WP-15 Postgres ─┬─> WP-16 Deploy ─> real pilot
WP-07 Stripe ───┘
WP-10 OpenAPI ──> WP-19 Developer ─> WP-20 AI tools
WP-15 ──────────> WP-17 ProviderHub, WP-18 Business
```
**Recommended next vertical slice:** hosted pilot = Postgres store + Stripe Connect test mode + deployment + maps provider, with the same journeys passing against the real API.
