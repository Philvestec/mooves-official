# Mooves database architecture

## Today (v0.2): SQLite, document per row
`apps/api/src/sqliteStore.ts`, migrations `1 documents_and_auth` and `2 accounts_support_marketplace_business`. Migration 2 only adds tables, so a v0.1 file upgrades in place.

| Table | Holds | Integrity |
|---|---|---|
| users | User | unique index on `$.email` |
| drivers | DriverProfile (id = user id) | — |
| quotes, jobs, jobEvents, payments, payouts, locations, idempotency | aggregates | `jobs_state_ix`, `job_events_job_ix` |
| journal | JournalEntry | unique `($.source, $.sourceId)`; **triggers block UPDATE/DELETE** |
| audit | AuditRecord | **triggers block UPDATE/DELETE** |
| addresses, paymentMethods, notifications, expenses | account data | `notifications_user_ix` |
| messages, tickets, requests, providerOffers, storedItems | support and marketplace | `messages_job_ix` |
| businesses, members, fleet, storageSites | organisations | unique member per business and email |
| apiKeys, webhooks, webhookDeliveries | integrations | unique key hash, `deliveries_due_ix` |
| serviceSettings | which services are paused | — |
| pricingVersions | rate cards | unique version, **triggers block UPDATE/DELETE** |
| credentials | scrypt hash per user | PK user_id |
| sessions | SHA-256 of bearer token, expiry, revocation | PK token_hash |
| schema_migrations | applied migrations | — |

Each aggregate is stored as validated JSON (`CHECK (json_valid(data))`). Rules that need the database (uniqueness, immutability) are enforced by indexes and triggers, not only in code.

## Target: Postgres (relational)
Planned when the first hosted environment is chosen (decision D-003). Proposed core tables, normalised from the current aggregates:

- `users`, `organisations`, `organisation_members`, `roles`, `user_roles`
- `driver_profiles`, `driver_documents` (private object-storage key, never public URL), `vehicles`
- `services`, `pricing_rules` (versioned), `quotes`, `quote_lines`
- `jobs`, `job_items`, `job_stops` (multi-stop), `job_events` (append-only), `evidence`
- `offers` (job_id, driver_id, status, expires_at) — replaces `offeredTo` arrays
- `payments`, `refunds`, `payouts`, `ledger_accounts`, `journal_entries`, `journal_lines` (append-only, `CHECK` debit xor credit, deferred constraint that each entry balances)
- `location_events` (separate, high-volume, partitioned by day, PostGIS `geography(Point)` + GiST index)
- `audit_records` (append-only), `idempotency_keys` (unique per actor+operation+key, TTL)
- Row-level security keyed by `auth.uid()` for customer/driver reads if Supabase is chosen.

**Migration path:** export each SQLite table's JSON, transform to rows with a one-off script, verify trial balance and job counts match, switch the API's `Store` implementation. No destructive step on the old file.
