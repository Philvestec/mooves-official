# Mooves deployment guide

## Local
```
pnpm install
cp apps/api/.env.example apps/api/.env   # set MOOVES_ADMIN_EMAIL / MOOVES_ADMIN_PASSWORD for a first admin
pnpm dev:api                              # API on :8787, SQLite file mooves.sqlite
VITE_MOOVES_API_URL=http://localhost:8787 pnpm dev:web   # web against the API
pnpm dev:web                              # web in browser-sandbox mode (no API)
```

## Builds
- API: `pnpm --filter @mooves/api build` → `apps/api/dist/main.js` (single ESM bundle, Node 22+). Run with `node dist/main.js`.
- Web: `pnpm --filter @mooves/web build` → `apps/web/dist` (static). Set `VITE_MOOVES_API_URL` at build time to talk to the API; leave unset for the sandbox preview.

## Environment variables (API)
| Name | Default | Purpose |
|---|---|---|
| PORT | 8787 | listen port |
| MOOVES_DB_FILE | ./mooves.sqlite | SQLite path (use a persistent volume) |
| MOOVES_CORS_ORIGINS | http://localhost:5173 | comma-separated allowed web origins |
| MOOVES_ADMIN_EMAIL / _PASSWORD / _NAME | — | bootstrap first admin on boot |

## Not yet decided
Hosting provider, Postgres provider, CI pipeline, monitoring/alerting, backups. See D-003 in the decision register. Nothing has been deployed.

## Preview
The browser-sandbox build is published as a private claude.ai artifact for review (link in the PR description). It is not a production deployment.
