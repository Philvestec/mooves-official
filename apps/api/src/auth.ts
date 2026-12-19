import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export const SESSION_TTL_HOURS = 24 * 7;

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 64 } as const;

export const hashPassword = (password: string): string => {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p });
  return `scrypt$${SCRYPT.N}$${salt.toString('base64')}$${hash.toString('base64')}`;
};

export const verifyPassword = (password: string, stored: string): boolean => {
  const [algo, n, saltB64, hashB64] = stored.split('$');
  if (algo !== 'scrypt' || !n || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, { N: Number(n), r: SCRYPT.r, p: SCRYPT.p });
  return timingSafeEqual(actual, expected);
};

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export const createAuth = (db: DatabaseSync) => ({
  setPassword(userId: string, password: string) {
    db.prepare('INSERT OR REPLACE INTO credentials (user_id, password_hash, created_at) VALUES (?, ?, ?)').run(userId, hashPassword(password), new Date().toISOString());
  },
  checkPassword(userId: string, password: string): boolean {
    const row = db.prepare('SELECT password_hash FROM credentials WHERE user_id = ?').get(userId) as { password_hash: string } | undefined;
    // Always run one scrypt so response time does not reveal whether the account exists.
    if (!row) {
      verifyPassword(password, hashPassword('timing-equaliser'));
      return false;
    }
    return verifyPassword(password, row.password_hash);
  },
  /** Opaque bearer token; only its SHA-256 is stored. */
  createSession(userId: string): { token: string; expiresAt: string } {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600_000).toISOString();
    db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(sha256(token), userId, new Date().toISOString(), expiresAt);
    return { token, expiresAt };
  },
  resolveSession(token: string): { userId: string } | { expired: true } | undefined {
    const row = db.prepare('SELECT user_id, expires_at, revoked_at FROM sessions WHERE token_hash = ?').get(sha256(token)) as { user_id: string; expires_at: string; revoked_at: string | null } | undefined;
    if (!row || row.revoked_at) return undefined;
    if (new Date(row.expires_at).getTime() < Date.now()) return { expired: true };
    return { userId: row.user_id };
  },
  revokeSession(token: string) {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE token_hash = ?').run(new Date().toISOString(), sha256(token));
  },
  revokeAllForUser(userId: string) {
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(new Date().toISOString(), userId);
  },
});

export type Auth = ReturnType<typeof createAuth>;

/** Fixed-window limiter keyed by client and route group. In-process; replace with Redis when scaling out. */
export const createRateLimiter = (limit: number, windowMs: number) => {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (key: string): { ok: boolean; retryAfterSec: number } => {
    const now = Date.now();
    const h = hits.get(key);
    if (!h || h.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return { ok: true, retryAfterSec: 0 };
    }
    h.count++;
    return { ok: h.count <= limit, retryAfterSec: Math.ceil((h.resetAt - now) / 1000) };
  };
};
