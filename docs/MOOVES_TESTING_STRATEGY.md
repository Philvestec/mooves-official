# Mooves testing strategy

## Results, 24 December 2026
| Suite | Command | Result |
|---|---|---|
| Core rules and journeys | `pnpm --filter @mooves/core test` | 70 pass |
| API over real HTTP and SQLite | `pnpm --filter @mooves/api test` | 7 pass |
| Web client | `pnpm --filter @mooves/web test` | 3 pass |
| Browser, sandbox | `pnpm --filter @mooves/web e2e` | 12 journeys pass at 390 px and at 1360 px |
| Browser, real API and database, three people signed in | `pnpm --filter @mooves/web e2e:server` | 5 stages pass |
| Accessibility (axe, WCAG 2.2 AA) | run by hand on 27 screens, both sizes | no violations |
| Types | `pnpm typecheck` | clean |

The browser runs fail on any console error or sideways scrolling. Both need Playwright and Chromium on the machine.

## Covered
- Money: integer pence, totals, access charges, extra items across two authorisations, partial and full refunds, balanced ledger, payouts, rate card versions, old quotes left alone.
- Jobs: every allowed move, wrong actor, skipped states, failed pickup and delivery, reschedule, dispute window.
- Dispatch: who is eligible, two drivers accepting at once, offer expiry and renewal, document expiry, manual assignment never past a safety check.
- Privacy and access: other people's jobs hidden, contact details hidden until accepted, organisations kept apart, team roles, suspended accounts, closing an account, API key limits.
- Input: sentences, unknown places, prohibited goods, clock change, CSV errors, duplicate references.
- Webhooks: signature, retry, private addresses refused.

## Not covered
Load, Postgres, real phones, screen readers, visual regression, older browsers, and continuous integration (no pipeline yet).

## Rules
Never skip or delete a failing test to get green. Re-run only what failed while fixing, then the full set before merging.
