# Mooves user journeys (as built)

Every line below is walked in a real browser by `apps/web/e2e/journey.mjs`, at 390 px and 1360 px, against the sandbox. `e2e/server.mjs` walks the core job again with three people signed in separately against the real API and database.

## Customer
1. **Type a sentence.** "Sofa and 2 boxes from Camden to Brixton tomorrow at 10am, 2nd floor no lift" fills in service, items, places, time, floor and lift, and shows what it understood. Whatever is missing becomes the first step. Things we cannot carry are refused with a reason.
2. **Or tap a service.** Four steps: what, where, when, check and pay. Drafts are kept.
3. **Pay.** One total with VAT, itemised, with the load drawn in the van. A declined card can be swapped without starting again.
4. **Follow.** Finding a driver, on the way, codes, messages, arrival.
5. **Extra items.** The driver asks, the rate card prices it, nothing changes until the customer says yes.
6. **Change plans.** New time at the same rate, or cancel free until the driver sets off.
7. **After.** Receipt, rating, report a problem within 14 days, talk to support, get a refund.
8. **Offers.** For storage, freight and tasks: describe it, compare all-in prices, choose, pay. Stored items can be sent for later.
9. **Account.** Addresses, cards, payments, notifications, appearance, close account.

## Driver
Apply (vehicle, licence, documents with expiry dates) → checked by a person → go online → offer with pay after fees, load, stairs and a 90 second clock → slide to accept → set off → arrive → photos, code → drive → code → paid. Also: extra items, report a problem at either end, give a job back, plan several jobs, quote for work, log costs, see earnings by day, week and month.

## Business
Set up a company → invite a team with roles → add vehicles and storage sites → upload up to 100 jobs by CSV, see every price before booking → repeat a job on a schedule → quote for marketplace work → give it to your own driver → take items into storage and send them back → billing and analytics → API keys and webhooks.

## Operations
Command (what needs a person) · jobs (assign with a reason, recover a failed pickup, refund, cancel) · support and disputes · driver checks · people (pause and restore) · marketplace · finance (balanced ledger, payouts) · pricing (versioned) · services (pause) · analytics · audit · system health.

## Website
Welcome with a live price example, services, how it works, drive, business, help, draft terms, draft privacy.

## Not possible yet
Multi-stop trips, live GPS, real addresses, password reset by email, business accounts posting offer-based requests, documents viewed as images.
