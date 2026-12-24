import type { ItemSize, ServiceId } from './catalogue';
import { LONDON_GAZETTEER, type Place } from './geo';
import type { QuoteItem } from './pricing';
import type { WasteKind } from './types';

/**
 * Turns "Collect a sofa from Camden, take it to Brixton on Saturday morning" into a draft
 * booking. Rules only: no model, no network, same answer every time. It never invents a
 * price or availability, and everything it fills in is shown to the customer to confirm.
 */
export type Understanding = {
  serviceId?: ServiceId;
  pickup?: Place;
  dropoff?: Place;
  items: QuoteItem[];
  collectionAt?: string;
  /** False when only a day was given and the time is our assumption. */
  timeGiven: boolean;
  urgency: 'standard' | 'priority';
  pickupFloor?: number;
  dropoffFloor?: number;
  lift?: boolean;
  propertySize?: string;
  packing: boolean;
  dismantling: boolean;
  sellerPlatform?: string;
  wasteKind?: WasteKind;
  /** Things we will not carry. The customer cannot continue while this is set. */
  blocked?: { term: string; message: string };
  missing: ('what' | 'pickup' | 'dropoff' | 'when')[];
};

type Known = { words: string; name: string; size: ItemSize; fragile?: boolean };
const KNOWN_ITEMS: Known[] = [
  { words: 'corner sofa|l-shaped sofa|l shaped sofa|sectional', name: 'Corner sofa', size: 'xl' },
  { words: 'sofa bed|sofabed', name: 'Sofa bed', size: 'large' },
  { words: 'sofa|couch|settee', name: 'Sofa', size: 'large' },
  { words: 'armchair', name: 'Armchair', size: 'medium' },
  { words: 'wardrobe', name: 'Wardrobe', size: 'large' },
  { words: 'king size bed|kingsize bed|king bed', name: 'King size bed', size: 'xl' },
  { words: 'double bed|single bed|bed frame|bunk bed|bed', name: 'Bed', size: 'large' },
  { words: 'mattress', name: 'Mattress', size: 'large' },
  { words: 'chest of drawers|drawers|dresser', name: 'Chest of drawers', size: 'medium' },
  { words: 'fridge freezer|fridge-freezer|american fridge', name: 'Fridge freezer', size: 'large' },
  { words: 'fridge|freezer', name: 'Fridge', size: 'large' },
  { words: 'washing machine|washer|tumble dryer|dryer|dishwasher', name: 'Washing machine', size: 'large' },
  { words: 'cooker|oven', name: 'Cooker', size: 'large' },
  { words: 'microwave', name: 'Microwave', size: 'small' },
  { words: 'dining table', name: 'Dining table', size: 'large' },
  { words: 'coffee table|bedside table|side table', name: 'Small table', size: 'medium' },
  { words: 'table|desk', name: 'Table', size: 'large' },
  { words: 'office chair|dining chair|chair|stool', name: 'Chair', size: 'medium' },
  { words: 'bookcase|bookshelf|shelving|shelves', name: 'Bookcase', size: 'large' },
  { words: 'tv|television|monitor', name: 'TV', size: 'medium', fragile: true },
  { words: 'mirror', name: 'Mirror', size: 'medium', fragile: true },
  { words: 'painting|artwork|picture frame', name: 'Artwork', size: 'medium', fragile: true },
  { words: 'piano', name: 'Piano', size: 'xl', fragile: true },
  { words: 'bicycle|bike|e-bike', name: 'Bicycle', size: 'medium' },
  { words: 'treadmill|exercise bike|cross trainer', name: 'Exercise machine', size: 'large' },
  { words: 'laptop|computer|pc', name: 'Laptop', size: 'small', fragile: true },
  { words: 'suitcase|luggage', name: 'Suitcase', size: 'medium' },
  { words: 'plant pot|plant', name: 'Plant', size: 'small' },
  { words: 'cake', name: 'Cake', size: 'small', fragile: true },
  { words: 'flowers|bouquet', name: 'Flowers', size: 'small', fragile: true },
  { words: 'document|documents|contract|passport|letter|paperwork|envelope|keys', name: 'Documents', size: 'envelope' },
  { words: 'pallet', name: 'Pallet', size: 'xl' },
  { words: 'bin bag|rubbish bag|bag of rubbish|bags of rubbish|black bag|bag|bags', name: 'Bag', size: 'small' },
  { words: 'box|boxes|carton', name: 'Box', size: 'small' },
  { words: 'parcel|package', name: 'Parcel', size: 'small' },
];

const BLOCKED: [RegExp, string][] = [
  [/\basbestos\b/, 'Asbestos must be removed by a licensed contractor.'],
  [/\b(gas (bottle|canister|cylinder)s?|propane|butane|petrol|diesel|fuel cans?)\b/, 'Fuel and gas cylinders cannot travel on Mooves. Return cylinders to the supplier.'],
  [/\b(chemicals?|solvents?|acid|bleach|pesticides?|paint tins?|tins of paint|engine oil)\b/, 'Paint, oil and chemicals are hazardous waste. Use your council’s hazardous collection.'],
  [/\b(clinical|medical) waste\b|\bneedles\b|\bsharps\b/, 'Clinical waste needs a specialist carrier.'],
  [/\b(fireworks?|explosives?|ammunition|firearms?|guns?|weapons?)\b/, 'Weapons and explosives cannot be carried.'],
  [/\b(drugs|cannabis|cocaine)\b/, 'Illegal goods cannot be carried.'],
  [/\b(my (dog|cat|kitten|puppy|pet)|live animals?)\b/, 'Animals cannot be carried.'],
  [/\b(car|leisure|lithium) batter(y|ies)\b/, 'Loose vehicle and lithium batteries are hazardous. Take them to a battery recycling point.'],
];

/** Typical contents by home size. A starting list for the customer to edit, not a survey. */
export const HOME_PRESETS: { id: string; label: string; items: QuoteItem[] }[] = [
  { id: 'studio', label: 'Studio', items: [['Bed', 'large', 1], ['Mattress', 'large', 1], ['Chest of drawers', 'medium', 1], ['Table', 'medium', 1], ['Chair', 'medium', 2], ['TV', 'medium', 1], ['Boxes', 'small', 12]] },
  { id: '1-bed', label: '1 bedroom', items: [['Bed', 'large', 1], ['Mattress', 'large', 1], ['Wardrobe', 'large', 1], ['Sofa', 'large', 1], ['Dining table', 'large', 1], ['Chair', 'medium', 4], ['TV', 'medium', 1], ['Boxes', 'small', 20]] },
  { id: '2-bed', label: '2 bedrooms', items: [['Bed', 'large', 2], ['Mattress', 'large', 2], ['Wardrobe', 'large', 2], ['Sofa', 'large', 1], ['Armchair', 'medium', 1], ['Dining table', 'large', 1], ['Chair', 'medium', 4], ['Chest of drawers', 'medium', 2], ['TV', 'medium', 1], ['Boxes', 'small', 35]] },
  { id: '3-bed', label: '3 bedrooms', items: [['Bed', 'large', 3], ['Mattress', 'large', 3], ['Wardrobe', 'large', 3], ['Sofa', 'large', 2], ['Dining table', 'large', 1], ['Chair', 'medium', 6], ['Chest of drawers', 'medium', 3], ['Fridge freezer', 'large', 1], ['Washing machine', 'large', 1], ['TV', 'medium', 2], ['Boxes', 'small', 55]] },
  { id: '4-bed', label: '4 bedrooms', items: [['Bed', 'large', 4], ['Mattress', 'large', 4], ['Wardrobe', 'large', 4], ['Sofa', 'large', 2], ['Dining table', 'large', 1], ['Chair', 'medium', 8], ['Chest of drawers', 'medium', 4], ['Bookcase', 'large', 2], ['Fridge freezer', 'large', 1], ['Washing machine', 'large', 1], ['TV', 'medium', 2], ['Boxes', 'small', 70]] },
  { id: 'office', label: 'Small office', items: [['Desk', 'large', 6], ['Office chair', 'medium', 6], ['Monitor', 'medium', 8], ['Filing cabinet', 'medium', 3], ['Boxes', 'small', 25]] },
].map((h) => ({ ...h, items: h.items.map(([description, size, quantity]) => ({ description, size, quantity }) as QuoteItem) }));

const NUMBERS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, couple: 2, few: 3 };
const ORDINALS: Record<string, number> = { ground: 0, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Hit = { place: Place; start: number; end: number };
const placeNames = LONDON_GAZETTEER.flatMap((place) => {
  const main = place.label.toLowerCase();
  const names = new Set([main, ...main.split(',').map((s) => s.trim()), main.replace(/[’']/g, '')]);
  names.add(main.replace(/ (town|central|junction|broadway|hale|power station)$/, ''));
  if (place.id === 'elephant') names.add('elephant and castle');
  if (place.id === 'croydon') names.add('croydon');
  return [...names].filter((n) => n.length > 3).map((name) => ({ name, place }));
}).sort((a, b) => b.name.length - a.name.length);

const findPlaces = (text: string): Hit[] => {
  const hits: Hit[] = [];
  const free = (s: number, e: number) => hits.every((h) => e <= h.start || s >= h.end);
  for (const { name, place } of placeNames)
    for (const m of text.matchAll(new RegExp(`\\b${esc(name)}\\b`, 'g'))) if (free(m.index, m.index + name.length)) hits.push({ place, start: m.index, end: m.index + name.length });
  // Outward postcode only when it names exactly one place we know, so we never guess between two.
  for (const m of text.matchAll(/\b([a-z]{1,2}\d{1,2}[a-z]?)(?:\s?\d[a-z]{2})?\b/g)) {
    const matches = LONDON_GAZETTEER.filter((p) => p.area.toLowerCase() === m[1]);
    if (matches.length === 1 && free(m.index, m.index + m[0].length)) hits.push({ place: matches[0]!, start: m.index, end: m.index + m[0].length });
  }
  return hits.sort((a, b) => a.start - b.start);
};

const londonParts = (d: Date) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(d).map((x) => [x.type, Number(x.value)]));
  return { y: p.year!, m: p.month!, d: p.day!, h: p.hour!, min: p.minute! };
};
/** London wall-clock time to an instant, correct across the clock change. */
export const londonTime = (y: number, m: number, d: number, h: number, min = 0): Date => {
  const guess = Date.UTC(y, m - 1, d, h, min);
  const seen = londonParts(new Date(guess));
  return new Date(guess - (Date.UTC(seen.y, seen.m - 1, seen.d, seen.h, seen.min) - guess));
};

const findWhen = (text: string, now: Date): { at?: Date; timeGiven: boolean; asap: boolean } => {
  const today = londonParts(now);
  const asap = /\b(asap|now|right away|urgent(ly)?|immediately|straight away|within the hour)\b/.test(text);
  let offset: number | undefined;
  if (/\btomorrow\b/.test(text)) offset = 1;
  else if (/\b(today|tonight|this (morning|afternoon|evening))\b/.test(text)) offset = 0;
  const weekday = DAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(text));
  if (offset === undefined && weekday >= 0) {
    const cur = new Date(Date.UTC(today.y, today.m - 1, today.d)).getUTCDay();
    offset = (weekday - cur + 7) % 7 || 7;
  }
  let h: number | undefined;
  let min = 0;
  const clock = /\b(?:at|by|around|from|after)?\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/.exec(text) ?? /\b(?:at|by|around|after)\s+(\d{1,2})[:.](\d{2})\b/.exec(text) ?? /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(text);
  if (clock) {
    h = Number(clock[1]) % (clock[3] ? 12 : 24);
    if (clock[3] === 'pm') h += 12;
    min = Number(clock[2] ?? 0);
  } else if (/\bmidday\b|\bnoon\b/.test(text)) h = 12;
  else if (/\bmorning\b/.test(text)) h = 9;
  else if (/\bafternoon\b/.test(text)) h = 14;
  else if (/\b(evening|tonight)\b/.test(text)) h = 18;
  if (offset === undefined && h === undefined) return asap ? { at: new Date(now.getTime() + 45 * 60_000), timeGiven: true, asap } : { timeGiven: false, asap };
  let at = londonTime(today.y, today.m, today.d + (offset ?? 0), h ?? 10, min);
  if (at.getTime() < now.getTime()) at = offset === undefined ? londonTime(today.y, today.m, today.d + 1, h ?? 10, min) : new Date(now.getTime() + 60 * 60_000);
  return { at, timeGiven: h !== undefined, asap };
};

const findItems = (text: string): QuoteItem[] => {
  // "2 bed flat" describes a home, not two beds.
  let rest = text.replace(/\b(?:\d|one|two|three|four)[- ]?bed(?:room)?s?\b(?!\s*frame)/g, (m) => ' '.repeat(m.length));
  const items: { at: number; item: QuoteItem }[] = [];
  const numbers = Object.keys(NUMBERS).join('|');
  for (const known of KNOWN_ITEMS) {
    rest = rest.replace(new RegExp(`\\b(?:${known.words})(?:e?s)?\\b`, 'g'), (whole: string, at: number) => {
      // The nearest number within the two words before the item, so "three large boxes" is three.
      const n = new RegExp(`\\b(\\d{1,3}|${numbers})\\s+(?:of\\s+)?(?:[a-z-]+\\s+){0,2}$`).exec(rest.slice(Math.max(0, at - 40), at))?.[1];
      const quantity = n ? NUMBERS[n] ?? Number(n) : 1;
      if (quantity > 0) items.push({ at, item: { description: known.name, size: known.size, quantity: Math.min(200, quantity), ...(known.fragile || /\bfragile\b/.test(text) ? { fragile: true } : {}) } });
      return ' '.repeat(whole.length);
    });
  }
  return items.sort((a, b) => a.at - b.at).map((x) => x.item);
};

const floorIn = (text: string): number | undefined => {
  const m = /\b(\d{1,2})(?:st|nd|rd|th)?[- ]floor\b/.exec(text) ?? /\bfloor (\d{1,2})\b/.exec(text);
  if (m) return Number(m[1]);
  const o = new RegExp(`\\b(${Object.keys(ORDINALS).join('|')})[- ]floor\\b`).exec(text);
  return o ? ORDINALS[o[1]!] : undefined;
};

export const understandRequest = (input: string, now = new Date()): Understanding => {
  const text = ` ${input.toLowerCase().replace(/[“”"]/g, '').replace(/’/g, "'").replace(/\s+/g, ' ').slice(0, 600)} `;
  const blockedHit = BLOCKED.map(([re, message]) => ({ m: re.exec(text), message })).find((x) => x.m);
  const places = findPlaces(text);
  const withoutPlaces = places.reduce((t, p) => t.slice(0, p.start) + ' '.repeat(p.end - p.start) + t.slice(p.end), text);
  const wordsBefore = (h: Hit) => text.slice(Math.max(0, h.start - 40), h.start);
  const isTo = (h: Hit) => /\b(to|into|towards|deliver(ed)? (to|in)|drop(ped)?( it| them)?( off)? (at|in))\b[^,.]{0,18}$/.test(wordsBefore(h)) && !/\bfrom\b[^,.]{0,18}$/.test(wordsBefore(h));
  let dropoff = places.find(isTo);
  const pickup = places.find((p) => p !== dropoff && /\b(from|in|at|near)\b[^,.]{0,18}$/.test(wordsBefore(p))) ?? places.find((p) => p !== dropoff);
  if (!dropoff) dropoff = places.find((p) => p !== pickup && p.start > (pickup?.start ?? -1));

  const items = findItems(withoutPlaces);
  const home = /\b(studio|(\d|one|two|three|four)[- ]?bed(room)?s?)\b(?!\s*(frame|sheet))/.exec(text);
  const homeId = home ? (home[1] === 'studio' ? 'studio' : `${Math.min(4, NUMBERS[home[2]!] ?? Number(home[2]))}-bed`) : /\boffice (move|removal|relocation)\b|\bmov(e|ing) (our|my|the) office\b/.test(text) ? 'office' : undefined;
  const moving = /\b(moving (house|home|flat|out)|house move|home move|removals?|move (my|our) (flat|house|home|office)|flat|house|office)\b/.test(text);
  const wasteWords = /\b(rubbish|waste|junk|clearance|get rid of|dispose|disposal|throw away|skip|tip|dump|take away)\b/.test(text);
  const platform = /\b(facebook marketplace|facebook|gumtree|ebay|vinted|preloved|shpock)\b/.exec(text)?.[1];

  let serviceId: ServiceId | undefined;
  if (/\b(donat(e|ion)|charity|recycl(e|ing))\b/.test(text)) serviceId = 'recycling_donation';
  else if (wasteWords) serviceId = 'waste_removal';
  else if (/\b(storage|store|storing)\b/.test(text) && !/\bfrom (the |a )?[a-z' ]*\bstore\b/.test(text)) serviceId = 'storage';
  else if (/\b(pallets?|freight|haulage|tonnes?|container)\b/.test(text)) serviceId = 'freight';
  else if (/\b(assemble|assembly|mount|put up|hang|fix|queue|help (me )?(lift|move furniture)|handyman|build (my|a|an|the))\b/.test(text)) serviceId = 'task';
  else if (platform || /\b(seller|bought|marketplace|second[- ]hand)\b/.test(text)) serviceId = 'marketplace_collection';
  else if (homeId && moving) serviceId = 'house_removal';
  else if (/\b(moving (house|home|flat|out)|house move|removals?)\b/.test(text)) serviceId = 'house_removal';
  else if (items.some((i) => i.size === 'large' || i.size === 'xl')) serviceId = 'bulky_item';
  else if (items.length) serviceId = 'parcel';

  const when = findWhen(withoutPlaces, now);
  if (when.asap && serviceId === 'parcel') serviceId = 'instant_delivery';

  const presets = serviceId === 'house_removal' && items.length === 0 ? HOME_PRESETS.find((h) => h.id === homeId)?.items ?? [] : [];
  const finalItems = items.length ? items : presets;
  const cut = dropoff ? text.lastIndexOf(' to ', dropoff.start) : -1;
  const wasteKind: WasteKind | undefined = serviceId !== 'waste_removal' ? undefined
    : /\b(garden|grass|branches|hedge|soil)\b/.test(text) ? 'garden'
    : /\b(rubble|plasterboard|bricks?|builders?|tiles)\b/.test(text) ? 'builders'
    : items.some((i) => /fridge|machine|cooker/i.test(i.description)) ? 'appliances'
    : items.some((i) => i.size === 'large' || i.size === 'xl') ? 'furniture' : 'household';

  const missing: Understanding['missing'] = [];
  if (!serviceId || (finalItems.length === 0 && serviceId !== 'task')) missing.push('what');
  if (!pickup) missing.push('pickup');
  if (!dropoff && serviceId !== 'waste_removal' && serviceId !== 'task' && serviceId !== 'storage') missing.push('dropoff');
  if (!when.at) missing.push('when');

  return {
    serviceId, pickup: pickup?.place, dropoff: dropoff?.place, items: finalItems,
    collectionAt: when.at?.toISOString(), timeGiven: when.timeGiven, urgency: when.asap ? 'priority' : 'standard',
    pickupFloor: floorIn(cut > 0 ? text.slice(0, cut) : text), dropoffFloor: cut > 0 ? floorIn(text.slice(cut)) : undefined,
    lift: /\b(no|without( a)?) lift\b/.test(text) ? false : /\blift\b/.test(text) ? true : undefined,
    propertySize: homeId, packing: /\bpack(ing|ed)?\b/.test(text), dismantling: /\b(dismantl|take apart|disassembl)/.test(text),
    sellerPlatform: platform ? (platform.startsWith('facebook') ? 'Facebook Marketplace' : platform === 'ebay' ? 'eBay' : platform[0]!.toUpperCase() + platform.slice(1)) : undefined,
    wasteKind, blocked: blockedHit ? { term: blockedHit.m![0].trim(), message: blockedHit.message } : undefined, missing,
  };
};

/** The same block list guards typed item names at quote time, not only the search box. */
export const blockedGoods = (text: string) => BLOCKED.map(([re, message]) => (re.test(text.toLowerCase()) ? message : undefined)).find(Boolean);
