# Mooves decision register

## Founder decisions

CONFIRMED: you said it. PROPOSED: built this way so it can be judged, and easy to change. UNKNOWN: we need your answer. BLOCKED: waiting on someone outside.

| Topic | Status | What the build does today |
|---|---|---|
| Name, logo, "Make a move at the palm of your hands.", "Make your move today.", www.Mooves.com, info@mooves.com | CONFIRMED | Used as given |
| Revenue: commission per completed duty, plus processing fees | CONFIRMED | Commission taken only when a job finishes |
| Commission rate | PROPOSED | 20%, set in Operations, Pricing |
| Who pays the processing fee, and how much | UNKNOWN | Recorded as a Mooves cost at a working rate |
| Launch area | PROPOSED | 36 London areas |
| Service list | PROPOSED | Ten services. Seven with an instant price, three by offers. Any can be paused |
| Prices | PROPOSED | Working figures, labelled as such on the pricing screen |
| Bidding rules | PROPOSED | All-in prices, no counter-offers, customer chooses |
| Container sizes (three) | UNKNOWN | Not built. Storage is quoted per request |
| Cancellation | PROPOSED | Free until the driver sets off, then operations decide |
| Refunds and disputes | PROPOSED | 14 days to report, a person decides |
| Payment provider | UNKNOWN | Sandbox |
| Insurance and protection | BLOCKED (insurer) | Optional line in the price, marked as not yet agreed |
| Waste: permits, disposal sites | BLOCKED (legal) | Driver must record a waste carrier licence and a transfer note |
| Freight above 7.5 t, cross-border | UNKNOWN | Not offered |
| Driver agreement and worker status | BLOCKED (legal) | None in place |
| Customer terms, privacy | BLOCKED (legal) | Drafts on the website |
| VAT position | BLOCKED (accountant) | 20% on the whole job |
| Subscriptions | UNKNOWN | Not built |
| Visual direction | PROPOSED | Isometric street, see the design system |
| Hosting and database | UNKNOWN | See D-003 |

## Technical decisions

### D-001 · One TypeScript domain core shared by every adapter
**Decision:** All business rules live in `packages/core`; API, browser sandbox and future mobile/AI tools call the same `operations`.
**Why:** The brief forbids duplicated business logic and frontend-only rules. **Alternatives:** rules in API only (sandbox preview would need a hosted backend); separate services per engine now (premature for a team of one). **Consequences:** core must stay free of I/O; ports for every external system. **Migration:** splitting into services later follows the existing module seams.

### D-002 · Greenfield stack: pnpm monorepo, Node 22, React 19 + Vite
**Why:** Empty repository; one language end to end; Node 22 ships `node:sqlite` and scrypt, so the API has no native dependencies. **Alternatives:** Next.js (heavier, server components not needed yet), NestJS (more ceremony). **Consequences:** a mobile app would be React Native/Expo reusing `@mooves/core`.

### D-003 · SQLite now, Postgres before launch (OPEN — needs founder input on hosting)
**Why:** Lets the slice run and be tested with zero infrastructure. **Alternatives:** Supabase Postgres immediately (available, but creating a project costs money and picks a vendor), Neon, RDS. **Recommendation:** Supabase or Neon Postgres + PostGIS when hosting is chosen. **Migration:** see database architecture doc.

### D-004 · Synchronous, transactional Store port
**Why:** Atomic use cases without async interleaving; makes double-assignment and double-capture impossible in v0. **Consequence:** Postgres adapter must use a transaction per use case with row locks (`FOR UPDATE` on jobs) or serialisable isolation; port will become async.

### D-005 · Sandbox payment processor, never presented as real money
**Why:** No processor credentials; the brief forbids inventing successful payments. Every reference is prefixed `sandbox_`, the UI says "no money moves", payouts show "Paid (sandbox)". **Next:** Stripe Connect adapter with webhooks.

### D-006 · Verification folded into the transition that needs it
**Why:** Code + evidence are checked inside the `PICKED_UP` / `DELIVERED` transition transaction; separate `*_VERIFICATION` states would allow half-finished verification. **Consequence:** the lifecycle has 16 happy-path states instead of the brief's 20.

### D-007 · Refunds come out of platform funds
**Why:** Simplest correct default; driver payables untouched unless ops raise an adjustment. **Open question:** clawback policy for drivers on disputed jobs (commercial/legal decision).

### D-008 · Preview runs in the browser
**Why:** The founder asked for a preview; claude.ai artifacts cannot call external servers. The sandbox runs the real core against a local store, clearly labelled. **Consequence:** preview data is per-device.

### D-009 · Placeholder VAT treatment
**Why:** VAT is charged on the full subtotal for now. Correct treatment depends on the marketplace model (agent vs principal). Flagged for an accountant.

### D-010 · Understand sentences with rules, not a language model
**Why:** free, instant, private, works offline and gives the same answer each time, which matters when the next screen is a price. **Consequence:** it knows a fixed vocabulary. **Next:** a model can sit behind the same `Understanding` type for sentences the rules cannot finish.

### D-011 · One lifecycle for instant and offer-based work
**Why:** a storage job and a sofa delivery differ in how the price is agreed, not in how they are tracked, paid or disputed. An accepted offer becomes a normal job.

### D-012 · Extra items are a second authorisation
**Why:** raising the first hold silently is what customers complain about elsewhere. Each approved change is its own payment, and refunds work across both.

### D-013 · Screens ask again every six seconds
**Why:** simple, and it works behind any host. **Next:** server-sent events once hosting is chosen.
