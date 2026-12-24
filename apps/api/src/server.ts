import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { createPlatform, createSandboxProcessor, DomainError, httpStatusFor, isOperationName, runOperation, schemas, sha256Hex, type OperationName, type Platform, type Role } from '@mooves/core';
import { z } from 'zod';
import { createAuth, createRateLimiter } from './auth';
import { createSqliteStore, openDatabase } from './sqliteStore';
import { createWebhookWorker, type Resolve } from './webhooks';

export type ApiConfig = {
  databaseFile: string;
  /** Comma-separated list of allowed browser origins. */
  corsOrigins: string[];
  bootstrapAdmin?: { email: string; name: string; password: string };
  /** Overridable for tests; production uses DNS plus a private-address check. */
  webhookTransport?: { fetch: typeof fetch; resolve: Resolve };
  log?: (entry: Record<string, unknown>) => void;
};

/** Large enough for four resized photos or a 100-row CSV. */
const MAX_BODY_BYTES = 640 * 1024;
/** Booking and tracking only: a leaked key cannot change the team, cards or settings. */
const API_KEY_OPERATIONS: OperationName[] = ['getEstimate', 'createQuote', 'confirmBooking', 'authorisePayment', 'cancelJob', 'rescheduleJob', 'listMyJobs', 'getJob', 'previewBulk', 'bookBulk'];
const passwordSchema = z.string().min(10, 'Use at least 10 characters for your password.').max(200);

const readJson = (req: IncomingMessage): Promise<unknown> =>
  new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        reject(new DomainError('VALIDATION', 'Request body too large.'));
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new DomainError('VALIDATION', 'Body must be valid JSON.'));
      }
    });
    req.on('error', reject);
  });

export const createApi = (config: ApiConfig): { server: Server; platform: Platform; webhooks: ReturnType<typeof createWebhookWorker>; close: () => void } => {
  const db = openDatabase(config.databaseFile);
  const store = createSqliteStore(db);
  // Live payments require a processor adapter + credentials; until then the API runs in sandbox mode.
  const platform = createPlatform({ store, processor: createSandboxProcessor() });
  const auth = createAuth(db);
  const authLimiter = createRateLimiter(10, 60_000);
  const opsLimiter = createRateLimiter(240, 60_000);
  const log = config.log ?? ((e) => process.stdout.write(`${JSON.stringify(e)}\n`));

  if (config.bootstrapAdmin) {
    const admin = platform.createAdmin(config.bootstrapAdmin);
    if (!db.prepare('SELECT 1 FROM credentials WHERE user_id = ?').get(admin.id)) auth.setPassword(admin.id, config.bootstrapAdmin.password);
  }

  const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
    res.end(JSON.stringify(body));
  };

  const cors = (req: IncomingMessage, res: ServerResponse) => {
    const origin = req.headers.origin;
    if (origin && config.corsOrigins.includes(origin)) {
      res.setHeader('access-control-allow-origin', origin);
      res.setHeader('vary', 'origin');
      res.setHeader('access-control-allow-headers', 'authorization, content-type, x-mooves-role');
      res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
    }
  };

  const bearer = (req: IncomingMessage) => {
    const h = req.headers.authorization;
    return h?.startsWith('Bearer ') ? h.slice(7) : undefined;
  };

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const ip = req.socket.remoteAddress ?? 'unknown';
    cors(req, res);
    if (req.method === 'OPTIONS') return send(res, 204, null);

    if (req.method === 'GET' && url.pathname === '/health') return send(res, 200, { ok: true, payments: platform.processorMode });
    if (req.method === 'GET' && url.pathname === '/v1/services') return send(res, 200, platform.listServices());
    if (req.method === 'GET' && url.pathname === '/v1/vehicles') return send(res, 200, platform.listVehicles());
    if (req.method === 'GET' && url.pathname === '/v1/places') return send(res, 200, platform.searchPlaces({ query: url.searchParams.get('q') ?? '' }));

    if (req.method === 'POST' && url.pathname.startsWith('/v1/auth/')) {
      const limit = authLimiter(`${ip}:auth`);
      if (!limit.ok) return send(res, 429, { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again shortly.' } }, { 'retry-after': String(limit.retryAfterSec) });
      const body = (await readJson(req)) as Record<string, unknown>;
      if (url.pathname === '/v1/auth/register') {
        const password = passwordSchema.safeParse(body.password);
        if (!password.success) throw new DomainError('VALIDATION', password.error.issues[0]!.message);
        const user = platform.registerUser(body as never);
        auth.setPassword(user.id, password.data);
        const session = auth.createSession(user.id);
        return send(res, 201, { user, ...session });
      }
      if (url.pathname === '/v1/auth/login') {
        const email = String(body.email ?? '');
        const user = platform.findUserByEmail(email);
        if (!user || !auth.checkPassword(user.id, String(body.password ?? ''))) throw new DomainError('UNAUTHENTICATED', 'Email or password is incorrect.');
        return send(res, 200, { user, ...auth.createSession(user.id) });
      }
      if (url.pathname === '/v1/auth/logout') {
        const token = bearer(req);
        if (token) auth.revokeSession(token);
        return send(res, 200, { ok: true });
      }
    }

    const opMatch = req.method === 'POST' ? /^\/v1\/ops\/([A-Za-z]+)$/.exec(url.pathname) : null;
    if (opMatch) {
      const name = opMatch[1]!;
      if (!isOperationName(name)) throw new DomainError('NOT_FOUND', 'Unknown operation.');
      const token = bearer(req);
      if (token?.startsWith('mk_')) {
        const key = store.list('apiKeys', (k) => k.hash === sha256Hex(token) && !k.revokedAt)[0];
        if (!key) throw new DomainError('UNAUTHENTICATED', 'This API key is not valid.');
        if (!API_KEY_OPERATIONS.includes(name)) throw new DomainError('FORBIDDEN', `API keys cannot call ${name}.`);
        const limit = opsLimiter(`${key.id}:ops`);
        if (!limit.ok) return send(res, 429, { error: { code: 'RATE_LIMITED', message: 'Too many requests.' } }, { 'retry-after': String(limit.retryAfterSec) });
        store.update('apiKeys', { ...key, lastUsedAt: new Date().toISOString() });
        // A key acts as the person who made it, so removing them from the team also stops the key.
        const result = runOperation(platform, { userId: key.createdBy, role: 'business' }, name, (await readJson(req)) as never);
        return send(res, 200, { data: result ?? null });
      }
      const session = token ? auth.resolveSession(token) : undefined;
      if (!session) throw new DomainError('UNAUTHENTICATED', 'Sign in to continue.');
      if ('expired' in session) throw new DomainError('UNAUTHENTICATED', 'Your session has expired. Sign in again.', { expired: true });
      const limit = opsLimiter(`${session.userId}:ops`);
      if (!limit.ok) return send(res, 429, { error: { code: 'RATE_LIMITED', message: 'Too many requests.' } }, { 'retry-after': String(limit.retryAfterSec) });
      const role = String(req.headers['x-mooves-role'] ?? '') as Role;
      if (!['customer', 'driver', 'admin', 'business'].includes(role)) throw new DomainError('VALIDATION', 'Send the X-Mooves-Role header.');
      const input = await readJson(req);
      const result = runOperation(platform, { userId: session.userId, role }, name, input as never);
      return send(res, 200, { data: result ?? null });
    }

    throw new DomainError('NOT_FOUND', 'Route not found.');
  };

  const server = createServer((req, res) => {
    const started = Date.now();
    handle(req, res)
      .catch((err: unknown) => {
        if (err instanceof DomainError) return send(res, httpStatusFor(err.code), { error: { code: err.code, message: err.message, details: err.details } });
        log({ level: 'error', msg: 'unhandled', path: req.url, error: String((err as Error)?.stack ?? err) });
        return send(res, 500, { error: { code: 'INTERNAL', message: 'Something went wrong on our side.' } });
      })
      .finally(() => log({ level: 'info', method: req.method, path: req.url?.split('?')[0], status: res.statusCode, ms: Date.now() - started }));
  });

  const webhooks = createWebhookWorker(store, config.webhookTransport);
  let sending = false;
  const timer = setInterval(() => {
    if (sending) return;
    sending = true;
    webhooks.runOnce().catch((err: unknown) => log({ level: 'error', msg: 'webhook worker', error: String(err) })).finally(() => (sending = false));
  }, 10_000);
  timer.unref();

  return { server, platform, webhooks, close: () => { clearInterval(timer); server.close(); db.close(); } };
};

export { schemas };
