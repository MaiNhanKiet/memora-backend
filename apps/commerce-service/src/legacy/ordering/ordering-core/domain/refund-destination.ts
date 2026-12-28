/**
 * C3 (WP10): where a refund may be paid back automatically. Pure rules, no I/O.
 *
 * A destination is a source payment of the order (or claim) whose PayOS payment link was paid
 * from exactly one bank account. The account comes from PayOS payment information at the time
 * of use, never from a client. Nothing is guessed: a missing account number, a BIN that cannot
 * be resolved against the VietQR bank directory or several payers in one link make the
 * destination ineligible, and the refund stays on the manual path.
 */

export interface BankDirectoryEntry {
  readonly bin: string;
  readonly name: string;
  readonly code: string;
  readonly shortName: string;
  readonly transferSupported: boolean;
  readonly lookupSupported: boolean;
}

/** One bank transfer into a PayOS payment link (subset of PayOS payment information). */
export interface PayerTransfer {
  readonly amount: number;
  readonly counterAccountBankId?: string | null;
  readonly counterAccountBankName?: string | null;
  readonly counterAccountName?: string | null;
  readonly counterAccountNumber?: string | null;
}

export interface PaymentLinkSnapshot {
  readonly orderCode: number;
  readonly status: string;
  readonly amount: number;
  readonly amountPaid: number;
  readonly transactions?: readonly PayerTransfer[];
}

export type DestinationIneligibleReason =
  | 'BANK_DIRECTORY_UNAVAILABLE'
  | 'PAYOS_UNAVAILABLE'
  | 'PAYOS_MISMATCH'
  | 'PAYMENT_NOT_PAID'
  | 'PAYER_UNKNOWN'
  | 'AMOUNT_MISMATCH'
  | 'PAYER_ACCOUNT_INCOMPLETE'
  | 'BANK_UNKNOWN'
  | 'CONFLICTING_PAYERS';

export type PayerResolution =
  | {
      readonly eligible: true;
      readonly bin: string;
      readonly bankName: string;
      readonly accountNumber: string;
      readonly accountName?: string;
    }
  | { readonly eligible: false; readonly reason: DestinationIneligibleReason };

const ACCOUNT_NUMBER = /^\d{3,30}$/;
const BIN = /^\d{6}$/;

/** Accent, case and punctuation insensitive comparison key (Vietnamese names and bank names). */
export function normalizeName(value: unknown): string {
  return typeof value === 'string'
    ? value
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/đ/g, 'd')
        .replace(/[^a-z0-9]+/g, ' ')
        .trim()
    : '';
}

function canonicalNames(bank: BankDirectoryEntry): string[] {
  const name = normalizeName(bank.name);
  return [
    ...new Set(
      [
        name,
        name.replace(/^ngan hang\s+/, ''),
        normalizeName(bank.shortName),
        normalizeName(bank.code),
      ].filter(Boolean),
    ),
  ];
}

/**
 * BIN of the payer bank. A BIN sent by PayOS must be six digits, exist in the directory and agree
 * with the bank name when one is sent. Without a BIN, the bank name must match exactly one bank.
 */
export function resolveBank(
  transfer: Pick<
    PayerTransfer,
    'counterAccountBankId' | 'counterAccountBankName'
  >,
  banks: readonly BankDirectoryEntry[],
): { readonly bin: string; readonly name: string } | undefined {
  const raw = String(transfer.counterAccountBankId ?? '').trim();
  const name = normalizeName(transfer.counterAccountBankName);
  const short = name.replace(/^ngan hang\s+/, '');
  const candidates = name
    ? banks.filter((bank) => {
        const names = canonicalNames(bank);
        return names.includes(name) || names.includes(short);
      })
    : [];
  if (raw) {
    if (!BIN.test(raw)) return undefined;
    if (
      candidates.length > 1 ||
      (candidates.length === 1 && candidates[0].bin !== raw)
    )
      return undefined;
    const exact = banks.find((bank) => bank.bin === raw);
    if (!exact) return undefined;
    return { bin: raw, name: exact.shortName || exact.name };
  }
  if (candidates.length !== 1) return undefined;
  return {
    bin: candidates[0].bin,
    name: candidates[0].shortName || candidates[0].name,
  };
}

/** Payer of one PayOS payment link, or why it cannot receive a payout. */
export function resolvePayer(
  info: PaymentLinkSnapshot | undefined,
  expected: { readonly orderCode: number; readonly amount: number },
  banks: readonly BankDirectoryEntry[],
): PayerResolution {
  if (!info) return { eligible: false, reason: 'PAYOS_UNAVAILABLE' };
  if (info.orderCode !== expected.orderCode || info.amount !== expected.amount)
    return { eligible: false, reason: 'PAYOS_MISMATCH' };
  if (info.status !== 'PAID')
    return { eligible: false, reason: 'PAYMENT_NOT_PAID' };
  const rows: readonly PayerTransfer[] = info.transactions ?? [];
  if (!rows.length) return { eligible: false, reason: 'PAYER_UNKNOWN' };
  const total = rows.reduce((sum, row) => sum + Number(row.amount), 0);
  if (
    rows.some(
      (row) => !Number.isSafeInteger(Number(row.amount)) || row.amount <= 0,
    ) ||
    !Number.isSafeInteger(total) ||
    total !== info.amountPaid ||
    total < info.amount
  )
    return { eligible: false, reason: 'AMOUNT_MISMATCH' };
  const resolved = rows.map((row) => ({
    row,
    bank: resolveBank(row, banks),
    account: row.counterAccountNumber?.trim() ?? '',
  }));
  if (resolved.some(({ account }) => !ACCOUNT_NUMBER.test(account)))
    return { eligible: false, reason: 'PAYER_ACCOUNT_INCOMPLETE' };
  if (resolved.some(({ bank }) => !bank))
    return { eligible: false, reason: 'BANK_UNKNOWN' };
  const [first] = resolved;
  const names = new Set(
    resolved.map(({ row }) => normalizeName(row.counterAccountName)),
  );
  names.delete('');
  if (
    names.size > 1 ||
    resolved.some(
      ({ bank, account }) =>
        bank?.bin !== first.bank?.bin || account !== first.account,
    )
  )
    return { eligible: false, reason: 'CONFLICTING_PAYERS' };
  const accountName = resolved
    .map(({ row }) => row.counterAccountName?.trim())
    .find(Boolean);
  return {
    eligible: true,
    bin: first.bank!.bin,
    bankName: first.bank!.name,
    accountNumber: first.account,
    ...(accountName && { accountName }),
  };
}

export interface DestinationCandidate {
  readonly sourceTransactionId: string;
  readonly payer: PayerResolution;
}

export interface DestinationSummary {
  /** Distinct paying accounts among eligible destinations. */
  readonly accounts: number;
  /** Destinations whose payer could not be resolved. */
  readonly unresolved: number;
  /** The customer (or Store staff for a staff refund) must choose a destination. */
  readonly selectionRequired: boolean;
  /** Set only when every PayOS payment was paid from one and the same account. */
  readonly defaultSourceTransactionId?: string;
}

function accountKey(payer: PayerResolution): string | undefined {
  return payer.eligible ? `${payer.bin}:${payer.accountNumber}` : undefined;
}

/**
 * Required with 2+ paying accounts, auto-selected with exactly one. An unresolved payer could be
 * another account, so one known account plus an unresolved payment also needs a choice. Never
 * splits a refund across accounts.
 */
export function summarizeDestinations(
  candidates: readonly DestinationCandidate[],
): DestinationSummary {
  const eligible = candidates.filter((c) => c.payer.eligible);
  const accounts = new Set(eligible.map((c) => accountKey(c.payer))).size;
  const unresolved = candidates.length - eligible.length;
  const selectionRequired = accounts >= 2 || (accounts === 1 && unresolved > 0);
  return {
    accounts,
    unresolved,
    selectionRequired,
    ...(accounts === 1 &&
      unresolved === 0 && {
        defaultSourceTransactionId:
          eligible[eligible.length - 1].sourceTransactionId,
      }),
  };
}

export type DestinationChoice =
  | {
      readonly ok: true;
      readonly candidate: DestinationCandidate & {
        readonly payer: Extract<PayerResolution, { eligible: true }>;
      };
      readonly selection: 'EXPLICIT' | 'AUTO';
    }
  | {
      readonly ok: false;
      readonly code:
        | 'REFUND_DESTINATION_INVALID'
        | 'REFUND_DESTINATION_REQUIRED'
        | 'NO_REFUNDABLE_DESTINATION'
        | DestinationIneligibleReason;
    };

/** The destination a payout may use: the explicit choice, or the single paying account. */
export function chooseDestination(
  candidates: readonly DestinationCandidate[],
  explicitSourceTransactionId: string | undefined,
): DestinationChoice {
  if (explicitSourceTransactionId) {
    const chosen = candidates.find(
      (c) => c.sourceTransactionId === explicitSourceTransactionId,
    );
    if (!chosen) return { ok: false, code: 'REFUND_DESTINATION_INVALID' };
    if (!chosen.payer.eligible) return { ok: false, code: chosen.payer.reason };
    return {
      ok: true,
      candidate: { ...chosen, payer: chosen.payer },
      selection: 'EXPLICIT',
    };
  }
  const summary = summarizeDestinations(candidates);
  const auto = candidates.find(
    (c) => c.sourceTransactionId === summary.defaultSourceTransactionId,
  );
  if (auto?.payer.eligible)
    return {
      ok: true,
      candidate: { ...auto, payer: auto.payer },
      selection: 'AUTO',
    };
  if (summary.selectionRequired)
    return { ok: false, code: 'REFUND_DESTINATION_REQUIRED' };
  const first = candidates.find((c) => !c.payer.eligible)?.payer;
  return {
    ok: false,
    code: first && !first.eligible ? first.reason : 'NO_REFUNDABLE_DESTINATION',
  };
}

export function accountLast4(accountNumber: string): string {
  return accountNumber.slice(-4);
}

/** Looked-up account holder must be the PayOS payer (both normalized). */
export function namesMatch(
  lookedUp: string | undefined,
  payer: string | undefined,
): boolean {
  const a = normalizeName(lookedUp);
  return a !== '' && a === normalizeName(payer);
}
