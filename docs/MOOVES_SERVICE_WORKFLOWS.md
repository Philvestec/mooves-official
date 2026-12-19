# Mooves service workflows

## Common lifecycle (`packages/core/src/workflow.ts`)
`DRAFT → QUOTED → CUSTOMER_CONFIRMED → PAYMENT_AUTHORISED → SEARCHING → OFFERED → ASSIGNED → DRIVER_EN_ROUTE → ARRIVED → PICKED_UP → IN_TRANSIT → DESTINATION_ARRIVAL → DELIVERED → EVIDENCE_COMPLETE → FINANCIAL_RECONCILIATION → CLOSED`

Exceptions: `PAYMENT_FAILED`, `CANCELLED`, `REASSIGNMENT_REQUIRED`, `FAILED_PICKUP`, `FAILED_DELIVERY`, `DISPUTED`, `REFUNDED`.

Each edge lists which actor (customer, driver, admin, system) may take it. `assertTransition` rejects any other move server-side; every move writes a `JobEvent` (from, to, actor, role, time, reason, evidence ids).

The brief's `ACCEPTED`, `PICKUP_VERIFICATION` and `DELIVERY_VERIFICATION` are folded into `ASSIGNED`, `PICKED_UP` and `DELIVERED`: verification happens atomically inside those transitions (code + evidence checked in the same transaction), so a separate state would only add a step that can be left half-done. See D-006.

## Per-service rules
| Service | Min vehicle | Crew | Pickup check | Evidence required | Extra |
|---|---|---|---|---|---|
| Instant delivery | Cargo bike | 0 | customer code | delivery photo | — |
| Parcels | Cargo bike | 0 | customer code | delivery photo | — |
| Furniture & bulky | Small van | 1 (2 if >80 kg) | customer code | pickup photo, item condition, delivery photo | — |
| House removals | Luton van | 2 | customer code | pickup photo, item condition, delivery photo | 90 min labour minimum |
| Marketplace collection | Car | 1 | **seller** code (customer passes it to the seller) | seller handover, item condition, delivery photo | No cash via driver |
| Waste removal | Small van | 1 | customer code | pickup photo, waste transfer note | Driver must hold waste carrier registration |

## Settlement
On `DELIVERED` the system moves to `EVIDENCE_COMPLETE`, captures the authorised payment, posts the capture and processing-fee journal entries, then `FINANCIAL_RECONCILIATION` → `CLOSED`, all in one transaction. If capture fails the whole delivery confirmation rolls back and the driver sees the error.
