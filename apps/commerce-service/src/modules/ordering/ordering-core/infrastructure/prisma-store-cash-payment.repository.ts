import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { StoreCashPaymentResponse } from '@app/contracts';
import { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { resolveOrderNextPayment } from '../application/ordering-state';
import type {
  StoreCashPaymentCommand,
  StoreCashPaymentRepository,
} from '../application/store-cash-payment.repository';
import { REQUEST_ID_IN_USE } from '../../../shared/idempotency/request-id';
import {
  ORDER_WITH_RELATIONS_INCLUDE,
  toOrderDetailRecord,
  toPaymentTransactionRecord,
} from './prisma-ordering.mappers';
import { enqueueSalesPaymentDocuments } from './prisma-sales-documents.repository';

const CASH_NOT_ALLOWED = 'CASH_NOT_ALLOWED';

@Injectable()
export class PrismaStoreCashPaymentRepository implements StoreCashPaymentRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  record(command: StoreCashPaymentCommand): Promise<StoreCashPaymentResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM ordering.orders WHERE id = ${command.orderId}::uuid FOR UPDATE
      `;
      const order = await tx.orders.findUnique({
        where: { id: command.orderId },
        include: ORDER_WITH_RELATIONS_INCLUDE,
      });
      if (!order) throw new NotFoundException('Order not found');

      const replay = await tx.payment_transactions.findUnique({
        where: { id: command.requestId },
      });
      if (replay) {
        if (
          replay.order_id !== order.id ||
          replay.payment_method !== 'STORE_CASH' ||
          replay.recorded_by_user_id !== command.recordedByUserId ||
          !replay.amount.eq(command.amount)
        ) {
          throw new ConflictException(REQUEST_ID_IN_USE);
        }
        return this.toResponse(replay, 0);
      }

      const detail = toOrderDetailRecord(order);
      // All-NONE pays P1 and the final balance (P3) through PayOS only; there is no cash route.
      if (
        detail.ringItems.every(
          ({ personalizationPackage }) => personalizationPackage === 'NONE',
        )
      ) {
        throw new ConflictException(CASH_NOT_ALLOWED);
      }
      if (
        order.fulfillment_mode !== 'PICKUP' ||
        order.status !== 'READY_FOR_HANDOVER' ||
        detail.ringItems.length === 0 ||
        detail.ringItems.some(
          ({ personalizationPackage }) => personalizationPackage !== 'NONE',
        ) ||
        (await tx.order_cancellation_requests.findFirst({
          where: {
            order_id: order.id,
            status: { in: ['REQUESTED', 'PROCESSING', 'REFUND_PENDING'] },
          },
          select: { id: true },
        }))
      ) {
        throw new ConflictException(CASH_NOT_ALLOWED);
      }

      const now = new Date();
      const payments = await tx.payment_transactions.findMany({
        where: { order_id: order.id },
        orderBy: { requested_at: 'desc' },
      });
      if (
        payments.some(
          (row) =>
            row.provider === 'PAYOS' &&
            row.transaction_type === 'PAYMENT' &&
            row.status === 'PENDING' &&
            row.expires_at !== null &&
            row.expires_at > now,
        )
      ) {
        throw new ConflictException('PAYOS_PAYMENT_PENDING');
      }
      const next = resolveOrderNextPayment(
        detail,
        payments.map((row) => toPaymentTransactionRecord(row)),
        now,
      );
      if (!next?.canPay || next.stage !== 'FULL_PAYMENT') {
        throw new ConflictException(CASH_NOT_ALLOWED);
      }
      if (next.amountDue !== command.amount) {
        throw new ConflictException(`AMOUNT_DUE_CHANGED:${next.amountDue}`);
      }

      const created = await tx.payment_transactions.create({
        data: {
          id: command.requestId,
          order_id: order.id,
          quote_id: order.current_quote_id,
          payment_stage: next.stage,
          transaction_type: 'PAYMENT',
          payment_method: 'STORE_CASH',
          provider: null,
          recorded_by_user_id: command.recordedByUserId,
          amount: new Prisma.Decimal(command.amount),
          currency: next.currency,
          status: 'SUCCEEDED',
          requested_at: now,
          completed_at: now,
          metadata_json: command.note ? { note: command.note } : {},
        },
      });
      await enqueueSalesPaymentDocuments(tx, created);
      return this.toResponse(created, 0);
    });
  }

  private toResponse(
    row: {
      id: string;
      order_id: string | null;
      payment_stage: string;
      amount: Prisma.Decimal;
      currency: string;
      status: string;
      completed_at: Date | null;
      requested_at: Date;
    },
    amountDueAfter: number,
  ): StoreCashPaymentResponse {
    return {
      transactionId: row.id,
      orderId: row.order_id ?? '',
      paymentStage: row.payment_stage,
      amount: row.amount.toNumber(),
      currency: row.currency.trim(),
      status: row.status,
      completedAt: (row.completed_at ?? row.requested_at).toISOString(),
      amountDueAfter,
    };
  }
}
