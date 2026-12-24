import {
  createMemoryStore, createPlatform, createSandboxProcessor, DomainError, isReadOperation, runOperation,
  type Actor, type OperationInput, type OperationName, type OperationResult, type Platform, type Role, type StoreSnapshot, type User,
} from '@mooves/core';

export type Session = { user: User; role: Role };

/** One client contract for the UI. Sandbox runs the core engines in the browser; Http calls apps/api. */
export interface MoovesClient {
  readonly mode: 'sandbox' | 'api';
  session(): Session | undefined;
  call<K extends OperationName>(name: K, ...input: OperationInput<K> extends undefined ? [] : [OperationInput<K>]): Promise<Awaited<OperationResult<K>>>;
  services(): ReturnType<Platform['listServices']>;
  places(query: string): Promise<ReturnType<Platform['searchPlaces']>>;
  subscribe(fn: () => void): () => void;
}

export class ClientError extends Error {
  constructor(readonly code: string, message: string, readonly details?: unknown) {
    super(message);
  }
}

const STORAGE_KEY = 'mooves.sandbox.v2'; // raise the number when saved sample data changes shape

const safeStorage = {
  read(): Partial<StoreSnapshot> | undefined {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Partial<StoreSnapshot>) : undefined;
    } catch {
      return undefined;
    }
  },
  write(s: StoreSnapshot) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    } catch {
      /* storage unavailable: sandbox keeps working in memory */
    }
  },
  clear() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
  },
};

export const SANDBOX_PERSONAS: Record<Role, { email: string; name: string }> = {
  customer: { email: 'sam.customer@sandbox.mooves', name: 'Sam Carter' },
  driver: { email: 'dee.driver@sandbox.mooves', name: 'Dee Marsh' },
  business: { email: 'bea.business@sandbox.mooves', name: 'Bea Lind' },
  admin: { email: 'ops@sandbox.mooves', name: 'Operations' },
};

export type SandboxClient = MoovesClient & {
  switchRole(role: Role): void;
  /** Registers a fresh account and signs in as it, so onboarding can be tried from the start. */
  newAccount(role: 'customer' | 'driver' | 'business', who: { name: string; email: string }): void;
  /** Runs the sample driver's next real step on a job, using the same operations the driver app uses. */
  playDriver(jobId: string): string;
  /** Asks the sample driver and sample business to price an open request. */
  playOffers(requestId: string): string;
  reset(): void;
};

const ACTIVE_KEY = 'mooves.sandbox.active';
const store2 = {
  get(): Partial<Record<Role, string>> {
    try {
      return JSON.parse(localStorage.getItem(ACTIVE_KEY) ?? '{}');
    } catch {
      return {};
    }
  },
  set(v: Partial<Record<Role, string>>) {
    try {
      localStorage.setItem(ACTIVE_KEY, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  },
};

/**
 * Preview sandbox: the same Platform use cases as the API, over an in-memory store saved
 * to this browser. Sign-in is replaced by choosing a sample person; payments use the
 * sandbox processor, which never moves money.
 */
export const createSandboxClient = (): SandboxClient => {
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((fn) => fn());
  let platform: Platform;
  let role: Role = 'customer';
  let sample: Record<Role, User>;
  let active: Partial<Record<Role, string>> = store2.get();
  // Cached so React's useSyncExternalStore sees a stable snapshot between changes.
  let current: Session | undefined;
  const userFor = (r: Role): User => (active[r] ? platform.findUserByEmail(active[r]!) : undefined) ?? sample[r];
  const refreshSession = () => {
    current = { user: userFor(role), role };
  };
  const as = (r: Role): Actor => ({ userId: sample[r].id, role: r });

  /** Gives a new visitor a verified driver and an operating business, created through the real operations. */
  const prepare = () => {
    const [dee, bea, ops] = [as('driver'), as('business'), as('admin')];
    const profile = platform.me(dee).driver;
    if (profile?.status === 'onboarding') {
      const expiresOn = new Date(Date.now() + 300 * 86_400_000).toISOString().slice(0, 10);
      platform.submitDriverOnboarding(dee, {
        licenceNumber: 'SANDBOX901234', wasteCarrierRegistration: 'SANDBOX-WASTE',
        documents: (['driving_licence', 'right_to_work', 'vehicle_insurance', 'waste_carrier_licence'] as const).map((kind) => ({ kind, reference: 'Sandbox document', expiresOn })),
        vehicle: { vehicleClass: 'luton_van', registration: 'MV26 OVE' },
      });
      platform.reviewDriver(ops, { driverId: dee.userId, decision: 'approved', note: 'Sandbox set-up' });
      platform.setAvailability(dee, { online: true, placeId: 'kings-cross' });
    }
    if (!platform.getBusiness(bea)) {
      platform.createBusiness(bea, { name: 'Harbour Row Logistics', billingEmail: SANDBOX_PERSONAS.business.email, placeId: 'canary-wharf', operates: true });
      platform.inviteMember(bea, { email: SANDBOX_PERSONAS.driver.email, teamRole: 'driver' });
      platform.addStorageSite(bea, { name: 'Harbour Row store', placeId: 'stratford', capacityM3: 400 });
    }
  };

  const boot = (initial?: Partial<StoreSnapshot>) => {
    const store = createMemoryStore(initial, safeStorage.write);
    platform = createPlatform({ store, processor: createSandboxProcessor() });
    const make = (r: Role): User => {
      const p = SANDBOX_PERSONAS[r];
      return platform.findUserByEmail(p.email) ?? (r === 'admin' ? platform.createAdmin(p) : platform.registerUser({ ...p, role: r }));
    };
    sample = { customer: make('customer'), driver: make('driver'), business: make('business'), admin: make('admin') };
    try {
      prepare();
    } catch {
      /* An older saved sandbox may already be part way through; it stays usable as it is. */
    }
    refreshSession();
  };
  boot(safeStorage.read());

  if (typeof window !== 'undefined')
    window.addEventListener('storage', (e) => {
      if (e.key === STORAGE_KEY) {
        boot(safeStorage.read());
        emit();
      }
    });

  const guard = <R>(fn: () => R): R => {
    try {
      return fn();
    } catch (err) {
      if (err instanceof DomainError) throw new ClientError(err.code, err.message, err.details);
      throw err;
    }
  };

  return {
    mode: 'sandbox',
    session: () => current,
    switchRole(next) {
      if (role === next) return;
      role = next;
      refreshSession();
      emit();
    },
    newAccount(r, who) {
      guard(() => platform.registerUser({ ...who, role: r }));
      active = { ...active, [r]: who.email.trim().toLowerCase() };
      store2.set(active);
      role = r;
      refreshSession();
      emit();
    },
    reset() {
      safeStorage.clear();
      active = {};
      store2.set(active);
      boot();
      emit();
    },
    playDriver(jobId) {
      return guard(() => {
        const dee = as('driver');
        const { job } = platform.getJob(as('admin'), { jobId });
        if (!('pickupCode' in job)) return '';
        const advance = (to: Parameters<Platform['advanceJob']>[1]['to'], extra: Partial<Parameters<Platform['advanceJob']>[1]> = {}) => platform.advanceJob(dee, { jobId, to, ...extra });
        const evidence = (kinds: ('pickup_photo' | 'item_condition' | 'seller_handover' | 'delivery_photo' | 'waste_transfer_note')[]) => kinds.map((kind) => ({ kind, note: 'Preview step, no photo taken' }));
        let said = '';
        if (job.driverId && job.driverId !== dee.userId) said = 'Another driver has this job. Switch to the driver app to move it on.';
        else if (job.state === 'SEARCHING' && job.providerBusinessId) {
          platform.assignFleetDriver(as('business'), { jobId, driverId: dee.userId });
          said = 'Harbour Row assigned Dee.';
        } else if (job.state === 'SEARCHING' || job.state === 'OFFERED') {
          platform.setAvailability(dee, { online: true, placeId: job.pickup.id });
          if (!platform.listOffers(dee).some((o) => o.job.id === jobId)) {
            const why = platform.dispatchDiagnostics(as('admin'), { jobId }).find((d) => d.driverId === dee.userId)?.reasons.join(', ').replace(/_/g, ' ');
            said = `Dee cannot take this one: ${why || 'not available'}.`;
          } else {
            platform.acceptOffer(dee, { jobId });
            said = 'Dee accepted the job.';
          }
        } else if (job.state === 'ASSIGNED') { advance('DRIVER_EN_ROUTE'); said = 'Dee set off to collect.'; }
        else if (job.state === 'DRIVER_EN_ROUTE') { advance('ARRIVED'); said = 'Dee is at the pickup.'; }
        else if (job.state === 'ARRIVED') { advance('PICKED_UP', { code: job.pickupCode, evidence: evidence(['pickup_photo', 'item_condition', 'seller_handover']) }); said = 'Collected with the code.'; }
        else if (job.state === 'PICKED_UP') { advance('IN_TRANSIT'); said = 'On the move.'; }
        else if (job.state === 'IN_TRANSIT') {
          const d = platform.me(dee).driver?.location;
          const mid = { lat: (job.pickup.lat + job.dropoff.lat * 2) / 3, lng: (job.pickup.lng + job.dropoff.lng * 2) / 3 };
          if (!d || (d.lat === job.pickup.lat && d.lng === job.pickup.lng)) { platform.recordLocation(dee, mid); said = 'Two thirds of the way there.'; }
          else { advance('DESTINATION_ARRIVAL'); said = 'Dee has arrived.'; }
        } else if (job.state === 'DESTINATION_ARRIVAL') { advance('DELIVERED', { code: job.deliveryCode, evidence: evidence(['delivery_photo', 'waste_transfer_note']) }); said = 'Delivered and settled.'; }
        else said = 'Nothing for the driver to do right now.';
        queueMicrotask(emit);
        return said;
      });
    },
    playOffers(requestId) {
      return guard(() => {
        const found = platform.listMarketplace(as('business')).find((x) => x.request.id === requestId);
        if (!found) return 'This request already closed.';
        const { request: r, load } = found;
        const base = r.serviceId === 'task' ? Math.round((r.details?.taskHours ?? 1) * 3200) : r.serviceId === 'storage' ? 5500 + Math.round(load.m3 * 1800) * (r.details?.storageMonths ?? 1) : 9500 + Math.round(load.m3 * 1400);
        platform.sendOffer(as('business'), { requestId, amount: base, note: 'Sample offer for this preview.', siteId: r.serviceId === 'storage' ? platform.getBusiness(as('business'))!.sites[0]?.id : undefined });
        if (r.serviceId !== 'storage' && platform.listMarketplace(as('driver')).some((x) => x.request.id === requestId)) platform.sendOffer(as('driver'), { requestId, amount: Math.round((base * 0.92) / 100) * 100, note: 'Sample offer for this preview.' });
        queueMicrotask(emit);
        return 'Sample offers are in.';
      });
    },
    async call(name, ...rest) {
      return guard(() => {
        const result = runOperation(platform, { userId: userFor(role).id, role }, name, rest[0] as never);
        if (!isReadOperation(name)) queueMicrotask(() => { refreshSession(); emit(); });
        return result as never;
      });
    },
    services: () => platform.listServices(),
    places: async (q) => platform.searchPlaces({ query: q }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
};

const REFRESH_MS = 6000;
/** HTTP client for a deployed apps/api. Enabled when VITE_MOOVES_API_URL is set at build time. */
export type HttpClient = ReturnType<typeof createHttpClient>;
export const createHttpClient = (baseUrl: string, services: ReturnType<Platform['listServices']>) => {
  const listeners = new Set<() => void>();
  let current: (Session & { token: string }) | undefined;
  try {
    const raw = sessionStorage.getItem('mooves.session');
    if (raw) current = JSON.parse(raw);
  } catch {
    /* ignore */
  }
  const persist = () => {
    try {
      if (current) sessionStorage.setItem('mooves.session', JSON.stringify(current));
      else sessionStorage.removeItem('mooves.session');
    } catch {
      /* ignore */
    }
  };
  const emit = () => listeners.forEach((fn) => fn());
  // Other people move a job along, so ask again while someone is looking. Push updates can replace this later.
  if (typeof window !== 'undefined') setInterval(() => { if (current && document.visibilityState === 'visible') emit(); }, REFRESH_MS);
  const request = async (path: string, body?: unknown, auth = true) => {
    let res: Response;
    try {
      res = await fetch(baseUrl + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json', ...(auth && current ? { authorization: `Bearer ${current.token}`, 'x-mooves-role': current.role } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ClientError('NETWORK', 'Mooves could not be reached. Check your connection and try again.');
    }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && current) {
        current = undefined;
        persist();
        emit();
      }
      throw new ClientError(json.error?.code ?? 'HTTP', json.error?.message ?? `Request failed (${res.status})`, json.error?.details);
    }
    return json;
  };
  const client: MoovesClient & {
    login(email: string, password: string, role: Role): Promise<void>;
    register(input: { email: string; name: string; password: string; role: 'customer' | 'driver' | 'business' }): Promise<void>;
    logout(): Promise<void>;
    switchRole(role: Role): void;
  } = {
    mode: 'api',
    session: () => current,
    async call(name, ...rest) {
      const json = await request(`/v1/ops/${name}`, rest[0] ?? {});
      if (!isReadOperation(name)) queueMicrotask(emit);
      return json.data;
    },
    services: () => services,
    places: async (q) => request(`/v1/places?q=${encodeURIComponent(q)}`, undefined, false),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    async login(email, password, role) {
      const json = await request('/v1/auth/login', { email, password }, false);
      if (!json.user.roles.includes(role)) throw new ClientError('FORBIDDEN', `This account is not a ${role} account.`);
      current = { user: json.user, role, token: json.token };
      persist();
      emit();
    },
    async register(input) {
      const json = await request('/v1/auth/register', input, false);
      current = { user: json.user, role: input.role, token: json.token };
      persist();
      emit();
    },
    async logout() {
      await request('/v1/auth/logout', {}).catch(() => undefined);
      current = undefined;
      persist();
      emit();
    },
    switchRole(role) {
      if (current && current.user.roles.includes(role)) {
        current = { ...current, role };
        persist();
        emit();
      }
    },
  };
  return client;
};
