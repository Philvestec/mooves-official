import type { Ctx } from '../context';
import { VEHICLES } from '../catalogue';
import { readJobsCsv } from '../csv';
import { DomainError } from '../errors';
import { partyBalance } from '../ledger';
import { sizeLoad } from '../pricing';
import type { Input } from '../schemas';
import { sha256Hex } from '../sha256';
import type { Actor, Business, Member, TeamRole } from '../types';

export type BusinessPermission = 'book' | 'dispatch' | 'team' | 'billing' | 'settings';
const CAN: Record<TeamRole, BusinessPermission[]> = {
  owner: ['book', 'dispatch', 'team', 'billing', 'settings'],
  manager: ['book', 'dispatch', 'team', 'billing', 'settings'],
  dispatcher: ['book', 'dispatch'],
  finance: ['billing'],
  driver: [],
};
export const teamPermissions = (role: TeamRole) => CAN[role];

/** Organisations: onboarding, team, fleet, bulk booking, own-fleet dispatch, storage sites and integrations. */
export const businessModule = (c: Ctx) => {
  const org = (actor: Actor, need?: BusinessPermission) => {
    c.requireRole(actor, 'business');
    const member = c.membership(actor);
    if (need && !CAN[member.teamRole].includes(need)) throw new DomainError('FORBIDDEN', `Your team role (${member.teamRole}) cannot do this. Ask an owner or manager.`);
    return { member, business: c.store.get('businesses', member.businessId)! };
  };
  const owned = <T extends { businessId: string }>(row: T | undefined, b: Business, what: string): T => {
    if (row?.businessId !== b.id) throw new DomainError('NOT_FOUND', `${what} not found.`);
    return row;
  };

  return {
    createBusiness(actor: Actor, input: Input<'business'>): Business {
      const user = c.requireRole(actor, 'business');
      const data = c.parse('business', input);
      const base = c.geocoder.byId(data.placeId);
      if (!base) throw new DomainError('VALIDATION', 'Choose your main location.');
      return c.store.transaction(() => {
        if (c.store.list('members', (m) => m.userId === user.id && m.state === 'active').length) throw new DomainError('CONFLICT', 'You already belong to a business.');
        const row: Business = { id: c.newId('biz'), name: data.name, companyNumber: data.companyNumber || undefined, billingEmail: data.billingEmail, base, operates: data.operates, createdBy: user.id, createdAt: c.iso() };
        c.store.insert('businesses', row);
        c.store.insert('members', { id: c.newId('mem'), businessId: row.id, email: user.email, name: user.name, userId: user.id, teamRole: 'owner', state: 'active', createdAt: c.iso() });
        c.audit(user.id, 'business', 'business.created', row.id);
        return row;
      });
    },
    updateBusiness(actor: Actor, input: Input<'business'>): Business {
      const { business } = org(actor, 'settings');
      const data = c.parse('business', input);
      const base = c.geocoder.byId(data.placeId);
      if (!base) throw new DomainError('VALIDATION', 'Choose your main location.');
      return c.store.transaction(() => {
        const next = { ...business, name: data.name, companyNumber: data.companyNumber || undefined, billingEmail: data.billingEmail, base, operates: data.operates };
        c.store.update('businesses', next);
        c.audit(actor.userId, 'business', 'business.updated', business.id);
        return next;
      });
    },
    /** One call for the whole console; undefined until the business is set up. */
    getBusiness(actor: Actor) {
      const user = c.requireRole(actor, 'business');
      if (!c.store.list('members', (m) => m.userId === user.id && m.state === 'active').length) return null;
      const { member, business } = org(actor);
      const mine = <T extends { businessId: string }>(rows: T[]) => rows.filter((r) => r.businessId === business.id);
      const jobs = c.store.list('jobs');
      const members = mine(c.store.list('members'));
      const entries = c.store.list('journal');
      return {
        business, member, permissions: CAN[member.teamRole], members,
        fleet: mine(c.store.list('fleet')),
        sites: mine(c.store.list('storageSites')).map((s) => {
          const items = c.store.list('storedItems', (x) => x.siteId === s.id && x.state !== 'returned');
          return { ...s, items, usedM3: Math.round(items.reduce((n, x) => n + sizeLoad([x]).m3, 0) * 10) / 10 };
        }),
        booked: jobs.filter((j) => j.businessId === business.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        operated: jobs.filter((j) => j.providerBusinessId === business.id).sort((a, b) => a.collectionAt.localeCompare(b.collectionAt)).map(c.forDriver),
        drivers: members.filter((m) => m.teamRole === 'driver' && m.userId).map((m) => {
          const d = c.store.get('drivers', m.userId!);
          return { id: m.userId!, name: m.name ?? m.email, status: d?.status, online: !!d?.online, vehicle: d?.vehicle, location: d?.location, documents: (d?.documents ?? []).map(({ kind, expiresOn }) => ({ kind, expiresOn })) };
        }),
        payable: partyBalance(entries, 'driver_payable', business.id),
        payouts: c.store.list('payouts', (p) => p.driverId === business.id),
        apiKeys: mine(c.store.list('apiKeys')).map(({ hash: _hash, ...k }) => k),
        webhooks: mine(c.store.list('webhooks')).map(({ secret: _secret, ...w }) => w),
        deliveries: mine(c.store.list('webhookDeliveries')).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 25),
      };
    },

    inviteMember(actor: Actor, input: Input<'member'>): Member {
      const { business } = org(actor, 'team');
      const data = c.parse('member', input);
      return c.store.transaction(() => {
        if (c.store.list('members', (m) => m.businessId === business.id && m.email === data.email).length) throw new DomainError('CONFLICT', 'That person is already on your team.');
        const user = c.store.list('users', (u) => u.email === data.email && u.status === 'active')[0];
        const ready = user && (data.teamRole === 'driver' ? user.roles.includes('driver') : user.roles.includes('business'));
        const row: Member = { id: c.newId('mem'), businessId: business.id, email: data.email, name: ready ? user.name : undefined, userId: ready ? user.id : undefined, teamRole: data.teamRole, state: ready ? 'active' : 'invited', createdAt: c.iso() };
        c.store.insert('members', row);
        if (ready) c.notify(user.id, 'Added to a team', `${business.name} added you as ${data.teamRole}.`);
        c.audit(actor.userId, 'business', 'team.invited', row.id, { teamRole: data.teamRole });
        return row;
      });
    },
    removeMember(actor: Actor, input: Input<'ref'>) {
      const { business, member } = org(actor, 'team');
      const { id } = c.parse('ref', input);
      return c.store.transaction(() => {
        const m = owned(c.store.get('members', id), business, 'Team member');
        if (m.teamRole === 'owner' || m.id === member.id) throw new DomainError('CONFLICT', 'The owner and your own access cannot be removed here.');
        c.store.remove('members', m.id);
        c.audit(actor.userId, 'business', 'team.removed', m.id);
        return { ok: true as const };
      });
    },
    addFleetVehicle(actor: Actor, input: Input<'vehicle'>) {
      const { business } = org(actor, 'dispatch');
      const data = c.parse('vehicle', input);
      return c.store.transaction(() => {
        if (c.store.list('fleet', (v) => v.businessId === business.id && v.registration === data.registration).length) throw new DomainError('CONFLICT', 'That registration is already in your fleet.');
        const row = { id: c.newId('veh'), businessId: business.id, ...data };
        c.store.insert('fleet', row);
        return row;
      });
    },
    removeFleetVehicle(actor: Actor, input: Input<'ref'>) {
      const { business } = org(actor, 'dispatch');
      const { id } = c.parse('ref', input);
      owned(c.store.get('fleet', id), business, 'Vehicle');
      c.store.transaction(() => c.store.remove('fleet', id));
      return { ok: true as const };
    },
    addStorageSite(actor: Actor, input: Input<'site'>) {
      const { business } = org(actor, 'settings');
      const data = c.parse('site', input);
      const place = c.geocoder.byId(data.placeId);
      if (!place) throw new DomainError('VALIDATION', 'Choose where the site is.');
      return c.store.transaction(() => {
        const row = { id: c.newId('site'), businessId: business.id, name: data.name, place, capacityM3: data.capacityM3 };
        c.store.insert('storageSites', row);
        return row;
      });
    },

    /** Checks a CSV line by line and prices every valid row. Nothing is booked or charged. */
    previewBulk(actor: Actor, input: Input<'csv'>) {
      const { business } = org(actor, 'book');
      const { rows, headerError } = readJobsCsv(c.parse('csv', input).csv);
      if (headerError) throw new DomainError('VALIDATION', headerError);
      if (rows.length > 100) throw new DomainError('VALIDATION', 'Upload up to 100 jobs at a time.');
      const used = new Set(c.store.list('jobs', (j) => j.businessId === business.id && !!j.details?.reference && j.state !== 'CANCELLED').map((j) => j.details!.reference!.toLowerCase()));
      return c.store.transaction(() =>
        rows.map((row) => {
          if (!row.job) return { ...row, quoteId: undefined, total: undefined };
          if (row.reference && used.has(row.reference.toLowerCase())) return { ...row, errors: [`Reference ${row.reference} is already booked.`], quoteId: undefined, total: undefined };
          try {
            const { reference, notes, ...job } = row.job;
            const quote = c.buildQuote(actor, { ...job, details: { reference: reference || undefined, notes: notes || undefined } });
            c.store.insert('quotes', quote);
            return { ...row, quoteId: quote.id, total: quote.price.total };
          } catch (err) {
            if (!(err instanceof DomainError)) throw err;
            return { ...row, errors: [err.message], quoteId: undefined, total: undefined };
          }
        }),
      );
    },
    /** Prices the same job again on other dates. */
    previewRepeat(actor: Actor, input: Input<'repeat'>) {
      org(actor, 'book');
      const data = c.parse('repeat', input);
      const job = c.getJobOr404(data.jobId);
      if (!c.ownsJob(actor, job)) throw new DomainError('NOT_FOUND', 'Job not found.');
      const old = c.store.get('quotes', job.quoteId)!;
      return c.store.transaction(() =>
        data.dates.map((collectionAt) => {
          const quote = c.buildQuote(actor, { serviceId: job.serviceId, pickupPlaceId: job.pickup.id, dropoffPlaceId: job.serviceId === 'waste_removal' ? undefined : job.dropoff.id, items: job.items, details: { ...job.details, reference: undefined }, urgency: 'standard', stairsFlights: old.stairsFlights, insurance: old.insurance, collectionAt });
          c.store.insert('quotes', quote);
          return { quoteId: quote.id, collectionAt, total: quote.price.total };
        }),
      );
    },
    bookBulk(actor: Actor, input: Input<'bulk'>) {
      const { business } = org(actor, 'book');
      const data = c.parse('bulk', input);
      return c.store.transaction(() =>
        c.withIdempotency(actor, 'bookBulk', data.idempotencyKey, () => {
          const m = c.savedMethod(actor, data.paymentMethodId);
          const jobs = [...new Set(data.quoteIds)].map((quoteId) => {
            const quote = c.store.get('quotes', quoteId);
            if (quote?.businessId !== business.id || quote.jobId) throw new DomainError('CONFLICT', 'One of these prices has already been used. Check the file again.');
            if (new Date(quote.expiresAt).getTime() < c.now().getTime()) throw new DomainError('EXPIRED', 'These prices have expired. Check the file again.');
            const job = c.createJob(actor, quote);
            return c.pay(actor, job.id, { token: m.token, label: `${m.brand} ending ${m.last4}` }, `${data.idempotencyKey}:${quoteId}`).job;
          });
          return { booked: jobs.length, failed: jobs.filter((j) => j.state === 'PAYMENT_FAILED').length, refs: jobs.map((j) => j.ref) };
        }),
      );
    },

    /** Gives a won job to one of the company's own drivers. The same safety checks apply. */
    assignFleetDriver(actor: Actor, input: { jobId: string; driverId: string }) {
      const { business } = org(actor, 'dispatch');
      const data = c.parse('assign', { ...input, reason: 'Fleet dispatch' });
      return c.store.transaction(() => {
        const job = c.getJobOr404(data.jobId);
        if (job.providerBusinessId !== business.id) throw new DomainError('NOT_FOUND', 'Job not found.');
        if (!c.store.list('members', (m) => m.businessId === business.id && m.userId === data.driverId && m.teamRole === 'driver').length) throw new DomainError('NOT_FOUND', 'That driver is not on your team.');
        const check = c.assess(job, c.getDriverOr404(data.driverId));
        // Your dispatcher may plan ahead, so being offline or far away right now does not block an assignment.
        const blocking = check.reasons.filter((r) => !['offline', 'too_far', 'no_location', 'declined'].includes(r));
        if (blocking.length) throw new DomainError('NOT_ELIGIBLE', `This driver cannot take the job: ${blocking.join(', ').replace(/_/g, ' ')}.`);
        const next = c.transition({ ...job, driverId: data.driverId }, 'ASSIGNED', actor.userId, 'business', `Assigned by ${business.name}`);
        c.notify(data.driverId, 'New job assigned', `${business.name} assigned you ${job.ref}.`, job.ref);
        return c.forDriver(next);
      });
    },

    createApiKey(actor: Actor, input: Input<'apiKey'>) {
      const { business } = org(actor, 'settings');
      const data = c.parse('apiKey', input);
      return c.store.transaction(() => {
        const secret = `mk_${c.processor.mode}_${c.secret(24)}`;
        const row = { id: c.newId('key'), businessId: business.id, label: data.label, prefix: secret.slice(0, 16), hash: sha256Hex(secret), createdBy: actor.userId, createdAt: c.iso() };
        c.store.insert('apiKeys', row);
        c.audit(actor.userId, 'business', 'api_key.created', row.id);
        return { id: row.id, secret };
      });
    },
    revokeApiKey(actor: Actor, input: Input<'ref'>) {
      const { business } = org(actor, 'settings');
      const { id } = c.parse('ref', input);
      return c.store.transaction(() => {
        const k = owned(c.store.get('apiKeys', id), business, 'API key');
        c.store.update('apiKeys', { ...k, revokedAt: k.revokedAt ?? c.iso() });
        c.audit(actor.userId, 'business', 'api_key.revoked', id);
        return { ok: true as const };
      });
    },
    addWebhook(actor: Actor, input: Input<'webhook'>) {
      const { business } = org(actor, 'settings');
      const data = c.parse('webhook', input);
      return c.store.transaction(() => {
        const secret = `whsec_${c.secret(24)}`;
        const row = { id: c.newId('wh'), businessId: business.id, url: data.url, secret, createdAt: c.iso() };
        c.store.insert('webhooks', row);
        c.audit(actor.userId, 'business', 'webhook.added', row.id);
        return { id: row.id, secret };
      });
    },
    removeWebhook(actor: Actor, input: Input<'ref'>) {
      const { business } = org(actor, 'settings');
      const { id } = c.parse('ref', input);
      return c.store.transaction(() => {
        c.store.update('webhooks', { ...owned(c.store.get('webhooks', id), business, 'Webhook'), disabledAt: c.iso() });
        return { ok: true as const };
      });
    },
  };
};

export const vehicleName = (id: string) => VEHICLES.find((v) => v.id === id)?.label ?? id;
