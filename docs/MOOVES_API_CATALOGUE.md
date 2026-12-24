# Mooves API catalogue (v1)

Base URL from `PORT` (default `http://localhost:8787`). JSON in and out. Errors: `{ "error": { "code", "message", "details?" } }`.

## Public
| Method | Path | Notes |
|---|---|---|
| GET | `/health` | `{ ok, payments: "sandbox" | "live" }` |
| GET | `/v1/services` | Service catalogue |
| GET | `/v1/vehicles` | Vehicle classes with capacity |
| GET | `/v1/places?q=` | Gazetteer search (London) |
| POST | `/v1/auth/register` | `{ email, name, role: customer|driver|business, password ≥10 }` → `{ user, token, expiresAt }` · rate-limited 10/min/IP |
| POST | `/v1/auth/login` | `{ email, password }` → `{ user, token, expiresAt }` · rate-limited |
| POST | `/v1/auth/logout` | Revokes the bearer token |

## Operations — `POST /v1/ops/:name`
Headers: `Authorization: Bearer <token>`, `X-Mooves-Role: customer|driver|business|admin` (must be one of the user's roles). Rate limit 240/min/user. Response `{ data }`.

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

### Added in v0.2
Exact input shapes are the zod schemas in `packages/core/src/schemas.ts`. "—" takes no input.

| Area | Operations | Role |
|---|---|---|
| Estimate | getEstimate (a price without saving a quote) | customer, business |
| Account | updateProfile, closeAccount, listAddresses, saveAddress, removeAddress, listPaymentMethods, addPaymentMethod, makeDefaultPaymentMethod, removePaymentMethod, listTransactions, listNotifications, markNotificationsRead | signed in |
| Driver costs | addExpense, removeExpense | driver |
| Job help | listMessages, sendMessage, openTicket, listTickets, replyTicket | people on the job, admin |
| Job changes | rescheduleJob, decideChange | customer, business |
| Job changes | proposeChange | assigned driver |
| Offers | createRequest, listMyRequests, withdrawRequest, acceptProviderOffer, listStoredItems, linkRetrieval | customer |
| Offers | listMarketplace, sendOffer | driver, business |
| Business | createBusiness, getBusiness, updateBusiness, inviteMember, removeMember, addFleetVehicle, removeFleetVehicle, addStorageSite, previewBulk, previewRepeat, bookBulk, assignFleetDriver, createApiKey, revokeApiKey, addWebhook, removeWebhook | business, by team permission |
| Operations | adminAttention, adminAssign, resolveException, resolveTicket, setUserStatus, adminListRequests, adminConfig, setServiceEnabled, publishRateCard, adminAnalytics, adminHealth | admin |

## API keys
Send `Authorization: Bearer mk_…` with no role header. Only the operations in `API_KEY_OPERATIONS` (`apps/api/src/server.ts`) are allowed: pricing, booking, paying, changing, cancelling and tracking.

## Webhooks
Each job change is posted as JSON with `x-mooves-delivery` and `x-mooves-signature` (HMAC-SHA256 of the body). Answer 2xx within 8 seconds. Otherwise it is tried up to six times with growing gaps. Redirects and private addresses are refused.

Status codes: 400 validation · 401 unauthenticated/expired · 402 payment failed · 403 forbidden · 404 not found (also used to hide other users' jobs) · 409 conflict / invalid transition · 410 expired quote · 422 not eligible · 429 rate limited.
