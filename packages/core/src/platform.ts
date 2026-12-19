import { z } from 'zod';
import { SERVICES, VEHICLES, serviceById, type EvidenceKind } from './catalogue';
import { assessDriver, OFFER_FAN_OUT, rankEligible } from './dispatch';
import { DomainError } from './errors';
import { gazetteer, routeEstimator, type Geocoder, type RouteEstimator } from './geo';
import { partyBalance, trialBalance, validateEntry, type JournalEntry, type LedgerLine } from './ledger';
import { formatGBP } from './money';
import type { PaymentProcessor } from './payments';
import { priceJob } from './pricing';
import { schemas, type Input, type Schemas } from './schemas';
import type { Store } from './store';
import type { Actor, AuditRecord, DriverProfile, Evidence, Job, JobEvent, Payment, Quote, Role, User } from './types';
import { ACTIVE_DRIVER_STATES, assertTransition, FREE_CANCELLATION_STATES, SERVICE_WORKFLOWS, type ActorRole, type JobState } from './workflow';

export type PlatformDeps = {
  store: Store;
  processor: PaymentProcessor;
  now?: () => Date;
  newId?: (prefix: string) => string;
  newCode?: () => string;
  geocoder?: Geocoder;
  routes?: RouteEstimator;
};

export const QUOTE_TTL_MINUTES = 30;
export const MAX_CODE_ATTEMPTS = 5;

const PICKUP_EVIDENCE: EvidenceKind[] = ['pickup_photo', 'item_condition', 'seller_handover'];
const DELIVERY_EVIDENCE: EvidenceKind[] = ['delivery_photo', 'waste_transfer_note'];

const randomId = (prefix: string) => {
  const bytes = new Uint8Array(10);
  globalThis.crypto.getRandomValues(bytes);
  return `${prefix}_${[...bytes].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 16)}`;
};
const randomCode = () => {
  const n = new Uint32Array(1);
  globalThis.crypto.getRandomValues(n);
  return String(n[0]! % 10_000).padStart(4, '0');
};

const parse = <K extends keyof Schemas>(key: K, input: unknown): z.output<Schemas[K]> => {
  const result = schemas[key].safeParse(input);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new DomainError('VALIDATION', first?.message ?? 'Invalid input.', result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return result.data as z.output<Schemas[K]>;
};

/** What a driver may see of a job: never the verification codes or customer payment data. */
export type DriverJobView = Omit<Job, 'pickupCode' | 'deliveryCode'>;
const forDriver = ({ pickupCode: _p, deliveryCode: _d, ...rest }: Job): DriverJobView => rest;

/**
 * Application layer: every use case validates input, checks the actor's permission, and
 * runs in one store transaction. HTTP API and browser sandbox both call these methods;
 * there is no second implementation of any business rule.
 */
export const createPlatform = (deps: PlatformDeps) => {
  const { store, processor } = deps;
  const now = () => (deps.now ? deps.now() : new Date());
  const iso = () => now().toISOString();
  const newId = deps.newId ?? randomId;
  const newCode = deps.newCode ?? randomCode;
  const geocoder = deps.geocoder ?? gazetteer;
  const routes = deps.routes ?? routeEstimator;

  // ---------- guards ----------
  const requireUser = (actor: Actor): User => {
    const user = store.get('users', actor.userId);
    if (!user) throw new DomainError('UNAUTHENTICATED', 'Sign in to continue.');
    if (user.status !== 'active') throw new DomainError('FORBIDDEN', 'This account is suspended.');
    if (!user.roles.includes(actor.role)) throw new DomainError('FORBIDDEN', `This account does not have the ${actor.role} role.`);
    return user;
  };
  const requireRole = (actor: Actor, role: Role) => {
    const user = requireUser(actor);
    if (actor.role !== role) throw new DomainError('FORBIDDEN', `Only a ${role} can do this.`);
    return user;
  };
  const getJobOr404 = (jobId: string) => {
    const job = store.get('jobs', jobId);
    if (!job) throw new DomainError('NOT_FOUND', 'Job not found.');
    return job;
  };
  const getDriverOr404 = (driverId: string) => {
    const d = store.get('drivers', driverId);
    if (!d) throw new DomainError('NOT_FOUND', 'Driver profile not found.');
    return d;
  };

  const audit = (actorId: string, actorRole: ActorRole, action: string, target: string, details?: Record<string, unknown>) =>
    store.insert('audit', { id: newId('aud'), at: iso(), actorId, actorRole, action, target, details } satisfies AuditRecord);

  /** The only way a job's state changes. Records actor, time, from/to and reason. */
  const transition = (job: Job, to: JobState, actorId: string, role: ActorRole, reason?: string, evidenceIds?: string[]): Job => {
    assertTransition(job.state, to, role);
    const event: JobEvent = { id: newId('evt'), jobId: job.id, from: job.state, to, actorId, actorRole: role, at: iso(), reason, evidenceIds };
    store.insert('jobEvents', event);
    const next: Job = { ...job, state: to, updatedAt: event.at, version: job.version + 1 };
    store.update('jobs', next);
    return next;
  };

  const withIdempotency = <R>(actor: Actor, op: string, key: string, fn: () => R): R => {
    const id = `${actor.userId}:${op}:${key}`;
    const prior = store.get('idempotency', id);
    if (prior) return prior.result as R;
    const result = fn();
    store.insert('idempotency', { id, result, at: iso() });
    return result;
  };

  const postEntry = (entry: Omit<JournalEntry, 'id' | 'createdAt'>): JournalEntry | undefined => {
    validateEntry(entry);
    const dup = store.list('journal', (e) => e.source === entry.source && e.sourceId === entry.sourceId);
    if (dup.length) return undefined; // idempotent posting
    const full: JournalEntry = { ...entry, id: newId('je'), createdAt: iso() };
    store.insert('journal', full);
    return full;
  };

  const busyDrivers = () => new Set(store.list('jobs', (j) => ACTIVE_DRIVER_STATES.includes(j.state) && !!j.driverId).map((j) => j.driverId!));

  /** Offer a SEARCHING job to the nearest eligible drivers. */
  const dispatch = (job: Job): Job => {
    if (job.state !== 'SEARCHING') return job;
    const busy = busyDrivers();
    const ranked = rankEligible(store.list('drivers').map((d) => assessDriver(job, d, busy))).slice(0, OFFER_FAN_OUT);
    if (ranked.length === 0) return job;
    const offered = { ...job, offeredTo: ranked.map((r) => r.driverId) };
    store.update('jobs', offered);
    return transition(offered, 'OFFERED', 'system', 'system', `Offered to ${ranked.length} eligible driver${ranked.length === 1 ? '' : 's'}`);
  };

  const redispatchAll = () => {
    for (const job of store.list('jobs', (j) => j.state === 'SEARCHING')) dispatch(job);
  };

  const settle = (job: Job): Job => {
    // EVIDENCE_COMPLETE -> capture -> ledger -> FINANCIAL_RECONCILIATION -> CLOSED
    const payment = job.paymentId ? store.get('payments', job.paymentId) : undefined;
    if (!payment || payment.state !== 'authorised' || !payment.processorRef) throw new DomainError('PAYMENT_FAILED', 'No authorised payment to capture.');
    const cap = processor.capture(payment.processorRef, payment.amount);
    if (!cap.ok) throw new DomainError('PAYMENT_FAILED', cap.reason);
    store.update('payments', { ...payment, state: 'captured', updatedAt: iso() });
    let j = transition(job, 'FINANCIAL_RECONCILIATION', 'system', 'system', `Captured ${formatGBP(payment.amount)} (${payment.processorMode})`);
    const p = job.price;
    const lines: LedgerLine[] = [
      { account: 'processor_clearing', debit: payment.amount, credit: 0 },
      { account: 'driver_payable', debit: 0, credit: p.driverEarnings, partyId: job.driverId },
      { account: 'platform_revenue', debit: 0, credit: p.platformFee },
      { account: 'vat_payable', debit: 0, credit: p.vat },
    ];
    if (p.insurancePremium) lines.push({ account: 'insurance_payable', debit: 0, credit: p.insurancePremium });
    postEntry({ memo: `Capture ${job.ref}`, jobId: job.id, source: 'capture', sourceId: payment.id, lines });
    if (payment.processingFee > 0)
      postEntry({
        memo: `Processing fee ${job.ref}`, jobId: job.id, source: 'processing_fee', sourceId: payment.id,
        lines: [{ account: 'processing_fees', debit: payment.processingFee, credit: 0 }, { account: 'processor_clearing', debit: 0, credit: payment.processingFee }],
      });
    j = transition(j, 'CLOSED', 'system', 'system', 'Ledger posted and balanced');
    return j;
  };

  const jobEvents = (jobId: string) => store.list('jobEvents', (e) => e.jobId === jobId).sort((a, b) => a.at.localeCompare(b.at));

  const viewJobFor = (actor: Actor, job: Job) => {
    if (actor.role === 'admin') return { job, events: jobEvents(job.id), payment: job.paymentId ? store.get('payments', job.paymentId) : undefined };
    if (actor.role === 'customer') {
      if (job.customerId !== actor.userId) throw new DomainError('NOT_FOUND', 'Job not found.');
      const driver = job.driverId ? store.get('users', job.driverId) : undefined;
      const profile = job.driverId ? store.get('drivers', job.driverId) : undefined;
      return {
        job, events: jobEvents(job.id), payment: job.paymentId ? store.get('payments', job.paymentId) : undefined,
        driver: driver && profile ? { name: driver.name, vehicle: profile.vehicle, location: profile.location, rating: profile.ratingCount ? profile.ratingTotal / profile.ratingCount : null } : undefined,
      };
    }
    const canSee = job.driverId === actor.userId || (job.state === 'OFFERED' && job.offeredTo.includes(actor.userId));
    if (!canSee) throw new DomainError('NOT_FOUND', 'Job not found.');
    return { job: forDriver(job), events: jobEvents(job.id) };
  };

  return {
    processorMode: processor.mode,

    // ---------- identity ----------
    registerUser(input: Input<'registerUser'>): User {
      const data = parse('registerUser', input);
      return store.transaction(() => {
        const existing = store.list('users', (u) => u.email === data.email)[0];
        if (existing) throw new DomainError('CONFLICT', 'An account with this email already exists.');
        const user: User = { id: newId('usr'), email: data.email, name: data.name, roles: [data.role], status: 'active', createdAt: iso() };
        store.insert('users', user);
        if (data.role === 'driver')
          store.insert('drivers', { id: user.id, status: 'onboarding', documents: [], online: false, ratingTotal: 0, ratingCount: 0, updatedAt: iso() });
        audit(user.id, data.role, 'user.registered', user.id);
        return user;
      });
    },

    /** Bootstrap only (seed script / ops tooling). Not exposed through the public API. */
    createAdmin(input: { email: string; name: string }): User {
      return store.transaction(() => {
        const email = input.email.trim().toLowerCase();
        const existing = store.list('users', (u) => u.email === email)[0];
        if (existing) return existing;
        const user: User = { id: newId('usr'), email, name: input.name, roles: ['admin'], status: 'active', createdAt: iso() };
        store.insert('users', user);
        audit('system', 'system', 'admin.created', user.id);
        return user;
      });
    },

    findUserByEmail: (email: string) => store.list('users', (u) => u.email === email.trim().toLowerCase())[0],

    me(actor: Actor) {
      const user = requireUser(actor);
      return { user, driver: user.roles.includes('driver') ? store.get('drivers', user.id) : undefined };
    },

    // ---------- catalogue & maps ----------
    listServices: () => SERVICES.map(({ id, name, summary, availability, minVehicle, complianceNote, requiredEvidence }) => ({ id, name, summary, availability, minVehicle, complianceNote, requiredEvidence })),
    listVehicles: () => VEHICLES,
    searchPlaces: (input: Input<'searchPlaces'>) => geocoder.search(parse('searchPlaces', input).query),

    // ---------- quoting & booking ----------
    createQuote(actor: Actor, input: Input<'createQuote'>): Quote {
      requireRole(actor, 'customer');
      const data = parse('createQuote', input);
      const service = serviceById(data.serviceId);
      if (!service) throw new DomainError('VALIDATION', 'Choose a service.');
      const pickup = geocoder.byId(data.pickupPlaceId);
      const dropoff = geocoder.byId(data.dropoffPlaceId);
      if (!pickup || !dropoff) throw new DomainError('VALIDATION', 'Choose pickup and drop-off from the address list.');
      if (pickup.id === dropoff.id) throw new DomainError('VALIDATION', 'Pickup and drop-off must be different.');
      const collection = new Date(data.collectionAt);
      if (collection.getTime() < now().getTime() - 5 * 60_000) throw new DomainError('VALIDATION', 'Collection time is in the past.');
      const route = routes.estimate([pickup, dropoff]);
      const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/London' }).format(collection));
      const price = priceJob({ service, route, items: data.items, urgency: data.urgency, stairsFlights: data.stairsFlights, insurance: data.insurance, collectionHour: hour });
      const quote: Quote = {
        id: newId('qte'), customerId: actor.userId, serviceId: service.id, pickup, dropoff, items: data.items,
        urgency: data.urgency, stairsFlights: data.stairsFlights, insurance: data.insurance, collectionAt: collection.toISOString(),
        route, price, createdAt: iso(), expiresAt: new Date(now().getTime() + QUOTE_TTL_MINUTES * 60_000).toISOString(),
      };
      store.transaction(() => store.insert('quotes', quote));
      return quote;
    },

    confirmBooking(actor: Actor, input: Input<'confirmBooking'>): Job {
      requireRole(actor, 'customer');
      const data = parse('confirmBooking', input);
      return store.transaction(() =>
        withIdempotency(actor, 'confirmBooking', data.idempotencyKey, () => {
          const quote = store.get('quotes', data.quoteId);
          if (!quote || quote.customerId !== actor.userId) throw new DomainError('NOT_FOUND', 'Quote not found.');
          if (quote.jobId) return store.get('jobs', quote.jobId)!;
          if (new Date(quote.expiresAt).getTime() < now().getTime()) throw new DomainError('EXPIRED', 'This quote has expired. Get a fresh price.');
          const count = store.list('jobs').length + 1;
          let job: Job = {
            id: newId('job'), ref: `MV-${String(1000 + count)}`, customerId: actor.userId, quoteId: quote.id, serviceId: quote.serviceId,
            state: 'DRAFT', pickup: quote.pickup, dropoff: quote.dropoff, items: quote.items, collectionAt: quote.collectionAt,
            route: quote.route, price: quote.price, offeredTo: [], declinedBy: [], pickupCode: newCode(), deliveryCode: newCode(),
            failedCodeAttempts: 0, evidence: [], createdAt: iso(), updatedAt: iso(), version: 1,
          };
          store.insert('jobs', job);
          store.insert('jobEvents', { id: newId('evt'), jobId: job.id, from: null, to: 'DRAFT', actorId: actor.userId, actorRole: 'customer', at: iso() });
          job = transition(job, 'QUOTED', 'system', 'system', `Quoted ${formatGBP(quote.price.total)} incl. VAT`);
          job = transition(job, 'CUSTOMER_CONFIRMED', actor.userId, 'customer');
          store.update('quotes', { ...quote, jobId: job.id });
          audit(actor.userId, 'customer', 'booking.confirmed', job.id, { total: quote.price.total });
          return job;
        }),
      );
    },

    authorisePayment(actor: Actor, input: Input<'authorisePayment'>) {
      requireRole(actor, 'customer');
      const data = parse('authorisePayment', input);
      return store.transaction(() =>
        withIdempotency(actor, 'authorisePayment', data.idempotencyKey, () => {
          let job = getJobOr404(data.jobId);
          if (job.customerId !== actor.userId) throw new DomainError('NOT_FOUND', 'Job not found.');
          if (job.state !== 'CUSTOMER_CONFIRMED' && job.state !== 'PAYMENT_FAILED') throw new DomainError('CONFLICT', 'This booking is not awaiting payment.');
          const result = processor.authorise({ amount: job.price.total, paymentMethod: data.cardNumber, idempotencyKey: `${job.id}:${data.idempotencyKey}` });
          const payment: Payment = {
            id: newId('pay'), jobId: job.id, customerId: actor.userId, amount: job.price.total, processorMode: processor.mode,
            state: result.ok ? 'authorised' : 'failed', processorRef: result.ok ? result.reference : undefined,
            processingFee: result.ok ? result.processingFee : 0, refunded: 0, failureReason: result.ok ? undefined : result.reason,
            createdAt: iso(), updatedAt: iso(),
          };
          store.insert('payments', payment);
          if (!result.ok) {
            if (job.state !== 'PAYMENT_FAILED') job = transition(job, 'PAYMENT_FAILED', 'system', 'system', result.reason);
            return { job, payment };
          }
          job = { ...job, paymentId: payment.id };
          store.update('jobs', job);
          job = transition(job, 'PAYMENT_AUTHORISED', 'system', 'system', `Authorised ${formatGBP(payment.amount)} (${processor.mode})`);
          job = transition(job, 'SEARCHING', 'system', 'system');
          job = dispatch(job);
          audit(actor.userId, 'customer', 'payment.authorised', payment.id, { amount: payment.amount, mode: processor.mode });
          return { job, payment };
        }),
      );
    },

    cancelJob(actor: Actor, input: Input<'cancelJob'>): Job {
      requireUser(actor);
      const data = parse('cancelJob', input);
      return store.transaction(() => {
        const job = getJobOr404(data.jobId);
        if (actor.role === 'customer') {
          if (job.customerId !== actor.userId) throw new DomainError('NOT_FOUND', 'Job not found.');
          if (!FREE_CANCELLATION_STATES.includes(job.state) && job.state !== 'ASSIGNED')
            throw new DomainError('CONFLICT', 'The driver is already on the way. Contact support to cancel.');
        } else if (actor.role !== 'admin') throw new DomainError('FORBIDDEN', 'Only the customer or an admin can cancel.');
        const payment = job.paymentId ? store.get('payments', job.paymentId) : undefined;
        if (payment?.state === 'authorised' && payment.processorRef) {
          processor.voidAuthorisation(payment.processorRef);
          store.update('payments', { ...payment, state: 'voided', updatedAt: iso() });
        }
        const next = transition(job, 'CANCELLED', actor.userId, actor.role, data.reason);
        audit(actor.userId, actor.role, 'job.cancelled', job.id, { reason: data.reason, voided: payment?.state === 'authorised' });
        return next;
      });
    },

    listMyJobs(actor: Actor) {
      requireUser(actor);
      if (actor.role === 'customer') return store.list('jobs', (j) => j.customerId === actor.userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      if (actor.role === 'driver') return store.list('jobs', (j) => j.driverId === actor.userId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(forDriver);
      throw new DomainError('FORBIDDEN', 'Use the admin job list.');
    },

    getJob(actor: Actor, input: Input<'jobRef'>) {
      requireUser(actor);
      return viewJobFor(actor, getJobOr404(parse('jobRef', input).jobId));
    },

    reviewJob(actor: Actor, input: Input<'reviewJob'>): Job {
      requireRole(actor, 'customer');
      const data = parse('reviewJob', input);
      return store.transaction(() => {
        const job = getJobOr404(data.jobId);
        if (job.customerId !== actor.userId) throw new DomainError('NOT_FOUND', 'Job not found.');
        if (job.state !== 'CLOSED') throw new DomainError('CONFLICT', 'You can review a job once it is completed.');
        if (job.review) throw new DomainError('CONFLICT', 'You have already reviewed this job.');
        const next = { ...job, review: { rating: data.rating, comment: data.comment, at: iso() }, version: job.version + 1 };
        store.update('jobs', next);
        if (job.driverId) {
          const d = getDriverOr404(job.driverId);
          store.update('drivers', { ...d, ratingTotal: d.ratingTotal + data.rating, ratingCount: d.ratingCount + 1, updatedAt: iso() });
        }
        return next;
      });
    },

    // ---------- driver ----------
    submitDriverOnboarding(actor: Actor, input: Input<'driverOnboarding'>): DriverProfile {
      requireRole(actor, 'driver');
      const data = parse('driverOnboarding', input);
      return store.transaction(() => {
        const d = getDriverOr404(actor.userId);
        if (d.status === 'approved' || d.status === 'suspended') throw new DomainError('CONFLICT', 'Contact support to change verified details.');
        const kinds = new Set(data.documents.map((x) => x.kind));
        for (const need of ['driving_licence', 'right_to_work', 'vehicle_insurance'] as const)
          if (!kinds.has(need)) throw new DomainError('VALIDATION', `Add your ${need.replace(/_/g, ' ')}.`);
        if (data.wasteCarrierRegistration && !kinds.has('waste_carrier_licence'))
          throw new DomainError('VALIDATION', 'Upload your waste carrier licence to take waste jobs.');
        const spec = VEHICLES.find((v) => v.id === data.vehicle.vehicleClass)!;
        const next: DriverProfile = {
          ...d, status: 'pending_review', licenceNumber: data.licenceNumber,
          documents: data.documents.map((doc) => ({ ...doc, submittedAt: iso() })),
          vehicle: { vehicleClass: spec.id, registration: data.vehicle.registration, maxKg: spec.maxKg, maxM3: spec.maxM3 },
          wasteCarrierRegistration: data.wasteCarrierRegistration || undefined, online: false, updatedAt: iso(),
        };
        store.update('drivers', next);
        audit(actor.userId, 'driver', 'driver.onboarding_submitted', actor.userId, { vehicle: spec.id });
        return next;
      });
    },

    setAvailability(actor: Actor, input: Input<'setAvailability'>): DriverProfile {
      requireRole(actor, 'driver');
      const data = parse('setAvailability', input);
      return store.transaction(() => {
        const d = getDriverOr404(actor.userId);
        if (data.online && d.status !== 'approved') throw new DomainError('NOT_ELIGIBLE', 'You can go online once your documents are approved.');
        const place = data.placeId ? geocoder.byId(data.placeId) : undefined;
        if (data.placeId && !place) throw new DomainError('VALIDATION', 'Unknown location.');
        const next: DriverProfile = { ...d, online: data.online, location: place ? { lat: place.lat, lng: place.lng, placeId: place.id, at: iso() } : d.location, updatedAt: iso() };
        if (data.online && !next.location) throw new DomainError('VALIDATION', 'Set your current location to go online.');
        store.update('drivers', next);
        if (place) store.insert('locations', { id: newId('loc'), driverId: d.id, lat: place.lat, lng: place.lng, at: iso() });
        if (next.online) redispatchAll();
        return next;
      });
    },

    recordLocation(actor: Actor, input: Input<'recordLocation'>) {
      requireRole(actor, 'driver');
      const data = parse('recordLocation', input);
      return store.transaction(() => {
        const d = getDriverOr404(actor.userId);
        const active = store.list('jobs', (j) => j.driverId === d.id && ACTIVE_DRIVER_STATES.includes(j.state))[0];
        store.insert('locations', { id: newId('loc'), driverId: d.id, jobId: active?.id, lat: data.lat, lng: data.lng, at: iso() });
        store.update('drivers', { ...d, location: { lat: data.lat, lng: data.lng, at: iso() }, updatedAt: iso() });
        return { ok: true as const };
      });
    },

    listOffers(actor: Actor) {
      requireRole(actor, 'driver');
      const d = getDriverOr404(actor.userId);
      const busy = busyDrivers();
      return store
        .list('jobs', (j) => j.state === 'OFFERED' && j.offeredTo.includes(actor.userId))
        .map((j) => ({ job: forDriver(j), eligibility: assessDriver(j, d, busy) }));
    },

    /** Atomic: the first eligible driver wins; the job's state check runs inside the transaction. */
    acceptOffer(actor: Actor, input: Input<'jobRef'>): DriverJobView {
      requireRole(actor, 'driver');
      const { jobId } = parse('jobRef', input);
      return store.transaction(() => {
        const job = getJobOr404(jobId);
        if (job.state !== 'OFFERED') throw new DomainError('CONFLICT', 'This job has already been taken or withdrawn.');
        if (!job.offeredTo.includes(actor.userId)) throw new DomainError('FORBIDDEN', 'This job was not offered to you.');
        const check = assessDriver(job, getDriverOr404(actor.userId), busyDrivers());
        if (!check.eligible) throw new DomainError('NOT_ELIGIBLE', `You are not eligible for this job: ${check.reasons.join(', ').replace(/_/g, ' ')}.`, check);
        const assigned = { ...job, driverId: actor.userId };
        store.update('jobs', assigned);
        const next = transition(assigned, 'ASSIGNED', actor.userId, 'driver');
        audit(actor.userId, 'driver', 'job.accepted', job.id);
        return forDriver(next);
      });
    },

    declineOffer(actor: Actor, input: Input<'jobRef'>) {
      requireRole(actor, 'driver');
      const { jobId } = parse('jobRef', input);
      return store.transaction(() => {
        let job = getJobOr404(jobId);
        if (job.state !== 'OFFERED' || !job.offeredTo.includes(actor.userId)) throw new DomainError('CONFLICT', 'This offer is no longer open.');
        job = { ...job, declinedBy: [...job.declinedBy, actor.userId], offeredTo: job.offeredTo.filter((x) => x !== actor.userId) };
        store.update('jobs', job);
        if (job.offeredTo.length === 0) {
          job = transition(job, 'SEARCHING', 'system', 'system', 'All offered drivers declined');
          job = dispatch(job);
        }
        return { ok: true as const };
      });
    },

    advanceJob(actor: Actor, input: Input<'advanceJob'>) {
      requireRole(actor, 'driver');
      const data = parse('advanceJob', input);
      return store.transaction(() => {
        let job = getJobOr404(data.jobId);
        if (job.driverId !== actor.userId) throw new DomainError('NOT_FOUND', 'Job not found.');
        assertTransition(job.state, data.to, 'driver');
        const service = serviceById(job.serviceId)!;
        const evidence: Evidence[] = data.evidence.map((e) => ({ id: newId('evd'), kind: e.kind, note: e.note, fileName: e.fileName, capturedAt: iso(), by: actor.userId }));

        const checkCode = (expected: string, label: string) => {
          if (job.failedCodeAttempts >= MAX_CODE_ATTEMPTS) throw new DomainError('FORBIDDEN', 'Too many incorrect codes. Contact Mooves support to continue.');
          if (data.code !== expected) {
            // Record the failed attempt outside the rolled-back transaction by throwing after a separate write.
            throw Object.assign(new DomainError('VALIDATION', `That ${label} code is incorrect.`), { failedCode: true });
          }
        };
        const needEvidence = (phase: EvidenceKind[]) => {
          const needed = service.requiredEvidence.filter((k) => phase.includes(k));
          const have = new Set([...job.evidence, ...evidence].map((e) => e.kind));
          const missing = needed.filter((k) => !have.has(k));
          if (missing.length) throw new DomainError('VALIDATION', `Capture the required evidence first: ${missing.join(', ').replace(/_/g, ' ')}.`, { missing });
        };

        if (data.to === 'PICKED_UP') {
          const wf = SERVICE_WORKFLOWS[job.serviceId];
          checkCode(job.pickupCode, wf.pickupVerification === 'seller_code' ? 'seller handover' : 'collection');
          needEvidence(PICKUP_EVIDENCE);
        }
        if (data.to === 'DELIVERED') {
          checkCode(job.deliveryCode, 'delivery');
          needEvidence(DELIVERY_EVIDENCE);
        }
        if (evidence.length) {
          job = { ...job, evidence: [...job.evidence, ...evidence] };
          store.update('jobs', job);
        }
        job = transition(job, data.to, actor.userId, 'driver', undefined, evidence.map((e) => e.id));
        if (data.to === 'DELIVERED') {
          job = transition(job, 'EVIDENCE_COMPLETE', 'system', 'system', `${job.evidence.length} evidence item(s) on file`);
          job = settle(job);
        }
        return forDriver(job);
      });
    },

    /** Called by adapters when advanceJob failed with an incorrect code, in its own transaction. */
    recordFailedCode(actor: Actor, input: Input<'jobRef'>) {
      requireRole(actor, 'driver');
      const { jobId } = parse('jobRef', input);
      store.transaction(() => {
        const job = getJobOr404(jobId);
        if (job.driverId !== actor.userId) return;
        store.update('jobs', { ...job, failedCodeAttempts: job.failedCodeAttempts + 1 });
        audit(actor.userId, 'driver', 'job.code_rejected', job.id, { attempts: job.failedCodeAttempts + 1 });
      });
    },

    reportFailure(actor: Actor, input: Input<'reportFailure'>) {
      requireRole(actor, 'driver');
      const data = parse('reportFailure', input);
      return store.transaction(() => {
        const job = getJobOr404(data.jobId);
        if (job.driverId !== actor.userId) throw new DomainError('NOT_FOUND', 'Job not found.');
        const to: JobState = job.state === 'ARRIVED' ? 'FAILED_PICKUP' : job.state === 'DESTINATION_ARRIVAL' ? 'FAILED_DELIVERY' : job.state === 'ASSIGNED' || job.state === 'DRIVER_EN_ROUTE' ? 'REASSIGNMENT_REQUIRED' : job.state;
        if (to === job.state) throw new DomainError('INVALID_TRANSITION', 'You can report a problem at pickup, at the destination, or before collection.');
        let next = transition(job, to, actor.userId, 'driver', data.reason);
        audit(actor.userId, 'driver', 'job.failure_reported', job.id, { to, reason: data.reason });
        if (to === 'REASSIGNMENT_REQUIRED') {
          next = { ...next, driverId: undefined, declinedBy: [...next.declinedBy, actor.userId], offeredTo: [] };
          store.update('jobs', next);
          next = transition(next, 'SEARCHING', 'system', 'system', 'Re-dispatching after driver released the job');
          next = dispatch(next);
        }
        return forDriver(next);
      });
    },

    driverEarnings(actor: Actor) {
      requireRole(actor, 'driver');
      const entries = store.list('journal');
      const payable = partyBalance(entries, 'driver_payable', actor.userId);
      const jobs = store.list('jobs', (j) => j.driverId === actor.userId && j.state === 'CLOSED');
      const payouts = store.list('payouts', (p) => p.driverId === actor.userId);
      const earned = jobs.reduce((s, j) => s + j.price.driverEarnings, 0);
      return { payableBalance: payable, lifetimeEarned: earned, completedJobs: jobs.length, payouts };
    },

    // ---------- admin ----------
    adminOverview(actor: Actor) {
      requireRole(actor, 'admin');
      const jobs = store.list('jobs');
      const tb = trialBalance(store.list('journal'));
      const count = (s: JobState[]) => jobs.filter((j) => s.includes(j.state)).length;
      return {
        jobs: jobs.length,
        live: count(['SEARCHING', 'OFFERED', ...ACTIVE_DRIVER_STATES]),
        awaitingDriver: count(['SEARCHING', 'OFFERED', 'REASSIGNMENT_REQUIRED']),
        exceptions: count(['FAILED_PICKUP', 'FAILED_DELIVERY', 'DISPUTED', 'PAYMENT_FAILED', 'REASSIGNMENT_REQUIRED']),
        completed: count(['CLOSED']),
        driversPendingReview: store.list('drivers', (d) => d.status === 'pending_review').length,
        driversOnline: store.list('drivers', (d) => d.online).length,
        grossCaptured: store.list('payments', (p) => p.state === 'captured' || p.state === 'partially_refunded' || p.state === 'refunded').reduce((s, p) => s + p.amount, 0),
        platformRevenue: tb.rows.find((r) => r.account === 'platform_revenue')!.balance,
        ledgerBalanced: tb.balanced,
      };
    },

    adminListJobs(actor: Actor) {
      requireRole(actor, 'admin');
      return store.list('jobs').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    adminListDrivers(actor: Actor) {
      requireRole(actor, 'admin');
      const users = new Map(store.list('users').map((u) => [u.id, u]));
      return store.list('drivers').map((d) => ({ profile: d, user: users.get(d.id)! }));
    },

    adminListUsers(actor: Actor) {
      requireRole(actor, 'admin');
      return store.list('users').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    reviewDriver(actor: Actor, input: Input<'reviewDriver'>): DriverProfile {
      requireRole(actor, 'admin');
      const data = parse('reviewDriver', input);
      return store.transaction(() => {
        const d = getDriverOr404(data.driverId);
        if (d.status !== 'pending_review') throw new DomainError('CONFLICT', 'This driver is not awaiting review.');
        const next: DriverProfile = { ...d, status: data.decision, review: { by: actor.userId, at: iso(), decision: data.decision, note: data.note }, updatedAt: iso() };
        store.update('drivers', next);
        audit(actor.userId, 'admin', `driver.${data.decision}`, d.id, { note: data.note });
        return next;
      });
    },

    refundJob(actor: Actor, input: Input<'refundJob'>) {
      requireRole(actor, 'admin');
      const data = parse('refundJob', input);
      return store.transaction(() => {
        let job = getJobOr404(data.jobId);
        const payment = job.paymentId ? store.get('payments', job.paymentId) : undefined;
        if (!payment || (payment.state !== 'captured' && payment.state !== 'partially_refunded')) throw new DomainError('CONFLICT', 'Only captured payments can be refunded.');
        if (data.amount > payment.amount - payment.refunded) throw new DomainError('VALIDATION', 'Refund exceeds the amount still refundable.');
        const r = processor.refund(payment.processorRef!, data.amount);
        if (!r.ok) throw new DomainError('PAYMENT_FAILED', r.reason);
        const refunded = payment.refunded + data.amount;
        store.update('payments', { ...payment, refunded, state: refunded === payment.amount ? 'refunded' : 'partially_refunded', updatedAt: iso() });
        // Refunds come out of platform funds; driver payables are untouched unless ops raise a separate adjustment.
        postEntry({
          memo: `Refund ${job.ref}: ${data.reason}`, jobId: job.id, source: 'refund', sourceId: r.reference,
          lines: [{ account: 'refunds_contra', debit: data.amount, credit: 0 }, { account: 'processor_clearing', debit: 0, credit: data.amount }],
        });
        if (refunded === payment.amount && (job.state === 'CLOSED' || job.state === 'DISPUTED')) job = transition(job, 'REFUNDED', actor.userId, 'admin', data.reason);
        audit(actor.userId, 'admin', 'payment.refunded', payment.id, { amount: data.amount, reason: data.reason });
        return { job, refundReference: r.reference };
      });
    },

    runPayouts(actor: Actor) {
      requireRole(actor, 'admin');
      return store.transaction(() => {
        const entries = store.list('journal');
        const drivers = new Set(entries.flatMap((e) => e.lines).filter((l) => l.account === 'driver_payable' && l.partyId).map((l) => l.partyId!));
        const paid: { driverId: string; amount: number }[] = [];
        for (const driverId of drivers) {
          const amount = partyBalance(entries, 'driver_payable', driverId);
          if (amount <= 0) continue;
          const payoutId = newId('po');
          const entry = postEntry({
            memo: `Payout to driver (${processor.mode})`, source: 'payout', sourceId: payoutId,
            lines: [{ account: 'driver_payable', debit: amount, credit: 0, partyId: driverId }, { account: 'processor_clearing', debit: 0, credit: amount }],
          })!;
          store.insert('payouts', { id: payoutId, driverId, amount, state: processor.mode === 'sandbox' ? 'paid_sandbox' : 'pending', createdAt: iso(), entryId: entry.id });
          paid.push({ driverId, amount });
        }
        audit(actor.userId, 'admin', 'payouts.run', 'payouts', { count: paid.length });
        return paid;
      });
    },

    ledger(actor: Actor) {
      requireRole(actor, 'admin');
      const entries = store.list('journal').sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { entries, trialBalance: trialBalance(entries) };
    },

    auditLog(actor: Actor) {
      requireRole(actor, 'admin');
      return store.list('audit').sort((a, b) => b.at.localeCompare(a.at));
    },

    dispatchDiagnostics(actor: Actor, input: Input<'jobRef'>) {
      requireRole(actor, 'admin');
      const job = getJobOr404(parse('jobRef', input).jobId);
      const busy = busyDrivers();
      const users = new Map(store.list('users').map((u) => [u.id, u.name]));
      return store.list('drivers').map((d) => ({ ...assessDriver(job, d, busy), name: users.get(d.id) ?? d.id }));
    },
  };
};

export type Platform = ReturnType<typeof createPlatform>;
