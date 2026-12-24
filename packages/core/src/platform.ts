import { z } from 'zod';
import { SERVICES, VEHICLES, type EvidenceKind, type ServiceDefinition } from './catalogue';
import type { Ctx, DriverJobView } from './context';
import { assessDriver, OFFER_FAN_OUT, OFFER_TTL_SECONDS, rankEligible } from './dispatch';
import { DomainError } from './errors';
import { accountModule } from './modules/account';
import { businessModule } from './modules/business';
import { controlModule } from './modules/control';
import { marketModule } from './modules/market';
import { supportModule } from './modules/support';
import { gazetteer, haversineKm, LONDON_GAZETTEER, routeEstimator, type Geocoder, type RouteEstimator } from './geo';
import { partyBalance, trialBalance, validateEntry, type JournalEntry, type LedgerLine } from './ledger';
import { formatGBP, percentOf } from './money';
import type { PaymentProcessor } from './payments';
import { priceJob, PRICING_RULES } from './pricing';
import { schemas, type Input, type Schemas } from './schemas';
import type { Store } from './store';
import type { Actor, AuditRecord, DriverProfile, Evidence, Job, JobEvent, Payment, Quote, RateCard, Role, User } from './types';
import { hmacSha256Hex } from './sha256';
import { blockedGoods } from './understand';
import { ACTIVE_DRIVER_STATES, assertTransition, FREE_CANCELLATION_STATES, IN_PROGRESS_STATES, SERVICE_WORKFLOWS, STATE_LABELS, TERMINAL_STATES, type ActorRole, type JobState } from './workflow';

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
export type { DriverJobView } from './context';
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
    if (user.status !== 'active') throw new DomainError('FORBIDDEN', user.status === 'closed' ? 'This account is closed.' : 'This account is suspended. Contact info@mooves.com.');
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

  /** Customers book for themselves; business users book for their organisation. */
  const membership = (actor: Actor) => {
    const m = store.list('members', (x) => x.userId === actor.userId && x.state === 'active' && x.teamRole !== 'driver')[0];
    if (!m) throw new DomainError('NOT_FOUND', 'Set up your business first.');
    return m;
  };
  const requireShipper = (actor: Actor) => {
    const user = requireUser(actor);
    if (actor.role !== 'customer' && actor.role !== 'business') throw new DomainError('FORBIDDEN', 'Only a customer or business can do this.');
    const member = actor.role === 'business' ? membership(actor) : undefined;
    if (member?.teamRole === 'finance') throw new DomainError('FORBIDDEN', 'Finance users can view and pay but not book.');
    return { user, businessId: member?.businessId };
  };
  const ownsJob = (actor: Actor, job: Pick<Job, 'customerId' | 'businessId'>) =>
    actor.role === 'business' ? !!job.businessId && job.businessId === membership(actor).businessId : actor.role === 'customer' && job.customerId === actor.userId && !job.businessId;
  const operatesJob = (actor: Actor, job: Job) => actor.role === 'business' && !!job.providerBusinessId && job.providerBusinessId === membership(actor).businessId;

  // ---------- configuration ----------
  const rateCard = () => {
    const latest = store.list('pricingVersions').sort((a, b) => b.version - a.version)[0];
    return latest ? { version: latest.version, rules: { ...PRICING_RULES, ...latest.rules }, services: latest.services } : { version: 1, rules: PRICING_RULES, services: {} as RateCard['services'] };
  };
  const service = (id: string): ServiceDefinition | undefined => {
    const base = SERVICES.find((s) => s.id === id);
    if (!base) return undefined;
    const off = store.get('serviceSettings', base.id)?.enabled === false;
    return { ...base, ...rateCard().services[base.id], availability: off ? 'planned' : base.availability };
  };

  const notify = (userId: string, title: string, body: string, jobRef?: string) =>
    store.insert('notifications', { id: newId('ntf'), userId, title, body, jobRef, at: iso() });

  const NOTIFY_CUSTOMER: Partial<Record<JobState, string>> = {
    ASSIGNED: 'A verified driver has your job.', DRIVER_EN_ROUTE: 'Your driver is on the way to collect.', ARRIVED: 'Your driver is at the pickup. Have your collection code ready.',
    IN_TRANSIT: 'Your items are on the move.', DESTINATION_ARRIVAL: 'Your driver has arrived. Share the delivery code once you have checked everything.',
    CLOSED: 'All done. Your receipt is ready.', FAILED_PICKUP: 'The driver could not collect. Our team will contact you with options.',
    FAILED_DELIVERY: 'The driver could not deliver. Your items are safe and our team is on it.', PAYMENT_FAILED: 'Your card was declined. Try another card to keep your booking.',
    REASSIGNMENT_REQUIRED: 'Your driver had to pull out. We are finding another.', CANCELLED: 'This job is cancelled.', REFUNDED: 'Your refund is on its way to your card.',
  };
  /** Side effects of a state change: in-app notifications and signed webhook events. */
  const announce = (job: Job, to: JobState) => {
    const text = NOTIFY_CUSTOMER[to];
    // Progress updates can be switched off; anything the customer must act on is always sent.
    const optional = to === 'DRIVER_EN_ROUTE' || to === 'IN_TRANSIT';
    if (text && !(optional && store.get('users', job.customerId)?.preferences?.jobUpdates === false)) notify(job.customerId, STATE_LABELS[to], text, job.ref);
    if (to === 'CANCELLED' && job.driverId) notify(job.driverId, 'Job cancelled', `${job.ref} was cancelled. You are free for other work.`, job.ref);
    if (!job.businessId) return;
    for (const hook of store.list('webhooks', (w) => w.businessId === job.businessId && !w.disabledAt)) {
      const payload = JSON.stringify({ event: 'job.updated', at: iso(), job: { ref: job.ref, state: to, reference: job.details?.reference ?? null } });
      store.insert('webhookDeliveries', {
        id: newId('whd'), webhookId: hook.id, businessId: hook.businessId, event: 'job.updated', payload, signature: `sha256=${hmacSha256Hex(hook.secret, payload)}`,
        state: 'queued', attempts: 0, nextAttemptAt: iso(), createdAt: iso(),
      });
    }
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
    announce(next, to);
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

  const jobWindow = (job: Job): [number, number] => {
    const start = new Date(job.collectionAt).getTime();
    const length = (job.route.durationMin + job.price.labourMin + 60) * 60_000;
    return IN_PROGRESS_STATES.includes(job.state) ? [Math.min(start, now().getTime()), now().getTime() + length] : [start - 30 * 60_000, start - 30 * 60_000 + length];
  };
  /** Drivers whose accepted work overlaps this job's time window. */
  const busyDrivers = (job: Job) => {
    const [from, to] = jobWindow(job);
    return new Set(
      store.list('jobs', (j) => j.id !== job.id && !!j.driverId && ACTIVE_DRIVER_STATES.includes(j.state))
        .filter((j) => { const [a, b] = jobWindow(j); return a < to && from < b; })
        .map((j) => j.driverId!),
    );
  };
  const assess = (job: Job, d: DriverProfile) => assessDriver(job, d, busyDrivers(job), iso().slice(0, 10));

  /** Offer a SEARCHING job to the nearest eligible drivers. */
  const dispatch = (job: Job): Job => {
    if (job.state !== 'SEARCHING' || job.providerBusinessId) return job;
    const ranked = rankEligible(store.list('drivers').map((d) => assess(job, d))).slice(0, OFFER_FAN_OUT);
    if (ranked.length === 0) return job;
    const offered = { ...job, offeredTo: ranked.map((r) => r.driverId), offerExpiresAt: new Date(now().getTime() + OFFER_TTL_SECONDS * 1000).toISOString(), offerRound: (job.offerRound ?? 0) + 1 };
    store.update('jobs', offered);
    for (const r of ranked) notify(r.driverId, 'New job offer', `${job.pickup.label} to ${job.dropoff.label}, ${formatGBP(job.price.driverEarnings)} to you.`, job.ref);
    return transition(offered, 'OFFERED', 'system', 'system', `Offered to ${ranked.length} eligible driver${ranked.length === 1 ? '' : 's'}`);
  };

  const redispatchAll = () => {
    for (const job of store.list('jobs', (j) => j.state === 'SEARCHING')) dispatch(job);
  };

  /** Closes unanswered offer rounds and re-ranks drivers. If the same drivers are still best, their offer renews quietly. */
  const sweepOffers = () => {
    const at = iso();
    for (const job of store.list('jobs', (j) => j.state === 'OFFERED' && !!j.offerExpiresAt && j.offerExpiresAt <= at)) {
      const ranked = rankEligible(store.list('drivers').map((d) => assess(job, d))).slice(0, OFFER_FAN_OUT);
      if (ranked.length) store.update('jobs', { ...job, offeredTo: ranked.map((r) => r.driverId), offerExpiresAt: new Date(now().getTime() + OFFER_TTL_SECONDS * 1000).toISOString(), offerRound: (job.offerRound ?? 1) + 1 });
      else transition({ ...job, offeredTo: [], offerExpiresAt: undefined }, 'SEARCHING', 'system', 'system', 'No driver answered in time');
    }
  };

  const voidPayment = (job: Job) => {
    const payment = job.paymentId ? store.get('payments', job.paymentId) : undefined;
    if (payment?.state !== 'authorised' || !payment.processorRef) return false;
    processor.voidAuthorisation(payment.processorRef);
    for (const x of payment.extras ?? []) processor.voidAuthorisation(x.ref);
    store.update('payments', { ...payment, state: 'voided', updatedAt: iso() });
    return true;
  };

  /** Refunds the card across every authorisation taken for the job and posts the reversing entry. */
  const refund = (actor: Actor, jobId: string, amount: number, reason: string) => {
    let job = getJobOr404(jobId);
    const payment = job.paymentId ? store.get('payments', job.paymentId) : undefined;
    if (!payment || (payment.state !== 'captured' && payment.state !== 'partially_refunded')) throw new DomainError('CONFLICT', 'Only captured payments can be refunded.');
    if (amount > payment.amount - payment.refunded) throw new DomainError('VALIDATION', 'Refund exceeds the amount still refundable.');
    const extras = payment.extras ?? [];
    const parts = [{ ref: payment.processorRef!, amount: payment.amount - extras.reduce((n, x) => n + x.amount, 0) }, ...extras];
    let skip = payment.refunded;
    let left = amount;
    let reference = '';
    for (const part of parts) {
      const available = Math.max(0, part.amount - skip);
      skip = Math.max(0, skip - part.amount);
      const take = Math.min(available, left);
      if (take <= 0) continue;
      const r = processor.refund(part.ref, take);
      if (!r.ok) throw new DomainError('PAYMENT_FAILED', r.reason);
      reference = r.reference;
      left -= take;
    }
    const refunded = payment.refunded + amount;
    store.update('payments', { ...payment, refunded, state: refunded === payment.amount ? 'refunded' : 'partially_refunded', updatedAt: iso() });
    // Refunds come out of platform funds; driver payables are untouched unless ops raise a separate adjustment.
    postEntry({
      memo: `Refund ${job.ref}: ${reason}`, jobId: job.id, source: 'refund', sourceId: `${payment.id}:${refunded}`,
      lines: [{ account: 'refunds_contra', debit: amount, credit: 0 }, { account: 'processor_clearing', debit: 0, credit: amount }],
    });
    if (refunded === payment.amount && (job.state === 'CLOSED' || job.state === 'DISPUTED')) job = transition(job, 'REFUNDED', actor.userId, 'admin', reason);
    audit(actor.userId, 'admin', 'payment.refunded', payment.id, { amount, reason });
    return { job, refundReference: reference };
  };

  const settle = (job: Job): Job => {
    // EVIDENCE_COMPLETE -> capture -> ledger -> FINANCIAL_RECONCILIATION -> CLOSED
    const payment = job.paymentId ? store.get('payments', job.paymentId) : undefined;
    if (!payment || payment.state !== 'authorised' || !payment.processorRef) throw new DomainError('PAYMENT_FAILED', 'No authorised payment to capture.');
    const cap = processor.capture(payment.processorRef, payment.amount - (payment.extras ?? []).reduce((n, x) => n + x.amount, 0));
    if (!cap.ok) throw new DomainError('PAYMENT_FAILED', cap.reason);
    for (const x of payment.extras ?? []) {
      const extra = processor.capture(x.ref, x.amount);
      if (!extra.ok) throw new DomainError('PAYMENT_FAILED', extra.reason);
    }
    store.update('payments', { ...payment, state: 'captured', updatedAt: iso() });
    let j = transition(job, 'FINANCIAL_RECONCILIATION', 'system', 'system', `Captured ${formatGBP(payment.amount)} (${payment.processorMode})`);
    const p = job.price;
    const lines: LedgerLine[] = [
      { account: 'processor_clearing', debit: payment.amount, credit: 0 },
      { account: 'driver_payable', debit: 0, credit: p.driverEarnings, partyId: job.providerBusinessId ?? job.driverId },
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
    if (job.storageSiteId)
      for (const item of job.items)
        store.insert('storedItems', { id: newId('sto'), customerId: job.customerId, siteId: job.storageSiteId, jobId: job.id, jobRef: job.ref, description: item.description, size: item.size, quantity: item.quantity, storedAt: iso(), state: 'stored' });
    for (const item of store.list('storedItems', (x) => x.returnJobId === job.id)) store.update('storedItems', { ...item, state: 'returned' });
    j = transition(j, 'CLOSED', 'system', 'system', 'Ledger posted and balanced');
    return j;
  };

  const buildQuote = (actor: Actor, input: Input<'createQuote'>): Quote => {
    const { businessId } = requireShipper(actor);
    const data = parse('createQuote', input);
    const def = service(data.serviceId);
    if (!def) throw new DomainError('VALIDATION', 'Choose a service.');
    const refused = data.items.map((i) => blockedGoods(i.description)).find(Boolean) ?? (data.details?.notes ? blockedGoods(data.details.notes) : undefined);
    if (refused) throw new DomainError('NOT_ELIGIBLE', refused, { blocked: true });
    const pickup = geocoder.byId(data.pickupPlaceId);
    if (!pickup) throw new DomainError('VALIDATION', 'Choose pickup and drop-off from the address list.');
    let dropoff = data.dropoffPlaceId ? geocoder.byId(data.dropoffPlaceId) : undefined;
    if (!dropoff && def.id === 'waste_removal') {
      const near = geocoder.search('').concat(LONDON_GAZETTEER).filter((p) => haversineKm(p, pickup) >= 3).sort((a, b) => haversineKm(a, pickup) - haversineKm(b, pickup))[0];
      if (near) dropoff = { ...near, label: `Authorised site, ${near.label.split(',')[0]} area` };
    }
    if (!dropoff) throw new DomainError('VALIDATION', 'Choose pickup and drop-off from the address list.');
    if (pickup.id === dropoff.id) throw new DomainError('VALIDATION', 'Pickup and drop-off must be different.');
    const collection = new Date(data.collectionAt);
    if (collection.getTime() < now().getTime() - 5 * 60_000) throw new DomainError('VALIDATION', 'Collection time is in the past.');
    const route = routes.estimate([pickup, dropoff]);
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/London' }).format(collection));
    const { details } = data;
    const ends = [details?.pickupAccess, details?.dropoffAccess];
    // A lift removes the stairs charge; otherwise each floor is one flight.
    const stairs = ends.some(Boolean) ? ends.reduce((n, a) => n + (a && !a.lift ? a.floor : 0), 0) : data.stairsFlights;
    const card = rateCard();
    const price = priceJob(
      {
        service: def, route, items: data.items, urgency: data.urgency, stairsFlights: stairs, insurance: data.insurance, collectionHour: hour,
        carryMetres: ends.reduce((n, a) => n + (a?.parkingMetres ?? 0), 0), packing: details?.packing, dismantling: details?.dismantling, crew: details?.crew,
      },
      card.rules, card.version,
    );
    return {
      id: newId('qte'), customerId: actor.userId, businessId, serviceId: def.id, pickup, dropoff, items: data.items, details,
      urgency: data.urgency, stairsFlights: stairs, insurance: data.insurance, collectionAt: collection.toISOString(),
      route, price, createdAt: iso(), expiresAt: new Date(now().getTime() + QUOTE_TTL_MINUTES * 60_000).toISOString(),
    };
  };

  /** Creates the job for a priced quote. Shared by single, bulk and marketplace bookings. */
  const createJob = (actor: Actor, quote: Quote, extra: Partial<Job> = {}): Job => {
    let job: Job = {
      id: newId('job'), ref: `MV-${String(1000 + store.list('jobs').length + 1)}`, customerId: quote.customerId, businessId: quote.businessId, quoteId: quote.id, serviceId: quote.serviceId,
      state: 'DRAFT', pickup: quote.pickup, dropoff: quote.dropoff, items: quote.items, details: quote.details, collectionAt: quote.collectionAt,
      route: quote.route, price: quote.price, offeredTo: [], declinedBy: [], pickupCode: newCode(), deliveryCode: newCode(),
      failedCodeAttempts: 0, evidence: [], createdAt: iso(), updatedAt: iso(), version: 1, ...extra,
    };
    store.insert('jobs', job);
    store.insert('jobEvents', { id: newId('evt'), jobId: job.id, from: null, to: 'DRAFT', actorId: actor.userId, actorRole: actor.role, at: iso() });
    job = transition(job, 'QUOTED', 'system', 'system', `Quoted ${formatGBP(quote.price.total)} incl. VAT`);
    job = transition(job, 'CUSTOMER_CONFIRMED', actor.userId, actor.role);
    store.update('quotes', { ...quote, jobId: job.id });
    audit(actor.userId, actor.role, 'booking.confirmed', job.id, { total: quote.price.total });
    return job;
  };

  /** Owner of saved cards: the organisation for business users, the person otherwise. */
  const payerId = (actor: Actor) => (actor.role === 'business' ? membership(actor).businessId : actor.userId);
  const savedMethod = (actor: Actor, id?: string) => {
    const mine = store.list('paymentMethods', (m) => m.ownerId === payerId(actor));
    const m = id ? mine.find((x) => x.id === id) : mine.find((x) => x.isDefault) ?? mine[0];
    if (!m) throw new DomainError('VALIDATION', 'Choose a payment method.');
    return m;
  };

  const pay = (actor: Actor, jobId: string, method: { token: string; label: string }, key: string) => {
    let job = getJobOr404(jobId);
    if (!ownsJob(actor, job)) throw new DomainError('NOT_FOUND', 'Job not found.');
    if (job.state !== 'CUSTOMER_CONFIRMED' && job.state !== 'PAYMENT_FAILED') throw new DomainError('CONFLICT', 'This booking is not awaiting payment.');
    const result = processor.authorise({ amount: job.price.total, paymentMethod: method.token, idempotencyKey: `${job.id}:${key}` });
    const payment: Payment = {
      id: newId('pay'), jobId: job.id, customerId: actor.userId, amount: job.price.total, processorMode: processor.mode, method: method.label,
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
    if (job.preassignedTo) job = transition({ ...job, driverId: job.preassignedTo }, 'ASSIGNED', 'system', 'system', 'Agreed through a marketplace offer');
    else if (job.providerBusinessId) {
      for (const m of store.list('members', (x) => x.businessId === job.providerBusinessId && !!x.userId && x.teamRole !== 'driver'))
        notify(m.userId!, 'You won a job', `${job.ref} is paid and ready to assign to a driver.`, job.ref);
    } else job = dispatch(job);
    audit(actor.userId, actor.role, 'payment.authorised', payment.id, { amount: payment.amount, mode: processor.mode });
    return { job, payment };
  };

  const ctx: Ctx = {
    store, processor, now, iso, newId, geocoder, routes, parse, requireUser, requireRole, requireShipper, membership, ownsJob, operatesJob, payerId, savedMethod,
    getJobOr404, getDriverOr404, audit, transition, withIdempotency, notify, rateCard, service, assess, dispatch, sweepOffers, voidPayment, refund, buildQuote, createJob, pay, forDriver, secret: (n) => {
      const b = new Uint8Array(n);
      globalThis.crypto.getRandomValues(b);
      return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
    },
  };

  const jobEvents = (jobId: string) => store.list('jobEvents', (e) => e.jobId === jobId).sort((a, b) => a.at.localeCompare(b.at));

  const viewJobFor = (actor: Actor, job: Job) => {
    if (actor.role === 'admin') return { job, events: jobEvents(job.id), payment: job.paymentId ? store.get('payments', job.paymentId) : undefined };
    if (actor.role === 'customer' || (actor.role === 'business' && ownsJob(actor, job))) {
      if (!ownsJob(actor, job)) throw new DomainError('NOT_FOUND', 'Job not found.');
      const driver = job.driverId ? store.get('users', job.driverId) : undefined;
      const profile = job.driverId ? store.get('drivers', job.driverId) : undefined;
      return {
        job, events: jobEvents(job.id), payment: job.paymentId ? store.get('payments', job.paymentId) : undefined,
        driver: driver && profile ? { name: driver.name, completed: store.list('jobs', (j) => j.driverId === driver.id && j.state === 'CLOSED').length, vehicle: profile.vehicle, location: profile.location, rating: profile.ratingCount ? profile.ratingTotal / profile.ratingCount : null } : undefined,
      };
    }
    const canSee = operatesJob(actor, job) || job.driverId === actor.userId || (job.state === 'OFFERED' && job.offeredTo.includes(actor.userId));
    if (!canSee) throw new DomainError('NOT_FOUND', 'Job not found.');
    return { job: forDriver(job), events: jobEvents(job.id), customerName: store.get('users', job.customerId)?.name.split(' ')[0] };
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
        for (const m of store.list('members', (x) => x.email === user.email && x.state === 'invited')) {
          // A team role never bypasses driver checks: driver seats need a driver account.
          if ((m.teamRole === 'driver') !== (data.role === 'driver')) continue;
          store.update('members', { ...m, state: 'active', userId: user.id, name: user.name });
        }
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
    listServices: () => SERVICES.map((s) => service(s.id)!).map(({ id, name, summary, availability, minVehicle, complianceNote, requiredEvidence }) => ({ id, name, summary, availability, minVehicle, complianceNote, requiredEvidence })),
    listVehicles: () => VEHICLES,
    searchPlaces: (input: Input<'searchPlaces'>) => geocoder.search(parse('searchPlaces', input).query),

    // ---------- quoting & booking ----------
    createQuote(actor: Actor, input: Input<'createQuote'>): Quote {
      const quote = buildQuote(actor, input);
      store.transaction(() => store.insert('quotes', quote));
      return quote;
    },

    /** Live price while the customer is still editing. Nothing is saved. */
    getEstimate(actor: Actor, input: Input<'createQuote'>) {
      const base = buildQuote(actor, input);
      const other = (change: Partial<Input<'createQuote'>>) => buildQuote(actor, { ...input, ...change }).price.total;
      const daytime = base.price.lines.find((l) => l.code === 'out_of_hours');
      return {
        price: base.price, route: base.route, dropoff: base.dropoff,
        totals: { standard: other({ urgency: 'standard' }), priority: other({ urgency: 'priority' }), covered: other({ insurance: true }), uncovered: other({ insurance: false }) },
        /** What the customer would save by collecting between 07:00 and 20:00. */
        daytimeSaving: daytime ? percentOf(daytime.amount, 10_000 + rateCard().rules.vatBasisPoints) : 0,
      };
    },

    confirmBooking(actor: Actor, input: Input<'confirmBooking'>): Job {
      requireShipper(actor);
      const data = parse('confirmBooking', input);
      return store.transaction(() =>
        withIdempotency(actor, 'confirmBooking', data.idempotencyKey, () => {
          const quote = store.get('quotes', data.quoteId);
          if (!quote || !ownsJob(actor, quote)) throw new DomainError('NOT_FOUND', 'Quote not found.');
          if (quote.jobId) return store.get('jobs', quote.jobId)!;
          if (new Date(quote.expiresAt).getTime() < now().getTime()) throw new DomainError('EXPIRED', 'This quote has expired. Get a fresh price.');
          return createJob(actor, quote);
        }),
      );
    },

    authorisePayment(actor: Actor, input: Input<'authorisePayment'>) {
      requireShipper(actor);
      const data = parse('authorisePayment', input);
      return store.transaction(() =>
        withIdempotency(actor, 'authorisePayment', data.idempotencyKey, () => {
          if (data.cardNumber) return pay(actor, data.jobId, { token: data.cardNumber, label: `Card ending ${data.cardNumber.replace(/\s/g, '').slice(-4)}` }, data.idempotencyKey);
          const m = savedMethod(actor, data.paymentMethodId);
          const done = pay(actor, data.jobId, { token: m.token, label: `${m.brand} ending ${m.last4}` }, data.idempotencyKey);
          // A working card replaces a default that has never worked, so the next booking does not start with a decline.
          const first = savedMethod(actor);
          if (done.payment.state === 'authorised' && first.id !== m.id && !store.list('payments', (p) => p.method === `${first.brand} ending ${first.last4}` && p.state !== 'failed' && ownsJob(actor, getJobOr404(p.jobId))).length) {
            store.update('paymentMethods', { ...first, isDefault: false });
            store.update('paymentMethods', { ...m, isDefault: true });
          }
          return done;
        }),
      );
    },

    cancelJob(actor: Actor, input: Input<'cancelJob'>): Job {
      requireUser(actor);
      const data = parse('cancelJob', input);
      return store.transaction(() => {
        const job = getJobOr404(data.jobId);
        if (actor.role === 'customer' || actor.role === 'business') {
          if (!ownsJob(actor, job)) throw new DomainError('NOT_FOUND', 'Job not found.');
          if (!FREE_CANCELLATION_STATES.includes(job.state) && job.state !== 'ASSIGNED')
            throw new DomainError('CONFLICT', 'The driver is already on the way. Contact support to cancel.');
        } else if (actor.role !== 'admin') throw new DomainError('FORBIDDEN', 'Only the customer or an admin can cancel.');
        const voided = voidPayment(job);
        for (const item of store.list('storedItems', (x) => x.returnJobId === job.id)) store.update('storedItems', { ...item, state: 'stored', returnJobId: undefined });
        const next = transition(job, 'CANCELLED', actor.userId, actor.role, data.reason);
        audit(actor.userId, actor.role, 'job.cancelled', job.id, { reason: data.reason, voided });
        return next;
      });
    },

    listMyJobs(actor: Actor) {
      requireUser(actor);
      if (actor.role === 'customer' || actor.role === 'business') return store.list('jobs', (j) => ownsJob(actor, j)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      if (actor.role === 'driver') return store.list('jobs', (j) => j.driverId === actor.userId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(forDriver);
      throw new DomainError('FORBIDDEN', 'Use the admin job list.');
    },

    getJob(actor: Actor, input: Input<'jobRef'>) {
      requireUser(actor);
      return viewJobFor(actor, getJobOr404(parse('jobRef', input).jobId));
    },

    reviewJob(actor: Actor, input: Input<'reviewJob'>): Job {
      requireShipper(actor);
      const data = parse('reviewJob', input);
      return store.transaction(() => {
        const job = getJobOr404(data.jobId);
        if (!ownsJob(actor, job)) throw new DomainError('NOT_FOUND', 'Job not found.');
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
        if (d.status === 'suspended') throw new DomainError('CONFLICT', 'Contact support to change verified details.');
        const kinds = new Set(data.documents.map((x) => x.kind));
        for (const need of ['driving_licence', 'right_to_work', 'vehicle_insurance'] as const)
          if (!kinds.has(need)) throw new DomainError('VALIDATION', `Add your ${need.replace(/_/g, ' ')}.`);
        if (data.wasteCarrierRegistration && !kinds.has('waste_carrier_licence'))
          throw new DomainError('VALIDATION', 'Upload your waste carrier licence to take waste jobs.');
        if (d.status === 'approved' && store.list('jobs', (j) => j.driverId === d.id && ACTIVE_DRIVER_STATES.includes(j.state)).length) throw new DomainError('CONFLICT', 'Finish your current jobs before sending new documents for review.');
        const today = iso().slice(0, 10);
        const stale = data.documents.find((x) => x.expiresOn && x.expiresOn < today);
        if (stale) throw new DomainError('VALIDATION', `Your ${stale.kind.replace(/_/g, ' ')} has expired.`);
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
      store.transaction(sweepOffers);
      return store
        .list('jobs', (j) => j.state === 'OFFERED' && j.offeredTo.includes(actor.userId))
        .map((j) => ({ job: { ...forDriver(j), details: j.details && { ...j.details, pickupContact: undefined, dropoffContact: undefined, seller: undefined } }, eligibility: assess(j, d) }))
        .filter((o) => o.eligibility.eligible);
    },

    /** Atomic: the first eligible driver wins; the job's state check runs inside the transaction. */
    acceptOffer(actor: Actor, input: Input<'jobRef'>): DriverJobView {
      requireRole(actor, 'driver');
      const { jobId } = parse('jobRef', input);
      return store.transaction(() => {
        const job = getJobOr404(jobId);
        if (job.state !== 'OFFERED') throw new DomainError('CONFLICT', 'This job has already been taken or withdrawn.');
        if (!job.offeredTo.includes(actor.userId)) throw new DomainError('FORBIDDEN', 'This job was not offered to you.');
        const check = assess(job, getDriverOr404(actor.userId));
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
        const def = SERVICES.find((x) => x.id === job.serviceId)!;
        const evidence: Evidence[] = data.evidence.map((e) => ({ id: newId('evd'), kind: e.kind, note: e.note, fileName: e.fileName, photo: e.photo, capturedAt: iso(), by: actor.userId }));

        const checkCode = (expected: string, label: string) => {
          if (job.failedCodeAttempts >= MAX_CODE_ATTEMPTS) throw new DomainError('FORBIDDEN', 'Too many incorrect codes. Contact Mooves support to continue.');
          if (data.code !== expected) {
            // Record the failed attempt outside the rolled-back transaction by throwing after a separate write.
            throw Object.assign(new DomainError('VALIDATION', `That ${label} code is incorrect.`), { failedCode: true });
          }
        };
        const needEvidence = (phase: EvidenceKind[]) => {
          const needed = def.requiredEvidence.filter((k) => phase.includes(k));
          const have = new Set([...job.evidence, ...evidence].map((e) => e.kind));
          const missing = needed.filter((k) => !have.has(k));
          if (missing.length) throw new DomainError('VALIDATION', `Capture the required evidence first: ${missing.join(', ').replace(/_/g, ' ')}.`, { missing });
        };

        if (data.to === 'DRIVER_EN_ROUTE') {
          const other = store.list('jobs', (j) => j.driverId === actor.userId && IN_PROGRESS_STATES.includes(j.state))[0];
          if (other) throw new DomainError('CONFLICT', `Finish ${other.ref} before you start another job.`);
        }
        if (data.to === 'PICKED_UP' && job.change?.state === 'pending') throw new DomainError('CONFLICT', 'Wait for the customer to answer the extra items request.');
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
        // Arriving is itself a position report: the driver has confirmed where they are.
        const at = data.to === 'ARRIVED' ? job.pickup : data.to === 'DESTINATION_ARRIVAL' ? job.dropoff : undefined;
        if (at) {
          const d = getDriverOr404(actor.userId);
          store.update('drivers', { ...d, location: { lat: at.lat, lng: at.lng, at: iso() }, updatedAt: iso() });
        }
        if (data.to === 'PICKED_UP' && SERVICE_WORKFLOWS[job.serviceId].singleLocation) {
          job = transition(job, 'IN_TRANSIT', actor.userId, 'driver', 'Work started');
          job = transition(job, 'DESTINATION_ARRIVAL', actor.userId, 'driver');
        }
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
      const jobs = store.list('jobs', (j) => j.driverId === actor.userId && !!j.price && !j.providerBusinessId && ['CLOSED', 'DISPUTED', 'REFUNDED'].includes(j.state));
      const payouts = store.list('payouts', (p) => p.driverId === actor.userId);
      const earned = jobs.reduce((s, j) => s + j.price.driverEarnings, 0);
      return { payableBalance: payable, lifetimeEarned: earned, completedJobs: jobs.length, payouts,
        /** One row per finished job; the app groups these by day, week or month. */
        jobs: jobs.map((j) => ({ ref: j.ref, amount: j.price.driverEarnings, at: j.updatedAt, from: j.pickup.label, to: j.dropoff.label, km: j.route.distanceKm })).sort((a, b) => b.at.localeCompare(a.at)),
        expenses: store.list('expenses', (e) => e.driverId === actor.userId).sort((a, b) => b.on.localeCompare(a.on)),
      };
    },

    // ---------- admin ----------
    adminOverview(actor: Actor) {
      requireRole(actor, 'admin');
      store.transaction(sweepOffers);
      const jobs = store.list('jobs');
      const tb = trialBalance(store.list('journal'));
      const count = (s: JobState[]) => jobs.filter((j) => s.includes(j.state)).length;
      return {
        jobs: jobs.length,
        live: count(['SEARCHING', 'OFFERED', ...ACTIVE_DRIVER_STATES]),
        awaitingDriver: count(['SEARCHING', 'OFFERED', 'REASSIGNMENT_REQUIRED']),
        exceptions: count(['FAILED_PICKUP', 'FAILED_DELIVERY', 'DISPUTED', 'PAYMENT_FAILED', 'REASSIGNMENT_REQUIRED']),
        completed: count(['CLOSED', 'DISPUTED', 'REFUNDED']),
        driversPendingReview: store.list('drivers', (d) => d.status === 'pending_review').length,
        driversOnline: store.list('drivers', (d) => d.online).length,
        grossCaptured: store.list('payments', (p) => p.state === 'captured' || p.state === 'partially_refunded' || p.state === 'refunded').reduce((s, p) => s + p.amount, 0),
        platformRevenue: tb.rows.find((r) => r.account === 'platform_revenue')!.balance,
        ledgerBalanced: tb.balanced,
        openTickets: store.list('tickets', (t) => t.state !== 'resolved').length,
        payable: tb.rows.find((r) => r.account === 'driver_payable')!.balance,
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
      const jobs = store.list('jobs');
      return store.list('users').map((u) => ({ ...u, jobs: jobs.filter((j) => j.customerId === u.id || j.driverId === u.id).length })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },

    reviewDriver(actor: Actor, input: Input<'reviewDriver'>): DriverProfile {
      requireRole(actor, 'admin');
      const data = parse('reviewDriver', input);
      return store.transaction(() => {
        const d = getDriverOr404(data.driverId);
        if (d.status !== 'pending_review') throw new DomainError('CONFLICT', 'This driver is not awaiting review.');
        const next: DriverProfile = { ...d, status: data.decision, review: { by: actor.userId, at: iso(), decision: data.decision, note: data.note }, updatedAt: iso() };
        store.update('drivers', next);
        notify(d.id, data.decision === 'approved' ? 'You are verified' : 'Your documents need attention', data.decision === 'approved' ? 'Go online to start receiving offers.' : data.note);
        audit(actor.userId, 'admin', `driver.${data.decision}`, d.id, { note: data.note });
        return next;
      });
    },

    refundJob(actor: Actor, input: Input<'refundJob'>) {
      requireRole(actor, 'admin');
      const data = parse('refundJob', input);
      return store.transaction(() => refund(actor, data.jobId, data.amount, data.reason));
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
      const users = new Map(store.list('users').map((u) => [u.id, u.name]));
      return store.list('drivers').map((d) => ({ ...assess(job, d), name: users.get(d.id) ?? d.id }));
    },

    ...accountModule(ctx),
    ...supportModule(ctx),
    ...marketModule(ctx),
    ...businessModule(ctx),
    ...controlModule(ctx),
  };
};

export type Platform = ReturnType<typeof createPlatform>;
