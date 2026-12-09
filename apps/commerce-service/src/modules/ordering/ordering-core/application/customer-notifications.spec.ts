import { randomUUID } from 'node:crypto';
import { of, throwError } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  RingItemReviewTransition,
  type EnqueueNotificationRequest,
} from '@app/contracts';
import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { ExperienceCustomerNotifier } from '../infrastructure/experience-customer-notifier.adapter';
import { PrismaOrderingPaymentsDelegate } from '../infrastructure/prisma-ordering-payments.delegate';
import { PrismaOrderingRepository } from '../infrastructure/prisma-ordering.repository';
import { ApplyRingItemReviewTransitionUseCase } from './apply-ring-item-review-transition.use-case';
import { ClaimFinanceUseCases } from './claim-finance.use-cases';
import type { ClaimFinanceRepository } from './claim-finance.repository';
import type {
  CustomerNotice,
  CustomerNotifier,
} from './customer-notifier.port';
import { PublishFinalQuoteUseCase } from './final-quote.use-cases';
import { CancelOrderUseCase } from './order-lifecycle.use-cases';
import { OrderCancellationUseCases } from './order-cancellation.use-cases';
import type { OrderCancellationRepository } from './order-cancellation.repository';
import { OrderPaymentActionsUseCases } from './order-payment-actions.use-cases';
import type { OrderPaymentActionsRepository } from './order-payment-actions.repository';
import type { OperationsClaimAccess } from './operations-claim-access.port';
import type { OrderingRepository } from './ordering.repository';
import type { GrpcOperationsClaimAccess } from '../infrastructure/operations-claim-access.adapter';
import type { ProductionAuthorizationUseCases } from './production-authorization.use-cases';
import type { PayosGateway } from './payos.gateway';
import type { RefundDestinationsUseCases } from './refund-destinations.use-cases';

// Phase 5 (plan notification-realtime-push, decision N4): Commerce emits inbox-only events after
// the committed transition. The notifier is best effort and never throws.

const ORDER_ID = randomUUID();
const OWNER_ID = randomUUID();
const MANAGER = { userId: randomUUID() };

function recordingNotifier() {
  const notices: CustomerNotice[] = [];
  const notifier: CustomerNotifier = {
    notify: (notice) => {
      notices.push(notice);
      return Promise.resolve();
    },
  };
  return { notices, notifier };
}

function fakeConnection(
  enqueue: jest.Mock,
  configured = true,
): OutboundGrpcConnection {
  return {
    isConfigured: configured,
    metadata: () => ({}),
    service: () => ({ enqueueNotification: enqueue }),
  } as unknown as OutboundGrpcConnection;
}

describe('ExperienceCustomerNotifier', () => {
  const prisma = {
    orders: { findUnique: jest.fn() },
    payment_transactions: { findUnique: jest.fn() },
  };
  const claims = { getExecutionContext: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.orders.findUnique.mockResolvedValue({
      order_no: 'MEM-001',
      owner_customer_identity_id: OWNER_ID,
    });
  });

  function notifier(enqueue: jest.Mock, configured = true) {
    return new ExperienceCustomerNotifier(
      fakeConnection(enqueue, configured),
      prisma as unknown as PrismaService,
      claims as unknown as OperationsClaimAccess,
    );
  }

  it('sends an inbox-only request to the order owner customer identity (no email)', async () => {
    const enqueue = jest.fn(() =>
      of({ notificationId: randomUUID(), status: 'SKIPPED', created: true }),
    );
    await notifier(enqueue).notify({
      type: 'FINAL_QUOTE_READY',
      eventId: 'FINAL_QUOTE_READY:q-1',
      subject: { kind: 'ORDER', orderId: ORDER_ID },
    });
    const request = (enqueue.mock.calls[0] as unknown[])[0];
    expect(request).toEqual({
      dedupeKey: 'FINAL_QUOTE_READY:q-1',
      notificationType: 'FINAL_QUOTE_READY',
      recipientCustomerIdentityId: OWNER_ID,
      referenceType: 'ORDER',
      referenceId: ORDER_ID,
      variables: { orderCode: 'MEM-001', actionPath: `/orders/${ORDER_ID}` },
    } satisfies EnqueueNotificationRequest);
    expect(request).not.toHaveProperty('recipientEmail');
  });

  it('resolves a claim payment to the claim owner from Operations', async () => {
    const claimId = randomUUID();
    prisma.payment_transactions.findUnique.mockResolvedValue({
      order_id: null,
      claim_id: claimId,
    });
    const claimOwner = randomUUID();
    claims.getExecutionContext.mockResolvedValue({
      claimId,
      orderId: ORDER_ID,
      ownerIdentityId: claimOwner,
    });
    const enqueue = jest.fn(() => of({}));
    await notifier(enqueue).notify({
      type: 'PAYMENT_SUCCEEDED',
      eventId: 'PAYMENT_SUCCEEDED:t-1',
      subject: { kind: 'PAYMENT_TRANSACTION', transactionId: 't-1' },
      variables: { paymentLabel: 'phí dịch vụ hậu mãi' },
    });
    expect((enqueue.mock.calls[0] as unknown[])[0]).toMatchObject({
      recipientCustomerIdentityId: claimOwner,
      referenceType: 'CLAIM',
      referenceId: claimId,
      variables: {
        orderCode: 'MEM-001',
        paymentLabel: 'phí dịch vụ hậu mãi',
        actionPath: `/claims/${claimId}`,
      },
    });
  });

  it('never throws: Experience down, recipient missing or not configured', async () => {
    const failing = jest.fn(() => throwError(() => new Error('UNAVAILABLE')));
    await expect(
      notifier(failing).notify({
        type: 'ORDER_CANCELLED',
        eventId: 'ORDER_CANCELLED:o',
        subject: { kind: 'ORDER', orderId: ORDER_ID },
      }),
    ).resolves.toBeUndefined();

    prisma.orders.findUnique.mockResolvedValue(null);
    const enqueue = jest.fn(() => of({}));
    await notifier(enqueue).notify({
      type: 'ORDER_CANCELLED',
      eventId: 'ORDER_CANCELLED:o',
      subject: { kind: 'ORDER', orderId: ORDER_ID },
    });
    await notifier(enqueue, false).notify({
      type: 'ORDER_CANCELLED',
      eventId: 'ORDER_CANCELLED:o',
      subject: { kind: 'ORDER', orderId: ORDER_ID },
    });
    expect(enqueue).not.toHaveBeenCalled();
  });
});

describe('Commerce emit points', () => {
  afterEach(() => jest.restoreAllMocks());

  it('PAYMENT_SUCCEEDED only for the first committed move into SUCCEEDED', async () => {
    const { notices, notifier } = recordingNotifier();
    const repository = new PrismaOrderingRepository(
      {} as PrismaService,
      notifier,
    );
    const mark = jest
      .spyOn(
        PrismaOrderingPaymentsDelegate.prototype,
        'markPaymentTransactionSucceeded',
      )
      .mockResolvedValueOnce({
        transaction: { id: 'pay-1', paymentStage: 'DEPOSIT_P1' },
        applied: true,
      } as never)
      .mockResolvedValueOnce({
        transaction: { id: 'pay-1', paymentStage: 'DEPOSIT_P1' },
        applied: false,
      } as never);
    const params = { transactionId: 'pay-1', completedAt: new Date() };
    await repository.markPaymentTransactionSucceeded(params);
    await repository.markPaymentTransactionSucceeded(params); // webhook replay
    expect(mark).toHaveBeenCalledTimes(2);
    expect(notices).toEqual([
      {
        type: 'PAYMENT_SUCCEEDED',
        eventId: 'PAYMENT_SUCCEEDED:pay-1',
        subject: { kind: 'PAYMENT_TRANSACTION', transactionId: 'pay-1' },
        variables: { paymentLabel: 'đặt cọc' },
      },
    ]);
  });

  it('ORDER_PAYMENT_EXPIRED only when the claim moved the order to EXPIRED_UNPAID', async () => {
    const { notices, notifier } = recordingNotifier();
    const actions = {
      claimNext: jest.fn().mockResolvedValue({
        orderId: ORDER_ID,
        claimId: 'c',
        status: 'AWAITING_P1',
        retryCount: 0,
      }),
      settleDeposit: jest
        .fn()
        .mockResolvedValueOnce('EXPIRED')
        .mockResolvedValueOnce('DONE'),
    };
    const useCases = new OrderPaymentActionsUseCases(
      actions as unknown as OrderPaymentActionsRepository,
      {} as OrderingRepository,
      {} as PayosGateway,
      {} as ProductionAuthorizationUseCases,
      notifier,
    );
    await useCases.processNext();
    await useCases.processNext();
    expect(notices).toEqual([
      {
        type: 'ORDER_PAYMENT_EXPIRED',
        eventId: `ORDER_PAYMENT_EXPIRED:${ORDER_ID}`,
        subject: { kind: 'ORDER', orderId: ORDER_ID },
      },
    ]);
  });

  it('ORDER_CANCELLED after the committed customer cancel', async () => {
    const { notices, notifier } = recordingNotifier();
    const repository = {
      findOrderById: jest
        .fn()
        .mockResolvedValue({ id: ORDER_ID, status: 'AWAITING_P1' }),
      cancelOrder: jest.fn().mockResolvedValue({
        id: ORDER_ID,
        status: 'CANCELLED',
        cancellationReason: 'x',
      }),
    };
    await new CancelOrderUseCase(
      repository as unknown as OrderingRepository,
      notifier,
    ).execute({
      actor: { userId: randomUUID(), customerIdentityId: OWNER_ID },
      orderId: ORDER_ID,
      reason: 'x',
    });
    expect(notices.map((n) => n.eventId)).toEqual([
      `ORDER_CANCELLED:${ORDER_ID}`,
    ]);
  });

  it('cancellation decision: REJECTED and approved events per request id', async () => {
    const { notices, notifier } = recordingNotifier();
    const requestId = randomUUID();
    const repository = {
      begin: jest
        .fn()
        .mockResolvedValueOnce({ done: { requestId, status: 'REJECTED' } })
        .mockResolvedValueOnce({
          done: { requestId, status: 'REFUND_PENDING' },
        })
        .mockResolvedValueOnce({ done: { requestId, status: 'PROCESSING' } }),
    };
    const useCases = new OrderCancellationUseCases(
      repository as unknown as OrderCancellationRepository,
      {} as never,
      {} as OrderingRepository,
      {} as RefundDestinationsUseCases,
      notifier,
    );
    const decide = (decision: 'APPROVE' | 'REJECT') =>
      useCases.decide({
        actor: MANAGER,
        orderId: ORDER_ID,
        requestId,
        decision,
        reason: 'ok',
        approvedCost: decision === 'APPROVE' ? 0 : undefined,
      });
    await decide('REJECT');
    await decide('APPROVE');
    await decide('APPROVE'); // not final yet: no event
    expect(notices).toEqual([
      {
        type: 'ORDER_CANCELLATION_REJECTED',
        eventId: `ORDER_CANCELLATION_REJECTED:${requestId}`,
        subject: { kind: 'ORDER', orderId: ORDER_ID },
      },
      {
        type: 'ORDER_CANCELLATION_APPROVED',
        eventId: `ORDER_CANCELLATION_APPROVED:${requestId}`,
        subject: { kind: 'ORDER', orderId: ORDER_ID },
      },
    ]);
  });

  it('REFUND_PAID after the manual settlement confirmation', async () => {
    const { notices, notifier } = recordingNotifier();
    const refundId = randomUUID();
    const repository = {
      findRefund: jest.fn().mockResolvedValue({ status: 'SUCCEEDED' }),
      confirm: jest.fn().mockResolvedValue({
        refundTransactionId: refundId,
        status: 'SUCCEEDED',
      }),
    };
    await new ClaimFinanceUseCases(
      repository as unknown as ClaimFinanceRepository,
      {} as GrpcOperationsClaimAccess,
      notifier,
    ).confirm({
      actor: MANAGER,
      refundTransactionId: refundId,
      expectedEvidenceRequestId: randomUUID(),
    });
    expect(notices).toEqual([
      {
        type: 'REFUND_PAID',
        eventId: `REFUND_PAID:${refundId}`,
        subject: { kind: 'PAYMENT_TRANSACTION', transactionId: refundId },
      },
    ]);
  });

  it('design decision events carry the reviewed submission; other transitions emit nothing', async () => {
    const { notices, notifier } = recordingNotifier();
    const submittedAt = new Date('2026-12-01T00:00:00Z');
    const versionId = randomUUID();
    const repository = {
      applyRingItemReviewTransition: jest
        .fn()
        .mockResolvedValueOnce({
          ringItemVersionId: versionId,
          status: 'CHANGES_REQUESTED',
          submittedAt,
        })
        .mockResolvedValueOnce({
          ringItemVersionId: versionId,
          status: 'IN_REVIEW',
          submittedAt,
        }),
    };
    const useCase = new ApplyRingItemReviewTransitionUseCase(
      repository as unknown as OrderingRepository,
      notifier,
    );
    const request = {
      orderId: ORDER_ID,
      ringItemId: randomUUID(),
      ringItemVersionId: versionId,
    };
    await expect(
      useCase.execute({
        ...request,
        transition: RingItemReviewTransition.REQUEST_CHANGES,
      }),
    ).resolves.toEqual({
      ringItemVersionId: versionId,
      status: 'CHANGES_REQUESTED',
    });
    await useCase.execute({
      ...request,
      transition: RingItemReviewTransition.START_REVIEW,
    });
    expect(notices.map((n) => n.eventId)).toEqual([
      `DESIGN_CHANGES_REQUESTED:${versionId}:${submittedAt.getTime()}`,
    ]);
  });

  it('FINAL_QUOTE_READY after the Manager publishes the final quote', async () => {
    const { notices, notifier } = recordingNotifier();
    const quoteId = randomUUID();
    const repository = {
      findQuoteById: jest.fn().mockResolvedValue({ status: 'DRAFT' }),
      publishFinalQuote: jest.fn().mockResolvedValue({
        id: quoteId,
        quoteType: 'FINAL',
        status: 'ISSUED',
        versionNo: 1,
        totalAmount: 1,
        currency: 'VND',
        items: [],
        createdAt: new Date(),
        issuedAt: new Date(),
      }),
    };
    await expect(
      new PublishFinalQuoteUseCase(
        repository as unknown as OrderingRepository,
        notifier,
      ).execute({ orderId: ORDER_ID, quoteId }),
    ).resolves.toMatchObject({ id: quoteId });
    expect(notices).toEqual([
      {
        type: 'FINAL_QUOTE_READY',
        eventId: `FINAL_QUOTE_READY:${quoteId}`,
        subject: { kind: 'ORDER', orderId: ORDER_ID },
      },
    ]);
  });
});
