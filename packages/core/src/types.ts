import type { EvidenceKind, ServiceId, VehicleClass } from './catalogue';
import type { LatLng, Place, RouteEstimate } from './geo';
import type { JournalEntry } from './ledger';
import type { Pence } from './money';
import type { PriceBreakdown, PricingRules, QuoteItem } from './pricing';
import type { ActorRole, JobState } from './workflow';

export type Role = 'customer' | 'driver' | 'admin' | 'business';

export type Actor = { userId: string; role: Role };

export type User = {
  id: string;
  email: string;
  name: string;
  roles: Role[];
  status: 'active' | 'suspended' | 'closed';
  createdAt: string;
  phone?: string;
  /** Opt-outs. Job-critical messages are always sent. */
  preferences?: { marketing: boolean; jobUpdates: boolean };
  closedAt?: string;
};

export type DriverDocumentKind = 'driving_licence' | 'right_to_work' | 'vehicle_insurance' | 'goods_in_transit_insurance' | 'waste_carrier_licence';

export type DriverProfile = {
  id: string; // same as user id
  status: 'onboarding' | 'pending_review' | 'approved' | 'rejected' | 'suspended';
  licenceNumber?: string;
  documents: { kind: DriverDocumentKind; reference: string; submittedAt: string; expiresOn?: string }[];
  vehicle?: { vehicleClass: VehicleClass; registration: string; maxKg: number; maxM3: number };
  wasteCarrierRegistration?: string;
  online: boolean;
  location?: LatLng & { placeId?: string; at: string };
  ratingTotal: number;
  ratingCount: number;
  review?: { by: string; at: string; decision: 'approved' | 'rejected'; note: string };
  updatedAt: string;
};

export type Contact = { name: string; phone: string };
export type Access = { floor: number; lift: boolean; parkingMetres: number };
export type WasteKind = 'household' | 'furniture' | 'garden' | 'appliances' | 'builders';

/** Everything the crew needs before the day, so the price does not change on the doorstep. */
export type JobDetails = {
  notes?: string;
  reference?: string;
  pickupContact?: Contact;
  dropoffContact?: Contact;
  pickupAccess?: Access;
  dropoffAccess?: Access;
  propertySize?: string;
  packing?: boolean;
  dismantling?: number;
  crew?: number;
  seller?: { platform: string; name: string; phone?: string; listing?: string; paid: boolean };
  wasteKind?: WasteKind;
  /** Small JPEG data URLs, resized on the device. */
  photos?: string[];
  taskHours?: number;
  storageMonths?: number;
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
  details?: JobDetails;
  businessId?: string;
  createdAt: string;
  expiresAt: string;
  jobId?: string;
};

export type Evidence = { id: string; kind: EvidenceKind; note: string; fileName?: string; photo?: string; capturedAt: string; by: string };

/** Extra items found on the day. The rate card prices them and the customer decides; drivers cannot set an amount. */
export type ChangeRequest = {
  id: string;
  items: QuoteItem[];
  reason: string;
  price: PriceBreakdown;
  difference: Pence;
  state: 'pending' | 'approved' | 'declined';
  createdAt: string;
  decidedAt?: string;
};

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
  details?: JobDetails;
  /** Organisation that booked the job. */
  businessId?: string;
  /** Operator that won the job through the marketplace and staffs it. */
  providerBusinessId?: string;
  /** Independent driver who won the job through the marketplace. */
  preassignedTo?: string;
  requestId?: string;
  storageSiteId?: string;
  offerExpiresAt?: string;
  offerRound?: number;
  change?: ChangeRequest;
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
  /** Extra authorisations taken when the customer approved a change. */
  extras?: { ref: string; amount: Pence }[];
  method?: string;
  refunded: Pence;
  failureReason?: string;
  createdAt: string;
  updatedAt: string;
};

export type Payout = { id: string; driverId: string; amount: Pence; state: 'paid_sandbox' | 'pending'; createdAt: string; entryId: string };

export type AuditRecord = { id: string; at: string; actorId: string; actorRole: ActorRole; action: string; target: string; details?: Record<string, unknown> };

export type LocationEvent = { id: string; driverId: string; jobId?: string; lat: number; lng: number; at: string };

export type IdempotencyRecord = { id: string; result: unknown; at: string };

export type SavedAddress = { id: string; userId: string; label: string; place: Place; detail?: string; access?: Access; contact?: Contact };
export type PaymentMethod = { id: string; ownerId: string; brand: string; last4: string; token: string; isDefault: boolean; createdAt: string };
export type Message = { id: string; jobId: string; senderId: string; senderRole: ActorRole; senderName: string; body: string; at: string };
export type Notification = { id: string; userId: string; title: string; body: string; jobRef?: string; at: string; readAt?: string };

export type TicketKind = 'question' | 'dispute' | 'incident';
export type Ticket = {
  id: string;
  ref: string;
  kind: TicketKind;
  category: string;
  openedBy: string;
  openedByName: string;
  role: Role;
  jobId?: string;
  jobRef?: string;
  state: 'open' | 'answered' | 'resolved';
  messages: { by: string; staff: boolean; body: string; at: string }[];
  photos?: string[];
  outcome?: { note: string; refund: Pence; at: string };
  createdAt: string;
  updatedAt: string;
};

/** Services without a rate card: the customer describes the work and verified providers price it. */
export type ServiceRequest = {
  id: string;
  ref: string;
  customerId: string;
  serviceId: ServiceId;
  title: string;
  description: string;
  pickup: Place;
  dropoff?: Place;
  items: QuoteItem[];
  collectionAt: string;
  details?: JobDetails;
  state: 'open' | 'accepted' | 'withdrawn';
  jobId?: string;
  createdAt: string;
};
export type ProviderOffer = {
  id: string;
  requestId: string;
  providerId: string;
  providerKind: 'driver' | 'business';
  providerName: string;
  amount: Pence;
  note: string;
  siteId?: string;
  state: 'open' | 'accepted' | 'declined' | 'withdrawn';
  createdAt: string;
};

export type TeamRole = 'owner' | 'manager' | 'dispatcher' | 'finance' | 'driver';
export type Business = { id: string; name: string; companyNumber?: string; billingEmail: string; base: Place; operates: boolean; createdBy: string; createdAt: string };
export type Member = { id: string; businessId: string; email: string; name?: string; userId?: string; teamRole: TeamRole; state: 'active' | 'invited'; createdAt: string };
export type FleetVehicle = { id: string; businessId: string; vehicleClass: VehicleClass; registration: string; motExpiresOn: string; insuranceExpiresOn: string };
export type StorageSite = { id: string; businessId: string; name: string; place: Place; capacityM3: number };
export type StoredItem = { id: string; customerId: string; siteId: string; jobId: string; jobRef: string; description: string; size: QuoteItem['size']; quantity: number; storedAt: string; state: 'stored' | 'returning' | 'returned'; returnJobId?: string };
export type ApiKey = { id: string; businessId: string; label: string; prefix: string; hash: string; createdBy: string; createdAt: string; lastUsedAt?: string; revokedAt?: string };
export type Webhook = { id: string; businessId: string; url: string; secret: string; createdAt: string; disabledAt?: string };
export type WebhookDelivery = { id: string; webhookId: string; businessId: string; event: string; payload: string; signature: string; state: 'queued' | 'delivered' | 'failed'; attempts: number; nextAttemptAt: string; lastResult?: string; createdAt: string };

export type RateCard = { rules: PricingRules; services: Partial<Record<ServiceId, { baseFee: Pence; perKm: Pence; labourPerMin: Pence }>> };
export type PricingVersion = RateCard & { id: string; version: number; note: string; createdBy: string; createdAt: string };
export type ServiceSetting = { id: ServiceId; enabled: boolean; note: string; updatedAt: string };
export type Expense = { id: string; driverId: string; category: 'fuel' | 'parking' | 'tolls' | 'maintenance' | 'other'; amount: Pence; note: string; on: string; createdAt: string };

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
  addresses: SavedAddress;
  paymentMethods: PaymentMethod;
  messages: Message;
  notifications: Notification;
  tickets: Ticket;
  requests: ServiceRequest;
  providerOffers: ProviderOffer;
  businesses: Business;
  members: Member;
  fleet: FleetVehicle;
  storageSites: StorageSite;
  storedItems: StoredItem;
  apiKeys: ApiKey;
  webhooks: Webhook;
  webhookDeliveries: WebhookDelivery;
  pricingVersions: PricingVersion;
  serviceSettings: ServiceSetting;
  expenses: Expense;
};

export type TableName = keyof Tables;
/** Tables created by the first database migration. Add new tables to a later list, never to an earlier one. */
export const V1_TABLES: TableName[] = ['users', 'drivers', 'quotes', 'jobs', 'jobEvents', 'payments', 'payouts', 'journal', 'audit', 'locations', 'idempotency'];
export const V2_TABLES: TableName[] = [
  'addresses', 'paymentMethods', 'messages', 'notifications', 'tickets', 'requests', 'providerOffers', 'businesses', 'members', 'fleet',
  'storageSites', 'storedItems', 'apiKeys', 'webhooks', 'webhookDeliveries', 'pricingVersions', 'serviceSettings', 'expenses',
];
export const TABLE_NAMES: TableName[] = [...V1_TABLES, ...V2_TABLES];
