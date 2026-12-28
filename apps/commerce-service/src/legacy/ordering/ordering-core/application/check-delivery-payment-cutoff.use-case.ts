import {
  BadRequestException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isISO8601, isUUID } from 'class-validator';
import type {
  CheckDeliveryPaymentCutoffRequest,
  CheckDeliveryPaymentCutoffResponse,
} from '@app/contracts';
import {
  ORDERING_REPOSITORY,
  type OrderingPaymentTransactionRecord,
  type OrderingRepository,
} from './ordering.repository';
import {
  isFinalPaymentSatisfied,
  resolvePaymentCredit,
} from './ordering-state';
import { PAYOS_GATEWAY, type PayosGateway } from './payos.gateway';
import {
  payosLookupEvidence,
  readPaymentLinkId,
} from './payos-payment-evidence';
import {
  REDELIVERY_PAYMENT_ACCESS,
  type RedeliveryPaymentAccess,
} from './payos-payment.use-cases';

const REDELIVERY_CREDIT_STAGE = new Set(['REDELIVERY_FEE']);

function isFeeForDelivery(
  payment: OrderingPaymentTransactionRecord,
  deliveryId: string | undefined,
) {
  const metadata = payment.metadataJson;
  return Boolean(
    deliveryId &&
    payment.paymentStage === 'REDELIVERY_FEE' &&
    metadata &&
    typeof metadata === 'object' &&
    'redeliveryId' in metadata &&
    metadata.redeliveryId === deliveryId,
  );
}

function requiresPayosLookup(
  payment: OrderingPaymentTransactionRecord,
  cutoff: Date,
  deliveryId?: string,
) {
  return (
    payment.transactionType === 'PAYMENT' &&
    payment.provider === 'PAYOS' &&
    payment.paymentMethod === 'PAYOS' &&
    (['FINAL_P3', 'FULL_PAYMENT'].includes(payment.paymentStage) ||
      isFeeForDelivery(payment, deliveryId)) &&
    ['PENDING', 'EXPIRED', 'CANCELLED', 'SUCCEEDED'].includes(payment.status) &&
    payment.requestedAt <= cutoff &&
    (payment.status !== 'SUCCEEDED' ||
      !payment.completedAt ||
      payment.completedAt > cutoff)
  );
}

function creditAtCutoff(
  payments: OrderingPaymentTransactionRecord[],
  cutoff: Date,
) {
  return payments.filter(
    (payment) =>
      payment.transactionType === 'REFUND' ||
      (payment.provider === 'PAYOS' &&
        payment.paymentMethod === 'PAYOS' &&
        payment.completedAt &&
        payment.completedAt <= cutoff),
  );
}

@Injectable()
export class CheckDeliveryPaymentCutoffUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY) private readonly orders: OrderingRepository,
    @Inject(PAYOS_GATEWAY) private readonly payos: PayosGateway,
    @Optional()
    @Inject(REDELIVERY_PAYMENT_ACCESS)
    private readonly redeliveryAccess?: RedeliveryPaymentAccess,
  ) {}

  async execute({
    orderId,
    cutoffAt,
    deliveryId,
  }: CheckDeliveryPaymentCutoffRequest): Promise<CheckDeliveryPaymentCutoffResponse> {
    const cutoff = new Date(cutoffAt);
    if (
      !isUUID(orderId) ||
      (deliveryId !== undefined && !isUUID(deliveryId)) ||
      !isISO8601(cutoffAt, { strict: true }) ||
      !Number.isFinite(cutoff.getTime()) ||
      cutoff > new Date()
    ) {
      throw new BadRequestException('Invalid delivery payment cutoff');
    }
    const order = await this.orders.findAdminOrderById(orderId);
    if (
      !order ||
      order.fulfillmentMode !== 'DELIVERY' ||
      order.status !== 'READY_FOR_HANDOVER' ||
      order.currentQuote?.quoteType !== 'FINAL' ||
      order.currentQuote.status !== 'ACCEPTED'
    )
      return { outcome: 'ORDER_UNAVAILABLE' };
    if (
      ['PROCESSING', 'REFUND_PENDING'].includes(
        order.cancellationRequest?.status ?? '',
      )
    )
      return { outcome: 'UNVERIFIED' };

    if (deliveryId && !this.redeliveryAccess)
      throw new ServiceUnavailableException(
        'Redelivery confirmation is unavailable',
      );
    const fee =
      deliveryId && this.redeliveryAccess
        ? (await this.redeliveryAccess.getRedeliveryFee(order.id, deliveryId))
            .amountDue
        : 0;
    const paidInTime = (rows: OrderingPaymentTransactionRecord[]) => {
      const credit = creditAtCutoff(rows, cutoff);
      const paidFee = resolvePaymentCredit(
        credit.filter(
          (payment) =>
            payment.transactionType === 'REFUND' ||
            isFeeForDelivery(payment, deliveryId),
        ),
        { id: order.currentQuote?.id ?? '', currency: 'VND' },
        REDELIVERY_CREDIT_STAGE,
        false,
      );
      return paidFee >= fee && isFinalPaymentSatisfied(order, credit);
    };

    const payments = await this.orders.findOrderPayments(order.id);
    if (paidInTime(payments)) return { outcome: 'PAID_IN_TIME' };

    const attempts = payments.filter((payment) =>
      requiresPayosLookup(payment, cutoff, deliveryId),
    );
    const results = await Promise.all(
      attempts.map(async (payment) => ({
        id: payment.id,
        verified: await this.confirmWithPayos(payment),
      })),
    );
    const refreshed = await this.orders.findOrderPayments(order.id);
    if (paidInTime(refreshed)) return { outcome: 'PAID_IN_TIME' };

    const verifiedIds = new Set(
      results.filter(({ verified }) => verified).map(({ id }) => id),
    );
    const unresolved = refreshed.some(
      (payment) =>
        requiresPayosLookup(payment, cutoff, deliveryId) &&
        !verifiedIds.has(payment.id),
    );
    return { outcome: unresolved ? 'UNVERIFIED' : 'UNPAID_AT_CUTOFF' };
  }

  private async confirmWithPayos(
    payment: OrderingPaymentTransactionRecord,
  ): Promise<boolean> {
    const code = Number(payment.providerOrderCode);
    if (!Number.isSafeInteger(code) || code <= 0) return false;
    const info = await this.payos.getPaymentInformation(code);
    const evidence = payosLookupEvidence(payment, info);
    if (evidence.kind === 'PAID') {
      const completedAt = new Date();
      const { transaction } = await this.orders.markPaymentTransactionSucceeded(
        {
          transactionId: payment.id,
          completedAt,
          paidAt: evidence.paidAt,
          providerTransactionId: evidence.reference,
          providerReference: evidence.reference,
          paymentTimeSource: 'PAYOS_LOOKUP',
        },
      );
      return (
        transaction.status === 'SUCCEEDED' &&
        evidence.paidAt !== undefined &&
        evidence.paidAt >= payment.requestedAt &&
        evidence.paidAt <= completedAt
      );
    }
    if (payment.status === 'SUCCEEDED') return false;
    const linkId = readPaymentLinkId(payment.metadataJson);
    return (
      evidence.kind === 'UNPAID' ||
      Boolean(
        info?.status === 'PENDING' &&
        info.orderCode === code &&
        info.amount === payment.amount &&
        info.id &&
        (!linkId || info.id === linkId) &&
        info.amountPaid === 0 &&
        info.amountRemaining === payment.amount,
      )
    );
  }
}
