import type { EvidenceKind, ServiceId, VehicleClass } from './catalogue';
import type { LatLng, Place, RouteEstimate } from './geo';
import type { JournalEntry } from './ledger';
import type { Pence } from './money';
import type { PriceBreakdown, QuoteItem } from './pricing';
import type { ActorRole, JobState } from './workflow';

export type Role = 'customer' | 'driver' | 'admin';

export type Actor = { userId: string; role: Role };

export type User = {
  id: string;
  email: string;
  name: string;
  roles: Role[];
  status: 'active' | 'suspended';
  createdAt: string;
};

export type DriverDocumentKind = 'driving_licence' | 'right_to_work' | 'vehicle_insurance' | 'goods_in_transit_insurance' | 'waste_carrier_licence';

export type DriverProfile = {
  id: string; // same as user id
  status: 'onboarding' | 'pending_review' | 'approved' | 'rejected' | 'suspended';
  licenceNumber?: string;
  documents: { kind: DriverDocumentKind; reference: string; submittedAt: string }[];
  vehicle?: { vehicleClass: VehicleClass; registration: string; maxKg: number; maxM3: number };
  wasteCarrierRegistration?: string;
  online: boolean;
  location?: LatLng & { placeId?: string; at: string };
  ratingTotal: number;
  ratingCount: number;
  review?: { by: string; at: string; decision: 'approved' | 'rejected'; note: string };
  updatedAt: string;
};

export type Quote = {
  id: string;
  customerId: string;
  serviceId: ServiceId;
  pickup: Place;
  dropoff: Place;
  items: QuoteItem[];
  urgency: 'standard' | 'priority';
  stairsFlights: number;
  insurance: boolean;
  collectionAt: string;
  route: RouteEstimate;
  price: PriceBreakdown;
  createdAt: string;
  expiresAt: string;
  jobId?: string;
};

export type Evidence = { id: string; kind: EvidenceKind; note: string; fileName?: string; capturedAt: string; by: string };

export type Job = {
  id: string;
  ref: string;
  customerId: string;
  quoteId: string;
  serviceId: ServiceId;
  state: JobState;
  pickup: Place;
  dropoff: Place;
  items: QuoteItem[];
  collectionAt: string;
  route: RouteEstimate;
  price: PriceBreakdown;
  driverId?: string;
  offeredTo: string[];
  declinedBy: string[];
  /** Verification codes. Never returned to drivers. */
  pickupCode: string;
  deliveryCode: string;
  failedCodeAttempts: number;
  evidence: Evidence[];
  paymentId?: string;
  review?: { rating: number; comment: string; at: string };
  createdAt: string;
  updatedAt: string;
  version: number;
};

export type JobEvent = {
  id: string;
  jobId: string;
  from: JobState | null;
  to: JobState;
  actorId: string;
  actorRole: ActorRole;
  at: string;
  reason?: string;
  evidenceIds?: string[];
};

export type Payment = {
  id: string;
  jobId: string;
  customerId: string;
  amount: Pence;
  state: 'authorised' | 'captured' | 'voided' | 'refunded' | 'partially_refunded' | 'failed';
  processorMode: 'sandbox' | 'live';
  processorRef?: string;
  processingFee: Pence;
  refunded: Pence;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
};

export type Payout = { id: string; driverId: string; amount: Pence; state: 'paid_sandbox' | 'pending'; createdAt: string; entryId: string };

export type AuditRecord = { id: string; at: string; actorId: string; actorRole: ActorRole; action: string; target: string; details?: Record<string, unknown> };

export type LocationEvent = { id: string; driverId: string; jobId?: string; lat: number; lng: number; at: string };

export type IdempotencyRecord = { id: string; result: unknown; at: string };

export type Tables = {
  users: User;
  drivers: DriverProfile;
  quotes: Quote;
  jobs: Job;
  jobEvents: JobEvent;
  payments: Payment;
  payouts: Payout;
  journal: JournalEntry;
  audit: AuditRecord;
  locations: LocationEvent;
  idempotency: IdempotencyRecord;
};

export type TableName = keyof Tables;
export const TABLE_NAMES: TableName[] = ['users', 'drivers', 'quotes', 'jobs', 'jobEvents', 'payments', 'payouts', 'journal', 'audit', 'locations', 'idempotency'];
