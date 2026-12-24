import type { Pence } from './money';

/**
 * Payments engine port. A real processor (e.g. Stripe Connect) implements this behind the
 * API with webhooks; see MOOVES_INTEGRATION_REGISTER.md. The sandbox processor below never
 * moves money and labels every reference `sandbox_` so it cannot be mistaken for a settlement.
 */
export type AuthoriseResult = { ok: true; reference: string; processingFee: Pence } | { ok: false; reason: string };

export type TokenisedCard = { ok: true; token: string; brand: string; last4: string } | { ok: false; reason: string };

export interface PaymentProcessor {
  readonly mode: 'sandbox' | 'live';
  /** Exchanges card details for a reusable token. Card numbers are never stored by Mooves. */
  tokenise(cardNumber: string): TokenisedCard;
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
    tokenise(cardNumber) {
      const digits = cardNumber.replace(/\s+/g, '');
      if (digits === SANDBOX_CARDS.success) return { ok: true, token: 'sandbox_tok_ok', brand: 'Visa', last4: '4242' };
      if (digits === SANDBOX_CARDS.declined) return { ok: true, token: 'sandbox_tok_declined', brand: 'Visa', last4: '0002' };
      return { ok: false, reason: 'Only sandbox test cards work here. Never enter a real card.' };
    },
    authorise({ amount, paymentMethod, idempotencyKey }) {
      const prior = byKey.get(idempotencyKey);
      if (prior) return prior;
      const digits = paymentMethod.replace(/\s+/g, '');
      const declined = digits === SANDBOX_CARDS.declined || digits === 'sandbox_tok_declined';
      const accepted = digits === SANDBOX_CARDS.success || digits === 'sandbox_tok_ok';
      const result: AuthoriseResult =
        !accepted
          ? { ok: false, reason: declined ? 'Card declined by issuer (sandbox test card).' : 'Only sandbox test cards work here. Never enter a real card.' }
          : { ok: true, reference: `sandbox_auth_${Date.now().toString(36)}_${++seq}`, processingFee: Math.round(amount * 0.015) + 20 };
      byKey.set(idempotencyKey, result);
      return result;
    },
    capture: () => ({ ok: true }),
    voidAuthorisation: () => ({ ok: true }),
    refund: (reference) => ({ ok: true, reference: `sandbox_refund_${reference.slice(-8)}_${++seq}` }),
  };
};
