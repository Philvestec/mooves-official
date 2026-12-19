# Mooves testing strategy

## Suites and current results (19 Dec 2026)
| Suite | Command | Tests | Result |
|---|---|---|---|
| Core unit + journey | `pnpm --filter @mooves/core test` | 24 | pass |
| API integration over real HTTP + SQLite | `pnpm --filter @mooves/api test` | 5 | pass |
| Web client unit | `pnpm --filter @mooves/web test` | 3 | pass |
| Browser journey (Playwright, Chromium) | `pnpm --filter @mooves/web e2e` | 1 scripted journey, 9 stages | pass |
| Type checks | `pnpm typecheck` | 3 packages | pass |

## What is covered
- Pricing: integer pence, totals, vehicle selection, surcharges, unavailable services.
- Lifecycle: allowed edges, skipped states, wrong actor, terminal states.
- Full customer → driver → settlement journey with event sequence and balanced ledger.
- Idempotent booking and payment; declined card and retry; expired quote.
- Dispatch: unverified/undersized/distant/unlicensed drivers excluded; late driver gets waiting job; **two drivers accept, one wins**; busy driver blocked; decline → re-dispatch; release → re-dispatch.
- Security: wrong code counted and locked after 5; cross-customer access hidden; role escalation refused; logout revokes; 401/403/400/409 over HTTP.
- Money: cancellation voids hold with no ledger entry; partial and full refunds with reversing entries; over-refund refused; payouts zero the payable and are not repeated.
- Database: ledger UPDATE blocked by trigger; duplicate ledger source rejected; transaction rollback.

## Not yet covered
Accessibility automation (axe), visual regression, load tests on dispatch, concurrency against Postgres, failure injection on payment capture, mobile devices, the web app in HTTP mode against a running API.

## Rules
Never skip or delete a failing test to get green. Re-run only failing tests while fixing; full suite before merge.
