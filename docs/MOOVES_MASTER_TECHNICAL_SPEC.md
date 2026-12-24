# Mooves master technical spec

## Stack
| Layer | Choice | Where |
|---|---|---|
| Language | TypeScript (strict, `noUncheckedIndexedAccess`) | everywhere |
| Monorepo | pnpm workspaces | `pnpm-workspace.yaml` |
| Domain core | Pure TS + zod validation, no I/O | `packages/core` |
| API | Node 22 `node:http`, `node:sqlite`, `node:crypto` scrypt | `apps/api` |
| Web | React 19 + Vite 7, plain CSS with tokens | `apps/web` |
| Tests | Vitest (unit, integration, HTTP); Playwright (browser journey) | `*/test`, `apps/web/e2e` |

## Module boundaries
- `packages/core` owns **all** business rules. It exposes `createPlatform(deps)` whose methods are the use cases (larger areas live in `src/modules/`), and `operations` — the public operation catalogue.
- Adapters (API, browser sandbox, future mobile/AI) never re-implement a rule; they call `runOperation(platform, actor, name, input)`.
- Ports: `Store` (persistence, synchronous, transactional), `PaymentProcessor`, `Geocoder`, `RouteEstimator`, clock and ID generators (injectable for tests).

## Conventions
- Money is integer pence (`Pence`). Rates use basis points. No floats in stored money.
- Every use case: validate (zod) → authorise (actor role + ownership) → run in one transaction → audit if consequential.
- Errors are `DomainError` with a code mapped to HTTP status in `httpStatusFor`.
- IDs are random, prefixed (`job_`, `pay_`, `je_` ...). Human job refs `MV-1001`.
- Idempotency: `confirmBooking` and `authorisePayment` take an `idempotencyKey`; ledger postings are unique per `(source, sourceId)`.

## Commands
```
pnpm install
pnpm test                 # all unit/integration tests
pnpm typecheck
pnpm dev:api              # http://localhost:8787
pnpm dev:web              # http://localhost:5173 (sandbox unless VITE_MOOVES_API_URL is set)
pnpm --filter @mooves/web e2e          # 12 browser journeys on the sandbox (needs Playwright + Chromium)
pnpm --filter @mooves/web e2e:server   # one full job against the real API with three signed-in people
```
