import { describe, expect, it } from 'vitest';
import { estimateRoute, gazetteer, priceJob, recommendVehicle, serviceById, PRICING_RULES } from '../src';

const route = estimateRoute([gazetteer.byId('camden-town')!, gazetteer.byId('brixton')!]);
const base = { route, urgency: 'standard' as const, stairsFlights: 0, insurance: false, collectionHour: 11 };

describe('pricing engine', () => {
  it('produces integer pence and a total that equals subtotal + VAT', () => {
    const p = priceJob({ ...base, service: serviceById('bulky_item')!, items: [{ description: 'Sofa', size: 'large', quantity: 1 }] });
    for (const l of p.lines) expect(Number.isInteger(l.amount)).toBe(true);
    expect(p.subtotal).toBe(p.lines.reduce((s, l) => s + l.amount, 0));
    expect(p.total).toBe(p.subtotal + p.vat);
    expect(p.driverEarnings + p.platformFee + p.insurancePremium).toBe(p.subtotal);
  });

  it('recommends the smallest vehicle that fits and respects the service minimum', () => {
    expect(recommendVehicle(serviceById('parcel')!, { m3: 0.01, kg: 1 })).toBe('bike');
    expect(recommendVehicle(serviceById('bulky_item')!, { m3: 0.01, kg: 1 })).toBe('small_van');
    expect(recommendVehicle(serviceById('parcel')!, { m3: 6, kg: 400 })).toBe('luton_van');
  });

  it('rejects loads bigger than any vehicle', () => {
    expect(() => recommendVehicle(serviceById('parcel')!, { m3: 100, kg: 10 })).toThrow(/larger than any single vehicle/);
  });

  it('applies priority, out-of-hours, stairs, fragile and insurance', () => {
    const service = serviceById('bulky_item')!;
    const items = [{ description: 'Mirror', size: 'medium' as const, quantity: 2, fragile: true }];
    const plain = priceJob({ ...base, service, items });
    const loaded = priceJob({ ...base, service, items, urgency: 'priority', collectionHour: 22, stairsFlights: 2, insurance: true });
    const codes = loaded.lines.map((l) => l.code);
    expect(codes).toEqual(expect.arrayContaining(['priority', 'out_of_hours', 'stairs', 'fragile', 'insurance']));
    expect(loaded.total).toBeGreaterThan(plain.total);
    expect(loaded.insurancePremium).toBeGreaterThanOrEqual(PRICING_RULES.insuranceMinimum);
  });

  it('refuses services that are not live', () => {
    expect(() => priceJob({ ...base, service: serviceById('freight')!, items: [{ description: 'Pallet', size: 'xl', quantity: 1 }] })).toThrow(/not bookable/);
  });
});
