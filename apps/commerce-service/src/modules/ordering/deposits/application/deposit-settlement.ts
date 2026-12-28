import { Inject, Injectable } from '@nestjs/common';
import { ORDER_REASONS } from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { outage } from '../../../shared/outage';
import { ShortageNotices } from '../../../shared/stock-levels/shortage-notices';
import {
  PAYMENT_LINKS,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import { DepositNotices } from './deposit-notices';
import {
  DEPOSIT_REPOSITORY,
  type DepositRepository,
  type Receipt,
  type ReceivedMoney,
} from './deposit.repository';

interface DepositToClose {
  readonly orderId: string;
  readonly requestCode: string;
  readonly reason: string;
  /** Absent: the time is over. */
  readonly actorUserId?: string;
}

/** The two ways a deposit ends. The webhook, the sweep and every call of a customer come here. */
@Injectable()
export class DepositSettlement {
  constructor(
    @Inject(DEPOSIT_REPOSITORY) private readonly deposits: DepositRepository,
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
    private readonly files: AssetFiles,
    private readonly notices: DepositNotices,
    private readonly shortages: ShortageNotices,
  ) {}

  async receive(money: ReceivedMoney, now: Date): Promise<Receipt> {
    const receipt = await this.deposits.receive(money, now);
    if (receipt.kind === 'APPLIED') {
      this.notices.paid(receipt.order, money.amountVnd, receipt.remainingVnd);
      if (receipt.engravingTask) {
        this.notices.engravingRequired(receipt.order, receipt.engravingTask);
      }
      this.shortages.opened(receipt.shortOrders);
    } else if (receipt.kind === 'LATE' || receipt.kind === 'OTHER_AMOUNT') {
      this.notices.refundNeeded(
        receipt.order,
        money.amountVnd,
        receipt.kind === 'LATE' ? 'LATE_MONEY' : 'WRONG_AMOUNT',
      );
    }
    return receipt;
  }

  /**
   * First the link, so nobody can pay an order that is already cancelled. 503 while PayOS cannot say
   * whether it was paid; nothing has changed then.
   */
  async close(deposit: DepositToClose, now: Date): Promise<'PAID' | 'CLOSED'> {
    const { requestCode, orderId, reason, actorUserId } = deposit;
    let state = await this.links.find(requestCode);
    if (state?.status === 'OPEN') {
      state = await this.links.cancel(requestCode, reason);
    }
    if (state?.status === 'OPEN' || state?.status === 'BUSY') {
      throw outage(ORDER_REASONS.PAYMENT_UNAVAILABLE);
    }
    const received =
      state && state.paidVnd > 0n
        ? { amountVnd: state.paidVnd, ...state.transfer }
        : undefined;
    if (received) {
      const { kind } = await this.receive({ requestCode, ...received }, now);
      // Another amount keeps no order alive: the Manager was told and gives it back.
      if (kind !== 'OTHER_AMOUNT') return 'PAID';
    }
    const cancelled = await this.deposits.cancelUnpaid({
      orderId,
      reason,
      actorUserId,
      received,
      now,
    });
    if (cancelled) {
      await this.files.discard(cancelled.artworkAssetIds);
      if (!actorUserId) this.notices.expired(cancelled.order);
    }
    return 'CLOSED';
  }
}
