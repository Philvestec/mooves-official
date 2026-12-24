import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApi } from '../src/server';
import { createSqliteStore, openDatabase } from '../src/sqliteStore';

let base = '';
let close = () => {};
const dir = mkdtempSync(join(tmpdir(), 'mooves-api-'));

beforeAll(async () => {
  const api = createApi({
    databaseFile: join(dir, 'test.sqlite'),
    corsOrigins: ['http://localhost:5173'],
    bootstrapAdmin: { email: 'ops@mooves.test', name: 'Ops', password: 'correct horse battery' },
    log: () => {},
  });
  await new Promise<void>((r) => api.server.listen(0, r));
  base = `http://127.0.0.1:${(api.server.address() as AddressInfo).port}`;
  close = api.close;
});
afterAll(() => {
  close();
  rmSync(dir, { recursive: true, force: true });
});

const post = async (path: string, body: unknown, token?: string, role?: string) => {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(role ? { 'x-mooves-role': role } : {}) },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any };
};
const op = (name: string, token: string, role: string, input: unknown = {}) => post(`/v1/ops/${name}`, input, token, role);

describe('HTTP API', () => {
  it('serves health and the public catalogue', async () => {
    expect(await (await fetch(`${base}/health`)).json()).toEqual({ ok: true, payments: 'sandbox' });
    const services = (await (await fetch(`${base}/v1/services`)).json()) as { id: string }[];
    expect(services.map((s) => s.id)).toContain('house_removal');
  });

  it('rejects anonymous, unknown-role and cross-role calls', async () => {
    expect((await op('listMyJobs', 'bogus', 'customer')).status).toBe(401);
    const reg = await post('/v1/auth/register', { email: 'c1@test.dev', name: 'Cee One', role: 'customer', password: 'long enough pass' });
    expect(reg.status).toBe(201);
    expect((await op('adminListJobs', reg.body.token, 'admin')).status).toBe(403);
    expect((await op('listMyJobs', reg.body.token, 'root')).status).toBe(400);
    expect((await post('/v1/auth/register', { email: 'c1@test.dev', name: 'Dup', role: 'customer', password: 'long enough pass' })).status).toBe(409);
    expect((await post('/v1/auth/login', { email: 'c1@test.dev', password: 'wrong password!' })).status).toBe(401);
  });

  it('runs the full customer → driver → admin journey over HTTP', async () => {
    const admin = (await post('/v1/auth/login', { email: 'ops@mooves.test', password: 'correct horse battery' })).body.token as string;
    const customer = (await post('/v1/auth/register', { email: 'sam@test.dev', name: 'Sam C', role: 'customer', password: 'long enough pass' })).body.token as string;
    const driverReg = (await post('/v1/auth/register', { email: 'dee@test.dev', name: 'Dee D', role: 'driver', password: 'long enough pass' })).body;
    const driver = driverReg.token as string;

    expect((await op('setAvailability', driver, 'driver', { online: true, placeId: 'camden-town' })).status).toBe(422);
    expect((await op('submitDriverOnboarding', driver, 'driver', {
      licenceNumber: 'DEE12345678',
      documents: [{ kind: 'driving_licence', reference: 'a' }, { kind: 'right_to_work', reference: 'b' }, { kind: 'vehicle_insurance', reference: 'c' }],
      vehicle: { vehicleClass: 'small_van', registration: 'ab12cde' },
    })).status).toBe(200);
    expect((await op('reviewDriver', admin, 'admin', { driverId: driverReg.user.id, decision: 'approved', note: 'Checked' })).status).toBe(200);
    expect((await op('setAvailability', driver, 'driver', { online: true, placeId: 'camden-town' })).status).toBe(200);

    const quote = (await op('createQuote', customer, 'customer', {
      serviceId: 'bulky_item', pickupPlaceId: 'camden-town', dropoffPlaceId: 'islington',
      items: [{ description: 'Armchair', size: 'medium', quantity: 1 }], collectionAt: new Date(Date.now() + 3600_000).toISOString(),
    })).body.data;
    const job = (await op('confirmBooking', customer, 'customer', { quoteId: quote.id, idempotencyKey: 'http-book-1' })).body.data;
    const paid = (await op('authorisePayment', customer, 'customer', { jobId: job.id, cardNumber: '4242 4242 4242 4242', idempotencyKey: 'http-pay-1' })).body.data;
    expect(paid.job.state).toBe('OFFERED');

    const offers = (await op('listOffers', driver, 'driver')).body.data;
    expect(offers[0].job.pickupCode).toBeUndefined();
    const codes = (await op('getJob', customer, 'customer', { jobId: job.id })).body.data.job;

    await op('acceptOffer', driver, 'driver', { jobId: job.id });
    for (const to of ['DRIVER_EN_ROUTE', 'ARRIVED']) expect((await op('advanceJob', driver, 'driver', { jobId: job.id, to })).status).toBe(200);
    const wrong = await op('advanceJob', driver, 'driver', { jobId: job.id, to: 'PICKED_UP', code: codes.pickupCode === '0000' ? '1111' : '0000', evidence: [{ kind: 'pickup_photo', note: 'ok' }, { kind: 'item_condition', note: 'ok' }] });
    expect(wrong.status).toBe(400);
    await op('advanceJob', driver, 'driver', { jobId: job.id, to: 'PICKED_UP', code: codes.pickupCode, evidence: [{ kind: 'pickup_photo', note: 'ok' }, { kind: 'item_condition', note: 'ok' }] });
    await op('advanceJob', driver, 'driver', { jobId: job.id, to: 'IN_TRANSIT' });
    await op('advanceJob', driver, 'driver', { jobId: job.id, to: 'DESTINATION_ARRIVAL' });
    const delivered = await op('advanceJob', driver, 'driver', { jobId: job.id, to: 'DELIVERED', code: codes.deliveryCode, evidence: [{ kind: 'delivery_photo', note: 'ok' }] });
    expect(delivered.body.data.state).toBe('CLOSED');

    const ledger = (await op('ledger', admin, 'admin')).body.data;
    expect(ledger.trialBalance.balanced).toBe(true);
    const audit = (await op('auditLog', admin, 'admin')).body.data as { action: string }[];
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['driver.approved', 'booking.confirmed', 'job.accepted', 'job.code_rejected']));

    // logout revokes the session
    await post('/v1/auth/logout', {}, customer);
    expect((await op('listMyJobs', customer, 'customer')).status).toBe(401);
  });

  it('enforces immutability of the ledger at the database', () => {
    const db = openDatabase(join(dir, 'immut.sqlite'));
    const store = createSqliteStore(db);
    const entry = { id: 'je_1', createdAt: 'x', memo: 'm', source: 'capture' as const, sourceId: 's1', lines: [] };
    store.insert('journal', entry);
    expect(() => store.update('journal', { ...entry, memo: 'tampered' })).toThrow(/immutable/);
    expect(() => store.insert('journal', { ...entry, id: 'je_2' })).toThrow(/already exists/);
    db.close();
  });

  it('rolls back every write in a failed transaction', () => {
    const db = openDatabase(join(dir, 'tx.sqlite'));
    const store = createSqliteStore(db);
    expect(() => store.transaction(() => {
      store.insert('audit', { id: 'a1', at: 'x', actorId: 'u', actorRole: 'system', action: 't', target: 't' });
      throw new Error('boom');
    })).toThrow('boom');
    expect(store.get('audit', 'a1')).toBeUndefined();
    db.close();
  });
});

describe('business API and webhooks', () => {
  it('lets an API key book and track but not change settings, and stops when revoked', async () => {
    const biz = (await post('/v1/auth/register', { email: 'bea@biz.test', name: 'Bea B', role: 'business', password: 'long enough pass' })).body.token as string;
    expect((await op('createBusiness', biz, 'business', { name: 'Bea Ltd', billingEmail: 'bea@biz.test', placeId: 'bank', operates: false })).status).toBe(200);
    const key = (await op('createApiKey', biz, 'business', { label: 'Shop' })).body.data;
    const quote = await op('createQuote', key.secret, '', { serviceId: 'parcel', pickupPlaceId: 'soho', dropoffPlaceId: 'bank', items: [{ description: 'Box', size: 'small', quantity: 1 }], collectionAt: new Date(Date.now() + 3600_000).toISOString() });
    expect(quote.status).toBe(200);
    expect((await op('createApiKey', key.secret, '', { label: 'Sneaky' })).status).toBe(403);
    await op('revokeApiKey', biz, 'business', { id: key.id });
    expect((await op('listMyJobs', key.secret, '')).status).toBe(401);
  });

  it('delivers signed events, retries failures and refuses private addresses', async () => {
    const { createWebhookWorker, isPrivateAddress } = await import('../src/webhooks');
    for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.0.1', '::1', 'fd00::1', '::ffff:10.0.0.1']) expect(isPrivateAddress(ip)).toBe(true);
    expect(isPrivateAddress('93.184.216.34')).toBe(false);

    const store = createSqliteStore(openDatabase(join(dir, 'hooks.sqlite')));
    store.insert('webhooks', { id: 'w1', businessId: 'b1', url: 'https://hooks.example/x', secret: 's', createdAt: '' });
    store.insert('webhookDeliveries', { id: 'd1', webhookId: 'w1', businessId: 'b1', event: 'job.updated', payload: '{}', signature: 'sha256=abc', state: 'queued', attempts: 0, nextAttemptAt: '', createdAt: '' });
    let clock = Date.now();
    let status = 500;
    let address = '93.184.216.34';
    const seen: RequestInit[] = [];
    const worker = createWebhookWorker(store, { resolve: async () => [address], fetch: (async (_u: unknown, init: RequestInit) => (seen.push(init), new Response(null, { status }))) as typeof fetch }, () => new Date(clock));
    await worker.runOnce();
    expect(store.get('webhookDeliveries', 'd1')).toMatchObject({ state: 'queued', attempts: 1, lastResult: 'HTTP 500' });
    expect(await worker.runOnce()).toBe(0);
    clock += 61_000;
    address = '127.0.0.1';
    await worker.runOnce();
    expect(seen).toHaveLength(1);
    clock += 6 * 60_000;
    address = '93.184.216.34';
    status = 200;
    await worker.runOnce();
    expect(store.get('webhookDeliveries', 'd1')!.state).toBe('delivered');
    expect((seen[1]!.headers as Record<string, string>)['x-mooves-signature']).toBe('sha256=abc');
  });
});
