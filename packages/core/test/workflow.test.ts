import { describe, expect, it } from 'vitest';
import { allowedTransitions, assertTransition } from '../src';

describe('job lifecycle', () => {
  it('allows the documented happy path', () => {
    expect(() => assertTransition('OFFERED', 'ASSIGNED', 'driver')).not.toThrow();
    expect(() => assertTransition('DELIVERED', 'EVIDENCE_COMPLETE', 'system')).not.toThrow();
  });
  it('rejects skipping states', () => {
    expect(() => assertTransition('ASSIGNED', 'DELIVERED', 'driver')).toThrow(/cannot move/);
    expect(() => assertTransition('QUOTED', 'SEARCHING', 'system')).toThrow(/cannot move/);
  });
  it('rejects the wrong actor', () => {
    expect(() => assertTransition('CUSTOMER_CONFIRMED', 'PAYMENT_AUTHORISED', 'customer')).toThrow(/customer cannot/);
    expect(() => assertTransition('ARRIVED', 'PICKED_UP', 'customer')).toThrow(/customer cannot/);
  });
  it('terminal states have no exits', () => {
    expect(allowedTransitions('CANCELLED', 'admin')).toEqual([]);
    expect(allowedTransitions('REFUNDED', 'admin')).toEqual([]);
  });
});
