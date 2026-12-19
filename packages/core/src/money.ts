/** All money is integer minor units (pence). Never use floats for money. */
export type Pence = number;

export const CURRENCY = 'GBP' as const;

export const assertPence = (value: number, label = 'amount'): Pence => {
  if (!Number.isInteger(value)) throw new Error(`${label} must be an integer number of pence`);
  return value;
};

/** Round half away from zero to whole pence. */
export const roundPence = (value: number): Pence => Math.sign(value) * Math.round(Math.abs(value));

export const percentOf = (amount: Pence, basisPoints: number): Pence => roundPence((amount * basisPoints) / 10_000);

export const formatGBP = (pence: Pence): string =>
  new Intl.NumberFormat('en-GB', { style: 'currency', currency: CURRENCY }).format(pence / 100);
