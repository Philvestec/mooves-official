import { describe, expect, it } from 'vitest';
import { runOperation, SANDBOX_CARDS, trialBalance } from '../src';
import { setup } from './helpers';

describe('customer → driver → settlement journey', () => {
  it('runs a bulky-item job from quote to closed with a balanced ledger', () => {
    const t = setup();
    const driver = t.makeDriver('dee@test.dev');
    const { job: paid, payment } = t.bookAndPay();
    expect(payment.state).toBe('authorised');
    expect(paid.state).toBe('OFFERED');
    expect(paid.offeredTo).toEqual([driver.userId]);
    // No ledger entries on authorisation: authorised money is not settled cash.
    expect(t.platform.ledger(t.admin).entries).toHaveLength(0);

    const offers = t.platform.listOffers(driver);
    expect(offers).toHaveLength(1);
    expect('pickupCode' in offers[0]!.job).toBe(false);

    t.platform.acceptOffer(driver, { jobId: paid.id });
    const step = (to: Parameters<typeof t.platform.advanceJob>[1]['to'], extra = {}) => t.platform.advanceJob(driver, { jobId: paid.id, to, ...extra });
    step('DRIVER_EN_ROUTE');
    step('ARRIVED');
    expect(() => step('PICKED_UP', { code: '1234' })).toThrow(/evidence/);
    step('PICKED_UP', { code: '1234', evidence: [{ kind: 'pickup_photo', note: 'Sofa at door' }, { kind: 'item_condition', note: 'Scuff on left arm' }] });
    step('IN_TRANSIT');
    step('DESTINATION_ARRIVAL');
    const done = step('DELIVERED', { code: '1234', evidence: [{ kind: 'delivery_photo', note: 'Placed in living room' }] });
    expect(done.state).toBe('CLOSED');

    const { job, events, payment: settled } = t.platform.getJob(t.customer, { jobId: paid.id }) as ReturnType<typeof t.platform.getJob> & { payment: { state: string } };
    expect(settled.state).toBe('captured');
    expect(events.map((e) => e.to)).toEqual([
      'DRAFT', 'QUOTED', 'CUSTOMER_CONFIRMED', 'PAYMENT_AUTHORISED', 'SEARCHING', 'OFFERED', 'ASSIGNED', 'DRIVER_EN_ROUTE',
      'ARRIVED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL', 'DELIVERED', 'EVIDENCE_COMPLETE', 'FINANCIAL_RECONCILIATION', 'CLOSED',
    ]);
    const tb = trialBalance(t.platform.ledger(t.admin).entries);
    expect(tb.balanced).toBe(true);
    expect(t.platform.driverEarnings(driver).payableBalance).toBe(job.price.driverEarnings);

    t.platform.reviewJob(t.customer, { jobId: job.id, rating: 5, comment: 'Careful and quick' });
    expect(() => t.platform.reviewJob(t.customer, { jobId: job.id, rating: 4 })).toThrow(/already reviewed/);

    const payouts = t.platform.runPayouts(t.admin);
    expect(payouts).toEqual([{ driverId: driver.userId, amount: job.price.driverEarnings }]);
    expect(t.platform.driverEarnings(driver).payableBalance).toBe(0);
    expect(t.platform.runPayouts(t.admin)).toEqual([]);
  });

  it('is idempotent for booking and payment retries', () => {
    const t = setup();
    t.makeDriver('dee@test.dev');
    const q = t.quote();
    const a = t.platform.confirmBooking(t.customer, { quoteId: q.id, idempotencyKey: 'same-key-123' });
    const b = t.platform.confirmBooking(t.customer, { quoteId: q.id, idempotencyKey: 'same-key-123' });
    const c = t.platform.confirmBooking(t.customer, { quoteId: q.id, idempotencyKey: 'other-key-456' });
    expect(b.id).toBe(a.id);
    expect(c.id).toBe(a.id);
    const p1 = t.platform.authorisePayment(t.customer, { jobId: a.id, cardNumber: SANDBOX_CARDS.success, idempotencyKey: 'pay-key-1' });
    const p2 = t.platform.authorisePayment(t.customer, { jobId: a.id, cardNumber: SANDBOX_CARDS.success, idempotencyKey: 'pay-key-1' });
    expect(p2.payment.id).toBe(p1.payment.id);
    expect(t.store.list('payments')).toHaveLength(1);
    expect(() => t.platform.authorisePayment(t.customer, { jobId: a.id, cardNumber: SANDBOX_CARDS.success, idempotencyKey: 'pay-key-2' })).toThrow(/not awaiting payment/);
  });

  it('records a declined card and lets the customer retry', () => {
    const t = setup();
    const { job, payment } = t.bookAndPay('bulky_item', SANDBOX_CARDS.declined);
    expect(payment.state).toBe('failed');
    expect(job.state).toBe('PAYMENT_FAILED');
    const retry = t.platform.authorisePayment(t.customer, { jobId: job.id, cardNumber: SANDBOX_CARDS.success, idempotencyKey: 'retry-key-1' });
    expect(retry.job.state).toBe('SEARCHING'); // no drivers online yet
  });

  it('rejects expired quotes', () => {
    const t = setup();
    const q = t.quote();
    t.tick(31 * 60_000);
    expect(() => t.platform.confirmBooking(t.customer, { quoteId: q.id, idempotencyKey: 'late-key-123' })).toThrow(/expired/);
  });
});

describe('dispatch rules', () => {
  it('never offers to unverified, offline, undersized or distant drivers', () => {
    const t = setup();
    const bike = t.makeDriver('bike@test.dev', 'bike');
    const far = t.makeDriver('far@test.dev', 'small_van', 'croydon');
    const pending = t.platform.registerUser({ email: 'new@test.dev', name: 'New Driver', role: 'driver' });
    const { job } = t.bookAndPay();
    expect(job.state).toBe('SEARCHING');
    const diag = t.platform.dispatchDiagnostics(t.admin, { jobId: job.id });
    expect(diag.find((d) => d.driverId === bike.userId)!.reasons).toContain('vehicle_too_small');
    expect(diag.find((d) => d.driverId === far.userId)!.reasons).toContain('too_far');
    expect(diag.find((d) => d.driverId === pending.id)!.reasons).toContain('not_approved');
    expect(() => t.platform.setAvailability({ userId: pending.id, role: 'driver' }, { online: true, placeId: 'camden-town' })).toThrow(/approved/);
  });

  it('dispatches waiting jobs when an eligible driver comes online', () => {
    const t = setup();
    const { job } = t.bookAndPay();
    expect(job.state).toBe('SEARCHING');
    const d = t.makeDriver('late@test.dev');
    expect(t.platform.listOffers(d)).toHaveLength(1);
  });

  it('requires a waste carrier registration for waste jobs', () => {
    const t = setup();
    const plain = t.makeDriver('plain@test.dev');
    const { job } = t.bookAndPay('waste_removal');
    expect(job.state).toBe('SEARCHING');
    expect(t.platform.dispatchDiagnostics(t.admin, { jobId: job.id }).find((d) => d.driverId === plain.userId)!.reasons).toContain('missing_waste_licence');
    const licensed = t.makeDriver('waste@test.dev', 'small_van', 'kings-cross', true);
    expect(t.platform.listOffers(licensed)).toHaveLength(1);
  });

  it('assigns exactly one driver when two accept the same job', () => {
    const t = setup();
    const a = t.makeDriver('a@test.dev');
    const b = t.makeDriver('b@test.dev');
    const { job } = t.bookAndPay();
    expect(job.offeredTo.sort()).toEqual([a.userId, b.userId].sort());
    t.platform.acceptOffer(a, { jobId: job.id });
    expect(() => t.platform.acceptOffer(b, { jobId: job.id })).toThrow(/already been taken/);
    expect(t.platform.getJob(t.admin, { jobId: job.id }).job.driverId).toBe(a.userId);
  });

  it('stops a busy driver from taking a second job', () => {
    const t = setup();
    const d = t.makeDriver('busy@test.dev');
    const first = t.bookAndPay().job;
    const second = t.bookAndPay().job;
    t.platform.acceptOffer(d, { jobId: first.id });
    expect(() => t.platform.acceptOffer(d, { jobId: second.id })).toThrow(/busy/);
  });

  it('re-dispatches when every offered driver declines', () => {
    const t = setup();
    const d = t.makeDriver('decline@test.dev');
    const { job } = t.bookAndPay();
    t.platform.declineOffer(d, { jobId: job.id });
    expect(t.platform.getJob(t.admin, { jobId: job.id }).job.state).toBe('SEARCHING');
    const e = t.makeDriver('second@test.dev');
    expect(t.platform.listOffers(e)).toHaveLength(1);
    expect(t.platform.listOffers(d)).toHaveLength(0);
  });
});

describe('verification, permissions and money safety', () => {
  const ready = () => {
    const t = setup();
    const d = t.makeDriver('dee@test.dev');
    const { job } = t.bookAndPay();
    t.platform.acceptOffer(d, { jobId: job.id });
    t.platform.advanceJob(d, { jobId: job.id, to: 'DRIVER_EN_ROUTE' });
    t.platform.advanceJob(d, { jobId: job.id, to: 'ARRIVED' });
    return { ...t, d, job };
  };

  it('rejects a wrong collection code, counts attempts and locks after five', () => {
    const t = ready();
    const attempt = () => runOperation(t.platform, t.d, 'advanceJob', { jobId: t.job.id, to: 'PICKED_UP', code: '0000', evidence: [{ kind: 'pickup_photo', note: 'x1' }, { kind: 'item_condition', note: 'ok' }] });
    for (let i = 0; i < 5; i++) expect(attempt).toThrow(/incorrect/);
    expect(attempt).toThrow(/Too many incorrect codes/);
    expect(t.store.get('jobs', t.job.id)!.state).toBe('ARRIVED');
    expect(t.platform.auditLog(t.admin).filter((a) => a.action === 'job.code_rejected')).toHaveLength(5);
  });

  it('hides jobs from other customers and blocks role escalation', () => {
    const t = ready();
    const other = { userId: t.platform.registerUser({ email: 'eve@test.dev', name: 'Eve Other', role: 'customer' }).id, role: 'customer' as const };
    expect(() => t.platform.getJob(other, { jobId: t.job.id })).toThrow(/not found/);
    expect(() => t.platform.adminListJobs(t.customer)).toThrow(/Only a admin|Only an? admin|does not have/);
    expect(() => t.platform.ledger({ userId: t.customer.userId, role: 'admin' })).toThrow(/does not have the admin role/);
    expect(() => t.platform.advanceJob(t.customer as never, { jobId: t.job.id, to: 'PICKED_UP' })).toThrow();
  });

  it('voids the authorisation when the customer cancels before collection', () => {
    const t = setup();
    t.makeDriver('dee@test.dev');
    const { job, payment } = t.bookAndPay();
    t.platform.cancelJob(t.customer, { jobId: job.id, reason: 'Changed my plans' });
    expect(t.store.get('payments', payment.id)!.state).toBe('voided');
    expect(t.platform.ledger(t.admin).entries).toHaveLength(0);
  });

  it('refunds with a reversing ledger entry and never over-refunds', () => {
    const t = ready();
    t.platform.advanceJob(t.d, { jobId: t.job.id, to: 'PICKED_UP', code: '1234', evidence: [{ kind: 'pickup_photo', note: 'ok' }, { kind: 'item_condition', note: 'ok' }] });
    t.platform.advanceJob(t.d, { jobId: t.job.id, to: 'IN_TRANSIT' });
    t.platform.advanceJob(t.d, { jobId: t.job.id, to: 'DESTINATION_ARRIVAL' });
    t.platform.advanceJob(t.d, { jobId: t.job.id, to: 'DELIVERED', code: '1234', evidence: [{ kind: 'delivery_photo', note: 'ok' }] });
    const total = t.job.price.total;
    t.platform.refundJob(t.admin, { jobId: t.job.id, amount: 500, reason: 'Late arrival goodwill' });
    expect(() => t.platform.refundJob(t.admin, { jobId: t.job.id, amount: total, reason: 'Too much' })).toThrow(/exceeds/);
    const res = t.platform.refundJob(t.admin, { jobId: t.job.id, amount: total - 500, reason: 'Full refund agreed' });
    expect(res.job.state).toBe('REFUNDED');
    const { trialBalance: tb, entries } = t.platform.ledger(t.admin);
    expect(tb.balanced).toBe(true);
    expect(entries.filter((e) => e.source === 'refund')).toHaveLength(2);
  });

  it('releases a job back to dispatch when the driver cannot do it', () => {
    const t = setup();
    const d = t.makeDriver('dee@test.dev');
    const e = t.makeDriver('eli@test.dev');
    const { job } = t.bookAndPay();
    t.platform.acceptOffer(d, { jobId: job.id });
    t.platform.reportFailure(d, { jobId: job.id, reason: 'Van broke down' });
    const after = t.platform.getJob(t.admin, { jobId: job.id }).job;
    expect(after.state).toBe('OFFERED');
    expect(after.offeredTo).toEqual([e.userId]);
  });
});
