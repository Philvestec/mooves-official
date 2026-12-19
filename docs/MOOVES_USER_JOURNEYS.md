# Mooves user journeys (as built)

## Customer: book → pay → track → review
1. **Book tab.** Choose a live service. Pick pickup and drop-off (type or tap the map). Set time, speed, items (size presets with examples), stairs, insurance.
2. **Get instant price.** Itemised quote: vehicle, distance, labour, surcharges, VAT, total; held 30 minutes.
3. **Confirm booking** → job `CUSTOMER_CONFIRMED`.
4. **Authorise card.** Sandbox: 4242… succeeds, 4000…0002 declines (job → `PAYMENT_FAILED`, retry allowed).
5. **My Mooves.** Collection and delivery codes, driver card once assigned (name, vehicle, reg, rating, verified), payment state, live timeline, schematic map with driver position at stops.
6. **Cancel** free until the driver sets off (hold voided).
7. **Completed** → receipt, evidence list, 1–5 star review.

## Driver: onboard → verify → earn
1. Register as driver → onboarding form: licence number, vehicle class + registration, documents (licence, right to work, insurance required; goods-in-transit and waste carrier optional).
2. `pending_review` until operations approve.
3. Approved → choose location → **Go online**. Waiting jobs are dispatched immediately.
4. Offer card shows earnings first, distance to pickup, job distance, vehicle, items. Accept or decline.
5. Active job: Start driving → Arrived → enter collection code + capture required evidence → Start delivery → Arrived → delivery code + evidence → payment captured, ledger posted, job closed.
6. Report a problem: failed pickup / failed delivery / release job (re-dispatched to others).
7. Earnings tab: payable balance (from the ledger), lifetime earnings, payouts, history.

## Operations
1. Overview tiles: live jobs, awaiting driver, exceptions, drivers to verify, drivers online, captured gross, commission, ledger balanced.
2. Driver verification queue with documents; approve/reject with a note (audited).
3. Jobs & dispatch: table, lifecycle timeline, money, per-driver eligibility reasons, refund, cancel.
4. Ledger & payouts: trial balance, journal, run payouts.
5. Audit log of every consequential action.

The automated browser test `apps/web/e2e/journey.mjs` walks all three journeys end to end.
