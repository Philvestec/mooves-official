import { z } from 'zod';

const id = z.string().min(1).max(64);
const idempotencyKey = z.string().min(8).max(100);

export const schemas = {
  registerUser: z.object({
    email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
    name: z.string().trim().min(2, 'Enter your full name.').max(80),
    role: z.enum(['customer', 'driver']),
  }),
  createQuote: z.object({
    serviceId: z.string(),
    pickupPlaceId: id,
    dropoffPlaceId: id,
    items: z.array(z.object({
      description: z.string().trim().min(1, 'Describe each item.').max(120),
      size: z.enum(['envelope', 'small', 'medium', 'large', 'xl']),
      quantity: z.number().int().min(1).max(200),
      fragile: z.boolean().optional(),
    })).min(1, 'Add at least one item.').max(60),
    urgency: z.enum(['standard', 'priority']).default('standard'),
    stairsFlights: z.number().int().min(0).max(20).default(0),
    insurance: z.boolean().default(false),
    collectionAt: z.string().datetime({ offset: true }),
  }),
  confirmBooking: z.object({ quoteId: id, idempotencyKey }),
  authorisePayment: z.object({ jobId: id, cardNumber: z.string().min(1).max(30), idempotencyKey }),
  jobRef: z.object({ jobId: id }),
  cancelJob: z.object({ jobId: id, reason: z.string().trim().min(3, 'Give a reason.').max(300) }),
  driverOnboarding: z.object({
    licenceNumber: z.string().trim().min(5, 'Enter your licence number.').max(20),
    documents: z.array(z.object({
      kind: z.enum(['driving_licence', 'right_to_work', 'vehicle_insurance', 'goods_in_transit_insurance', 'waste_carrier_licence']),
      reference: z.string().trim().min(1).max(120),
    })).min(1),
    vehicle: z.object({
      vehicleClass: z.enum(['bike', 'car', 'small_van', 'luton_van', 'truck_7_5t']),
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
    })).max(10).default([]),
  }),
  reportFailure: z.object({ jobId: id, reason: z.string().trim().min(3).max(300) }),
  recordLocation: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  reviewJob: z.object({ jobId: id, rating: z.number().int().min(1).max(5), comment: z.string().trim().max(500).default('') }),
  refundJob: z.object({ jobId: id, amount: z.number().int().positive(), reason: z.string().trim().min(3).max(300) }),
  searchPlaces: z.object({ query: z.string().max(80).default('') }),
  empty: z.object({}).default({}),
};

export type Schemas = typeof schemas;
export type Input<K extends keyof Schemas> = z.input<Schemas[K]>;
