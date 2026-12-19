# Mooves

One platform to move anything: deliveries, removals, marketplace collections and waste, verified, priced, assigned, tracked and settled.

This repository holds the first working vertical slice:

| Package | What it is |
|---|---|
| `packages/core` | Shared domain engines: catalogue, pricing, job lifecycle, dispatch, ledger, payments port, and the use-case layer every app calls |
| `apps/api` | Node 22 HTTP API: accounts, sessions, role-scoped operations, SQLite persistence |
| `apps/web` | React web app: customer booking and tracking, driver app, operations console. Runs against the API, or as a self-contained browser sandbox for previews |

## Quick start
```
pnpm install
pnpm test          # 32 tests across core, api and web
pnpm dev:web       # sandbox preview at http://localhost:5173
pnpm dev:api       # API at http://localhost:8787
```

Start with [`docs/MOOVES_TECHNICAL_AUDIT.md`](docs/MOOVES_TECHNICAL_AUDIT.md), then the implementation register and decision register in `docs/`.

Payments run in sandbox mode: no money moves until a payment processor is connected.
