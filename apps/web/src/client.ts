import {
  createMemoryStore, createPlatform, createSandboxProcessor, DomainError, runOperation,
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

const STORAGE_KEY = 'mooves.sandbox.v1';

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

export const SANDBOX_PERSONAS: { role: Role; email: string; name: string; blurb: string }[] = [
  { role: 'customer', email: 'sam.customer@sandbox.mooves', name: 'Sam (sandbox customer)', blurb: 'Book and track jobs' },
  { role: 'driver', email: 'dee.driver@sandbox.mooves', name: 'Dee (sandbox driver)', blurb: 'Onboard, accept and complete jobs' },
  { role: 'admin', email: 'ops@sandbox.mooves', name: 'Ops (sandbox admin)', blurb: 'Verify drivers, dispatch, ledger, audit' },
];

/**
 * Preview sandbox: the same Platform use cases as the API, over an in-memory store saved
 * to this browser. Sign-in is replaced by choosing a sandbox persona; payments use the
 * sandbox processor, which never moves money.
 */
export const createSandboxClient = (): MoovesClient & { switchRole(role: Role): void; reset(): void } => {
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((fn) => fn());
  let platform: Platform;
  let role: Role = 'customer';
  const actors = new Map<Role, User>();
  // Cached so React's useSyncExternalStore sees a stable snapshot between changes.
  let current: Session | undefined;
  const refreshSession = () => {
    current = { user: actors.get(role)!, role };
  };

  const boot = (initial?: Partial<StoreSnapshot>) => {
    const store = createMemoryStore(initial, safeStorage.write);
    platform = createPlatform({ store, processor: createSandboxProcessor() });
    actors.clear();
    for (const p of SANDBOX_PERSONAS) {
      const existing = platform.findUserByEmail(p.email);
      const user = existing ?? (p.role === 'admin' ? platform.createAdmin(p) : platform.registerUser({ email: p.email, name: p.name, role: p.role }));
      actors.set(p.role, user);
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

  const actor = (): Actor => ({ userId: actors.get(role)!.id, role });

  return {
    mode: 'sandbox',
    session: () => current,
    switchRole(next) {
      role = next;
      refreshSession();
      emit();
    },
    reset() {
      safeStorage.clear();
      boot();
      emit();
    },
    async call(name, ...rest) {
      try {
        const result = runOperation(platform, actor(), name, rest[0] as never);
        if (!/^(list|get|me|admin|ledger|audit|driverEarnings|dispatch)/.test(name)) queueMicrotask(emit);
        return result as never;
      } catch (err) {
        if (err instanceof DomainError) throw new ClientError(err.code, err.message, err.details);
        throw err;
      }
    },
    services: () => platform.listServices(),
    places: async (q) => platform.searchPlaces({ query: q }),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
};

/** HTTP client for a deployed apps/api. Enabled when VITE_MOOVES_API_URL is set at build time. */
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
    register(input: { email: string; name: string; password: string; role: 'customer' | 'driver' }): Promise<void>;
    logout(): Promise<void>;
    switchRole(role: Role): void;
  } = {
    mode: 'api',
    session: () => current,
    async call(name, ...rest) {
      const json = await request(`/v1/ops/${name}`, rest[0] ?? {});
      if (!/^(list|get|me|admin|ledger|audit|driverEarnings|dispatch)/.test(name)) queueMicrotask(emit);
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
