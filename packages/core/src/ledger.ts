import { DomainError } from './errors';
import type { Pence } from './money';

/**
 * Double-entry ledger. Entries are immutable: corrections are new reversing entries.
 * Account normal balances: assets/expenses are debit-normal; liabilities/revenue are credit-normal.
 */
export const LEDGER_ACCOUNTS = {
  processor_clearing: { name: 'Payment processor clearing', type: 'asset' },
  driver_payable: { name: 'Driver & provider payables', type: 'liability' },
  vat_payable: { name: 'VAT payable', type: 'liability' },
  insurance_payable: { name: 'Insurance premiums payable', type: 'liability' },
  platform_revenue: { name: 'Platform commission revenue', type: 'revenue' },
  refunds_contra: { name: 'Refunds (contra-revenue)', type: 'expense' },
  processing_fees: { name: 'Payment processing fees', type: 'expense' },
} as const;
export type LedgerAccount = keyof typeof LEDGER_ACCOUNTS;

export type LedgerLine = { account: LedgerAccount; debit: Pence; credit: Pence; partyId?: string };

export type JournalEntry = {
  id: string;
  createdAt: string;
  memo: string;
  jobId?: string;
  /** Business event that produced this entry; (source, sourceId) is unique to make posting idempotent. */
  source: 'capture' | 'refund' | 'payout' | 'processing_fee';
  sourceId: string;
  lines: LedgerLine[];
  reversesEntryId?: string;
};

export const validateEntry = (entry: Pick<JournalEntry, 'lines'>): void => {
  if (entry.lines.length < 2) throw new DomainError('VALIDATION', 'A journal entry needs at least two lines.');
  let debit = 0;
  let credit = 0;
  for (const l of entry.lines) {
    if (!Number.isInteger(l.debit) || !Number.isInteger(l.credit) || l.debit < 0 || l.credit < 0)
      throw new DomainError('VALIDATION', 'Ledger amounts must be non-negative integer pence.');
    if ((l.debit === 0) === (l.credit === 0)) throw new DomainError('VALIDATION', 'Each ledger line is either a debit or a credit.');
    debit += l.debit;
    credit += l.credit;
  }
  if (debit !== credit) throw new DomainError('VALIDATION', `Journal entry is unbalanced: debits ${debit} ≠ credits ${credit}.`);
};

export type TrialBalanceRow = { account: LedgerAccount; name: string; debit: Pence; credit: Pence; balance: Pence };

export const trialBalance = (entries: JournalEntry[]): { rows: TrialBalanceRow[]; balanced: boolean; totalDebit: Pence; totalCredit: Pence } => {
  const totals = new Map<LedgerAccount, { debit: number; credit: number }>();
  for (const key of Object.keys(LEDGER_ACCOUNTS) as LedgerAccount[]) totals.set(key, { debit: 0, credit: 0 });
  for (const e of entries) for (const l of e.lines) {
    const t = totals.get(l.account)!;
    t.debit += l.debit;
    t.credit += l.credit;
  }
  const rows = [...totals].map(([account, t]) => {
    const { name, type } = LEDGER_ACCOUNTS[account];
    const debitNormal = type === 'asset' || type === 'expense';
    return { account, name, debit: t.debit, credit: t.credit, balance: debitNormal ? t.debit - t.credit : t.credit - t.debit };
  });
  const totalDebit = rows.reduce((s, r) => s + r.debit, 0);
  const totalCredit = rows.reduce((s, r) => s + r.credit, 0);
  return { rows, balanced: totalDebit === totalCredit, totalDebit, totalCredit };
};

export const partyBalance = (entries: JournalEntry[], account: LedgerAccount, partyId: string): Pence =>
  entries.flatMap((e) => e.lines).filter((l) => l.account === account && l.partyId === partyId).reduce((s, l) => s + l.credit - l.debit, 0);
