# Mooves security and compliance

## Controls in place
- **Authentication:** scrypt (N=16384) password hashes; 32-byte random bearer tokens, only SHA-256 stored; 7-day expiry; logout revokes; constant-work login to avoid account enumeration by timing.
- **Authorisation:** every use case checks the actor's role and that the user holds that role; ownership checks hide other users' jobs (404, not 403); drivers never receive verification codes; admin-only operations for verification, refunds, payouts, ledger and audit.
- **Bootstrap admin** only via environment variables at boot; no public endpoint creates admins.
- **Input validation:** zod schemas on every operation; 64 KB body limit; JSON only.
- **Rate limiting:** 10 auth attempts/min/IP; 240 operations/min/user (in-process; move to shared store when scaling out).
- **Integrity:** journal and audit tables are append-only via database triggers; unique ledger posting per source; idempotency keys on booking and payment; transactions around each use case.
- **Verification codes:** 4 digits from `crypto.getRandomValues`; 5 failed attempts lock the step and are audited.
- **Headers:** `no-store`, `nosniff`; CORS allow-list from `MOOVES_CORS_ORIGINS`.
- **Secrets:** none in the repository; `.env*` ignored; `.env.example` has no values.

## Gaps before launch
Private document storage with signed URLs; malware scanning of uploads; MFA for admins; session listing/revocation UI; CSRF is not relevant to bearer tokens but cookie sessions would need it; dependency scanning in CI; backups and restore drills; security headers for the web host (CSP); penetration test.

## Compliance questions that need specialist review (UK launch)
| Area | Question |
|---|---|
| UK GDPR | Lawful basis and retention for driver documents, location history and evidence photos; DPIA for location tracking. |
| Worker status | Driver classification (self-employed vs worker) after *Uber BV v Aslam*; holiday pay and minimum earnings exposure. |
| Right to work | Home Office-compliant checks (IDSP) rather than self-uploaded files. |
| Payments | Marketplace model with Stripe Connect (or similar): who is merchant of record, VAT on the platform fee vs the job (the current VAT on full subtotal is a placeholder), safeguarding of funds held before payout. |
| Insurance | Hire-and-reward and goods-in-transit cover requirements per vehicle class; whether Mooves' optional cover is an insurance distribution activity (FCA). |
| Waste | Waste carrier registration checks with the Environment Agency; waste transfer notes retained 2 years; licensed disposal sites. |
| Consumer law | Cancellation rights, price transparency (CMA drip-pricing rules), complaints handling. |
| Vehicles | Operator licence needs for goods vehicles over 3.5 t (7.5 t trucks). |
