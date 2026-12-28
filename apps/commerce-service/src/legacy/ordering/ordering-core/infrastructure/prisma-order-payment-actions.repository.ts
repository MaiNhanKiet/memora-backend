import { Injectable } from '@nestjs/common';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { Prisma } from '../../../../../generated/legacy/client';
import {
  findCertifiedGemstoneAssignments,
  releaseCertifiedGemstoneAssignments,
  setCertifiedGemstoneAssignments,
} from '../../../inventory/inventory-core/infrastructure/prisma-certified-gemstone-allocations';
import { releaseOrderStockLotAllocations } from '../../../inventory/inventory-core/infrastructure/prisma-stock-lot-allocations';
import { notifyOrderPaymentAction } from '../../../shared/order-payment-scheduling/infrastructure/prisma-order-payment-schedule';
import type {
  OrderPaymentAction,
  OrderPaymentActionsRepository,
} from '../application/order-payment-actions.repository';
import {
  resolveOrderNextPayment,
  resolveP1Deadline,
} from '../application/ordering-state';
import { readP1PaymentTiming } from '../domain/p1-payment-time';
import { orderPaymentExpiredNotice } from '../application/customer-notifier.port';
import { customerNotificationOutbox } from './prisma-customer-notification-outbox';
import {
  ORDER_WITH_RELATIONS_INCLUDE,
  toOrderDetailRecord,
  toPaymentTransactionRecord,
} from './prisma-ordering.mappers';

const CLAIM_LEASE_SECONDS = 120;

@Injectable()
export class PrismaOrderPaymentActionsRepository implements OrderPaymentActionsRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async claimNext() {
    const [action] = await this.prisma.$queryRaw<OrderPaymentAction[]>`
      WITH due AS (
        SELECT id FROM ordering.orders
        WHERE status IN ('AWAITING_P1', 'AWAITING_P2')
          AND payment_action_run_at <= clock_timestamp()
        ORDER BY payment_action_run_at, id
        FOR UPDATE SKIP LOCKED LIMIT 1
      )
      UPDATE ordering.orders AS orders
      SET payment_action_claim_id = gen_random_uuid(),
          payment_action_run_at = clock_timestamp() + make_interval(secs => ${CLAIM_LEASE_SECONDS}::integer)
      FROM due WHERE orders.id = due.id
      RETURNING orders.id AS "orderId", orders.payment_action_claim_id AS "claimId",
        orders.status, orders.payment_action_retry_count AS "retryCount"
    `;
    return action;
  }

  async nextRunAt() {
    const [next] = await this.prisma.$queryRaw<{ runAt: Date }[]>`
      SELECT payment_action_run_at AS "runAt" FROM ordering.orders
      WHERE status IN ('AWAITING_P1', 'AWAITING_P2') AND payment_action_run_at IS NOT NULL
      ORDER BY payment_action_run_at, id LIMIT 1
    `;
    return next?.runAt;
  }

  async readDepositAttempts(action: OrderPaymentAction) {
    const attempts = await this.prisma.payment_transactions.findMany({
      where: {
        order_id: action.orderId,
        orders: {
          status: 'AWAITING_P1',
          payment_action_claim_id: action.claimId,
        },
        payment_stage: 'DEPOSIT_P1',
        transaction_type: 'PAYMENT',
        provider: 'PAYOS',
        status: { in: ['PENDING', 'SUCCEEDED'] },
      },
    });
    return attempts
      .filter((attempt) => {
        const timing = readP1PaymentTiming(attempt.metadata_json);
        return (
          attempt.status === 'PENDING' ||
          timing === undefined ||
          timing === 'UNVERIFIED'
        );
      })
      .map(toPaymentTransactionRecord);
  }

  settleDeposit(
    action: OrderPaymentAction,
    lookup?: { unpaidAttemptIds: readonly string[]; nextRetryAt?: Date },
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${action.orderId}::uuid FOR UPDATE`;
      const order = await tx.orders.findFirst({
        where: this.claimWhere(action),
        include: ORDER_WITH_RELATIONS_INCLUDE,
      });
      if (!order) return 'DONE';
      const payments = await tx.payment_transactions.findMany({
        where: { order_id: order.id },
      });
      const nextPayment = resolveOrderNextPayment(
        toOrderDetailRecord(order),
        payments
          .filter(
            (payment) =>
              payment.transaction_type !== 'PAYMENT' ||
              payment.payment_stage !== 'DEPOSIT_P1' ||
              readP1PaymentTiming(payment.metadata_json) === 'ON_TIME',
          )
          .map(toPaymentTransactionRecord),
      );
      if (nextPayment?.stage !== 'DEPOSIT_P1') {
        await this.finishAction(tx, action, {
          reason: 'P1_RECONCILIATION_REQUIRED',
        });
        return 'DONE';
      }
      if (nextPayment.amountDue === 0) {
        const assignments = await findCertifiedGemstoneAssignments(
          tx,
          order.ring_items.flatMap(({ current_version_id }) =>
            current_version_id ? [current_version_id] : [],
          ),
        );
        if (
          assignments &&
          (await setCertifiedGemstoneAssignments(tx, assignments, 'RESERVED'))
        ) {
          const allNone =
            order.ring_items.length > 0 &&
            toOrderDetailRecord(order).ringItems.every(
              ({ personalizationPackage }) => personalizationPackage === 'NONE',
            );
          // All-NONE stays AWAITING_P1 (claim kept) until the Production Lock is created.
          if (allNone) return 'AUTHORIZE';
          await this.finishAction(tx, action, { status: 'DESIGN_IN_PROGRESS' });
        } else {
          await this.finishAction(tx, action, {
            reason: 'CERTIFIED_GEMSTONE_RESERVATION_REQUIRED',
          });
        }
        return 'DONE';
      }
      const deadline = resolveP1Deadline(toOrderDetailRecord(order));
      if (deadline > new Date()) {
        const hasUnverified = payments.some(
          (payment) =>
            payment.payment_stage === 'DEPOSIT_P1' &&
            payment.transaction_type === 'PAYMENT' &&
            payment.status === 'SUCCEEDED' &&
            readP1PaymentTiming(payment.metadata_json) === 'UNVERIFIED',
        );
        await this.finishAction(tx, action, {
          runAt: deadline,
          retryCount: 0,
          reason: hasUnverified ? 'P1_RECONCILIATION_REQUIRED' : undefined,
        });
        return 'DONE';
      }
      const candidates = payments.filter(
        (payment) =>
          payment.payment_stage === 'DEPOSIT_P1' &&
          payment.transaction_type === 'PAYMENT' &&
          (payment.status === 'PENDING' || payment.status === 'SUCCEEDED'),
      );
      if (!lookup && candidates.length) return 'CHECK_PAYOS';
      const unpaid = new Set(lookup?.unpaidAttemptIds);
      const unresolved = candidates.some((payment) => {
        const timing = readP1PaymentTiming(payment.metadata_json);
        return payment.status === 'PENDING'
          ? !unpaid.has(payment.id)
          : timing === undefined || timing === 'UNVERIFIED';
      });
      if (unresolved) {
        await this.finishAction(tx, action, {
          runAt: lookup?.nextRetryAt,
          reason: 'P1_RECONCILIATION_REQUIRED',
          retryCount: action.retryCount + 1,
        });
        return 'DONE';
      }
      const ringItemIds = order.ring_items.map(({ id }) => id);
      await releaseCertifiedGemstoneAssignments(
        tx,
        ringItemIds,
        ['HOLD', 'RESERVED'],
        'P1 payment window expired',
      );
      await releaseOrderStockLotAllocations(tx, ringItemIds);
      const expired = await this.finishAction(tx, action, {
        status: 'EXPIRED_UNPAID',
        reason: candidates.some(
          (payment) => readP1PaymentTiming(payment.metadata_json) === 'LATE',
        )
          ? 'P1_PAID_LATE'
          : undefined,
      });
      // EXPIRED only when this claim moved the order to EXPIRED_UNPAID: the customer notice is
      // recorded in the outbox with that move (terminal, once per order).
      if (!expired) return 'DONE' as const;
      await customerNotificationOutbox(tx).notify(
        orderPaymentExpiredNotice(action.orderId),
      );
      return 'EXPIRED' as const;
    });
  }

  finish(
    action: OrderPaymentAction,
    options: Parameters<OrderPaymentActionsRepository['finish']>[1],
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.finishAction(tx, action, options ?? {});
    });
  }

  private claimWhere(action: OrderPaymentAction) {
    return {
      id: action.orderId,
      status: action.status,
      payment_action_claim_id: action.claimId,
    };
  }

  private async finishAction(
    tx: Prisma.TransactionClient,
    action: OrderPaymentAction,
    options: NonNullable<
      Parameters<OrderPaymentActionsRepository['finish']>[1]
    > & { status?: 'DESIGN_IN_PROGRESS' | 'EXPIRED_UNPAID' },
  ) {
    const updated = await tx.orders.updateMany({
      where: this.claimWhere(action),
      data: {
        status: options.status,
        payment_action_claim_id: null,
        payment_action_run_at: options.runAt ?? null,
        payment_action_retry_count: options.retryCount ?? 0,
        payment_attention_reason: options.reason ?? null,
        ...(options.status && { updated_at: new Date() }),
      },
    });
    if (updated.count && options.runAt) await notifyOrderPaymentAction(tx);
    return updated.count === 1;
  }
}
