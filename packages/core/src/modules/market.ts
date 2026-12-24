import type { Ctx } from '../context';
import { VEHICLES, vehicleRank } from '../catalogue';
import { DomainError } from '../errors';
import { priceFromOffer, recommendVehicle, sizeLoad } from '../pricing';
import type { Input } from '../schemas';
import type { Actor, Quote, ServiceRequest } from '../types';
import { blockedGoods } from '../understand';

/** Requests and offers: freight, storage, tasks and any move the customer would rather have priced by people. */
export const marketModule = (c: Ctx) => {
  const provider = (actor: Actor) => {
    const user = c.requireUser(actor);
    if (actor.role === 'driver') {
      const d = c.getDriverOr404(user.id);
      if (d.status !== 'approved' || !d.vehicle) throw new DomainError('NOT_ELIGIBLE', 'You can send offers once your documents are approved.');
      return { id: user.id, kind: 'driver' as const, name: user.name, rank: vehicleRank(d.vehicle.vehicleClass) };
    }
    if (actor.role === 'business') {
      const m = c.membership(actor);
      const b = c.store.get('businesses', m.businessId)!;
      if (!b.operates) throw new DomainError('NOT_ELIGIBLE', 'Turn on “We carry out jobs” in Settings to send offers.');
      if (m.teamRole === 'finance') throw new DomainError('FORBIDDEN', 'Finance users cannot send offers.');
      return { id: b.id, kind: 'business' as const, name: b.name, rank: VEHICLES.length };
    }
    throw new DomainError('FORBIDDEN', 'Only drivers and businesses can send offers.');
  };
  const load = (r: ServiceRequest) => sizeLoad(r.items);
  const vehicleFor = (r: ServiceRequest) => recommendVehicle(c.service(r.serviceId)!, load(r));

  return {
    createRequest(actor: Actor, input: Input<'request'>): ServiceRequest {
      c.requireRole(actor, 'customer');
      const data = c.parse('request', input);
      const def = c.service(data.serviceId);
      if (!def || def.availability === 'planned') throw new DomainError('UNAVAILABLE', 'This service is paused right now.');
      const refused = [data.title, data.description, ...data.items.map((i) => i.description)].map(blockedGoods).find(Boolean);
      if (refused) throw new DomainError('NOT_ELIGIBLE', refused, { blocked: true });
      const pickup = c.geocoder.byId(data.pickupPlaceId);
      const dropoff = data.dropoffPlaceId ? c.geocoder.byId(data.dropoffPlaceId) : undefined;
      if (!pickup) throw new DomainError('VALIDATION', 'Choose where the job starts.');
      if (data.serviceId === 'freight' && !dropoff) throw new DomainError('VALIDATION', 'Choose where the load is going.');
      if (data.serviceId !== 'task' && data.items.length === 0) throw new DomainError('VALIDATION', 'Add at least one item.');
      if (new Date(data.collectionAt).getTime() < c.now().getTime()) throw new DomainError('VALIDATION', 'Choose a time in the future.');
      const row: ServiceRequest = {
        id: c.newId('req'), ref: `RQ-${100 + c.store.list('requests').length + 1}`, customerId: actor.userId, serviceId: data.serviceId, title: data.title, description: data.description,
        pickup, dropoff, items: data.items, collectionAt: new Date(data.collectionAt).toISOString(), details: data.details, state: 'open', createdAt: c.iso(),
      };
      vehicleFor(row); // Throws now, not after the customer has waited, if nothing on the platform can carry it.
      c.store.transaction(() => {
        c.store.insert('requests', row);
        c.audit(actor.userId, 'customer', 'request.created', row.id, { service: row.serviceId });
      });
      return row;
    },
    listMyRequests(actor: Actor) {
      c.requireRole(actor, 'customer');
      return c.store
        .list('requests', (r) => r.customerId === actor.userId)
        .map((request) => ({
          request,
          offers: c.store.list('providerOffers', (o) => o.requestId === request.id && o.state !== 'withdrawn').sort((a, b) => a.amount - b.amount).map((o) => {
            const d = o.providerKind === 'driver' ? c.store.get('drivers', o.providerId) : undefined;
            return { ...o, rating: d?.ratingCount ? d.ratingTotal / d.ratingCount : null, completed: c.store.list('jobs', (j) => (j.driverId === o.providerId || j.providerBusinessId === o.providerId) && j.state === 'CLOSED').length };
          }),
        }))
        .sort((a, b) => b.request.createdAt.localeCompare(a.request.createdAt));
    },
    withdrawRequest(actor: Actor, input: Input<'ref'>) {
      c.requireRole(actor, 'customer');
      const { id } = c.parse('ref', input);
      return c.store.transaction(() => {
        const r = c.store.get('requests', id);
        if (r?.customerId !== actor.userId) throw new DomainError('NOT_FOUND', 'Request not found.');
        if (r.state !== 'open') throw new DomainError('CONFLICT', 'This request is no longer open.');
        c.store.update('requests', { ...r, state: 'withdrawn' });
        return { ok: true as const };
      });
    },

    /** Open work a provider can price. Customer names and contact details stay hidden until an offer is accepted. */
    /** Operations view of every request, open or not. */
    adminListRequests(actor: Actor) {
      c.requireRole(actor, 'admin');
      return c.store.list('requests').map((request) => ({ request, customerName: c.store.get('users', request.customerId)?.name ?? 'Closed account', offers: c.store.list('providerOffers', (o) => o.requestId === request.id && o.state === 'open').length })).sort((a, b) => b.request.createdAt.localeCompare(a.request.createdAt));
    },
    listMarketplace(actor: Actor) {
      const p = provider(actor);
      return c.store
        .list('requests', (r) => r.state === 'open' && r.customerId !== actor.userId)
        .filter((r) => r.serviceId === 'task' || vehicleRank(vehicleFor(r)) <= p.rank)
        .filter((r) => r.serviceId !== 'storage' || p.kind === 'business')
        .map((r) => ({ request: { ...r, customerId: '', details: r.details && { ...r.details, pickupContact: undefined, dropoffContact: undefined } }, vehicle: vehicleFor(r), load: load(r), feeBasisPoints: c.rateCard().rules.platformFeeBasisPoints, offers: c.store.list('providerOffers', (o) => o.requestId === r.id && o.state === 'open').length, mine: c.store.list('providerOffers', (o) => o.requestId === r.id && o.providerId === p.id && o.state === 'open')[0] }))
        .sort((a, b) => b.request.createdAt.localeCompare(a.request.createdAt));
    },
    sendOffer(actor: Actor, input: Input<'offer'>) {
      const p = provider(actor);
      const data = c.parse('offer', input);
      return c.store.transaction(() => {
        const r = c.store.get('requests', data.requestId);
        if (!r || r.state !== 'open') throw new DomainError('CONFLICT', 'This request is no longer open.');
        if (r.customerId === actor.userId) throw new DomainError('FORBIDDEN', 'You cannot price your own request.');
        if (r.serviceId === 'storage') {
          const site = data.siteId ? c.store.get('storageSites', data.siteId) : undefined;
          if (site?.businessId !== p.id) throw new DomainError('VALIDATION', 'Choose which of your storage sites this is for.');
          const used = c.store.list('storedItems', (x) => x.siteId === site.id && x.state !== 'returned').reduce((n, x) => n + sizeLoad([x]).m3, 0);
          if (used + load(r).m3 > site.capacityM3) throw new DomainError('CONFLICT', `${site.name} does not have room for this.`);
        }
        const mine = c.store.list('providerOffers', (o) => o.requestId === r.id && o.providerId === p.id && o.state === 'open')[0];
        const row = { id: mine?.id ?? c.newId('off'), requestId: r.id, providerId: p.id, providerKind: p.kind, providerName: p.name, amount: data.amount, note: data.note, siteId: data.siteId, state: 'open' as const, createdAt: c.iso() };
        if (mine) c.store.update('providerOffers', row);
        else c.store.insert('providerOffers', row);
        c.notify(r.customerId, 'New offer', `${p.name} sent a price for “${r.title}”.`);
        return row;
      });
    },
    /** Accepting an offer creates a normal job at the agreed price, so tracking, proof and payment work the same way. */
    acceptProviderOffer(actor: Actor, input: Input<'ref'>) {
      c.requireRole(actor, 'customer');
      const { id } = c.parse('ref', input);
      return c.store.transaction(() => {
        const offer = c.store.get('providerOffers', id);
        const r = offer && c.store.get('requests', offer.requestId);
        if (!offer || !r || r.customerId !== actor.userId) throw new DomainError('NOT_FOUND', 'Offer not found.');
        if (r.state !== 'open' || offer.state !== 'open') throw new DomainError('CONFLICT', 'This offer is no longer open.');
        if (new Date(r.collectionAt).getTime() < c.now().getTime()) throw new DomainError('EXPIRED', 'The date on this request has passed. Post it again with a new date.');
        const site = offer.siteId ? c.store.get('storageSites', offer.siteId) : undefined;
        const dropoff = site ? { ...site.place, label: site.name } : r.dropoff ?? r.pickup;
        const def = c.service(r.serviceId)!;
        const quote: Quote = {
          id: c.newId('qte'), customerId: actor.userId, serviceId: r.serviceId, pickup: r.pickup, dropoff, items: r.items.length ? r.items : [{ description: r.title, size: 'small', quantity: 1 }],
          urgency: 'standard', stairsFlights: 0, insurance: false, collectionAt: r.collectionAt, details: { ...r.details, notes: [r.description, r.details?.notes].filter(Boolean).join('\n') },
          route: r.serviceId === 'task' ? { distanceKm: 0, durationMin: Math.round((r.details?.taskHours ?? 1) * 60), method: 'haversine-road-factor' } : c.routes.estimate([r.pickup, dropoff]),
          price: priceFromOffer(offer.amount, `${def.name}, agreed with ${offer.providerName}`, vehicleFor(r), load(r), c.rateCard().rules), createdAt: c.iso(), expiresAt: new Date(c.now().getTime() + 30 * 60_000).toISOString(),
        };
        c.store.insert('quotes', quote);
        const job = c.createJob(actor, quote, { requestId: r.id, storageSiteId: offer.siteId, ...(offer.providerKind === 'driver' ? { preassignedTo: offer.providerId } : { providerBusinessId: offer.providerId }) });
        c.store.update('requests', { ...r, state: 'accepted', jobId: job.id });
        for (const o of c.store.list('providerOffers', (x) => x.requestId === r.id && x.state === 'open')) {
          c.store.update('providerOffers', { ...o, state: o.id === id ? 'accepted' : 'declined' });
          if (o.providerKind === 'driver') c.notify(o.providerId, o.id === id ? 'Your offer was accepted' : 'Offer not chosen', `“${r.title}”`, o.id === id ? job.ref : undefined);
        }
        return job;
      });
    },

    listStoredItems(actor: Actor) {
      c.requireRole(actor, 'customer');
      return c.store.list('storedItems', (x) => x.customerId === actor.userId && x.state !== 'returned').map((x) => ({ ...x, site: c.store.get('storageSites', x.siteId)! }));
    },
    /** Marks stored items as coming home on a delivery the customer has already booked. */
    linkRetrieval(actor: Actor, input: { jobId: string; itemIds: string[] }) {
      c.requireRole(actor, 'customer');
      const job = c.getJobOr404(c.parse('jobRef', input).jobId);
      if (!c.ownsJob(actor, job)) throw new DomainError('NOT_FOUND', 'Job not found.');
      return c.store.transaction(() => {
        for (const id of (Array.isArray(input.itemIds) ? input.itemIds : []).slice(0, 100)) {
          const x = c.store.get('storedItems', String(id));
          if (x?.customerId === actor.userId && x.state === 'stored') c.store.update('storedItems', { ...x, state: 'returning', returnJobId: job.id });
        }
        return { ok: true as const };
      });
    },
  };
};
