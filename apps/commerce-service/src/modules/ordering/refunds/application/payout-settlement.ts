import { Inject, Injectable } from '@nestjs/common';
import { RingMemories } from '../../../shared/experience-grpc/ring-memories';
import {
  payoutOutcome,
  payoutReference,
  type PayoutOutcome,
} from '../domain/payout';
import type { PaymentRecord } from '../domain/payment-record';
import { PAYOUTS, type PayoutOrder, type Payouts } from './payouts.port';
import { RefundNotices } from './refund-notices';
import {
  REFUND_REPOSITORY,
  type RefundChange,
  type RefundRepository,
} from './refund.repository';

/** What becomes of a refund that was sent. A Manager and the sweep both come here. */
@Injectable()
export class PayoutSettlement {
  constructor(
    @Inject(REFUND_REPOSITORY) private readonly refunds: RefundRepository,
    @Inject(PAYOUTS) private readonly payouts: Payouts,
    private readonly notices: RefundNotices,
    private readonly memories: RingMemories,
  ) {}

  /** Only right after `RefundRepository.begin`. Without an answer the refund stays as it is. */
  async send(refundId: string, order: PayoutOrder): Promise<void> {
    const answer = await this.payouts.send(order);
    if (answer.kind === 'UNKNOWN') return;
    await this.apply(
      refundId,
      answer.kind === 'REJECTED'
        ? { kind: 'FAILED', reason: answer.reason }
        : payoutOutcome(order, answer.report),
    );
  }

  /** False: PayOS says it has no such payout, and nothing was changed. 503 without an answer. */
  async ask({ id, amountVnd, refund }: PaymentRecord): Promise<boolean> {
    const reference = payoutReference(id);
    const report = await this.payouts.find({
      reference,
      payoutId: refund?.payoutId,
    });
    if (!report) return false;
    await this.apply(id, payoutOutcome({ reference, amountVnd }, report));
    return true;
  }

  async apply(
    refundId: string,
    outcome: PayoutOutcome,
    actorUserId?: string,
  ): Promise<void> {
    const change = await this.refunds.apply(refundId, outcome, {
      now: new Date(),
      actorUserId,
    });
    if (change) this.tell(change);
  }

  tell(change: RefundChange): void {
    this.notices.changed(change);
    // A ring that was paid back has no memory any more.
    if (change.closedClaim) void this.memories.follow(change.refund.orderId);
  }
}
