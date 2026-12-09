import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import {
  CUSTOMER_NOTIFIER,
  type CustomerNotifier,
} from './customer-notifier.port';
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
  StockUnavailableForLock,
} from './production-authorization.repository';
import { ProductionAuthorizationUseCases } from './production-authorization.use-cases';

const RETRY_DELAYS_MS = [30_000, 120_000, 300_000];
/**
 * Stock-short orders retry every 30 minutes for 7 days (L4). No column holds the first
 * failure time, so `retryCount` doubles as the counter: values from STOCK_RETRY_BASE up are
 * stock attempts (BASE + n), far above the transient RETRY_DELAYS_MS indexes.
 */
const STOCK_RETRY_BASE = 1000;
const STOCK_RETRY_INTERVAL_MS = 30 * 60_000;
const STOCK_RETRY_MAX_ATTEMPTS =
  (7 * 24 * 60 * 60_000) / STOCK_RETRY_INTERVAL_MS;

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
    @Inject(CUSTOMER_NOTIFIER)
    private readonly notifier: CustomerNotifier,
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
    if (settled === 'EXPIRED') return this.notifyExpired(action);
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
    const final = await this.actions.settleDeposit(action, {
      unpaidAttemptIds,
      nextRetryAt: this.nextRetryAt(action),
    });
    if (final === 'EXPIRED') this.notifyExpired(action);
  }

  /** After the committed AWAITING_P1 -> EXPIRED_UNPAID move (terminal, once per order). */
  private notifyExpired(action: OrderPaymentAction): void {
    void this.notifier.notify({
      type: 'ORDER_PAYMENT_EXPIRED',
      eventId: `ORDER_PAYMENT_EXPIRED:${action.orderId}`,
      subject: { kind: 'ORDER', orderId: action.orderId },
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
      // A transient failure inside the stock window keeps the 30-minute schedule.
      if (
        error instanceof StockUnavailableForLock ||
        (action.retryCount >= STOCK_RETRY_BASE &&
          !(error instanceof ConflictException))
      ) {
        this.logFailure(action, error);
        await this.rescheduleStockRetry(action);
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

  private rescheduleStockRetry(action: OrderPaymentAction): Promise<void> {
    const previous =
      action.retryCount >= STOCK_RETRY_BASE
        ? action.retryCount - STOCK_RETRY_BASE
        : 0;
    const attempts = previous + 1;
    return this.actions.finish(action, {
      runAt:
        attempts <= STOCK_RETRY_MAX_ATTEMPTS
          ? new Date(Date.now() + STOCK_RETRY_INTERVAL_MS)
          : undefined,
      reason: 'STOCK_UNAVAILABLE',
      retryCount: STOCK_RETRY_BASE + attempts,
    });
  }

  /**
   * Manager retry (L4): runs the same authorization as the paid-milestone action right now.
   * A still-short order starts a fresh 7-day window from this attempt.
   */
  async retryProductionLock(orderId: string) {
    const claim = await this.production.claimLockRetry(orderId);
    if (claim.kind === 'CONFIRMATION') {
      await this.production.afterConfirmation(
        orderId,
        claim.confirmationId,
        claim.status,
      );
    } else if (claim.kind === 'MILESTONE') {
      await this.authorizeAfterPayment({
        orderId,
        claimId: claim.claimId,
        status: claim.status,
        retryCount: 0,
      });
    }
    const { status } = await this.production.getContext(orderId);
    const stockShortages = await this.production.currentStockShortages(orderId);
    return {
      orderId,
      status,
      ...(stockShortages.length && {
        attentionReason: 'STOCK_UNAVAILABLE' as const,
        stockShortages,
      }),
    };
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
