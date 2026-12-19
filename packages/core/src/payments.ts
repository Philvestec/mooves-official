import type { Pence } from './money';

/**
 * Payments engine port. A real processor (e.g. Stripe Connect) implements this behind the
 * API with webhooks; see MOOVES_INTEGRATION_REGISTER.md. The sandbox processor below never
 * moves money and labels every reference `sandbox_` so it cannot be mistaken for a settlement.
 */
export type AuthoriseResult = { ok: true; reference: string; processingFee: Pence } | { ok: false; reason: string };

export interface PaymentProcessor {
  readonly mode: 'sandbox' | 'live';
  authorise(input: { amount: Pence; paymentMethod: string; idempotencyKey: string }): AuthoriseResult;
  capture(reference: string, amount: Pence): { ok: true } | { ok: false; reason: string };
  voidAuthorisation(reference: string): { ok: true };
  refund(reference: string, amount: Pence): { ok: true; reference: string } | { ok: false; reason: string };
}

/** Test card numbers understood by the sandbox processor. */
export const SANDBOX_CARDS = {
  success: '4242424242424242',
  declined: '4000000000000002',
} as const;

export const createSandboxProcessor = (): PaymentProcessor => {
  const byKey = new Map<string, AuthoriseResult>();
  let seq = 0;
  return {
    mode: 'sandbox',
    authorise({ amount, paymentMethod, idempotencyKey }) {
      const prior = byKey.get(idempotencyKey);
      if (prior) return prior;
      const digits = paymentMethod.replace(/\s+/g, '');
      const result: AuthoriseResult =
        digits === SANDBOX_CARDS.declined || !/^\d{16}$/.test(digits)
          ? { ok: false, reason: digits === SANDBOX_CARDS.declined ? 'Card declined by issuer (sandbox test card).' : 'Enter a 16-digit card number.' }
          : { ok: true, reference: `sandbox_auth_${Date.now().toString(36)}_${++seq}`, processingFee: Math.round(amount * 0.015) + 20 };
      byKey.set(idempotencyKey, result);
      return result;
    },
    capture: () => ({ ok: true }),
    voidAuthorisation: () => ({ ok: true }),
    refund: (reference) => ({ ok: true, reference: `sandbox_refund_${reference.slice(-8)}_${++seq}` }),
  };
};
