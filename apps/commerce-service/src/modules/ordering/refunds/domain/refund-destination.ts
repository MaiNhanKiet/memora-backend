import type { PayerProblem } from '@app/contracts';
import type { PaidLink, PayerTransfer } from '../../shared/domain/paid-link';

export interface Bank {
  /** Six digits. */
  readonly bin: string;
  readonly name: string;
  readonly code: string;
  readonly shortName: string;
  /** The name of an account can be asked for. */
  readonly hasLookup: boolean;
}

/** The one bank account that paid. The number stays in memory for one call. */
export interface Payer {
  readonly bank: Bank;
  readonly accountNumber: string;
  readonly accountName?: string;
}

const ACCOUNT_NUMBER = /^\d{3,30}$/;

/**
 * Who paid, or why nobody can say. Nothing is guessed: a number that is missing, a bank that is not
 * exactly one of the list and two accounts for one link all leave the refund to be paid by hand.
 */
export function resolvePayer(
  link: PaidLink | undefined,
  amountVnd: bigint,
  banks: readonly Bank[],
): Payer | { readonly problem: PayerProblem } {
  if (!link || link.paidVnd < amountVnd) return { problem: 'PAYMENT_NOT_PAID' };
  const { transfers } = link;
  if (transfers.length === 0) return { problem: 'PAYER_UNKNOWN' };
  const total = transfers.reduce(
    (sum, transfer) => sum + transfer.amountVnd,
    0n,
  );
  if (
    transfers.some((transfer) => transfer.amountVnd <= 0n) ||
    total !== link.paidVnd
  ) {
    return { problem: 'AMOUNT_MISMATCH' };
  }
  const payers: Payer[] = [];
  for (const transfer of transfers) {
    const accountNumber = transfer.accountNumber?.trim() ?? '';
    if (!ACCOUNT_NUMBER.test(accountNumber)) {
      return { problem: 'PAYER_ACCOUNT_INCOMPLETE' };
    }
    const bank = resolveBank(transfer, banks);
    if (!bank) return { problem: 'BANK_UNKNOWN' };
    payers.push({
      bank,
      accountNumber,
      accountName: transfer.accountName?.trim() || undefined,
    });
  }
  const accounts = new Set(
    payers.map(({ bank, accountNumber }) => `${bank.bin}:${accountNumber}`),
  );
  const named = payers.filter(({ accountName }) => accountName);
  const names = new Set(named.map((payer) => normalizeName(payer.accountName)));
  if (accounts.size > 1 || names.size > 1) {
    return { problem: 'CONFLICTING_PAYERS' };
  }
  return named[0] ?? payers[0];
}

/**
 * An id must be in the list and agree with the name when there is one. Without an id the name must
 * fit exactly one bank.
 */
export function resolveBank(
  { bankId, bankName }: Pick<PayerTransfer, 'bankId' | 'bankName'>,
  banks: readonly Bank[],
): Bank | undefined {
  const name = withoutPrefix(normalizeName(bankName));
  const named = name
    ? banks.filter((bank) => namesOf(bank).includes(name))
    : [];
  const id = bankId?.trim();
  if (!id) return named.length === 1 ? named[0] : undefined;
  const bank = banks.find(({ bin }) => bin === id);
  const isAgreed =
    named.length === 0 || (named.length === 1 && named[0] === bank);
  return isAgreed ? bank : undefined;
}

export function isSameName(
  one: string | undefined,
  other: string | undefined,
): boolean {
  const name = normalizeName(one);
  return name !== '' && name === normalizeName(other);
}

export function last4(accountNumber: string): string {
  return accountNumber.slice(-4);
}

function namesOf({ name, shortName, code }: Bank): string[] {
  return [name, shortName, code].map((text) =>
    withoutPrefix(normalizeName(text)),
  );
}

function withoutPrefix(name: string): string {
  return name.replace(/^ngan hang\s+/, '');
}

/** Banks and people are compared without accents, case and punctuation. */
function normalizeName(value: string | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
