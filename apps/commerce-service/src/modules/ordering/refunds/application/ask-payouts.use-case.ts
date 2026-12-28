import { Inject, Injectable, Logger } from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { askAgainAfterMs, ASK_FOR_MS } from '../domain/payout';
import type { PaymentRecord } from '../domain/payment-record';
import { PAYMENT_RECORDS, type PaymentRecords } from './payment-records.port';
import { PAYOUT_CLAIMS, type PayoutClaims } from './payout-claims.port';
import { PayoutSettlement } from './payout-settlement';
import { RefundNotices } from './refund-notices';

/** More than one store sends in a week; the rest is next. */
const BATCH = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Asks PayOS about every payout without a result. What is asked for is read from the database each
 * time, so a restart loses nothing. It never sends money.
 */
@Injectable()
export class AskPayoutsUseCase {
  private readonly logger = new Logger(AskPayoutsUseCase.name);

  constructor(
    @Inject(PAYMENT_RECORDS) private readonly payments: PaymentRecords,
    @Inject(PAYOUT_CLAIMS) private readonly claims: PayoutClaims,
    private readonly settlement: PayoutSettlement,
    private readonly notices: RefundNotices,
  ) {}

  /** One payout that cannot be asked for now is left for later and stops no other. */
  async run(now: Date): Promise<void> {
    for (const payment of await this.payments.listSent(BATCH)) {
      const sentAt = payment.refund?.payout?.submittedAt ?? payment.createdAt;
      const ageMs = now.getTime() - sentAt.getTime();
      if (ageMs >= ASK_FOR_MS) await this.handOver(payment);
      else if (await this.claims.take(payment.id, askAgainAfterMs(ageMs))) {
        await this.ask(payment);
      }
    }
  }

  private async ask(payment: PaymentRecord): Promise<void> {
    try {
      const isKnown = await this.settlement.ask(payment);
      if (!isKnown) {
        this.logger.warn(`PayOS does not know the payout of ${payment.id}`);
      }
    } catch (error: unknown) {
      this.logger.warn(
        `Payout of ${payment.id} is asked for later (${codeOf(error)})`,
      );
    }
  }

  /** The claim only saves calls: the key of the notice makes it one. */
  private async handOver(payment: PaymentRecord): Promise<void> {
    if (!(await this.claims.take(`${payment.id}:review`, DAY_MS))) return;
    this.notices.needsReview({ refundId: payment.id, ...payment }, 'NO_RESULT');
  }
}
