import { Inject, Injectable } from '@nestjs/common';
import type {
  NameCheck,
  PayerProblem,
  PayoutBlockerCode,
} from '@app/contracts';
import type { Refund } from '../domain/payment-record';
import { isSameName, type Payer } from '../domain/refund-destination';
import { ACCOUNT_NAMES, type AccountNames } from './bank-accounts.port';
import { Payers } from './payers';
import { PAYMENT_RECORDS, type PaymentRecords } from './payment-records.port';
import { PAYOUTS, type Payouts } from './payouts.port';

export interface CheckedPayout {
  readonly payer?: Payer;
  /** Absent: a blocker says why. */
  readonly nameCheck?: NameCheck;
  readonly nameAtBank?: string;
  readonly feeVnd?: bigint;
  readonly balanceVnd?: bigint;
  readonly blockers: readonly (PayoutBlockerCode | PayerProblem)[];
}

type NameResult = Pick<CheckedPayout, 'nameCheck' | 'nameAtBank'> & {
  readonly blocker?: PayoutBlockerCode;
};

/** Everything that has to be right before a refund is sent. Writes and sends nothing. */
@Injectable()
export class PayoutCheck {
  constructor(
    @Inject(PAYMENT_RECORDS) private readonly payments: PaymentRecords,
    @Inject(PAYOUTS) private readonly payouts: Payouts,
    @Inject(ACCOUNT_NAMES) private readonly names: AccountNames,
    private readonly payers: Payers,
  ) {}

  async run({
    amountVnd,
    refund,
  }: Pick<Refund, 'amountVnd' | 'refund'>): Promise<CheckedPayout> {
    const source = await this.payments.find(refund.sourcePaymentId);
    const found = source
      ? await this.payers.of(source)
      : { problem: 'PAYMENT_NOT_PAID' as const };
    const payer = 'problem' in found ? undefined : found;
    const problems = 'problem' in found ? [found.problem] : [];
    // The account is shown all the same: the Manager can pay by hand.
    if (!this.payouts.canSend()) {
      return { payer, blockers: ['PAYOUT_UNAVAILABLE', ...problems] };
    }
    if (!payer) return { blockers: problems };

    const [name, account, feeVnd] = await Promise.all([
      this.checkName(payer),
      this.payouts.account().catch(() => undefined),
      this.payouts
        .estimateFee({
          amountVnd,
          bankBin: payer.bank.bin,
          accountNumber: payer.accountNumber,
        })
        .catch(() => undefined),
    ]);
    const { blocker, ...checkedName } = name;
    const blockers: PayoutBlockerCode[] = blocker ? [blocker] : [];
    if (!account) blockers.push('PAYOUT_BALANCE_UNAVAILABLE');
    else if (account.balanceVnd < amountVnd) {
      blockers.push('PAYOUT_BALANCE_INSUFFICIENT');
    }
    return {
      payer,
      ...checkedName,
      feeVnd,
      balanceVnd: account?.balanceVnd,
      blockers,
    };
  }

  private async checkName(payer: Payer): Promise<NameResult> {
    const { bank, accountNumber, accountName } = payer;
    if (this.names.mode === 'NONE') return { nameCheck: 'TO_CONFIRM' };
    if (this.names.mode === 'MISCONFIGURED') {
      return { blocker: 'ACCOUNT_LOOKUP_MISCONFIGURED' };
    }
    if (!accountName) return { blocker: 'PAYER_NAME_MISSING' };
    if (!bank.hasLookup) return { blocker: 'ACCOUNT_LOOKUP_UNSUPPORTED_BANK' };
    const nameAtBank = await this.names.find(bank.bin, accountNumber);
    if (!nameAtBank) return { blocker: 'ACCOUNT_LOOKUP_FAILED' };
    return isSameName(nameAtBank, accountName)
      ? { nameCheck: 'MATCHED', nameAtBank }
      : { blocker: 'ACCOUNT_NAME_MISMATCH', nameAtBank };
  }
}
