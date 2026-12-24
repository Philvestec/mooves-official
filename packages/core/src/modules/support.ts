import type { Ctx } from '../context';
import { DomainError } from '../errors';
import { formatGBP } from '../money';
import { priceJob } from '../pricing';
import type { Input } from '../schemas';
import type { Actor, Job, Ticket } from '../types';
import { ACTIVE_DRIVER_STATES, FREE_CANCELLATION_STATES } from '../workflow';

export const DISPUTE_WINDOW_DAYS = 14;

/** Job chat, support tickets, disputes, on-the-day changes and rescheduling. */
export const supportModule = (c: Ctx) => {
  const chatAccess = (actor: Actor, job: Job) => {
    c.requireUser(actor);
    if (actor.role === 'admin' || c.operatesJob(actor, job)) return;
    if (actor.role === 'driver' ? job.driverId !== actor.userId : !c.ownsJob(actor, job)) throw new DomainError('NOT_FOUND', 'Job not found.');
  };
  const ticketFor = (actor: Actor, id: string): Ticket => {
    const t = c.store.get('tickets', id);
    if (!t || (actor.role !== 'admin' && t.openedBy !== actor.userId)) throw new DomainError('NOT_FOUND', 'Conversation not found.');
    return t;
  };

  return {
    listMessages(actor: Actor, input: Input<'jobRef'>) {
      const job = c.getJobOr404(c.parse('jobRef', input).jobId);
      chatAccess(actor, job);
      return c.store.list('messages', (m) => m.jobId === job.id).sort((a, b) => a.at.localeCompare(b.at));
    },
    sendMessage(actor: Actor, input: Input<'message'>) {
      const data = c.parse('message', input);
      return c.store.transaction(() => {
        const job = c.getJobOr404(data.jobId);
        chatAccess(actor, job);
        if (!job.driverId) throw new DomainError('CONFLICT', 'You can message once a driver has the job.');
        if (actor.role !== 'admin' && !ACTIVE_DRIVER_STATES.includes(job.state)) throw new DomainError('CONFLICT', 'This chat closed with the job. Contact support instead.');
        const user = c.requireUser(actor);
        const row = { id: c.newId('msg'), jobId: job.id, senderId: user.id, senderRole: actor.role, senderName: user.name, body: data.body, at: c.iso() };
        c.store.insert('messages', row);
        for (const to of [job.customerId, job.driverId]) if (to !== user.id) c.notify(to, `Message from ${user.name}`, data.body.slice(0, 120), job.ref);
        return row;
      });
    },

    openTicket(actor: Actor, input: Input<'ticket'>): Ticket {
      const user = c.requireUser(actor);
      const data = c.parse('ticket', input);
      return c.store.transaction(() => {
        const job = data.jobId ? c.getJobOr404(data.jobId) : undefined;
        if (job) chatAccess(actor, job);
        if (data.kind === 'dispute') {
          if (!job || !c.ownsJob(actor, job)) throw new DomainError('VALIDATION', 'Choose the job this is about.');
          const age = c.now().getTime() - new Date(job.updatedAt).getTime();
          if (job.state === 'CLOSED' && age > DISPUTE_WINDOW_DAYS * 86_400_000) throw new DomainError('EXPIRED', `Problems need reporting within ${DISPUTE_WINDOW_DAYS} days. Contact support for help.`);
          c.transition(job, 'DISPUTED', actor.userId, actor.role, data.category);
        }
        if (data.kind === 'incident' && actor.role !== 'driver') throw new DomainError('FORBIDDEN', 'Only drivers report incidents.');
        const t: Ticket = {
          id: c.newId('tkt'), ref: `HELP-${100 + c.store.list('tickets').length + 1}`, kind: data.kind, category: data.category, openedBy: user.id, openedByName: user.name, role: actor.role,
          jobId: job?.id, jobRef: job?.ref, state: 'open', messages: [{ by: user.name, staff: false, body: data.body, at: c.iso() }], photos: data.photos, createdAt: c.iso(), updatedAt: c.iso(),
        };
        c.store.insert('tickets', t);
        c.audit(user.id, actor.role, `ticket.${data.kind}_opened`, t.id, { category: data.category });
        return t;
      });
    },
    listTickets(actor: Actor) {
      c.requireUser(actor);
      return c.store.list('tickets', (t) => actor.role === 'admin' || (t.openedBy === actor.userId && t.role === actor.role)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    replyTicket(actor: Actor, input: Input<'ticketReply'>): Ticket {
      const user = c.requireUser(actor);
      const data = c.parse('ticketReply', input);
      return c.store.transaction(() => {
        const t = ticketFor(actor, data.id);
        const staff = actor.role === 'admin';
        if (t.state === 'resolved' && staff) throw new DomainError('CONFLICT', 'This conversation is resolved.');
        const next: Ticket = { ...t, state: staff ? 'answered' : 'open', messages: [...t.messages, { by: staff ? 'Mooves support' : user.name, staff, body: data.body, at: c.iso() }], updatedAt: c.iso() };
        c.store.update('tickets', next);
        if (staff) c.notify(t.openedBy, 'Support replied', data.body.slice(0, 120), t.jobRef);
        return next;
      });
    },
    /** Closes a ticket. For a dispute this also decides the money: no refund, part or all. */
    resolveTicket(actor: Actor, input: Input<'resolveTicket'>): Ticket {
      c.requireRole(actor, 'admin');
      const data = c.parse('resolveTicket', input);
      return c.store.transaction(() => {
        const t = ticketFor(actor, data.id);
        if (t.state === 'resolved') throw new DomainError('CONFLICT', 'This conversation is already resolved.');
        if (data.refund > 0) {
          if (!t.jobId) throw new DomainError('VALIDATION', 'Refunds need a linked job.');
          c.refund(actor, t.jobId, data.refund, data.note);
        }
        const job = t.jobId ? c.getJobOr404(t.jobId) : undefined;
        if (t.kind === 'dispute' && job?.state === 'DISPUTED') c.transition(job, 'CLOSED', actor.userId, 'admin', data.note);
        const next: Ticket = {
          ...t, state: 'resolved', outcome: { note: data.note, refund: data.refund, at: c.iso() }, updatedAt: c.iso(),
          messages: [...t.messages, { by: 'Mooves support', staff: true, body: data.refund ? `${data.note} We have refunded ${formatGBP(data.refund)}.` : data.note, at: c.iso() }],
        };
        c.store.update('tickets', next);
        c.notify(t.openedBy, 'Support resolved your request', data.note.slice(0, 160), t.jobRef);
        c.audit(actor.userId, 'admin', 'ticket.resolved', t.id, { refund: data.refund });
        return next;
      });
    },

    rescheduleJob(actor: Actor, input: Input<'reschedule'>): Job {
      c.requireShipper(actor);
      const data = c.parse('reschedule', input);
      return c.store.transaction(() => {
        let job = c.getJobOr404(data.jobId);
        if (!c.ownsJob(actor, job)) throw new DomainError('NOT_FOUND', 'Job not found.');
        if (!FREE_CANCELLATION_STATES.includes(job.state) && job.state !== 'ASSIGNED') throw new DomainError('CONFLICT', 'The driver has already set off, so the time cannot change. Message them or contact support.');
        const quote = c.store.get('quotes', job.quoteId)!;
        const fixed = job.price.lines.some((l) => l.code === 'offer');
        const fresh = fixed ? undefined : c.buildQuote(actor, { serviceId: job.serviceId, pickupPlaceId: job.pickup.id, dropoffPlaceId: job.serviceId === 'waste_removal' ? undefined : job.dropoff.id, items: job.items, details: job.details, urgency: quote.urgency, stairsFlights: quote.stairsFlights, insurance: quote.insurance, collectionAt: data.collectionAt });
        if (fresh && fresh.price.total !== job.price.total)
          throw new DomainError('CONFLICT', `That time costs ${formatGBP(fresh.price.total)} instead of ${formatGBP(job.price.total)}. Pick a time at the same rate, or cancel free and book again.`);
        if (new Date(data.collectionAt).getTime() < c.now().getTime()) throw new DomainError('VALIDATION', 'Collection time is in the past.');
        const old = job.driverId;
        job = { ...job, collectionAt: new Date(data.collectionAt).toISOString() };
        c.store.update('jobs', job);
        if (old && job.state === 'ASSIGNED') {
          // The driver agreed to the old time, so the job goes back out rather than binding them to a new one.
          c.notify(old, 'Job rescheduled', `${job.ref} moved to a new time and has been released from your list.`, job.ref);
          job = c.transition({ ...job, driverId: undefined, preassignedTo: undefined, offeredTo: [] }, 'REASSIGNMENT_REQUIRED', 'system', 'system', 'Customer changed the time');
          job = c.dispatch(c.transition(job, 'SEARCHING', 'system', 'system'));
        }
        c.audit(actor.userId, actor.role, 'job.rescheduled', job.id, { to: job.collectionAt });
        return job;
      });
    },

    /** Driver found more than was booked. The rate card prices it; the customer must approve before it moves. */
    proposeChange(actor: Actor, input: Input<'proposeChange'>) {
      c.requireRole(actor, 'driver');
      const data = c.parse('proposeChange', input);
      return c.store.transaction(() => {
        const job = c.getJobOr404(data.jobId);
        if (job.driverId !== actor.userId) throw new DomainError('NOT_FOUND', 'Job not found.');
        if (job.state !== 'ARRIVED') throw new DomainError('CONFLICT', 'You can request extra items once you are at the pickup.');
        if (job.change?.state === 'pending') throw new DomainError('CONFLICT', 'The customer has not answered your last request yet.');
        const quote = c.store.get('quotes', job.quoteId)!;
        const def = c.service(job.serviceId);
        if (!def || def.availability !== 'live') throw new DomainError('CONFLICT', 'This job has an agreed price. Ask support to change it.');
        const card = c.rateCard();
        const base = { service: def, route: job.route, urgency: quote.urgency, stairsFlights: quote.stairsFlights, insurance: quote.insurance, collectionHour: 12, carryMetres: (job.details?.pickupAccess?.parkingMetres ?? 0) + (job.details?.dropoffAccess?.parkingMetres ?? 0), packing: job.details?.packing, dismantling: job.details?.dismantling, crew: job.details?.crew };
        const items = [...job.items, ...data.items];
        const price = priceJob({ ...base, items }, card.rules, card.version);
        const vehicle = c.getDriverOr404(actor.userId).vehicle;
        if (vehicle && (vehicle.maxM3 < price.loadM3 || vehicle.maxKg < price.loadKg)) throw new DomainError('NOT_ELIGIBLE', 'That will not fit your vehicle. Ask the customer to book the extra items separately.');
        const before = priceJob({ ...base, items: job.items }, card.rules, card.version);
        const add = (k: 'subtotal' | 'vat' | 'total' | 'driverEarnings' | 'platformFee' | 'insurancePremium') => job.price[k] + Math.max(0, price[k] - before[k]);
        const subtotal = add('subtotal');
        const insurancePremium = add('insurancePremium');
        const platformFee = add('platformFee');
        const vat = add('vat');
        const lines = [...job.price.lines, { code: 'change', label: `Added on the day: ${data.items.map((i) => `${i.quantity} × ${i.description}`).join(', ')}`, amount: subtotal - job.price.subtotal }];
        const next = { ...price, lines, subtotal, vat, total: subtotal + vat, platformFee, insurancePremium, driverEarnings: subtotal - insurancePremium - platformFee };
        const change = { id: c.newId('chg'), items: data.items, reason: data.reason, price: next, difference: next.total - job.price.total, state: 'pending' as const, createdAt: c.iso() };
        c.store.update('jobs', { ...job, change, version: job.version + 1 });
        c.notify(job.customerId, 'Your driver found extra items', `Approve ${formatGBP(change.difference)} more, or decline and only the booked items will go.`, job.ref);
        c.audit(actor.userId, 'driver', 'job.change_proposed', job.id, { difference: change.difference });
        return change;
      });
    },
    decideChange(actor: Actor, input: Input<'decideChange'>): Job {
      c.requireShipper(actor);
      const data = c.parse('decideChange', input);
      return c.store.transaction(() => {
        const job = c.getJobOr404(data.jobId);
        if (!c.ownsJob(actor, job)) throw new DomainError('NOT_FOUND', 'Job not found.');
        if (job.change?.state !== 'pending') throw new DomainError('CONFLICT', 'There is nothing waiting for your answer.');
        const change = { ...job.change, state: data.approve ? ('approved' as const) : ('declined' as const), decidedAt: c.iso() };
        let next: Job = { ...job, change, version: job.version + 1 };
        if (data.approve) {
          if (change.difference > 0) {
            const payment = c.store.get('payments', job.paymentId!)!;
            // Use the card that paid for the job unless the customer picks another.
            const same = c.store.list('paymentMethods', (m) => m.ownerId === c.payerId(actor) && `${m.brand} ending ${m.last4}` === payment.method)[0];
            const card = c.savedMethod(actor, data.paymentMethodId ?? same?.id);
            const auth = c.processor.authorise({ amount: change.difference, paymentMethod: card.token, idempotencyKey: `${change.id}:${card.id}` });
            if (!auth.ok) throw new DomainError('PAYMENT_FAILED', auth.reason);
            c.store.update('payments', { ...payment, amount: payment.amount + change.difference, processingFee: payment.processingFee + auth.processingFee, extras: [...(payment.extras ?? []), { ref: auth.reference, amount: change.difference }], updatedAt: c.iso() });
          }
          next = { ...next, items: [...job.items, ...change.items], price: change.price };
        }
        c.store.update('jobs', next);
        c.notify(job.driverId!, data.approve ? 'Extra items approved' : 'Extra items declined', data.approve ? 'Load the extra items. Your pay has gone up.' : 'Load only what was booked.', job.ref);
        c.audit(actor.userId, actor.role, `job.change_${change.state}`, job.id, { difference: change.difference });
        return next;
      });
    },
  };
};
