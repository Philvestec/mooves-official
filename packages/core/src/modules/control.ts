import type { Ctx } from '../context';
import { SERVICES, type ServiceId } from '../catalogue';
import { DomainError } from '../errors';
import { PRICING_RULES } from '../pricing';
import type { Input } from '../schemas';
import type { Actor, PricingVersion } from '../types';
import { STATE_LABELS, TERMINAL_STATES } from '../workflow';

export type Attention = { id: string; level: 'now' | 'soon'; title: string; why: string; jobId?: string; driverId?: string; ticketId?: string };
const DAY = 86_400_000;

/** Operations: what needs a person, manual dispatch, exceptions, accounts, service switches and the rate card. */
export const controlModule = (c: Ctx) => ({
  /** A ranked work list built from live records, so staff never hunt through tables for trouble. */
  adminAttention(actor: Actor): Attention[] {
    c.requireRole(actor, 'admin');
    const t = c.now().getTime();
    const out: Attention[] = [];
    for (const j of c.store.list('jobs', (x) => !TERMINAL_STATES.includes(x.state))) {
      const mins = Math.round((new Date(j.collectionAt).getTime() - t) / 60_000);
      const trip = `${j.pickup.label} to ${j.dropoff.label}`;
      if (j.state === 'FAILED_PICKUP' || j.state === 'FAILED_DELIVERY') out.push({ id: `x-${j.id}`, level: 'now', title: `${j.ref}: ${STATE_LABELS[j.state].toLowerCase()}`, why: `${trip}. Decide whether to retry or cancel.`, jobId: j.id });
      else if (['SEARCHING', 'OFFERED', 'REASSIGNMENT_REQUIRED'].includes(j.state) && mins < 24 * 60)
        out.push({ id: `d-${j.id}`, level: mins < 60 ? 'now' : 'soon', title: `${j.ref} has no driver`, why: mins < 0 ? `Collection was due ${-mins} min ago. ${trip}.` : `Collection in ${mins < 120 ? `${mins} min` : `${Math.round(mins / 60)} h`}. ${trip}.`, jobId: j.id });
      else if (j.state === 'ASSIGNED' && mins < -15) out.push({ id: `l-${j.id}`, level: 'now', title: `${j.ref} is running late`, why: `The driver has not set off and collection was due ${-mins} min ago.`, jobId: j.id });
    }
    for (const x of c.store.list('tickets', (k) => k.state === 'open')) out.push({ id: `t-${x.id}`, level: x.kind === 'question' ? 'soon' : 'now', title: `${x.kind === 'dispute' ? 'Dispute' : x.kind === 'incident' ? 'Incident' : 'Question'}: ${x.category}`, why: `${x.openedByName}${x.jobRef ? ` about ${x.jobRef}` : ''} is waiting for a reply.`, ticketId: x.id });
    const soon = new Date(t + 30 * DAY).toISOString().slice(0, 10);
    const today = c.iso().slice(0, 10);
    for (const d of c.store.list('drivers')) {
      const name = c.store.get('users', d.id)?.name ?? d.id;
      if (d.status === 'pending_review') out.push({ id: `v-${d.id}`, level: 'soon', title: `Check ${name}’s documents`, why: `${d.documents.length} documents are waiting for review.`, driverId: d.id });
      const doc = d.status === 'approved' ? d.documents.filter((x) => x.expiresOn && x.expiresOn < soon).sort((a, b) => a.expiresOn!.localeCompare(b.expiresOn!))[0] : undefined;
      if (doc) out.push({ id: `e-${d.id}`, level: doc.expiresOn! < today ? 'now' : 'soon', title: `${name}: ${doc.kind.replace(/_/g, ' ')} ${doc.expiresOn! < today ? 'has expired' : 'expires soon'}`, why: doc.expiresOn! < today ? 'They receive no offers until it is renewed.' : `It runs out on ${doc.expiresOn}.`, driverId: d.id });
    }
    return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'now' ? -1 : 1));
  },

  adminAssign(actor: Actor, input: Input<'assign'>) {
    c.requireRole(actor, 'admin');
    const data = c.parse('assign', input);
    return c.store.transaction(() => {
      let job = c.getJobOr404(data.jobId);
      const previous = job.driverId;
      if (previous === data.driverId) throw new DomainError('CONFLICT', 'That driver already has this job.');
      const check = c.assess(job, c.getDriverOr404(data.driverId));
      // Staff may override distance, availability and a previous decline, never verification, licences or load limits.
      const blocking = check.reasons.filter((r) => !['offline', 'too_far', 'no_location', 'declined'].includes(r));
      if (blocking.length) throw new DomainError('NOT_ELIGIBLE', `This driver cannot take the job: ${blocking.join(', ').replace(/_/g, ' ')}.`);
      if (job.state === 'ASSIGNED' || job.state === 'DRIVER_EN_ROUTE') {
        job = c.transition(job, 'REASSIGNMENT_REQUIRED', actor.userId, 'admin', data.reason);
        if (previous) c.notify(previous, 'Job moved to another driver', `${job.ref} has been reassigned by operations.`, job.ref);
      }
      if (job.state === 'REASSIGNMENT_REQUIRED' || job.state === 'OFFERED') job = c.transition({ ...job, driverId: undefined, offeredTo: [] }, 'SEARCHING', actor.userId, 'admin', data.reason);
      job = c.transition({ ...job, driverId: data.driverId }, 'ASSIGNED', actor.userId, 'admin', data.reason);
      c.notify(data.driverId, 'Job assigned to you', `Operations assigned you ${job.ref}.`, job.ref);
      c.audit(actor.userId, 'admin', 'job.manually_assigned', job.id, { from: previous, to: data.driverId, reason: data.reason });
      return job;
    });
  },

  resolveException(actor: Actor, input: Input<'exception'>) {
    c.requireRole(actor, 'admin');
    const data = c.parse('exception', input);
    return c.store.transaction(() => {
      let job = c.getJobOr404(data.jobId);
      if (job.state === 'FAILED_DELIVERY') {
        if (data.action !== 'retry') throw new DomainError('CONFLICT', 'The driver has the goods. Send them back out, then agree the outcome through a support ticket.');
        job = c.transition(job, 'IN_TRANSIT', actor.userId, 'admin', data.reason);
        if (job.driverId) c.notify(job.driverId, 'Try the delivery again', data.reason, job.ref);
      } else if (job.state === 'FAILED_PICKUP') {
        if (data.action === 'retry') job = c.dispatch(c.transition({ ...job, driverId: undefined, offeredTo: [], declinedBy: [] }, 'SEARCHING', actor.userId, 'admin', data.reason));
        else {
          c.voidPayment(job);
          job = c.transition(job, 'CANCELLED', actor.userId, 'admin', data.reason);
        }
      } else throw new DomainError('CONFLICT', 'This job has no failed step to resolve.');
      c.audit(actor.userId, 'admin', `job.exception_${data.action}`, job.id, { reason: data.reason });
      return job;
    });
  },

  setUserStatus(actor: Actor, input: Input<'userStatus'>) {
    c.requireRole(actor, 'admin');
    const data = c.parse('userStatus', input);
    return c.store.transaction(() => {
      const user = c.store.get('users', data.userId);
      if (!user) throw new DomainError('NOT_FOUND', 'User not found.');
      if (user.id === actor.userId) throw new DomainError('CONFLICT', 'You cannot change your own access.');
      if (user.status === 'closed') throw new DomainError('CONFLICT', 'This account was closed by its owner.');
      c.store.update('users', { ...user, status: data.status });
      const d = c.store.get('drivers', user.id);
      if (d && data.status === 'suspended') c.store.update('drivers', { ...d, online: false, updatedAt: c.iso() });
      c.audit(actor.userId, 'admin', `user.${data.status}`, user.id, { reason: data.reason });
      return { ok: true as const };
    });
  },

  adminConfig(actor: Actor) {
    c.requireRole(actor, 'admin');
    const card = c.rateCard();
    return {
      card, versions: c.store.list('pricingVersions').sort((a, b) => b.version - a.version),
      services: SERVICES.map((s) => { const now = c.service(s.id)!; return { id: s.id, name: s.name, mode: s.availability, enabled: now.availability !== 'planned', baseFee: now.baseFee, perKm: now.perKm, labourPerMin: now.labourPerMin, note: c.store.get('serviceSettings', s.id)?.note }; }),
    };
  },
  setServiceEnabled(actor: Actor, input: Input<'serviceSetting'>) {
    c.requireRole(actor, 'admin');
    const data = c.parse('serviceSetting', input);
    if (!SERVICES.some((s) => s.id === data.serviceId)) throw new DomainError('VALIDATION', 'Unknown service.');
    return c.store.transaction(() => {
      const row = { id: data.serviceId as ServiceId, enabled: data.enabled, note: data.note, updatedAt: c.iso() };
      if (c.store.get('serviceSettings', row.id)) c.store.update('serviceSettings', row);
      else c.store.insert('serviceSettings', row);
      c.audit(actor.userId, 'admin', data.enabled ? 'service.enabled' : 'service.paused', data.serviceId, { note: data.note });
      return row;
    });
  },
  /** Adds a new rate card version. Existing quotes and jobs keep the price they were given. */
  publishRateCard(actor: Actor, input: Input<'rateCard'>): PricingVersion {
    c.requireRole(actor, 'admin');
    const data = c.parse('rateCard', input);
    return c.store.transaction(() => {
      const cur = c.rateCard();
      const known = Object.entries(data.services).filter(([id]) => SERVICES.some((s) => s.id === id && s.availability === 'live'));
      const row: PricingVersion = { id: c.newId('prc'), version: cur.version + 1, rules: { ...PRICING_RULES, ...cur.rules, ...data.rules }, services: { ...cur.services, ...Object.fromEntries(known) }, note: data.note, createdBy: actor.userId, createdAt: c.iso() };
      c.store.insert('pricingVersions', row);
      c.audit(actor.userId, 'admin', 'pricing.published', `v${row.version}`, { note: data.note });
      return row;
    });
  },

  /** Counted from records, with the definition alongside so nobody has to guess what a number means. */
  adminAnalytics(actor: Actor) {
    c.requireRole(actor, 'admin');
    const jobs = c.store.list('jobs');
    const events = c.store.list('jobEvents');
    const paid = jobs.filter((j) => j.paymentId);
    const done = jobs.filter((j) => ['CLOSED', 'REFUNDED', 'DISPUTED'].includes(j.state));
    const first = (id: string, to: string) => events.filter((e) => e.jobId === id && e.to === to).sort((a, b) => a.at.localeCompare(b.at))[0]?.at;
    const waits = paid.map((j) => { const a = first(j.id, 'SEARCHING'); const b = first(j.id, 'ASSIGNED'); return a && b ? (new Date(b).getTime() - new Date(a).getTime()) / 60_000 : undefined; }).filter((x): x is number => x !== undefined).sort((a, b) => a - b);
    const rated = jobs.filter((j) => j.review);
    const share = (n: number, of: number) => (of ? n / of : null);
    return {
      metrics: [
        { label: 'Completion rate', value: share(done.length, paid.length), unit: 'share' as const, definition: 'Completed jobs divided by jobs with an authorised payment.' },
        { label: 'Median time to a driver', value: waits.length ? waits[Math.floor(waits.length / 2)]! : null, unit: 'minutes' as const, definition: 'From payment to a driver accepting, middle value.' },
        { label: 'Problem rate', value: share(c.store.list('tickets', (t) => t.kind === 'dispute').length, done.length), unit: 'share' as const, definition: 'Disputes opened divided by completed jobs.' },
        { label: 'Average rating', value: rated.length ? rated.reduce((n, j) => n + j.review!.rating, 0) / rated.length : null, unit: 'rating' as const, definition: 'Mean of customer ratings on completed jobs.' },
      ],
      byService: SERVICES.map((s) => { const own = paid.filter((j) => j.serviceId === s.id); return { id: s.id, name: s.name, jobs: own.length, value: own.filter((j) => done.includes(j)).reduce((n, j) => n + j.price.total, 0) }; }).filter((x) => x.jobs > 0),
    };
  },
  adminHealth(actor: Actor) {
    c.requireRole(actor, 'admin');
    const stuck = c.store.list('jobs', (j) => ['DELIVERED', 'EVIDENCE_COMPLETE', 'FINANCIAL_RECONCILIATION'].includes(j.state)).length;
    const hooks = c.store.list('webhookDeliveries');
    return {
      paymentsMode: c.processor.mode,
      checks: [
        { name: 'Settlement', ok: stuck === 0, detail: stuck ? `${stuck} delivered jobs have not settled.` : 'Every delivered job has settled.' },
        { name: 'Webhooks', ok: !hooks.some((h) => h.state === 'failed'), detail: `${hooks.filter((h) => h.state === 'queued').length} queued, ${hooks.filter((h) => h.state === 'failed').length} failed.` },
      ],
      notConnected: ['Live card payments and payouts', 'Road routing and map tiles', 'SMS, push and email delivery', 'Identity and licence checks with an outside provider'],
    };
  },
});
