import { describe, expect, it } from 'vitest';
import { ClientError, createSandboxClient } from './client';

describe('sandbox client', () => {
  it('keeps a stable session snapshot until the role changes', () => {
    const c = createSandboxClient();
    const a = c.session();
    expect(c.session()).toBe(a);
    c.switchRole('admin');
    expect(c.session()).not.toBe(a);
    expect(c.session()?.role).toBe('admin');
  });

  it('runs operations through the shared core and maps domain errors', async () => {
    const c = createSandboxClient();
    c.switchRole('customer');
    const quote = await c.call('createQuote', {
      serviceId: 'parcel', pickupPlaceId: 'soho', dropoffPlaceId: 'bank',
      items: [{ description: 'Contract', size: 'envelope', quantity: 1 }], collectionAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    expect(quote.price.vehicle).toBe('bike');
    await expect(c.call('adminOverview')).rejects.toBeInstanceOf(ClientError);
    await expect(c.call('adminOverview')).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('notifies subscribers after a mutation, not after a read', async () => {
    const c = createSandboxClient();
    let n = 0;
    c.subscribe(() => n++);
    await c.call('listMyJobs');
    await Promise.resolve();
    expect(n).toBe(0);
    await c.call('createQuote', {
      serviceId: 'parcel', pickupPlaceId: 'soho', dropoffPlaceId: 'bank',
      items: [{ description: 'Keys', size: 'envelope', quantity: 1 }], collectionAt: new Date(Date.now() + 3600_000).toISOString(),
    });
    await Promise.resolve();
    expect(n).toBe(1);
  });
});
