import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import {
  ORDER_PAYMENT_ACTIONS_REPOSITORY,
  type OrderPaymentAction,
  type OrderPaymentActionsRepository,
} from './order-payment-actions.repository';
import {
  ORDERING_REPOSITORY,
  type OrderingRepository,
} from './ordering.repository';
import { PAYOS_GATEWAY, type PayosGateway } from './payos.gateway';
import { payosLookupEvidence } from './payos-payment-evidence';
import {
  CertifiedStoneReservationRequired,
  MilestoneEligibilityChanged,
} from './production-authorization.repository';
import { ProductionAuthorizationUseCases } from './production-authorization.use-cases';

const RETRY_DELAYS_MS = [30_000, 120_000, 300_000];

@Injectable()
export class OrderPaymentActionsUseCases {
  private readonly logger = new Logger(OrderPaymentActionsUseCases.name);

  constructor(
    @Inject(ORDER_PAYMENT_ACTIONS_REPOSITORY)
    private readonly actions: OrderPaymentActionsRepository,
    @Inject(ORDERING_REPOSITORY)
    private readonly orders: OrderingRepository,
    @Inject(PAYOS_GATEWAY)
    private readonly payos: PayosGateway,
    private readonly production: ProductionAuthorizationUseCases,
  ) {}

  async processNext(): Promise<boolean> {
    const action = await this.actions.claimNext();
    if (!action) return false;
    if (action.status === 'AWAITING_P1') await this.processDeposit(action);
    else await this.processMilestone(action);
    return true;
  }

  private async processDeposit(action: OrderPaymentAction): Promise<void> {
    const settled = await this.actions.settleDeposit(action);
    // All-NONE: P1 paid, so create the Production Lock with the same retry as the P2 milestone.
    if (settled === 'AUTHORIZE') return this.authorizeAfterPayment(action);
    if (settled !== 'CHECK_PAYOS') return;
    const unpaidAttemptIds: string[] = [];
    for (const attempt of await this.actions.readDepositAttempts(action)) {
      const code = Number(attempt.providerOrderCode);
      if (!Number.isSafeInteger(code) || code <= 0) continue;
      try {
        const paid = payosLookupEvidence(
          attempt,
          await this.payos.getPaymentInformation(code),
        );
        if (paid.kind === 'UNPAID') unpaidAttemptIds.push(attempt.id);
        if (paid.kind === 'PAID') {
          await this.orders.markPaymentTransactionSucceeded({
            transactionId: attempt.id,
            completedAt: new Date(),
            providerTransactionId: paid.reference,
            providerReference: paid.reference,
            paidAt: paid.paidAt,
            paymentTimeSource: 'PAYOS_LOOKUP',
          });
        }
      } catch (error: unknown) {
        this.logFailure(action, error);
      }
    }
    await this.actions.settleDeposit(action, {
      unpaidAttemptIds,
      nextRetryAt: this.nextRetryAt(action),
    });
  }

  private processMilestone(action: OrderPaymentAction): Promise<void> {
    return this.authorizeAfterPayment(action);
  }

  /** Creates the Production Lock after a paid milestone (FP/SW P2) or paid All-NONE P1. */
  private async authorizeAfterPayment(
    action: OrderPaymentAction,
  ): Promise<void> {
    try {
      await this.production.afterPaidMilestone(action.orderId, action.claimId);
    } catch (error: unknown) {
      if (error instanceof MilestoneEligibilityChanged) {
        await this.actions.finish(action);
        return;
      }
      if (error instanceof CertifiedStoneReservationRequired) {
        await this.actions.finish(action, {
          reason: 'CERTIFIED_GEMSTONE_RESERVATION_REQUIRED',
        });
        return;
      }
      this.logFailure(action, error);
      const runAt =
        error instanceof ConflictException
          ? undefined
          : this.nextRetryAt(action);
      await this.actions.finish(action, {
        runAt,
        reason: runAt ? undefined : 'PRODUCTION_LOCK_RETRY_EXHAUSTED',
        retryCount: action.retryCount + 1,
      });
      return;
    }
    await this.actions.finish(action);
  }

  private nextRetryAt(action: OrderPaymentAction): Date | undefined {
    const delay = RETRY_DELAYS_MS[action.retryCount];
    return delay === undefined ? undefined : new Date(Date.now() + delay);
  }

  private logFailure(action: OrderPaymentAction, error: unknown): void {
    this.logger.warn({
      orderId: action.orderId,
      status: action.status,
      errorType: error instanceof Error ? error.name : 'UnknownError',
    });
  }
}
