# Mooves system architecture

```
            ┌──────────── apps/web (React) ─────────────┐
            │ Website · Customer · Driver · Business · Ops│
            │      MoovesClient interface               │
            │   ┌─────────────┐   ┌──────────────────┐  │
            │   │ SandboxClient│   │ HttpClient       │  │
            │   └──────┬──────┘   └────────┬─────────┘  │
            └──────────┼───────────────────┼────────────┘
                       │ runOperation      │ POST /v1/ops/:name (Bearer + X-Mooves-Role)
                       ▼                   ▼
             ┌───────────────── packages/core ─────────────────┐
             │ operations.ts  → platform.ts (use cases)          │
             │ pricing · workflow · dispatch · ledger · payments │
             │ geo · catalogue · schemas (zod) · errors          │
             │ ports: Store · PaymentProcessor · Geocoder · Route│
             └───────┬───────────────────────┬──────────────────┘
                     │                       │
        MemoryStore (tests, sandbox)   SqliteStore (apps/api) ── future PostgresStore
```

## Engines in the brief → where they live now
| Engine | Status | Module |
|---|---|---|
| Identity | Partial: users, roles, scrypt passwords, hashed session tokens, revocation | `platform.ts`, `apps/api/src/auth.ts` |
| Service | Built, can be paused by operations | `catalogue.ts`, `modules/control.ts` |
| Intent | Built: sentence to draft booking, prohibited goods | `understand.ts` |
| Booking | Built: quotes with expiry, idempotent confirmation, cancellation | `platform.ts` |
| Pricing | Built, versioned rate cards: base, access, packing, distance×vehicle, labour, stairs, fragile, priority, out-of-hours, insurance, VAT, driver/platform split | `pricing.ts` |
| Job management | Built: central state machine, per-actor edges, event log, evidence | `workflow.ts`, `platform.ts` |
| Dispatch | Built: eligibility, ranking, fan-out of 5, 90 s offers with renewal, atomic accept, release, manual assignment | `dispatch.ts` |
| Maps | Boundary + gazetteer + estimate | `geo.ts` |
| Payments | Port + sandbox processor | `payments.ts` |
| Financial ledger | Built: double-entry, immutable, idempotent, trial balance, party balances, payouts, refunds | `ledger.ts` |
| Support & disputes | Built: tickets, disputes, extra items, reschedule, job chat | `modules/support.ts` |
| Marketplace | Built: requests, offers, acceptance, stored items | `modules/market.ts` |
| Business | Built: teams and roles, fleet, sites, CSV, repeats, own drivers, API keys, webhooks | `modules/business.ts` |
| Accounts | Built: addresses, card tokens, notifications, expenses, closing | `modules/account.ts` |
| Analytics | Built from job records, blank when there is no data | `modules/control.ts` |
| SMS, email, push, live maps, routing, real payments, native apps | Not built | — |

## Why a synchronous Store
A whole use case (e.g. accept offer: read job, check eligibility, assign, write event, audit) runs inside one transaction with no awaits, so SQLite `BEGIN IMMEDIATE` (and the in-memory snapshot) give serialisable behaviour and make double-assignment impossible. When moving to Postgres the port becomes async and uses `SERIALIZABLE` or `SELECT … FOR UPDATE` on the job row (see decision D-004).
