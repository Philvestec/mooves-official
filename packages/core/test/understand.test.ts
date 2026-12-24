import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { hmacSha256Hex, parseCsv, readJobsCsv, sha256Hex, understandRequest } from '../src';

const now = new Date('2026-12-21T10:00:00Z'); // a Monday
const u = (t: string) => understandRequest(t, now);

describe('understanding a request', () => {
  it('reads service, places, item and time from one sentence', () => {
    const r = u('Collect a sofa from Camden and take it to Brixton on Saturday morning');
    expect(r).toMatchObject({ serviceId: 'bulky_item', collectionAt: '2026-12-26T09:00:00.000Z', timeGiven: true, missing: [] });
    expect(r.pickup?.id).toBe('camden-town');
    expect(r.dropoff?.id).toBe('brixton');
    expect(r.items).toEqual([{ description: 'Sofa', size: 'large', quantity: 1 }]);
  });
  it('handles reversed order, quantities, floors and lifts', () => {
    const r = u('take three boxes and a tv to Hackney from Soho tomorrow at 3pm, second floor, no lift');
    expect(r.pickup?.id).toBe('soho');
    expect(r.dropoff?.id).toBe('hackney');
    expect(r.items).toEqual([{ description: 'Box', size: 'small', quantity: 3 }, { description: 'TV', size: 'medium', quantity: 1, fragile: true }]);
    expect(r).toMatchObject({ lift: false, collectionAt: '2026-12-22T15:00:00.000Z' });
  });
  it.each([
    ['moving a 2 bed flat from Clapham to Ealing', 'house_removal'],
    ['pick up a wardrobe I bought on Facebook Marketplace in Putney', 'marketplace_collection'],
    ['get rid of an old mattress in Peckham', 'waste_removal'],
    ['donate two chairs from Islington', 'recycling_donation'],
    ['4 pallets from Croydon to Stratford', 'freight'],
    ['assemble a wardrobe in Fulham', 'task'],
    ['store 10 boxes from Kilburn', 'storage'],
    ['send documents from Bank to Soho now', 'instant_delivery'],
  ])('%s → %s', (text, id) => expect(u(text).serviceId).toBe(id));
  it('fills a home preset but says what is still missing', () => {
    const r = u('moving a 2 bed flat from Clapham to Ealing');
    expect(r.propertySize).toBe('2-bed');
    expect(r.items.length).toBeGreaterThan(5);
    expect(r.missing).toEqual(['when']);
  });
  it('refuses hazardous and illegal goods', () => {
    expect(u('take away asbestos sheets from Camden').blocked?.message).toMatch(/licensed/);
    expect(u('gas bottles from Soho to Bank').blocked).toBeDefined();
    expect(u('a car from Soho').blocked).toBeUndefined();
  });
  it('never guesses a place it does not know', () => {
    const r = u('sofa from Glasgow to Leeds');
    expect(r.pickup).toBeUndefined();
    expect(r.missing).toEqual(expect.arrayContaining(['pickup', 'dropoff', 'when']));
  });
  it('uses London time across the summer clock change', () => {
    expect(understandRequest('sofa tomorrow at 9am', new Date('2027-07-01T10:00:00Z')).collectionAt).toBe('2027-07-02T08:00:00.000Z');
  });
});

describe('CSV import', () => {
  const head = 'reference,service,pickup,dropoff,item,size,quantity,date,time';
  it('reads quoted cells', () => expect(parseCsv('a,"b, ""c""\nd"\r\n1,2')).toEqual([['a', 'b, "c"\nd'], ['1', '2']]));
  it('reports each bad row and keeps good ones', () => {
    const { rows } = readJobsCsv(`${head}\nA1,parcel,Soho,Bank,Samples,small,2,2027-01-15,09:30\nA2,parcel,Atlantis,Bank,Box,small,1,2027-02-31,09:00\nA1,parcel,Soho,Bank,Samples,small,2,15/01/2027,09:30`);
    expect(rows[0]!.job).toMatchObject({ pickupPlaceId: 'soho', collectionAt: '2027-01-15T09:30:00.000Z' });
    expect(rows[1]!.errors).toHaveLength(2);
    expect(rows[2]!.errors).toEqual(['Duplicate of line 2.']);
  });
  it('explains missing columns', () => expect(readJobsCsv('a,b\n1,2').headerError).toMatch(/service/));
});

it('matches the reference SHA-256 and HMAC implementations', () => {
  for (const s of ['', 'abc', 'é'.repeat(70), 'x'.repeat(119), 'x'.repeat(200)]) {
    expect(sha256Hex(s)).toBe(createHash('sha256').update(s).digest('hex'));
    expect(hmacSha256Hex(`k${s}`, s)).toBe(createHmac('sha256', `k${s}`).update(s).digest('hex'));
  }
});

it('does not carry a number across to the next item', () => {
  expect(u('two chairs and a table from Soho').items.map((i) => i.quantity)).toEqual([2, 1]);
  expect(u('sofa and 12 boxes').items.map((i) => i.quantity)).toEqual([1, 12]);
});
