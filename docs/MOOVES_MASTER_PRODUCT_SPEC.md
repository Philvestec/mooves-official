# Mooves master product spec

> Mooves turns any physical request into a verified, priced, assigned, tracked and completed execution event.

## Users and their jobs
| User | Core job | Built in v0.1 |
|---|---|---|
| Customer | "Tell Mooves what needs moving; everything else is handled." | Book, price, pay (sandbox), track with codes, cancel, review, receipt |
| Driver | One income stream from all movement demand nearby | Onboard, get verified, go online, see earnings before accepting, accept/decline, collect and deliver with codes and evidence, earnings and payouts |
| Operations (admin) | Run a safe, auditable marketplace | Verify drivers, watch jobs, read dispatch reasoning, cancel, refund, reconcile ledger, run payouts, read audit log |
| Provider (ProviderHub) | Supply fleet capacity | Not yet |
| Business | Logistics operating system | Not yet |
| Developer | Integrate via API | Operation contract exists; no keys/portal yet |

## Service catalogue (v0.1)
Live and bookable: instant delivery, parcels & documents, furniture & bulky items, house & office removals, marketplace collection, waste removal.
Catalogued as "Coming next" (shown, not bookable): storage, shipping & freight, tasks & local jobs, recycling & donation.

## Product rules that the code enforces
1. Prices are fixed and itemised before booking; the quote is held for 30 minutes.
2. A card is **authorised** at booking and **captured** only after delivery is verified. Authorised money is never shown or booked as cash.
3. Only approved drivers who are online, within 15 km, with a big enough vehicle (and a waste-carrier registration for waste jobs) and not already busy can receive or accept a job.
4. Exactly one driver can win a job.
5. Collection needs the customer's (or seller's) 4-digit code; delivery needs the recipient's code. Five wrong codes lock the step for support.
6. Each service names the evidence a driver must capture (photos, item condition, seller handover, waste transfer note) before the step completes.
7. Customers can cancel free until the driver sets off; the payment hold is voided.
8. Drivers see what they will earn before accepting and never see the verification codes.
9. Every state change and every consequential admin action is recorded with actor and time.

## Coverage
London only in v0.1 (36-area gazetteer). Expansion needs the maps provider (see integration register).

## Out of scope for v0.1
Crypto, BNPL, blockchain contracts, AR scanning and IoT tracking from earlier concept documents are not planned until the core marketplace is live; they carry regulatory and cost questions noted in the decision register.
