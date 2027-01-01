import { Inject, Injectable } from '@nestjs/common';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { OrderDocuments } from '../../order-documents/application/order-documents';
import {
  PAYMENT_LINKS,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import { PaymentQrs } from '../../shared/application/payment-qrs';
import type { ReceivedMoney } from '../../shared/application/received-money';
import type { OpenBalance } from '../../../shared/orders/open-balances.port';
import { BalanceNotices } from './balance-notices';
import {
  BALANCE_REPOSITORY,
  type BalanceReceipt,
  type BalanceRepository,
} from './balance.repository';

/** The two ways a QR of a balance ends. The webhook, the sweep and every call come here. */
@Injectable()
export class BalanceSettlement {
  constructor(
    @Inject(BALANCE_REPOSITORY) private readonly balances: BalanceRepository,
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
    private readonly qrs: PaymentQrs,
    private readonly settings: PlatformSettings,
    private readonly notices: BalanceNotices,
    private readonly documents: OrderDocuments,
  ) {}

  /** `isFinal`: PayOS takes no more money for this code. The webhook does not say it. */
  async receive(
    money: ReceivedMoney,
    now: Date,
    isFinal = false,
  ): Promise<BalanceReceipt> {
    const cutoffTime = await this.settings.get('delivery_cutoff_time');
    const receipt = await this.balances.receive(money, {
      isFinal,
      cutoffTime,
      now,
    });
    if (receipt.kind === 'APPLIED') {
      this.notices.paid(
        receipt,
        money.amountVnd,
        this.documents.issue(receipt.order.orderId, receipt.paymentId),
      );
    } else if (receipt.kind === 'LATE') {
      const { order, paymentId } = receipt;
      this.notices.refundNeeded(
        order,
        paymentId,
        money.amountVnd,
        'LATE_MONEY',
      );
    }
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

  /**
   * First the link, so nobody can pay a QR that does not count any more. PAID: money came for it, now or
   * before. 503 while PayOS cannot say; nothing has changed then.
   */
  async close(
    balance: OpenBalance,
    reason: string,
    now: Date,
  ): Promise<'PAID' | 'CLOSED'> {
    const askedAt = Date.now();
    const received = await this.qrs.close(balance.requestCode, reason);
    // The cutoff of a day can come while PayOS is asked.
    const then = new Date(now.getTime() + Date.now() - askedAt);
    if (received) {
      await this.receive(received, then, true);
      return 'PAID';
    }
    await this.balances.expire(balance, then);
    return 'CLOSED';
  }
}
