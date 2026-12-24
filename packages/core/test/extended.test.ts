import { describe, expect, it } from 'vitest';
import { SANDBOX_CARDS, type Actor } from '../src';
import { setup } from './helpers';

const kit = () => {
  const t = setup();
  const at = (h: number) => new Date(Date.parse('2026-12-21T10:00:00Z') + h * 3600_000).toISOString();
  const pickupProof = [{ kind: 'pickup_photo' as const, note: 'ok' }, { kind: 'item_condition' as const, note: 'ok' }];
  const card = (a: Actor) => t.platform.addPaymentMethod(a, { cardNumber: SANDBOX_CARDS.success }).id;
  const toPickup = (d: Actor, jobId: string) => {
    t.platform.advanceJob(d, { jobId, to: 'DRIVER_EN_ROUTE' });
    t.platform.advanceJob(d, { jobId, to: 'ARRIVED' });
  };
  const finish = (d: Actor, jobId: string) => {
    t.platform.advanceJob(d, { jobId, to: 'PICKED_UP', code: '1234', evidence: pickupProof });
    t.platform.advanceJob(d, { jobId, to: 'IN_TRANSIT' });
    t.platform.advanceJob(d, { jobId, to: 'DESTINATION_ARRIVAL' });
    return t.platform.advanceJob(d, { jobId, to: 'DELIVERED', code: '1234', evidence: [{ kind: 'delivery_photo', note: 'ok' }] });
  };
  const complete = (d: Actor) => {
    const { job } = t.bookAndPay();
    t.platform.acceptOffer(d, { jobId: job.id });
    toPickup(d, job.id);
    finish(d, job.id);
    return job;
  };
  const business = (email = 'bea@biz.test', operates = true) => {
    const user = t.platform.registerUser({ email, name: 'Bea Owner', role: 'business' });
    const actor: Actor = { userId: user.id, role: 'business' };
    t.platform.createBusiness(actor, { name: `Org ${email}`, billingEmail: email, placeId: 'bank', operates });
    return actor;
  };
  return { ...t, at, card, toPickup, finish, complete, business };
};

describe('quotes that hold on the day', () => {
  it('prices access up front, and a lift removes the stairs charge', () => {
    const t = kit();
    const price = (lift: boolean) => t.quote('bulky_item', { details: { pickupAccess: { floor: 3, lift, parkingMetres: 45 }, dismantling: 1 } }).price;
    expect(price(false).lines.map((l) => l.code)).toEqual(expect.arrayContaining(['stairs', 'carry', 'dismantling']));
    expect(price(true).lines.map((l) => l.code)).not.toContain('stairs');
  });
  it('blocks hazardous items at quote time', () => expect(() => kit().quote('waste_removal', { items: [{ description: 'asbestos sheets', size: 'large', quantity: 1 }] })).toThrow(/licensed/));
  it('prices waste without asking the customer for a disposal site', () => {
    const q = kit().quote('waste_removal', { dropoffPlaceId: undefined });
    expect(q.dropoff.label).toMatch(/Authorised site/);
  });
  it('saves nothing when only estimating', () => {
    const t = kit();
    const e = t.platform.getEstimate(t.customer, { serviceId: 'parcel', pickupPlaceId: 'soho', dropoffPlaceId: 'bank', items: [{ description: 'Box', size: 'small', quantity: 1 }], collectionAt: t.at(1) });
    expect(e.totals.priority).toBeGreaterThan(e.totals.standard);
    expect(t.store.list('quotes')).toHaveLength(0);
  });
  it('charges for extra items only after the customer approves, and refunds across both authorisations', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev');
    t.card(t.customer);
    const { job } = t.bookAndPay();
    t.platform.acceptOffer(d, { jobId: job.id });
    expect(() => t.platform.proposeChange(d, { jobId: job.id, items: [{ description: 'Lamp', size: 'small', quantity: 1 }], reason: 'Not listed' })).toThrow(/at the pickup/);
    t.toPickup(d, job.id);
    const change = t.platform.proposeChange(d, { jobId: job.id, items: [{ description: 'Armchair', size: 'medium', quantity: 6 }], reason: 'Not on the list' });
    expect(change.difference).toBeGreaterThan(0);
    expect(() => t.finish(d, job.id)).toThrow(/Wait for the customer/);
    const after = t.platform.decideChange(t.customer, { jobId: job.id, approve: true });
    expect(after.price.total).toBe(job.price.total + change.difference);
    t.finish(d, job.id);
    t.platform.refundJob(t.admin, { jobId: job.id, amount: after.price.total, reason: 'Goodwill refund' });
    const { trialBalance: tb } = t.platform.ledger(t.admin);
    expect(tb.balanced).toBe(true);
    expect(t.store.get('jobs', job.id)!.state).toBe('REFUNDED');
  });
  it('declining extra items leaves the price alone', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev');
    const { job } = t.bookAndPay();
    t.platform.acceptOffer(d, { jobId: job.id });
    t.toPickup(d, job.id);
    t.platform.proposeChange(d, { jobId: job.id, items: [{ description: 'Armchair', size: 'medium', quantity: 6 }], reason: 'Not on the list' });
    expect(t.platform.decideChange(t.customer, { jobId: job.id, approve: false }).price.total).toBe(job.price.total);
    expect(t.finish(d, job.id).state).toBe('CLOSED');
  });
});

describe('scheduling and dispatch', () => {
  it('lets a driver hold jobs at different times but work one at a time', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev');
    const book = (h: number) => {
      const q = t.quote('bulky_item', { collectionAt: t.at(h) });
      const j = t.platform.confirmBooking(t.customer, { quoteId: q.id, idempotencyKey: `k-${q.id}-x` });
      return t.platform.authorisePayment(t.customer, { jobId: j.id, cardNumber: SANDBOX_CARDS.success, idempotencyKey: `p-${j.id}-x` }).job;
    };
    const [a, b] = [book(2), book(30)];
    t.platform.acceptOffer(d, { jobId: a.id });
    t.platform.acceptOffer(d, { jobId: b.id });
    t.platform.advanceJob(d, { jobId: a.id, to: 'DRIVER_EN_ROUTE' });
    expect(() => t.platform.advanceJob(d, { jobId: b.id, to: 'DRIVER_EN_ROUTE' })).toThrow(/Finish/);
  });
  it('renews unanswered offers and withdraws them when nobody is left', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev');
    const { job } = t.bookAndPay();
    t.tick(91_000);
    expect(t.platform.listOffers(d)[0]!.job.offerRound).toBe(2);
    t.platform.setAvailability(d, { online: false });
    t.tick(91_000);
    t.platform.listOffers(d);
    expect(t.store.get('jobs', job.id)!.state).toBe('SEARCHING');
  });
  it('hides contact details until the job is accepted', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev');
    const q = t.quote('bulky_item', { details: { pickupContact: { name: 'Ann Lee', phone: '020 7946 0000' } } });
    const j = t.platform.confirmBooking(t.customer, { quoteId: q.id, idempotencyKey: 'contact-key-1' });
    t.platform.authorisePayment(t.customer, { jobId: j.id, cardNumber: SANDBOX_CARDS.success, idempotencyKey: 'contact-pay-1' });
    expect(t.platform.listOffers(d)[0]!.job.details?.pickupContact).toBeUndefined();
    expect(t.platform.acceptOffer(d, { jobId: j.id }).details?.pickupContact?.name).toBe('Ann Lee');
  });
  it('stops offers when a document expires', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev');
    const p = t.store.get('drivers', d.userId)!;
    t.store.update('drivers', { ...p, documents: p.documents.map((x) => ({ ...x, expiresOn: '2026-12-01' })) });
    expect(t.bookAndPay().job.state).toBe('SEARCHING');
    expect(t.platform.adminAttention(t.admin).some((a) => a.id === `e-${d.userId}` && a.level === 'now')).toBe(true);
  });
  it('reschedules at the same rate, releases the driver and refuses a silent price rise', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev');
    const { job } = t.bookAndPay();
    t.platform.acceptOffer(d, { jobId: job.id });
    expect(() => t.platform.rescheduleJob(t.customer, { jobId: job.id, collectionAt: t.at(12) })).toThrow(/instead of/);
    const next = t.platform.rescheduleJob(t.customer, { jobId: job.id, collectionAt: t.at(26) });
    expect(next.state).toBe('OFFERED');
    expect(next.driverId).toBeUndefined();
  });
  it('assigns manually with a reason but never past a safety check', () => {
    const t = kit();
    const small = t.makeDriver('bike@test.dev', 'bike');
    const far = t.makeDriver('far@test.dev', 'small_van', 'croydon');
    const { job } = t.bookAndPay();
    expect(() => t.platform.adminAssign(t.admin, { jobId: job.id, driverId: small.userId, reason: 'Nobody else' })).toThrow(/vehicle too small/);
    expect(t.platform.adminAssign(t.admin, { jobId: job.id, driverId: far.userId, reason: 'Agreed by phone' }).state).toBe('ASSIGNED');
    expect(() => t.platform.adminAssign(t.customer, { jobId: job.id, driverId: far.userId, reason: 'Agreed by phone' })).toThrow();
  });
  it('recovers a failed pickup and a failed delivery', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev');
    const { job } = t.bookAndPay();
    t.platform.acceptOffer(d, { jobId: job.id });
    t.toPickup(d, job.id);
    t.platform.reportFailure(d, { jobId: job.id, reason: 'Nobody home' });
    expect(t.platform.resolveException(t.admin, { jobId: job.id, action: 'retry', reason: 'Customer is back' }).state).toBe('OFFERED');
    t.platform.acceptOffer(d, { jobId: job.id });
    t.toPickup(d, job.id);
    t.platform.reportFailure(d, { jobId: job.id, reason: 'Nobody home again' });
    t.platform.resolveException(t.admin, { jobId: job.id, action: 'cancel', reason: 'Customer unreachable' });
    expect(t.store.list('payments')[0]!.state).toBe('voided');
  });
});

describe('support, disputes and messages', () => {
  it('keeps job chat between the two parties and closes it with the job', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev');
    const other = t.makeDriver('eve@test.dev', 'bike');
    const { job } = t.bookAndPay();
    expect(() => t.platform.sendMessage(t.customer, { jobId: job.id, body: 'Hi' })).toThrow(/once a driver/);
    t.platform.acceptOffer(d, { jobId: job.id });
    t.platform.sendMessage(d, { jobId: job.id, body: 'On my way soon' });
    expect(t.platform.listMessages(t.customer, { jobId: job.id })).toHaveLength(1);
    expect(() => t.platform.listMessages(other, { jobId: job.id })).toThrow(/not found/);
    t.toPickup(d, job.id);
    t.finish(d, job.id);
    expect(() => t.platform.sendMessage(d, { jobId: job.id, body: 'Thanks' })).toThrow(/closed/);
  });
  it('takes a dispute to a part refund with a balanced ledger', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev');
    const job = t.complete(d);
    const ticket = t.platform.openTicket(t.customer, { kind: 'dispute', category: 'Damage', body: 'Scratch on the arm', jobId: job.id });
    expect(t.store.get('jobs', job.id)!.state).toBe('DISPUTED');
    expect(() => t.platform.resolveTicket(t.customer, { id: ticket.id, note: 'Give me money', refund: 100 })).toThrow();
    t.platform.replyTicket(t.admin, { id: ticket.id, body: 'Looking into it' });
    expect(t.platform.resolveTicket(t.admin, { id: ticket.id, note: 'Agreed part refund', refund: 2000 }).state).toBe('resolved');
    expect(t.store.get('jobs', job.id)!.state).toBe('CLOSED');
    expect(t.platform.ledger(t.admin).trialBalance.balanced).toBe(true);
  });
  it('does not accept a dispute long after the job', () => {
    const t = kit();
    const job = t.complete(t.makeDriver('dee@test.dev'));
    t.tick(15 * 86_400_000);
    expect(() => t.platform.openTicket(t.customer, { kind: 'dispute', category: 'Damage', body: 'Found a scratch', jobId: job.id })).toThrow(/14 days/);
  });
});

describe('account', () => {
  it('stores only a token and last four digits, and refuses real cards', () => {
    const t = kit();
    t.card(t.customer);
    expect(JSON.stringify(t.store.list('paymentMethods'))).not.toContain('4242424242424242');
    expect(JSON.stringify(t.platform.listPaymentMethods(t.customer))).not.toContain('token');
    expect(() => t.platform.addPaymentMethod(t.customer, { cardNumber: '5555555555554444' })).toThrow(/Never enter a real card/);
  });
  it('blocks closing with live jobs, then removes personal data and access', () => {
    const t = kit();
    t.platform.saveAddress(t.customer, { label: 'Home', placeId: 'soho' });
    const { job } = t.bookAndPay();
    expect(() => t.platform.closeAccount(t.customer, { confirm: 'CLOSE' })).toThrow(/in progress/);
    t.platform.cancelJob(t.customer, { jobId: job.id, reason: 'Leaving' });
    t.platform.closeAccount(t.customer, { confirm: 'CLOSE' });
    expect(t.store.list('addresses')).toHaveLength(0);
    expect(() => t.platform.listMyJobs(t.customer)).toThrow(/closed/);
  });
});

describe('marketplace', () => {
  it('runs a task from request to paid job at the agreed price', () => {
    const t = kit();
    const d = t.makeDriver('dee@test.dev', 'car');
    const r = t.platform.createRequest(t.customer, { serviceId: 'task', title: 'Build a wardrobe', description: 'Two-door flat pack wardrobe', pickupPlaceId: 'fulham', collectionAt: t.at(24), details: { taskHours: 2 } });
    expect(t.platform.listMarketplace(d)[0]!.request.customerId).toBe('');
    const o = t.platform.sendOffer(d, { requestId: r.id, amount: 6000, note: 'Own tools' });
    const job = t.platform.acceptProviderOffer(t.customer, { id: o.id });
    expect(job.price.total).toBe(6000);
    const paid = t.platform.authorisePayment(t.customer, { jobId: job.id, cardNumber: SANDBOX_CARDS.success, idempotencyKey: 'task-pay-1' });
    expect(paid.job).toMatchObject({ state: 'ASSIGNED', driverId: d.userId });
    t.toPickup(d, job.id);
    expect(t.platform.advanceJob(d, { jobId: job.id, to: 'PICKED_UP', code: '1234' }).state).toBe('DESTINATION_ARRIVAL');
    expect(t.platform.advanceJob(d, { jobId: job.id, to: 'DELIVERED', code: '1234', evidence: [{ kind: 'delivery_photo', note: 'Built' }] }).state).toBe('CLOSED');
    expect(t.platform.ledger(t.admin).trialBalance.balanced).toBe(true);
  });
  it('stores items through a business and brings them home', () => {
    const t = kit();
    const biz = t.business();
    const d = t.makeDriver('dee@test.dev');
    t.platform.inviteMember(biz, { email: 'dee@test.dev', teamRole: 'driver' });
    const site = t.platform.addStorageSite(biz, { name: 'Bank store', placeId: 'bank', capacityM3: 10 });
    const r = t.platform.createRequest(t.customer, { serviceId: 'storage', title: 'Store boxes', description: 'Ten boxes for 3 months', pickupPlaceId: 'soho', items: [{ description: 'Box', size: 'small', quantity: 10 }], collectionAt: t.at(24) });
    expect(t.platform.listMarketplace(d)).toHaveLength(0);
    const o = t.platform.sendOffer(biz, { requestId: r.id, amount: 9000, siteId: site.id });
    const job = t.platform.acceptProviderOffer(t.customer, { id: o.id });
    expect(t.platform.authorisePayment(t.customer, { jobId: job.id, cardNumber: SANDBOX_CARDS.success, idempotencyKey: 'store-pay-1' }).job.state).toBe('SEARCHING');
    expect(t.platform.listOffers(d)).toHaveLength(0);
    t.platform.assignFleetDriver(biz, { jobId: job.id, driverId: d.userId });
    t.toPickup(d, job.id);
    t.finish(d, job.id);
    const stored = t.platform.listStoredItems(t.customer);
    expect(stored[0]).toMatchObject({ quantity: 10, state: 'stored' });
    // The company is paid, not the driver.
    expect(t.platform.getBusiness(biz)!.payable).toBe(job.price.driverEarnings);
    expect(t.platform.driverEarnings(d).payableBalance).toBe(0);
    const back = t.bookAndPay().job;
    t.platform.linkRetrieval(t.customer, { jobId: back.id, itemIds: [stored[0]!.id] });
    t.platform.acceptOffer(d, { jobId: back.id });
    t.toPickup(d, back.id);
    t.finish(d, back.id);
    expect(t.platform.listStoredItems(t.customer)).toHaveLength(0);
  });
});

describe('business', () => {
  const csv = (rows: string) => `reference,service,pickup,dropoff,item,size,quantity,date,time\n${rows}`;
  it('previews a CSV, books only valid rows and spots references already booked', () => {
    const t = kit();
    const biz = t.business();
    const pm = t.card(biz);
    const file = csv('A1,parcel,Soho,Bank,Samples,small,1,2027-01-15,09:30\nA2,parcel,Nowhere,Bank,Box,small,1,2027-01-15,09:30');
    const rows = t.platform.previewBulk(biz, { csv: file });
    expect(rows.map((r) => r.errors.length)).toEqual([0, 1]);
    const input = { quoteIds: [rows[0]!.quoteId!], paymentMethodId: pm, idempotencyKey: 'bulk-key-1' };
    expect(t.platform.bookBulk(biz, input)).toMatchObject({ booked: 1, failed: 0 });
    expect(t.platform.bookBulk(biz, input).booked).toBe(1);
    expect(t.platform.listMyJobs(biz)).toHaveLength(1);
    expect(t.platform.previewBulk(biz, { csv: file })[0]!.errors[0]).toMatch(/already booked/);
  });
  it('keeps organisations apart and enforces team roles', () => {
    const t = kit();
    const a = t.business('a@biz.test');
    const b = t.business('b@biz.test');
    const pm = t.card(a);
    const [row] = t.platform.previewBulk(a, { csv: csv('A1,parcel,Soho,Bank,Samples,small,1,2027-01-15,09:30') });
    t.platform.bookBulk(a, { quoteIds: [row!.quoteId!], paymentMethodId: pm, idempotencyKey: 'bulk-key-2' });
    const job = t.platform.listMyJobs(a)[0]!;
    expect(() => t.platform.getJob(b, { jobId: job.id })).toThrow(/not found/);
    expect(() => t.platform.cancelJob(b, { jobId: job.id, reason: 'Not mine' })).toThrow(/not found/);
    t.platform.inviteMember(a, { email: 'fin@biz.test', teamRole: 'finance' });
    const fin: Actor = { userId: t.platform.registerUser({ email: 'fin@biz.test', name: 'Fin Ance', role: 'business' }).id, role: 'business' };
    expect(t.platform.getBusiness(fin)!.member.teamRole).toBe('finance');
    expect(() => t.platform.previewBulk(fin, { csv: 'x' })).toThrow(/finance/);
    expect(() => t.platform.inviteMember(fin, { email: 'x@biz.test', teamRole: 'manager' })).toThrow(/finance/);
  });
  it('shows an API key once, stores a hash and signs webhook events', () => {
    const t = kit();
    const biz = t.business();
    const { secret } = t.platform.createApiKey(biz, { label: 'Shop' });
    expect(JSON.stringify(t.store.list('apiKeys'))).not.toContain(secret);
    expect(JSON.stringify(t.platform.getBusiness(biz)!.apiKeys)).not.toContain('hash');
    t.platform.addWebhook(biz, { url: 'https://example.com/hook' });
    const pm = t.card(biz);
    const [row] = t.platform.previewBulk(biz, { csv: csv('A1,parcel,Soho,Bank,Samples,small,1,2027-01-15,09:30') });
    t.platform.bookBulk(biz, { quoteIds: [row!.quoteId!], paymentMethodId: pm, idempotencyKey: 'bulk-key-3' });
    expect(t.platform.getBusiness(biz)!.deliveries[0]!.signature).toMatch(/^sha256=[0-9a-f]{64}$/);
  });
});

describe('operations', () => {
  it('versions the rate card and leaves old quotes alone', () => {
    const t = kit();
    const before = t.quote();
    t.platform.publishRateCard(t.admin, { note: 'Raise base fare', rules: {}, services: { bulky_item: { baseFee: 5000, perKm: 150, labourPerMin: 45 } } });
    const after = t.quote();
    expect(after.price.total).toBeGreaterThan(before.price.total);
    expect(after.price.rulesVersion).toBe(2);
    expect(t.platform.confirmBooking(t.customer, { quoteId: before.id, idempotencyKey: 'old-price-1' }).price.total).toBe(before.price.total);
  });
  it('pauses a service everywhere', () => {
    const t = kit();
    t.platform.setServiceEnabled(t.admin, { serviceId: 'bulky_item', enabled: false, note: 'No vans today' });
    expect(() => t.quote()).toThrow(/not bookable/);
    expect(t.platform.listServices().find((s) => s.id === 'bulky_item')!.availability).toBe('planned');
  });
  it('suspends an account immediately', () => {
    const t = kit();
    t.platform.setUserStatus(t.admin, { userId: t.customer.userId, status: 'suspended', reason: 'Chargeback review' });
    expect(() => t.platform.listMyJobs(t.customer)).toThrow(/suspended/);
  });
  it('says nothing rather than inventing a metric', () => expect(kit().platform.adminAnalytics(kit().admin).metrics.every((m) => m.value === null)).toBe(true));
});
