import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { Store, WebhookDelivery } from '@mooves/core';

export type Resolve = (host: string) => Promise<string[]>;
const defaultResolve: Resolve = async (host) => (await lookup(host, { all: true })).map((a) => a.address);

const MAX_ATTEMPTS = 6;
/** 1 min, 5 min, 25 min, about 2 h, about 10 h. */
const backoffMs = (attempts: number) => 60_000 * 5 ** (attempts - 1);

/** Blocks webhook URLs that point back inside our own network. */
export const isPrivateAddress = (ip: string): boolean => {
  if (isIP(ip) === 6) {
    const v = ip.toLowerCase();
    if (v.startsWith('::ffff:')) return isPrivateAddress(v.slice(7));
    return v === '::1' || v === '::' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v);
  }
  if (isIP(ip) !== 4) return true;
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
};

/** Sends queued deliveries, signs nothing itself (the core signed the payload) and retries with backoff. */
export const createWebhookWorker = (store: Store, transport: { fetch: typeof fetch; resolve: Resolve } = { fetch, resolve: defaultResolve }, now = () => new Date()) => {
  const attempt = async (d: WebhookDelivery): Promise<{ ok: boolean; result: string }> => {
    const hook = store.get('webhooks', d.webhookId);
    if (!hook || hook.disabledAt) return { ok: false, result: 'Webhook removed' };
    try {
      const addresses = await transport.resolve(new URL(hook.url).hostname);
      if (!addresses.length || addresses.some(isPrivateAddress)) return { ok: false, result: 'Blocked: not a public address' };
      const res = await transport.fetch(hook.url, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000), body: d.payload,
        headers: { 'content-type': 'application/json', 'x-mooves-signature': d.signature, 'x-mooves-delivery': d.id },
      });
      return { ok: res.status >= 200 && res.status < 300, result: `HTTP ${res.status}` };
    } catch (err) {
      return { ok: false, result: (err as Error).name === 'TimeoutError' ? 'Timed out' : 'Could not connect' };
    }
  };
  return {
    async runOnce() {
      const due = store.list('webhookDeliveries', (d) => d.state === 'queued' && d.nextAttemptAt <= now().toISOString()).slice(0, 20);
      for (const d of due) {
        const { ok, result } = await attempt(d);
        const attempts = d.attempts + 1;
        const done = ok || attempts >= MAX_ATTEMPTS || result === 'Webhook removed';
        store.update('webhookDeliveries', { ...d, attempts, lastResult: result, state: ok ? 'delivered' : done ? 'failed' : 'queued', nextAttemptAt: new Date(now().getTime() + backoffMs(attempts)).toISOString() });
      }
      return due.length;
    },
  };
};
