import { Inject, Injectable } from '@nestjs/common';
import {
  PAYMENT_LINKS,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import { PaymentQrs } from '../../shared/application/payment-qrs';
import type { ReceivedMoney } from '../../shared/application/received-money';
import { ClaimFeeNotices } from './claim-fee-notices';
import {
  CLAIM_FEE_REPOSITORY,
  type ClaimFeeRepository,
  type FeeReceipt,
  type OpenFee,
} from './claim-fee.repository';

/** The two ways the QR of a fee ends. The webhook, the sweep and every call come here. */
@Injectable()
export class ClaimFeeSettlement {
  constructor(
    @Inject(CLAIM_FEE_REPOSITORY) private readonly fees: ClaimFeeRepository,
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
    private readonly qrs: PaymentQrs,
    private readonly notices: ClaimFeeNotices,
  ) {}

  /** `isFinal`: PayOS takes no more money for this code. The webhook does not say it. */
  async receive(
    money: ReceivedMoney,
    now: Date,
    isFinal = false,
  ): Promise<FeeReceipt> {
    const receipt = await this.fees.receive(money, { isFinal, now });
    this.notices.received(receipt, money);
    return receipt;
  }

  /** Looks for money the webhook did not tell of. An open QR stays open. */
  async ask(requestCode: string, now: Date): Promise<void> {
    const state = await this.links.find(requestCode);
    if (!state || state.paidVnd === 0n) return;
    await this.receive(
      { requestCode, amountVnd: state.paidVnd, ...state.transfer },
      now,
      state.status === 'PAID' || state.status === 'CLOSED',
    );
  }

  /** First the link, so nobody can pay a QR that does not count any more. 503 while PayOS cannot say. */
  async close(fee: OpenFee, reason: string, now: Date): Promise<void> {
    const received = await this.qrs.close(fee.requestCode, reason);
    if (received) await this.receive(received, now, true);
    else await this.fees.expire(fee);
  }
}
