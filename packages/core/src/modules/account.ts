import type { Ctx } from '../context';
import { DomainError } from '../errors';
import type { Input } from '../schemas';
import type { Actor } from '../types';
import { TERMINAL_STATES } from '../workflow';

/** Profile, saved addresses, cards, notifications and account closure. */
export const accountModule = (c: Ctx) => ({
  updateProfile(actor: Actor, input: Input<'profile'>) {
    const user = c.requireUser(actor);
    const data = c.parse('profile', input);
    return c.store.transaction(() => {
      const next = { ...user, name: data.name, phone: data.phone || undefined, preferences: { marketing: data.marketing, jobUpdates: data.jobUpdates } };
      c.store.update('users', next);
      c.audit(actor.userId, actor.role, 'user.profile_updated', user.id);
      return next;
    });
  },

  closeAccount(actor: Actor, input: Input<'closeAccount'>) {
    const user = c.requireUser(actor);
    c.parse('closeAccount', input);
    return c.store.transaction(() => {
      const live = c.store.list('jobs', (j) => (j.customerId === user.id || j.driverId === user.id) && !TERMINAL_STATES.includes(j.state));
      if (live.length) throw new DomainError('CONFLICT', `You still have ${live.length} job${live.length === 1 ? '' : 's'} in progress. Finish or cancel first.`);
      if (user.roles.includes('driver')) {
        const d = c.getDriverOr404(user.id);
        c.store.update('drivers', { ...d, online: false, status: 'suspended', location: undefined, updatedAt: c.iso() });
      }
      for (const a of c.store.list('addresses', (x) => x.userId === user.id)) c.store.remove('addresses', a.id);
      for (const m of c.store.list('paymentMethods', (x) => x.ownerId === user.id)) c.store.remove('paymentMethods', m.id);
      // Jobs, payments and ledger rows are kept: they are financial records.
      c.store.update('users', { ...user, status: 'closed', phone: undefined, closedAt: c.iso() });
      c.audit(actor.userId, actor.role, 'user.account_closed', user.id);
      return { ok: true as const };
    });
  },

  listAddresses: (actor: Actor) => (c.requireUser(actor), c.store.list('addresses', (a) => a.userId === actor.userId)),
  saveAddress(actor: Actor, input: Input<'address'>) {
    c.requireUser(actor);
    const data = c.parse('address', input);
    const place = c.geocoder.byId(data.placeId);
    if (!place) throw new DomainError('VALIDATION', 'Choose a place from the list.');
    return c.store.transaction(() => {
      const same = c.store.list('addresses', (a) => a.userId === actor.userId && a.label.toLowerCase() === data.label.toLowerCase())[0];
      const row = { id: same?.id ?? c.newId('adr'), userId: actor.userId, label: data.label, place, detail: data.detail, access: data.access };
      if (same) c.store.update('addresses', row);
      else c.store.insert('addresses', row);
      return row;
    });
  },
  removeAddress(actor: Actor, input: Input<'ref'>) {
    c.requireUser(actor);
    const { id } = c.parse('ref', input);
    if (c.store.get('addresses', id)?.userId !== actor.userId) throw new DomainError('NOT_FOUND', 'Address not found.');
    c.store.transaction(() => c.store.remove('addresses', id));
    return { ok: true as const };
  },

  /** The token never leaves the platform. */
  listPaymentMethods: (actor: Actor) => {
    c.requireUser(actor);
    return c.store.list('paymentMethods', (m) => m.ownerId === c.payerId(actor)).map(({ token: _token, ...m }) => m);
  },
  addPaymentMethod(actor: Actor, input: Input<'card'>) {
    c.requireUser(actor);
    const data = c.parse('card', input);
    const t = c.processor.tokenise(data.cardNumber);
    if (!t.ok) throw new DomainError('PAYMENT_FAILED', t.reason);
    return c.store.transaction(() => {
      const ownerId = c.payerId(actor);
      const mine = c.store.list('paymentMethods', (m) => m.ownerId === ownerId);
      if (mine.some((m) => m.last4 === t.last4)) throw new DomainError('CONFLICT', 'That card is already saved.');
      const row = { id: c.newId('pm'), ownerId, brand: t.brand, last4: t.last4, token: t.token, isDefault: mine.length === 0, createdAt: c.iso() };
      c.store.insert('paymentMethods', row);
      c.audit(actor.userId, actor.role, 'payment_method.added', row.id, { last4: t.last4 });
      const { token: _token, ...safe } = row;
      return safe;
    });
  },
  makeDefaultPaymentMethod(actor: Actor, input: Input<'ref'>) {
    c.requireUser(actor);
    const { id } = c.parse('ref', input);
    return c.store.transaction(() => {
      c.savedMethod(actor, id);
      for (const m of c.store.list('paymentMethods', (x) => x.ownerId === c.payerId(actor))) c.store.update('paymentMethods', { ...m, isDefault: m.id === id });
      return { ok: true as const };
    });
  },
  removePaymentMethod(actor: Actor, input: Input<'ref'>) {
    c.requireUser(actor);
    const { id } = c.parse('ref', input);
    return c.store.transaction(() => {
      const gone = c.savedMethod(actor, id);
      c.store.remove('paymentMethods', id);
      const next = c.store.list('paymentMethods', (x) => x.ownerId === gone.ownerId)[0];
      if (gone.isDefault && next) c.store.update('paymentMethods', { ...next, isDefault: true });
      return { ok: true as const };
    });
  },
  listTransactions(actor: Actor) {
    c.requireUser(actor);
    return c.store
      .list('payments', (p) => c.ownsJob(actor, c.getJobOr404(p.jobId)))
      .map((p) => {
        const job = c.getJobOr404(p.jobId);
        return { id: p.id, ref: job.ref, serviceId: job.serviceId, amount: p.amount, refunded: p.refunded, state: p.state, method: p.method, at: p.createdAt, mode: p.processorMode };
      })
      .sort((a, b) => b.at.localeCompare(a.at));
  },

  listNotifications: (actor: Actor) => (c.requireUser(actor), c.store.list('notifications', (n) => n.userId === actor.userId).sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id)).slice(0, 60)),
  markNotificationsRead(actor: Actor) {
    c.requireUser(actor);
    c.store.transaction(() => {
      for (const n of c.store.list('notifications', (x) => x.userId === actor.userId && !x.readAt)) c.store.update('notifications', { ...n, readAt: c.iso() });
    });
    return { ok: true as const };
  },

  addExpense(actor: Actor, input: Input<'expense'>) {
    c.requireRole(actor, 'driver');
    const data = c.parse('expense', input);
    if (data.on > c.iso().slice(0, 10)) throw new DomainError('VALIDATION', 'Expenses cannot be dated in the future.');
    return c.store.transaction(() => {
      const row = { id: c.newId('exp'), driverId: actor.userId, ...data, createdAt: c.iso() };
      c.store.insert('expenses', row);
      return row;
    });
  },
  removeExpense(actor: Actor, input: Input<'ref'>) {
    c.requireRole(actor, 'driver');
    const { id } = c.parse('ref', input);
    if (c.store.get('expenses', id)?.driverId !== actor.userId) throw new DomainError('NOT_FOUND', 'Expense not found.');
    c.store.transaction(() => c.store.remove('expenses', id));
    return { ok: true as const };
  },
});
