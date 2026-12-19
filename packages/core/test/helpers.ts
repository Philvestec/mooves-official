import { createMemoryStore, createPlatform, createSandboxProcessor, SANDBOX_CARDS, type Actor } from '../src';

export const setup = (start = new Date('2026-12-21T10:00:00Z')) => {
  let clock = start.getTime();
  let seq = 0;
  const store = createMemoryStore();
  const platform = createPlatform({
    store,
    processor: createSandboxProcessor(),
    now: () => new Date(clock),
    newId: (p) => `${p}_${++seq}`,
    newCode: () => '1234',
  });
  const tick = (ms = 1000) => (clock += ms);
  const admin: Actor = { userId: platform.createAdmin({ email: 'ops@mooves.test', name: 'Ops' }).id, role: 'admin' };
  const customer: Actor = { userId: platform.registerUser({ email: 'sam@test.dev', name: 'Sam Customer', role: 'customer' }).id, role: 'customer' };

  const makeDriver = (email: string, vehicleClass: 'bike' | 'car' | 'small_van' | 'luton_van' = 'small_van', placeId = 'kings-cross', waste = false) => {
    const user = platform.registerUser({ email, name: `Driver ${email}`, role: 'driver' });
    const actor: Actor = { userId: user.id, role: 'driver' };
    platform.submitDriverOnboarding(actor, {
      licenceNumber: 'SMITH901234',
      documents: [
        { kind: 'driving_licence', reference: 'lic.jpg' },
        { kind: 'right_to_work', reference: 'rtw.pdf' },
        { kind: 'vehicle_insurance', reference: 'ins.pdf' },
        ...(waste ? [{ kind: 'waste_carrier_licence' as const, reference: 'wcl.pdf' }] : []),
      ],
      vehicle: { vehicleClass, registration: 'AB12 CDE' },
      wasteCarrierRegistration: waste ? 'CBDU123456' : undefined,
    });
    platform.reviewDriver(admin, { driverId: user.id, decision: 'approved', note: 'Documents checked' });
    platform.setAvailability(actor, { online: true, placeId });
    return actor;
  };

  const quote = (serviceId = 'bulky_item', extra: Record<string, unknown> = {}) =>
    platform.createQuote(customer, {
      serviceId, pickupPlaceId: 'camden-town', dropoffPlaceId: 'brixton',
      items: [{ description: 'Two-seat sofa', size: 'large', quantity: 1 }],
      collectionAt: new Date(clock + 3600_000).toISOString(), ...extra,
    });

  const bookAndPay = (serviceId = 'bulky_item', card: string = SANDBOX_CARDS.success) => {
    const q = quote(serviceId);
    const job = platform.confirmBooking(customer, { quoteId: q.id, idempotencyKey: `book-${q.id}` });
    return platform.authorisePayment(customer, { jobId: job.id, cardNumber: card, idempotencyKey: `pay-${job.id}` });
  };

  return { store, platform, admin, customer, makeDriver, quote, bookAndPay, tick };
};
