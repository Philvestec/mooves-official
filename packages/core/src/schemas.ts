import { z } from 'zod';
import { JOB_STATES } from './workflow';

const id = z.string().min(1).max(64);
const idempotencyKey = z.string().min(8).max(100);

const text = (min: number, max: number, message: string) => z.string().trim().min(min, message).max(max);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date.');
const pence = z.number().int();
/** Photos are resized on the device; this caps each at roughly 90 KB. */
const photo = z.string().regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, 'Photos must be images.').max(120_000, 'That photo is too large.');
const photos = z.array(photo).max(4, 'Add up to four photos.');
const contact = z.object({ name: text(2, 80, 'Enter a contact name.'), phone: z.string().trim().regex(/^\+?[\d\s()-]{9,18}$/, 'Enter a phone number, including the area code.') });
const access = z.object({ floor: z.number().int().min(0).max(40), lift: z.boolean(), parkingMetres: z.number().int().min(0).max(300) });
const vehicleClass = z.enum(['bike', 'car', 'small_van', 'luton_van', 'truck_7_5t']);
const item = z.object({
  description: text(1, 120, 'Describe each item.'),
  size: z.enum(['envelope', 'small', 'medium', 'large', 'xl']),
  quantity: z.number().int().min(1).max(200),
  fragile: z.boolean().optional(),
});
const details = z.object({
  notes: z.string().trim().max(600).optional(),
  reference: z.string().trim().max(60).optional(),
  pickupContact: contact.optional(),
  dropoffContact: contact.optional(),
  pickupAccess: access.optional(),
  dropoffAccess: access.optional(),
  propertySize: z.string().max(40).optional(),
  packing: z.boolean().optional(),
  dismantling: z.number().int().min(0).max(30).optional(),
  crew: z.number().int().min(1).max(4).optional(),
  seller: z.object({
    platform: text(2, 40, 'Say where you bought it.'), name: text(2, 80, "Enter the seller's name."),
    phone: z.string().trim().max(20).optional(), listing: z.string().trim().max(200).optional(), paid: z.boolean(),
  }).optional(),
  wasteKind: z.enum(['household', 'furniture', 'garden', 'appliances', 'builders']).optional(),
  photos: photos.optional(),
  taskHours: z.number().min(0.5).max(12).optional(),
  storageMonths: z.number().int().min(1).max(36).optional(),
});
const place = id;

export const schemas = {
  registerUser: z.object({
    email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
    name: z.string().trim().min(2, 'Enter your full name.').max(80),
    role: z.enum(['customer', 'driver', 'business']),
  }),
  createQuote: z.object({
    serviceId: z.string(),
    pickupPlaceId: id,
    /** Not needed for waste: Mooves prices to the nearest disposal area. */
    dropoffPlaceId: id.optional(),
    details: details.optional(),
    items: z.array(item).min(1, 'Add at least one item.').max(60),
    urgency: z.enum(['standard', 'priority']).default('standard'),
    stairsFlights: z.number().int().min(0).max(20).default(0),
    insurance: z.boolean().default(false),
    collectionAt: z.string().datetime({ offset: true }),
  }),
  confirmBooking: z.object({ quoteId: id, idempotencyKey }),
  authorisePayment: z.object({ jobId: id, cardNumber: z.string().min(1).max(30).optional(), paymentMethodId: id.optional(), idempotencyKey }),
  jobRef: z.object({ jobId: id }),
  cancelJob: z.object({ jobId: id, reason: z.string().trim().min(3, 'Give a reason.').max(300) }),
  driverOnboarding: z.object({
    licenceNumber: z.string().trim().min(5, 'Enter your licence number.').max(20),
    documents: z.array(z.object({
      kind: z.enum(['driving_licence', 'right_to_work', 'vehicle_insurance', 'goods_in_transit_insurance', 'waste_carrier_licence']),
      reference: z.string().trim().min(1).max(120),
      expiresOn: day.optional(),
    })).min(1),
    vehicle: z.object({
      vehicleClass,
      registration: z.string().trim().toUpperCase().min(2, 'Enter the registration.').max(10),
    }),
    wasteCarrierRegistration: z.string().trim().max(20).optional(),
  }),
  reviewDriver: z.object({ driverId: id, decision: z.enum(['approved', 'rejected']), note: z.string().trim().min(3, 'Add a review note.').max(500) }),
  setAvailability: z.object({ online: z.boolean(), placeId: id.optional() }),
  advanceJob: z.object({
    jobId: id,
    to: z.enum(['DRIVER_EN_ROUTE', 'ARRIVED', 'PICKED_UP', 'IN_TRANSIT', 'DESTINATION_ARRIVAL', 'DELIVERED']),
    code: z.string().trim().max(10).optional(),
    evidence: z.array(z.object({
      kind: z.enum(['pickup_photo', 'delivery_photo', 'item_condition', 'seller_handover', 'waste_transfer_note']),
      note: z.string().trim().min(2, 'Add a short note to each piece of evidence.').max(500),
      fileName: z.string().max(200).optional(),
      photo: photo.optional(),
    })).max(10).default([]),
  }),
  reportFailure: z.object({ jobId: id, reason: z.string().trim().min(3).max(300) }),
  recordLocation: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  reviewJob: z.object({ jobId: id, rating: z.number().int().min(1).max(5), comment: z.string().trim().max(500).default('') }),
  refundJob: z.object({ jobId: id, amount: z.number().int().positive(), reason: z.string().trim().min(3).max(300) }),
  searchPlaces: z.object({ query: z.string().max(80).default('') }),
  empty: z.object({}).default({}),

  // account
  profile: z.object({ name: text(2, 80, 'Enter your full name.'), phone: z.string().trim().max(20).optional(), marketing: z.boolean(), jobUpdates: z.boolean() }),
  address: z.object({ label: text(1, 40, 'Name this address.'), placeId: place, detail: z.string().trim().max(120).optional(), access: access.optional() }),
  ref: z.object({ id }),
  card: z.object({ cardNumber: z.string().min(12).max(30) }),
  closeAccount: z.object({ confirm: z.literal('CLOSE', { message: 'Type CLOSE to confirm.' }) }),
  // conversation and support
  message: z.object({ jobId: id, body: text(1, 1000, 'Write a message.') }),
  ticket: z.object({ kind: z.enum(['question', 'dispute', 'incident']), category: text(2, 60, 'Choose what this is about.'), body: text(5, 2000, 'Tell us what happened.'), jobId: id.optional(), photos: photos.optional() }),
  ticketReply: z.object({ id, body: text(1, 2000, 'Write a reply.') }),
  resolveTicket: z.object({ id, note: text(3, 1000, 'Explain the outcome.'), refund: pence.min(0).default(0) }),
  // booking changes
  reschedule: z.object({ jobId: id, collectionAt: z.string().datetime({ offset: true }) }),
  proposeChange: z.object({ jobId: id, items: z.array(item).min(1, 'Add the extra item.').max(20), reason: text(3, 300, 'Say why this is needed.') }),
  decideChange: z.object({ jobId: id, approve: z.boolean(), paymentMethodId: id.optional() }),
  // marketplace
  request: z.object({
    serviceId: z.enum(['freight', 'task', 'storage', 'house_removal']), title: text(3, 100, 'Give the job a short title.'), description: text(10, 1500, 'Describe the work in a sentence or two.'),
    pickupPlaceId: place, dropoffPlaceId: place.optional(), items: z.array(item).max(60).default([]), collectionAt: z.string().datetime({ offset: true }), details: details.optional(),
  }),
  offer: z.object({ requestId: id, amount: pence.min(500, 'The lowest offer is £5.').max(5_000_000), note: z.string().trim().max(500).default(''), siteId: id.optional() }),
  // business
  business: z.object({ name: text(2, 100, 'Enter the business name.'), companyNumber: z.string().trim().regex(/^([A-Za-z]{2}\d{6}|\d{8})?$/, 'Company numbers have 8 characters.').optional(), billingEmail: z.string().trim().toLowerCase().email('Enter a billing email.'), placeId: place, operates: z.boolean() }),
  member: z.object({ email: z.string().trim().toLowerCase().email('Enter an email address.'), teamRole: z.enum(['manager', 'dispatcher', 'finance', 'driver']) }),
  vehicle: z.object({ vehicleClass, registration: z.string().trim().toUpperCase().min(2, 'Enter the registration.').max(10), motExpiresOn: day, insuranceExpiresOn: day }),
  site: z.object({ name: text(2, 80, 'Name the site.'), placeId: place, capacityM3: z.number().int().min(1).max(100_000) }),
  csv: z.object({ csv: z.string().min(1, 'Choose a CSV file.').max(400_000) }),
  bulk: z.object({ quoteIds: z.array(id).min(1).max(100), paymentMethodId: id, idempotencyKey }),
  repeat: z.object({ jobId: id, dates: z.array(z.string().datetime({ offset: true })).min(1).max(12) }),
  assign: z.object({ jobId: id, driverId: id, reason: text(3, 300, 'Give a reason for the record.') }),
  apiKey: z.object({ label: text(2, 60, 'Name this key.') }),
  webhook: z.object({ url: z.string().trim().url('Enter a full URL.').startsWith('https://', 'Webhook URLs must start with https://').max(300) }),
  // driver money
  expense: z.object({ category: z.enum(['fuel', 'parking', 'tolls', 'maintenance', 'other']), amount: pence.min(1, 'Enter an amount.').max(1_000_000), note: z.string().trim().max(200).default(''), on: day }),
  // operations
  exception: z.object({ jobId: id, action: z.enum(['retry', 'cancel']), reason: text(3, 300, 'Give a reason for the record.') }),
  userStatus: z.object({ userId: id, status: z.enum(['active', 'suspended']), reason: text(3, 300, 'Give a reason for the record.') }),
  serviceSetting: z.object({ serviceId: z.string(), enabled: z.boolean(), note: text(3, 300, 'Give a reason for the record.') }),
  rateCard: z.object({
    note: text(3, 300, 'Say what changed and why.'),
    rules: z.object({ platformFeeBasisPoints: z.number().int().min(0).max(5000), priorityBasisPoints: z.number().int().min(0).max(20_000), outOfHoursBasisPoints: z.number().int().min(0).max(20_000), stairsPerFlightPerHelper: pence.min(0).max(20_000), carryPer10m: pence.min(0).max(20_000) }).partial(),
    services: z.record(z.string(), z.object({ baseFee: pence.min(0).max(1_000_000), perKm: pence.min(0).max(100_000), labourPerMin: pence.min(0).max(10_000) })).default({}),
  }),
  jobFilter: z.object({ state: z.enum(JOB_STATES).optional() }).default({}),
};

export type Schemas = typeof schemas;
export type Input<K extends keyof Schemas> = z.input<Schemas[K]>;
