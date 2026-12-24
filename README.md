# Mooves

Make a move at the palm of your hands. One place to send, move, store or clear anything: priced up front, carried by checked drivers, paid for when it arrives.

| Package | What it is |
|---|---|
| `packages/core` | The rules: services, pricing, sentence reader, job lifecycle, dispatch, ledger, marketplace, business, support |
| `apps/api` | Node 22 HTTP API: accounts, sessions, role-checked operations, API keys, webhooks, SQLite |
| `apps/web` | Website plus customer, driver, business and operations apps. Runs on the API, or on its own in the browser as a preview |

## Start
```
pnpm install
pnpm test          # core, API and web
pnpm dev:web       # preview at http://localhost:5173
pnpm dev:api       # API at http://localhost:8787
```
Browser journeys: `pnpm --filter @mooves/web e2e` and `e2e:server`.

## Read next
- [Market research](docs/MOOVES_MARKET_RESEARCH.md) and [design system](docs/MOOVES_DESIGN_SYSTEM.md)
- [Journeys](docs/MOOVES_USER_JOURNEYS.md), [status](docs/MOOVES_IMPLEMENTATION_REGISTER.md), [known issues](docs/MOOVES_KNOWN_ISSUES.md)
- [Decisions waiting on the founder](docs/MOOVES_DECISION_REGISTER.md)

Not production ready: payments are a sandbox and no money moves.
