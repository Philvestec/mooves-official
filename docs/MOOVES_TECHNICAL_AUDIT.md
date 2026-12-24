# Mooves technical audit

**Date:** 19 December 2026 · **Branch audited:** `main` of `Philvestec/mooves-official` · **Auditor:** Claude (engineering session)

## 1. Finding: the repository was empty

The audit began, as the brief requires, by inspecting the repository before writing code. What was found:

| Check | Result |
|---|---|
| Git history | `main` had **no commits**. `git log` failed with "does not have any commits yet". |
| Files | None apart from `.git/`. GitHub reports the repository size as 0. |
| Package manifests, frameworks, schema, migrations, API, auth, payments, maps, tests, CI, environment config | **None existed.** |
| Uncommitted work to protect | None. |
| Secrets in repository | None (nothing to scan). |

Status of every capability requested in the Master Engineering Execution Prompt, at the start of this session: **NOT IMPLEMENTED**.

## 2. Other material inspected

The project's shared files hold product thinking, not running software:

| File | What it contains | Treated as |
|---|---|---|
| `Mooves - Platform Dev.docx` | UI/UX overview, landing page copy, MVP plan (ChatGPT transcript) | Product input. Its sample testimonials and "100,000+ deliveries" figures are **not** real and are not used. |
| `Mooves.docx` | Example Express + MongoDB admin backend and React admin snippets | Not in the repository; never run. Not adopted: it stores a JWT secret in `.env` examples, has no role check on admin routes and no tests. |
| `🌍 Mooves.docx` | Full service-universe overview and navigation ideas | Product input for the service catalogue. |
| `logo v2 instru.png` | Black bull-horn "M" logo with MOOVES wordmark | Brand source; redrawn as an SVG in `apps/web/src/ui.tsx`. |
| Founder's brief (thread message) | Platform experience blueprint + Master Engineering Execution Prompt | Governing requirements. |

## 3. Consequence for the plan

Because nothing existed, there was no working software to protect and no migration from a legacy system. The brief's audit steps (2–4) collapse into "greenfield", and work moved directly to target architecture (step 5), the implementation register (step 6) and the first vertical slice (steps 7–8).

## 4. State after this session (re-audit of what now exists)

Labels follow the brief's vocabulary. Evidence column cites the test that proves it.

| Capability | Status | Evidence |
|---|---|---|
| Shared domain core (pricing, lifecycle, dispatch, ledger, use cases) | VERIFIED FUNCTIONAL (unit + journey tests) | `packages/core/test/*` — 24 tests |
| HTTP API with password auth, sessions, role header, rate limits, SQLite persistence | VERIFIED FUNCTIONAL locally | `apps/api/test/api.test.ts` — 5 tests incl. full journey over HTTP |
| Customer booking → pay (sandbox) → track → review | VERIFIED FUNCTIONAL in browser sandbox | `apps/web/e2e/journey.mjs` |
| Driver onboarding → approval → online → offer → collect → deliver → earnings | VERIFIED FUNCTIONAL in browser sandbox | same |
| Admin: driver verification, jobs, dispatch diagnostics, refunds, ledger, payouts, audit | VERIFIED FUNCTIONAL in browser sandbox | same + core tests |
| Web app against the real API (HTTP client mode) | IMPLEMENTED, UNVERIFIED end-to-end in a browser | Client code exists; API is tested separately |
| Card payments | REQUIRES EXTERNAL CREDENTIALS | Sandbox processor only; Stripe Connect adapter not built |
| Geocoding, road routing, live map tiles | REQUIRES EXTERNAL CREDENTIALS | 36-place London gazetteer + haversine × 1.35 estimate |
| Identity / document verification, private file storage | REQUIRES EXTERNAL CREDENTIALS | File names recorded as references only |
| SMS / email / push notifications | NOT IMPLEMENTED | — |
| ProviderHub, Business platform, Developer platform | NOT IMPLEMENTED | — |
| Storage, freight, tasks, recycling workflows | NOT IMPLEMENTED (catalogued as "planned", not bookable) | `SERVICES` in `catalogue.ts` |
| AI orchestration | NOT IMPLEMENTED | Tool contract is ready: `operations.ts` |
| Native mobile apps | NOT IMPLEMENTED | Web app is responsive to 360px |
| Production deployment, monitoring, backups | NOT IMPLEMENTED | — |

## 5. Production-readiness assessment

**Not production ready.** The slice is a correct, tested foundation; it cannot take real customers until payments, verification, file storage, Postgres, deployment and a legal review are in place. See `MOOVES_KNOWN_ISSUES.md` and `MOOVES_IMPLEMENTATION_REGISTER.md`.

## 6. Update, 24 December 2026 (v0.2)
The sections above record the state on 19 December. Since then: the web app has been driven against the real API in a browser with three signed-in people (`e2e/server.mjs`), and business, marketplace, storage, freight, task, recycling, support and account journeys were built and tested. Payments, live maps, document storage, SMS and email, hosting and native apps are unchanged: still not in place. The verdict is unchanged too: **not production ready**.
