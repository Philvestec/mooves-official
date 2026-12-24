import { londonTime, type Access, type Contact, type JobDetails, type Place, type QuoteItem, type ServiceId, type Understanding, type WasteKind } from '@mooves/core';

/** A booking in progress. Saved on this device so a phone call or a closed tab loses nothing. */
export type Draft = {
  serviceId: ServiceId;
  step: number;
  pickup?: Place;
  dropoff?: Place;
  items: QuoteItem[];
  home?: string;
  pickupAccess: Access;
  dropoffAccess: Access;
  pickupContact: Contact;
  dropoffContact: Contact;
  day?: string;
  hour?: number;
  minute?: number;
  asap: boolean;
  cover: boolean;
  packing: boolean;
  dismantling: number;
  notes: string;
  photos: string[];
  seller: { platform: string; name: string; phone: string; listing: string; paid: boolean };
  wasteKind: WasteKind;
  title: string;
  taskHours: number;
  storageMonths: number;
  retrieval?: string[];
};

const door = (): Access => ({ floor: 0, lift: false, parkingMetres: 10 });
export const newDraft = (serviceId: ServiceId, from: Partial<Draft> = {}): Draft => ({
  serviceId, step: 0, items: [], pickupAccess: door(), dropoffAccess: door(), pickupContact: { name: '', phone: '' }, dropoffContact: { name: '', phone: '' }, asap: serviceId === 'instant_delivery', cover: false,
  packing: false, dismantling: 0, notes: '', photos: [], seller: { platform: 'Facebook Marketplace', name: '', phone: '', listing: '', paid: false }, wasteKind: 'household', title: '', taskHours: 1, storageMonths: 1, ...from,
});

const KEY = 'mooves.draft';
export const loadDraft = (): Draft | undefined => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return undefined;
    const d = JSON.parse(raw) as Draft;
    // A saved day that has passed would only produce an error on the last step.
    return d.day && d.day < new Date().toISOString().slice(0, 10) ? { ...d, day: undefined, hour: undefined } : d;
  } catch {
    return undefined;
  }
};
export const saveDraft = (d?: Draft) => {
  try {
    if (d) localStorage.setItem(KEY, JSON.stringify(d));
    else localStorage.removeItem(KEY);
  } catch {
    /* Storage is full or blocked. The draft still works until the tab closes. */
  }
};

const parts = (iso: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minute: Number(p.minute) };
};
export const londonDay = (offset = 0) => parts(new Date(Date.now() + offset * 86_400_000).toISOString()).day;
export const slotIso = (day: string, hour: number, minute = 0) => { const [y, m, d] = day.split('-').map(Number); return londonTime(y!, m!, d!, hour, minute).toISOString(); };
export const draftTime = (d: Draft): string | undefined => (d.asap ? new Date(Date.now() + 30 * 60_000).toISOString() : d.day && d.hour !== undefined ? slotIso(d.day, d.hour, d.minute) : undefined);

export const draftFrom = (u: Understanding): Draft => {
  const id = u.serviceId ?? 'parcel';
  const when = u.collectionAt ? parts(u.collectionAt) : undefined;
  const asap = u.urgency === 'priority';
  const floor = (f?: number): Access => ({ ...door(), floor: f ?? 0, lift: u.lift ?? false });
  const d = newDraft(id, {
    pickup: u.pickup, dropoff: u.dropoff, items: u.items, home: u.propertySize, asap, ...(when && !asap ? { day: when.day, ...(u.timeGiven ? { hour: when.hour, minute: when.minute } : {}) } : {}),
    pickupAccess: floor(u.pickupFloor), dropoffAccess: floor(u.dropoffFloor), packing: u.packing, dismantling: u.dismantling ? 1 : 0, wasteKind: u.wasteKind ?? 'household',
  });
  return { ...d, seller: { ...d.seller, platform: u.sellerPlatform ?? d.seller.platform } };
};

export const isQuoteService = (id: ServiceId) => id === 'freight' || id === 'storage' || id === 'task';
export const needsDropoff = (id: ServiceId) => id !== 'waste_removal' && id !== 'task' && id !== 'storage';
export const light = (id: ServiceId) => id === 'instant_delivery' || id === 'parcel';
export const stepReady = (d: Draft, step: number): string | undefined => {
  if (step === 0) {
    if (d.serviceId === 'task') return d.title.trim().length < 3 ? 'Say what needs doing.' : d.notes.trim().length < 10 ? 'Add a sentence about the work.' : undefined;
    if (!d.items.length) return 'Add at least one item.';
    if (d.serviceId === 'marketplace_collection' && d.seller.name.trim().length < 2) return 'Add the seller’s name so the driver asks for the right person.';
  }
  if (step === 1) {
    if (!d.pickup) return 'Choose the pickup.';
    if (needsDropoff(d.serviceId) && !d.dropoff) return 'Choose where it is going.';
    if (d.pickup && d.pickup.id === d.dropoff?.id) return 'Pickup and drop-off are the same place.';
    for (const c of [d.pickupContact, d.dropoffContact]) if ((c.name || c.phone) && (c.name.trim().length < 2 || !/^\+?[\d\s()-]{9,18}$/.test(c.phone.trim()))) return 'Add both a name and a full phone number for the contact, or clear them.';
  }
  if (step === 2) { const t = draftTime(d); if (!t) return 'Choose a day and a time.'; if (new Date(t).getTime() < Date.now()) return 'That time has passed. Choose a later one.'; }
  return undefined;
};

export const draftDetails = (d: Draft): JobDetails => {
  const contact = (c: Contact) => (c.name.trim() && c.phone.trim() ? c : undefined);
  return {
    notes: d.notes.trim() || undefined, pickupContact: contact(d.pickupContact), dropoffContact: contact(d.dropoffContact), pickupAccess: d.pickupAccess, dropoffAccess: needsDropoff(d.serviceId) ? d.dropoffAccess : undefined,
    propertySize: d.home, packing: d.packing || undefined, dismantling: d.dismantling || undefined, photos: d.photos.length ? d.photos : undefined, wasteKind: d.serviceId === 'waste_removal' ? d.wasteKind : undefined,
    seller: d.serviceId === 'marketplace_collection' && d.seller.name.trim() ? { ...d.seller, phone: d.seller.phone || undefined, listing: d.seller.listing || undefined } : undefined,
    taskHours: d.serviceId === 'task' ? d.taskHours : undefined, storageMonths: d.serviceId === 'storage' ? d.storageMonths : undefined,
  };
};
