import type { ServiceId } from './catalogue';
import { DomainError } from './errors';

export const JOB_STATES = [
  'DRAFT', 'QUOTED', 'CUSTOMER_CONFIRMED', 'PAYMENT_AUTHORISED', 'SEARCHING', 'OFFERED', 'ASSIGNED',
  'DRIVER_EN_ROUTE', 'ARRIVED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL', 'DELIVERED',
  'EVIDENCE_COMPLETE', 'FINANCIAL_RECONCILIATION', 'CLOSED',
  // exceptions
  'CANCELLED', 'FAILED_PICKUP', 'FAILED_DELIVERY', 'REASSIGNMENT_REQUIRED', 'DISPUTED', 'REFUNDED', 'PAYMENT_FAILED',
] as const;
export type JobState = (typeof JOB_STATES)[number];

export type ActorRole = 'customer' | 'driver' | 'admin' | 'business' | 'system';

type Transition = { to: JobState; by: ActorRole[] };

/**
 * The common lifecycle. Service workflows narrow it (see SERVICE_WORKFLOWS) but never add
 * edges that are not listed here. Every transition is enforced in `assertTransition`.
 */
const BASE_TRANSITIONS: Record<JobState, Transition[]> = {
  DRAFT: [{ to: 'QUOTED', by: ['system'] }, { to: 'CANCELLED', by: ['customer', 'admin'] }],
  QUOTED: [{ to: 'CUSTOMER_CONFIRMED', by: ['customer'] }, { to: 'CANCELLED', by: ['customer', 'admin', 'system'] }],
  CUSTOMER_CONFIRMED: [
    { to: 'PAYMENT_AUTHORISED', by: ['system'] }, { to: 'PAYMENT_FAILED', by: ['system'] },
    { to: 'CANCELLED', by: ['customer', 'admin'] },
  ],
  PAYMENT_FAILED: [{ to: 'PAYMENT_AUTHORISED', by: ['system'] }, { to: 'CANCELLED', by: ['customer', 'admin', 'system'] }],
  PAYMENT_AUTHORISED: [{ to: 'SEARCHING', by: ['system'] }, { to: 'CANCELLED', by: ['customer', 'admin'] }],
  SEARCHING: [{ to: 'OFFERED', by: ['system'] }, { to: 'ASSIGNED', by: ['admin', 'business', 'system'] }, { to: 'CANCELLED', by: ['customer', 'admin'] }],
  OFFERED: [
    { to: 'ASSIGNED', by: ['driver', 'admin'] }, { to: 'SEARCHING', by: ['system', 'admin'] },
    { to: 'CANCELLED', by: ['customer', 'admin'] },
  ],
  ASSIGNED: [
    { to: 'DRIVER_EN_ROUTE', by: ['driver'] }, { to: 'REASSIGNMENT_REQUIRED', by: ['driver', 'admin', 'system'] },
    { to: 'CANCELLED', by: ['customer', 'admin'] },
  ],
  REASSIGNMENT_REQUIRED: [{ to: 'SEARCHING', by: ['system', 'admin'] }, { to: 'CANCELLED', by: ['admin'] }],
  DRIVER_EN_ROUTE: [{ to: 'ARRIVED', by: ['driver'] }, { to: 'REASSIGNMENT_REQUIRED', by: ['driver', 'admin'] }, { to: 'CANCELLED', by: ['admin'] }],
  ARRIVED: [{ to: 'PICKED_UP', by: ['driver'] }, { to: 'FAILED_PICKUP', by: ['driver'] }],
  FAILED_PICKUP: [{ to: 'CANCELLED', by: ['admin', 'system'] }, { to: 'SEARCHING', by: ['admin'] }, { to: 'DISPUTED', by: ['customer'] }],
  PICKED_UP: [{ to: 'IN_TRANSIT', by: ['driver'] }],
  IN_TRANSIT: [{ to: 'DESTINATION_ARRIVAL', by: ['driver'] }],
  DESTINATION_ARRIVAL: [{ to: 'DELIVERED', by: ['driver'] }, { to: 'FAILED_DELIVERY', by: ['driver'] }],
  FAILED_DELIVERY: [{ to: 'DISPUTED', by: ['customer', 'admin'] }, { to: 'IN_TRANSIT', by: ['admin'] }],
  DELIVERED: [{ to: 'EVIDENCE_COMPLETE', by: ['system'] }, { to: 'DISPUTED', by: ['customer'] }],
  EVIDENCE_COMPLETE: [{ to: 'FINANCIAL_RECONCILIATION', by: ['system'] }],
  FINANCIAL_RECONCILIATION: [{ to: 'CLOSED', by: ['system'] }],
  CLOSED: [{ to: 'DISPUTED', by: ['customer'] }, { to: 'REFUNDED', by: ['admin'] }],
  DISPUTED: [{ to: 'CLOSED', by: ['admin'] }, { to: 'REFUNDED', by: ['admin'] }],
  CANCELLED: [],
  REFUNDED: [],
};

export type ServiceWorkflow = {
  /** Who holds the code the driver must enter at collection. */
  pickupVerification: 'customer_pin' | 'seller_code';
  deliveryVerification: 'recipient_pin';
  /** Work happens at one address: starting work moves straight to the completion step. */
  singleLocation?: boolean;
};

export const SERVICE_WORKFLOWS: Record<ServiceId, ServiceWorkflow> = {
  instant_delivery: { pickupVerification: 'customer_pin', deliveryVerification: 'recipient_pin' },
  parcel: { pickupVerification: 'customer_pin', deliveryVerification: 'recipient_pin' },
  bulky_item: { pickupVerification: 'customer_pin', deliveryVerification: 'recipient_pin' },
  house_removal: { pickupVerification: 'customer_pin', deliveryVerification: 'recipient_pin' },
  marketplace_collection: { pickupVerification: 'seller_code', deliveryVerification: 'recipient_pin' },
  waste_removal: { pickupVerification: 'customer_pin', deliveryVerification: 'recipient_pin' },
  storage: { pickupVerification: 'customer_pin', deliveryVerification: 'recipient_pin' },
  freight: { pickupVerification: 'customer_pin', deliveryVerification: 'recipient_pin' },
  task: { pickupVerification: 'customer_pin', deliveryVerification: 'recipient_pin', singleLocation: true },
  recycling_donation: { pickupVerification: 'customer_pin', deliveryVerification: 'recipient_pin' },
};

/** A business acts on its own bookings with the same rights a customer has on theirs. */
const permits = (by: ActorRole[], role: ActorRole) => by.includes(role) || (role === 'business' && by.includes('customer'));

export const allowedTransitions = (from: JobState, role: ActorRole): JobState[] =>
  BASE_TRANSITIONS[from].filter((t) => permits(t.by, role)).map((t) => t.to);

export const assertTransition = (from: JobState, to: JobState, role: ActorRole): void => {
  const edge = BASE_TRANSITIONS[from].find((t) => t.to === to);
  if (!edge) throw new DomainError('INVALID_TRANSITION', `A job cannot move from ${from} to ${to}.`, { from, to });
  if (!permits(edge.by, role)) throw new DomainError('FORBIDDEN', `A ${role} cannot move a job from ${from} to ${to}.`, { from, to, role });
};

export const ACTIVE_DRIVER_STATES: JobState[] = ['ASSIGNED', 'DRIVER_EN_ROUTE', 'ARRIVED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL'];
/** The driver is physically working the job. A driver can hold several ASSIGNED jobs but only one of these. */
export const IN_PROGRESS_STATES: JobState[] = ['DRIVER_EN_ROUTE', 'ARRIVED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL'];
export const TERMINAL_STATES: JobState[] = ['CLOSED', 'CANCELLED', 'REFUNDED'];
/** Customer may cancel without a fee up to and including these states. */
export const FREE_CANCELLATION_STATES: JobState[] = ['DRAFT', 'QUOTED', 'CUSTOMER_CONFIRMED', 'PAYMENT_FAILED', 'PAYMENT_AUTHORISED', 'SEARCHING', 'OFFERED'];

export const STATE_LABELS: Record<JobState, string> = {
  DRAFT: 'Draft', QUOTED: 'Quoted', CUSTOMER_CONFIRMED: 'Confirmed', PAYMENT_AUTHORISED: 'Payment authorised',
  SEARCHING: 'Finding a driver', OFFERED: 'Offered to drivers', ASSIGNED: 'Driver assigned',
  DRIVER_EN_ROUTE: 'Driver on the way', ARRIVED: 'Driver at pickup', PICKED_UP: 'Collected',
  IN_TRANSIT: 'In transit', DESTINATION_ARRIVAL: 'At destination', DELIVERED: 'Delivered',
  EVIDENCE_COMPLETE: 'Evidence complete', FINANCIAL_RECONCILIATION: 'Settling payment', CLOSED: 'Completed',
  CANCELLED: 'Cancelled', FAILED_PICKUP: 'Pickup failed', FAILED_DELIVERY: 'Delivery failed',
  REASSIGNMENT_REQUIRED: 'Needs a new driver', DISPUTED: 'Disputed', REFUNDED: 'Refunded', PAYMENT_FAILED: 'Payment failed',
};
