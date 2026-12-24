import { ITEM_SIZES, VEHICLES, type ItemSize, type ServiceDefinition, type VehicleClass, vehicleRank } from './catalogue';
import { DomainError } from './errors';
import type { RouteEstimate } from './geo';
import { percentOf, roundPence, type Pence } from './money';

export type QuoteItem = { description: string; size: ItemSize; quantity: number; fragile?: boolean };

export type PricingInput = {
  service: ServiceDefinition;
  route: RouteEstimate;
  items: QuoteItem[];
  urgency: 'standard' | 'priority';
  stairsFlights: number;
  insurance: boolean;
  /** Local hour (0-23) of the requested collection; drives the out-of-hours surcharge. */
  collectionHour: number;
  /** Metres from the nearest legal parking to the door, both ends added together. */
  carryMetres?: number;
  packing?: boolean;
  /** Number of items to take apart and rebuild. */
  dismantling?: number;
  /** Customer-requested crew size; never reduces the crew below what the load needs. */
  crew?: number;
};

export type PriceLine = { code: string; label: string; amount: Pence };

export type PriceBreakdown = {
  vehicle: VehicleClass;
  loadM3: number;
  loadKg: number;
  helpers: number;
  labourMin: number;
  lines: PriceLine[];
  /** Customer-facing total excluding VAT. */
  subtotal: Pence;
  vat: Pence;
  total: Pence;
  /** What the driver/provider earns if they accept; shown before acceptance. */
  driverEarnings: Pence;
  platformFee: Pence;
  insurancePremium: Pence;
  /** Version of the rate card used. Historic quotes keep the version they were priced on. */
  rulesVersion?: number;
};

export const PRICING_RULES = {
  vatBasisPoints: 2000,
  /** Platform commission on the job fee (excludes insurance and VAT). */
  platformFeeBasisPoints: 2000,
  priorityBasisPoints: 3500,
  outOfHoursBasisPoints: 2000,
  fragilePerItem: 300,
  stairsPerFlightPerHelper: 400,
  /** Minutes of handling per m3 of load per helper. */
  handlingMinPerM3: 12,
  insuranceBasisPoints: 600,
  insuranceMinimum: 250,
  outOfHours: { startHour: 20, endHour: 7 },
  /** First metres of carry are free, then charged per 10 m per person. */
  freeCarryMetres: 20,
  carryPer10m: 150,
  packingPerM3: 1400,
  dismantlingPerItem: 1200,
};
export type PricingRules = typeof PRICING_RULES;

export const sizeLoad = (items: QuoteItem[]) => {
  let m3 = 0;
  let kg = 0;
  for (const item of items) {
    const ref = ITEM_SIZES[item.size];
    m3 += ref.m3 * item.quantity;
    kg += ref.kg * item.quantity;
  }
  return { m3: Math.round(m3 * 1000) / 1000, kg: Math.round(kg * 10) / 10 };
};

/** Smallest vehicle that fits the load and meets the service minimum. */
export const recommendVehicle = (service: ServiceDefinition, load: { m3: number; kg: number }): VehicleClass => {
  const minRank = vehicleRank(service.minVehicle);
  const fit = VEHICLES.find((v, i) => i >= minRank && v.maxM3 >= load.m3 && v.maxKg >= load.kg);
  if (!fit) throw new DomainError('NOT_ELIGIBLE', 'This load is larger than any single vehicle. Split it into several bookings or contact us for freight.');
  return fit.id;
};

const isOutOfHours = (hour: number, r: PricingRules) => hour >= r.outOfHours.startHour || hour < r.outOfHours.endHour;

export const priceJob = (input: PricingInput, rules: PricingRules = PRICING_RULES, rulesVersion = 1): PriceBreakdown => {
  const { service, route, items } = input;
  if (service.availability !== 'live') throw new DomainError('UNAVAILABLE', `${service.name} is not bookable yet.`);
  if (items.length === 0) throw new DomainError('VALIDATION', 'Add at least one item.');

  const load = sizeLoad(items);
  const vehicle = recommendVehicle(service, load);
  const spec = VEHICLES[vehicleRank(vehicle)]!;
  const helpers = Math.max(service.defaultHelpers, load.kg > 80 && service.defaultHelpers > 0 ? 2 : 0, input.crew ?? 0);
  const labourMin = helpers === 0 ? 0 : Math.max(service.minLabourMin, Math.ceil(load.m3 * rules.handlingMinPerM3));

  const lines: PriceLine[] = [];
  const add = (code: string, label: string, amount: Pence) => amount !== 0 && lines.push({ code, label, amount: roundPence(amount) });

  add('base', `${service.name}`, service.baseFee);
  add('distance', `${route.distanceKm} km by ${spec.label.toLowerCase()}`, service.perKm * route.distanceKm * spec.rateMultiplier);
  add('labour', `Loading: ${helpers} ${helpers === 1 ? 'person' : 'people'}, ${labourMin} min`, service.labourPerMin * labourMin * helpers);
  add('stairs', `Stairs: ${input.stairsFlights} flight${input.stairsFlights === 1 ? '' : 's'}`, rules.stairsPerFlightPerHelper * input.stairsFlights * Math.max(1, helpers));
  const fragileCount = items.filter((i) => i.fragile).reduce((n, i) => n + i.quantity, 0);
  add('fragile', `Fragile handling × ${fragileCount}`, rules.fragilePerItem * fragileCount);

  const carry = Math.max(0, (input.carryMetres ?? 0) - rules.freeCarryMetres);
  add('carry', `Long carry: ${input.carryMetres ?? 0} m from parking`, Math.ceil(carry / 10) * rules.carryPer10m * Math.max(1, helpers));
  if (input.packing) add('packing', 'Packing service and materials', Math.max(1, load.m3) * rules.packingPerM3);
  add('dismantling', `Take apart and rebuild: ${input.dismantling ?? 0}`, (input.dismantling ?? 0) * rules.dismantlingPerItem);

  const jobFeeBeforeSurcharges = lines.reduce((s, l) => s + l.amount, 0);
  if (input.urgency === 'priority') add('priority', 'Priority dispatch', percentOf(jobFeeBeforeSurcharges, rules.priorityBasisPoints));
  if (isOutOfHours(input.collectionHour, rules)) add('out_of_hours', 'Out-of-hours collection', percentOf(jobFeeBeforeSurcharges, rules.outOfHoursBasisPoints));

  const jobFee = lines.reduce((s, l) => s + l.amount, 0);
  const insurancePremium = input.insurance ? Math.max(rules.insuranceMinimum, percentOf(jobFee, rules.insuranceBasisPoints)) : 0;
  add('insurance', 'Goods-in-transit cover', insurancePremium);

  const subtotal = jobFee + insurancePremium;
  const vat = percentOf(subtotal, rules.vatBasisPoints);
  const platformFee = percentOf(jobFee, rules.platformFeeBasisPoints);
  return {
    vehicle, loadM3: load.m3, loadKg: load.kg, helpers, labourMin, lines,
    subtotal, vat, total: subtotal + vat,
    driverEarnings: jobFee - platformFee, platformFee, insurancePremium, rulesVersion,
  };
};

/** Turns a provider's agreed all-in price into the same breakdown the rate card produces. */
export const priceFromOffer = (total: Pence, label: string, vehicle: VehicleClass, load: { m3: number; kg: number }, rules: PricingRules = PRICING_RULES): PriceBreakdown => {
  const subtotal = roundPence(total / (1 + rules.vatBasisPoints / 10_000));
  const platformFee = percentOf(subtotal, rules.platformFeeBasisPoints);
  return {
    vehicle, loadM3: load.m3, loadKg: load.kg, helpers: 0, labourMin: 0, lines: [{ code: 'offer', label, amount: subtotal }],
    subtotal, vat: total - subtotal, total, driverEarnings: subtotal - platformFee, platformFee, insurancePremium: 0,
  };
};
