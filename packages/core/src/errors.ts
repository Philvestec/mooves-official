export type DomainErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'CONFLICT'
  | 'INVALID_TRANSITION'
  | 'NOT_ELIGIBLE'
  | 'PAYMENT_FAILED'
  | 'EXPIRED'
  | 'UNAVAILABLE';

/** Errors every adapter (HTTP, browser sandbox) maps to user-facing states. */
export class DomainError extends Error {
  constructor(
    readonly code: DomainErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export const httpStatusFor = (code: DomainErrorCode): number =>
  ({
    VALIDATION: 400,
    NOT_FOUND: 404,
    UNAUTHENTICATED: 401,
    FORBIDDEN: 403,
    CONFLICT: 409,
    INVALID_TRANSITION: 409,
    NOT_ELIGIBLE: 422,
    PAYMENT_FAILED: 402,
    EXPIRED: 410,
    UNAVAILABLE: 503,
  })[code];
