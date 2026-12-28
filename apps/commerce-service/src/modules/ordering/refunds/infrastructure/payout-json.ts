import type { Prisma } from '../../../../../generated/prisma/client';
import type { PayoutRecord } from '../domain/payment-record';

/** `payments.payout_snapshot` with its stored keys. The whole number of the account is never in it. */
interface StoredPayout {
  bank_bin: string;
  bank_name: string;
  account_last4: string;
  recipient_name: string | null;
  name_verified: boolean;
  estimated_fee_vnd: number | null;
  submitted_at: string;
}

export function readPayout(value: unknown): PayoutRecord | undefined {
  if (value === null || value === undefined) return undefined;
  const stored = value as StoredPayout;
  return {
    bankBin: stored.bank_bin,
    bankName: stored.bank_name,
    accountLast4: stored.account_last4,
    recipientName: stored.recipient_name ?? undefined,
    nameVerified: stored.name_verified,
    estimatedFeeVnd:
      stored.estimated_fee_vnd === null
        ? undefined
        : BigInt(stored.estimated_fee_vnd),
    submittedAt: new Date(stored.submitted_at),
  };
}

export function payoutJson(payout: PayoutRecord): Prisma.InputJsonObject {
  const { recipientName = null, estimatedFeeVnd } = payout;
  return {
    bank_bin: payout.bankBin,
    bank_name: payout.bankName,
    account_last4: payout.accountLast4,
    recipient_name: recipientName,
    name_verified: payout.nameVerified,
    estimated_fee_vnd:
      estimatedFeeVnd === undefined ? null : Number(estimatedFeeVnd),
    submitted_at: payout.submittedAt.toISOString(),
  } satisfies StoredPayout;
}
