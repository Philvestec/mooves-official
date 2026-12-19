# Mooves API catalogue (v1)

Base URL from `PORT` (default `http://localhost:8787`). JSON in and out. Errors: `{ "error": { "code", "message", "details?" } }`.

## Public
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | `{ ok, payments: "sandbox" | "live" }` |
| GET | `/v1/services` | Service catalogue |
| GET | `/v1/vehicles` | Vehicle classes with capacity |
| GET | `/v1/places?q=` | Gazetteer search (London) |
| POST | `/v1/auth/register` | `{ email, name, role: customer|driver, password ≥10 }` → `{ user, token, expiresAt }` · rate-limited 10/min/IP |
| POST | `/v1/auth/login` | `{ email, password }` → `{ user, token, expiresAt }` · rate-limited |
| POST | `/v1/auth/logout` | Revokes the bearer token |

## Operations — `POST /v1/ops/:name`
Headers: `Authorization: Bearer <token>`, `X-Mooves-Role: customer|driver|admin` (must be one of the user's roles). Rate limit 240/min/user. Response `{ data }`.

| Operation | Role | Input |
|---|---|---|
| me | any | — |
| createQuote | customer | serviceId, pickupPlaceId, dropoffPlaceId, items[{description,size,quantity,fragile?}], urgency, stairsFlights, insurance, collectionAt (ISO) |
| confirmBooking | customer | quoteId, idempotencyKey |
| authorisePayment | customer | jobId, cardNumber, idempotencyKey |
| cancelJob | customer (own, before driver sets off) / admin | jobId, reason |
| listMyJobs | customer / driver | — |
| getJob | owner customer / assigned or offered driver / admin | jobId |
| reviewJob | customer | jobId, rating 1–5, comment |
| submitDriverOnboarding | driver | licenceNumber, documents[{kind,reference}], vehicle{vehicleClass,registration}, wasteCarrierRegistration? |
| setAvailability | driver (approved to go online) | online, placeId? |
| recordLocation | driver | lat, lng |
| listOffers / acceptOffer / declineOffer | driver | jobId |
| advanceJob | assigned driver | jobId, to, code?, evidence[] |
| reportFailure | assigned driver | jobId, reason |
| driverEarnings | driver | — |
| adminOverview, adminListJobs, adminListDrivers, adminListUsers, ledger, auditLog, runPayouts | admin | — |
| reviewDriver | admin | driverId, decision, note |
| refundJob | admin | jobId, amount (pence), reason |
| dispatchDiagnostics | admin | jobId |

Status codes: 400 validation · 401 unauthenticated/expired · 402 payment failed · 403 forbidden · 404 not found (also used to hide other users' jobs) · 409 conflict / invalid transition · 410 expired quote · 422 not eligible · 429 rate limited.
