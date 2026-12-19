# Mooves known issues

1. **Payments are sandbox only.** No real card data should be entered; the sandbox accepts any 16-digit number except the decline test card.
2. **Distances are estimates** (straight line × 1.35). Prices will shift when real routing is connected.
3. **London only**, 36 areas. No street addresses or postcodes beyond district.
4. **Documents and photos are not stored** — only the file name is recorded.
5. **Driver location** updates only at stops in the web app; there is no continuous GPS.
6. **Offers do not expire**; an offer stays open until accepted, declined or cancelled.
7. **SQLite `list` scans whole tables** and filters in memory: fine for a pilot, not for scale (Postgres move fixes this).
8. **Rate limiter is in-process**; it resets on restart and does not share state across instances.
9. **VAT treatment is a placeholder** (D-009).
10. **The web app in API mode has not been exercised in a browser** end to end (API and UI are each tested).
11. **Preview data is per browser**; clearing site data erases it. Use "Reset sandbox" to start over.
12. `node:sqlite` prints an experimental warning on Node 22.
