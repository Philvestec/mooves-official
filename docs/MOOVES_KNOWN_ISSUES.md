# Mooves known issues

**Needs an outside service or a decision**
1. Payments and payouts are sandbox only. No money moves. Real card numbers are refused.
2. No live maps, road routing or GPS. Distance is straight line × 1.35, and position updates come from the driver's buttons. Prices will shift when real routing arrives.
3. 36 London areas. No street addresses.
4. Documents and photos: only the file name is kept. A photo shows on the device that took it until the page is closed.
5. No SMS, email or push. Notifications are inside the app, and team invitations have to be passed on by hand.
6. Password reset is manual, by writing to info@mooves.com.
7. Prices, the 20% commission and VAT treatment are working figures. Terms and privacy pages are drafts, not legal advice. Goods-in-transit cover has no insurer behind it.

**Technical**
8. Email ownership is not verified. Someone who registers with an invited address gets that team place, so do not run real teams until verification exists.
9. Webhook targets are resolved and checked for private addresses before sending, but the address could change between the check and the send (DNS rebinding).
10. The API scans whole tables in memory. Fine for a pilot, not for scale. The Postgres move fixes it.
11. Rate limits are per process and reset on restart.
12. Signed-in screens ask the server again every six seconds. Push updates would be faster and cheaper.
13. Business accounts cannot post storage, freight or task requests. Customers can.
14. One pickup and one drop-off per job. No multi-stop.
15. The sentence reader knows common household items, London areas and everyday phrasing. Anything else falls back to the form.
16. Preview data lives in one browser. "Start over" clears it.
17. `node:sqlite` prints an experimental warning on Node 22.
