import { Inject, Injectable } from '@nestjs/common';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { RingMemories } from '../../../shared/experience-grpc/ring-memories';
import { ReadyRings } from '../../../shared/ring-readiness/ready-rings';
import { ShortageNotices } from '../../../shared/stock-levels/shortage-notices';
import { OrderDocuments } from '../../order-documents/application/order-documents';
import { PaymentQrs } from '../../shared/application/payment-qrs';
import type { ReceivedMoney } from '../../shared/application/received-money';
import { DepositNotices } from './deposit-notices';
import {
  DEPOSIT_REPOSITORY,
  type DepositRepository,
  type Receipt,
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
    private readonly qrs: PaymentQrs,
    private readonly files: AssetFiles,
    private readonly notices: DepositNotices,
    private readonly shortages: ShortageNotices,
    private readonly memories: RingMemories,
    private readonly readyRings: ReadyRings,
    private readonly documents: OrderDocuments,
  ) {}

  async receive(money: ReceivedMoney, now: Date): Promise<Receipt> {
    const receipt = await this.deposits.receive(money, now);
    if (receipt.kind === 'APPLIED') {
      this.notices.paid(
        receipt.order,
        money.amountVnd,
        receipt.remainingVnd,
        this.documents.issue(receipt.order.orderId, receipt.paymentId),
      );
      if (receipt.engravingTask) {
        this.notices.engravingRequired(receipt.order, receipt.engravingTask);
      }
      // Before the stock is told of: these rings need no Manager.
      this.readyRings.customerDone(receipt.order.orderId);
      this.shortages.opened(receipt.shortOrders);
      void this.memories.follow(receipt.order.orderId);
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
    const received = await this.qrs.close(requestCode, reason);
    if (received) {
      const { kind } = await this.receive(received, now);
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
