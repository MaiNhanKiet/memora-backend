import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  CreateClaimPaymentLinkRequest,
  CreateOrderPaymentLinkRequest,
  PaymentLinkResponse,
  PaymentTransactionDetail,
  PayosWebhookRequest,
  PayosWebhookResponse,
  ReconcilePaymentTransactionRequest,
} from '@app/contracts';
import { ClaimQuoteAction } from '@app/contracts';
import { isUUID } from 'class-validator';
import { CloseSupersededOrderPaymentsUseCase } from './close-superseded-order-payments.use-case';
import {
  OPERATIONS_CLAIM_ACCESS,
  requirePaidClaimDecision,
  requireClaimQuoteAccess,
  type OperationsClaimAccess,
} from './operations-claim-access.port';
import { mapPaymentTransactionDetail } from './ordering.mapper';
import {
  ORDERING_REPOSITORY,
  type OrderingPaymentTransactionRecord,
  type OrderingRepository,
} from './ordering.repository';
import {
  resolveOrderingActorId,
  validateOrderingActor,
} from './ordering.validation';
import {
  PAYOS_GATEWAY,
  type PayosGateway,
  type PayosPaymentLinkData,
} from './payos.gateway';

export const REDELIVERY_PAYMENT_ACCESS = Symbol('REDELIVERY_PAYMENT_ACCESS');
export interface RedeliveryPaymentAccess {
  getRedeliveryFee(
    orderId: string,
    deliveryId: string,
  ): Promise<{ amountDue: number }>;
}

import {
  payosLookupEvidence,
  readPaymentLinkId,
} from './payos-payment-evidence';
import {
  readP1PaymentTiming,
  readPayosTransactionTime,
} from '../domain/p1-payment-time';

function readStoredLink(
  metadata: unknown,
): Pick<PayosPaymentLinkData, 'checkoutUrl' | 'qrCode'> | undefined {
  if (
    typeof metadata !== 'object' ||
    metadata === null ||
    !('checkoutUrl' in metadata) ||
    !('qrCode' in metadata) ||
    typeof metadata.checkoutUrl !== 'string' ||
    typeof metadata.qrCode !== 'string'
  ) {
    return undefined;
  }
  return { checkoutUrl: metadata.checkoutUrl, qrCode: metadata.qrCode };
}

function toPaymentLinkResponse(
  tx: OrderingPaymentTransactionRecord,
  orderCode: number,
  paymentLink: Pick<PayosPaymentLinkData, 'checkoutUrl' | 'qrCode'>,
  paymentStage: string,
): PaymentLinkResponse {
  return {
    transactionId: tx.id,
    orderCode,
    checkoutUrl: paymentLink.checkoutUrl,
    qrCode: paymentLink.qrCode,
    amount: tx.amount,
    ...(['SERVICE_FEE', 'REDELIVERY_FEE'].includes(paymentStage) && {
      amountDue: tx.amount,
    }),
    currency: tx.currency,
    paymentStage,
    status: tx.status,
    expiresAt: tx.expiresAt?.toISOString(),
  };
}

@Injectable()
export class CreateOrderPaymentLinkUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(PAYOS_GATEWAY)
    private readonly payosGateway: PayosGateway,
    private readonly closeSupersededPayments: CloseSupersededOrderPaymentsUseCase,
    @Optional()
    @Inject(REDELIVERY_PAYMENT_ACCESS)
    private readonly redeliveryAccess?: RedeliveryPaymentAccess,
  ) {}

  async execute(
    request: CreateOrderPaymentLinkRequest,
  ): Promise<PaymentLinkResponse> {
    const actor = validateOrderingActor(request.actor);
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);

    const order = await this.repository.findOrderById(
      request.orderId,
      actorId,
      guestSessionId,
    );
    if (!order) {
      throw new NotFoundException(`Order ${request.orderId} not found`);
    }
    const redelivery = await this.redeliveryInput(order.id, request);

    if (
      order.status === 'AWAITING_P2' ||
      order.status === 'READY_FOR_HANDOVER'
    ) {
      await this.closeSupersededPayments.execute(order.id);
    }
    const { transaction, created } =
      await this.repository.beginOrderPaymentAttempt({
        orderId: order.id,
        paymentStage: request.paymentStage,
        expectedQuoteId: request.expectedQuoteId,
        expectedAmountDue: request.expectedAmountDue,
        providerOrderCode: BigInt(this.payosGateway.generateOrderCode()),
        ...(redelivery && { redelivery }),
      });
    const orderCode = Number(transaction.providerOrderCode);
    const stage = transaction.paymentStage;
    if (!created) {
      const link = readStoredLink(transaction.metadataJson);
      if (!link) {
        throw new ConflictException('Link đang được tạo, vui lòng thử lại');
      }
      return toPaymentLinkResponse(transaction, orderCode, link, stage);
    }

    const paymentLink = await this.payosGateway.createPaymentLink({
      orderCode,
      amount: transaction.amount,
      description: `MEMORA ${order.orderNo} ${stage}`,
      returnUrl: request.returnUrl || `https://memora.vn/orders/${order.id}`,
      cancelUrl: request.cancelUrl || `https://memora.vn/orders/${order.id}`,
      expiredAt: transaction.expiresAt
        ? Math.floor(transaction.expiresAt.getTime() / 1000)
        : undefined,
    });
    if (
      paymentLink.orderCode !== orderCode ||
      paymentLink.amount !== transaction.amount ||
      paymentLink.currency !== transaction.currency ||
      !paymentLink.paymentLinkId ||
      !paymentLink.checkoutUrl
    ) {
      throw new ServiceUnavailableException(
        'PayOS returned a mismatched payment link',
      );
    }
    const saved = await this.repository.saveOrderPaymentLink(transaction.id, {
      paymentLinkId: paymentLink.paymentLinkId,
      checkoutUrl: paymentLink.checkoutUrl,
      qrCode: paymentLink.qrCode,
    });
    if (saved.supersededQuote) {
      this.closeSupersededPayments.afterQuoteChange(order.id);
      throw new ConflictException(
        'The current quote changed; reload the order',
      );
    }
    return toPaymentLinkResponse(
      saved.transaction,
      orderCode,
      paymentLink,
      stage,
    );
  }

  private async redeliveryInput(
    orderId: string,
    request: CreateOrderPaymentLinkRequest,
  ) {
    if (request.paymentStage !== 'REDELIVERY_FEE') {
      if (request.deliveryId)
        throw new BadRequestException(
          'Delivery ID applies to the redelivery fee',
        );
      return undefined;
    }
    if (!request.deliveryId || !isUUID(request.deliveryId))
      throw new BadRequestException('A redelivery ID is required');
    if (!this.redeliveryAccess)
      throw new ServiceUnavailableException(
        'Redelivery confirmation is unavailable',
      );
    const id = request.deliveryId.toLowerCase();
    const { amountDue } = await this.redeliveryAccess.getRedeliveryFee(
      orderId,
      id,
    );
    // B8: the fee is an Operations setting fixed into the redelivery when it was opened;
    // only a positive amount needs a payment.
    if (!Number.isInteger(amountDue) || amountDue <= 0)
      throw new ConflictException(
        'This delivery does not require a redelivery fee',
      );
    const previous = (await this.repository.findOrderPayments(orderId)).find(
      (payment) =>
        payment.paymentStage === 'REDELIVERY_FEE' &&
        typeof payment.metadataJson === 'object' &&
        payment.metadataJson !== null &&
        'redeliveryId' in payment.metadataJson &&
        payment.metadataJson.redeliveryId === id &&
        payment.status === 'PENDING' &&
        payment.expiresAt &&
        payment.expiresAt <= new Date(),
    );
    if (previous?.providerOrderCode) {
      const evidence = payosLookupEvidence(
        previous,
        await this.payosGateway.getPaymentInformation(
          Number(previous.providerOrderCode),
        ),
      );
      if (evidence.kind === 'UNRESOLVED')
        throw new ConflictException(
          'The previous redelivery fee requires PayOS confirmation',
        );
      if (evidence.kind === 'UNPAID')
        await this.repository.closeExpiredRedeliveryFee(previous.id);
      if (evidence.kind === 'PAID')
        await this.repository.markPaymentTransactionSucceeded({
          transactionId: previous.id,
          completedAt: new Date(),
          paidAt: evidence.paidAt,
          providerTransactionId: evidence.reference,
          providerReference: evidence.reference,
          paymentTimeSource: 'PAYOS_LOOKUP',
        });
    }
    return { id, amountDue };
  }
}

@Injectable()
export class ProcessPayosWebhookUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(PAYOS_GATEWAY)
    private readonly payosGateway: PayosGateway,
  ) {}

  async execute(request: PayosWebhookRequest): Promise<PayosWebhookResponse> {
    let payload: unknown;
    try {
      payload = JSON.parse(request.dataJson);
    } catch {
      throw new BadRequestException('Invalid dataJson in PayOS webhook');
    }
    if (
      typeof payload !== 'object' ||
      payload === null ||
      Array.isArray(payload)
    ) {
      throw new BadRequestException('Invalid dataJson in PayOS webhook');
    }
    const payloadData = payload as Record<string, unknown>;

    const isValid = this.payosGateway.verifyWebhookSignature({
      code: request.code,
      desc: request.desc,
      success: request.success,
      data: payloadData,
      signature: request.signature,
    });

    if (!isValid) {
      throw new ForbiddenException('Invalid PayOS webhook signature');
    }

    if (
      request.success !== true ||
      request.code !== '00' ||
      payloadData.code !== '00'
    ) {
      return { success: false, message: 'PayOS did not confirm payment' };
    }

    const {
      orderCode: providerCode,
      amount,
      currency,
      paymentLinkId,
      reference,
      transactionDateTime,
    } = payloadData;
    if (
      typeof providerCode !== 'number' ||
      !Number.isSafeInteger(providerCode) ||
      providerCode <= 0 ||
      typeof amount !== 'number' ||
      !Number.isSafeInteger(amount) ||
      amount <= 0 ||
      typeof currency !== 'string' ||
      typeof paymentLinkId !== 'string' ||
      !paymentLinkId ||
      typeof reference !== 'string' ||
      !reference
    ) {
      throw new BadRequestException('Incomplete payment data from PayOS');
    }
    const orderCode = BigInt(providerCode);
    const tx = await this.repository.findTransactionByOrderCode(orderCode);
    if (!tx) {
      return {
        success: false,
        message: `Transaction with provider_order_code ${orderCode} not found`,
      };
    }

    const storedLinkId = readPaymentLinkId(tx.metadataJson);
    if (
      tx.transactionType !== 'PAYMENT' ||
      tx.provider !== 'PAYOS' ||
      tx.amount !== amount ||
      tx.currency !== currency ||
      (storedLinkId && storedLinkId !== paymentLinkId)
    ) {
      return {
        success: false,
        message: 'PayOS payment requires reconciliation',
      };
    }

    const { transaction: updated, applied } =
      await this.repository.markPaymentTransactionSucceeded({
        transactionId: tx.id,
        providerTransactionId: reference,
        providerReference: reference,
        completedAt: new Date(),
        ...(tx.orderId && {
          paidAt: readPayosTransactionTime(transactionDateTime),
          paymentTimeSource: 'PAYOS_WEBHOOK' as const,
        }),
      });

    return {
      success: updated.status === 'SUCCEEDED',
      applied,
      message: applied
        ? 'Payment processed successfully'
        : 'Payment already recorded or requires reconciliation',
      transactionId: updated.id,
      status: updated.status,
      orderId: tx.orderId,
    };
  }
}

@Injectable()
export class ReconcilePaymentTransactionUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(PAYOS_GATEWAY)
    private readonly payosGateway: PayosGateway,
  ) {}

  async execute(
    request: ReconcilePaymentTransactionRequest,
  ): Promise<PaymentTransactionDetail> {
    const tx = await this.repository.findPaymentTransactionById(
      request.transactionId,
    );
    if (!tx) {
      throw new NotFoundException(
        `Transaction ${request.transactionId} not found`,
      );
    }

    if (tx.provider !== 'PAYOS' || tx.transactionType !== 'PAYMENT') {
      throw new BadRequestException('Only PayOS payments can be reconciled');
    }

    if (
      tx.status === 'SUCCEEDED' &&
      (tx.paymentStage !== 'DEPOSIT_P1' ||
        ['ON_TIME', 'LATE'].includes(
          readP1PaymentTiming(tx.metadataJson) ?? '',
        ))
    ) {
      const { transaction } =
        await this.repository.markPaymentTransactionSucceeded({
          transactionId: tx.id,
          completedAt: tx.completedAt ?? new Date(),
          ...(tx.orderId && { retryPaymentAction: true }),
        });
      return mapPaymentTransactionDetail(transaction);
    }

    if (!tx.providerOrderCode) {
      throw new BadRequestException(
        'Transaction has no provider_order_code to reconcile',
      );
    }

    const info = await this.payosGateway.getPaymentInformation(
      Number(tx.providerOrderCode),
    );

    const evidence = payosLookupEvidence(tx, info);
    if (evidence.kind === 'PAID') {
      const { transaction } =
        await this.repository.markPaymentTransactionSucceeded({
          transactionId: tx.id,
          completedAt: new Date(),
          ...(tx.orderId && { retryPaymentAction: true }),
          ...(tx.orderId && {
            paidAt: evidence.paidAt,
            providerTransactionId: evidence.reference,
            providerReference: evidence.reference,
            paymentTimeSource: 'PAYOS_LOOKUP' as const,
          }),
        });
      return mapPaymentTransactionDetail(transaction);
    }

    return mapPaymentTransactionDetail(tx);
  }
}

@Injectable()
export class CreateClaimPaymentLinkUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(PAYOS_GATEWAY)
    private readonly payosGateway: PayosGateway,
    @Inject(OPERATIONS_CLAIM_ACCESS)
    private readonly claimAccess: OperationsClaimAccess,
  ) {}

  async execute(
    request: CreateClaimPaymentLinkRequest,
  ): Promise<PaymentLinkResponse> {
    return this.issueLink(request, true);
  }

  // allowRecovery: a retry may close an orphan PayOS link (created, but never
  // saved because of a crash) and issue one fresh link once, never looping.
  private async issueLink(
    request: CreateClaimPaymentLinkRequest,
    allowRecovery: boolean,
  ): Promise<PaymentLinkResponse> {
    if (!isUUID(request.expectedQuoteId))
      throw new BadRequestException('Expected service quote ID must be a UUID');
    await requireClaimQuoteAccess(
      this.claimAccess,
      request.claimId,
      request.actor,
      ClaimQuoteAction.PAY_QUOTE,
    );
    const decisionEventId = await requirePaidClaimDecision(
      this.claimAccess,
      request.claimId,
    );
    const attempt = await this.repository.beginClaimPaymentAttempt({
      decisionEventId,
      claimId: request.claimId,
      expectedQuoteId: request.expectedQuoteId.toLowerCase(),
      expectedAmountDue: request.expectedAmountDue,
      providerOrderCode: BigInt(this.payosGateway.generateOrderCode()),
    });
    const { transaction } = attempt;
    const orderCode = Number(transaction.providerOrderCode);
    if (
      transaction.provider !== 'PAYOS' ||
      !Number.isSafeInteger(orderCode) ||
      orderCode <= 0
    ) {
      throw new ConflictException(
        'A previous service payment requires reconciliation',
      );
    }
    if (!attempt.created) {
      const link = attempt.reusable && readStoredLink(transaction.metadataJson);
      if (link)
        return toPaymentLinkResponse(
          transaction,
          orderCode,
          link,
          transaction.paymentStage,
        );
      const superseded = attempt.superseded ?? false;
      const recoverable = allowRecovery && !superseded && !link;
      await this.reconcileClaimPayment(
        transaction,
        orderCode,
        superseded,
        recoverable,
        allowRecovery,
      );
      // Only reached when an orphan link was cancelled and the attempt closed.
      return this.issueLink(request, false);
    }

    const paymentLink = await this.payosGateway.createPaymentLink({
      orderCode,
      amount: transaction.amount,
      description: `MEMORA CLAIM ${attempt.quoteNo}`,
      returnUrl:
        request.returnUrl || `https://memora.vn/claims/${request.claimId}`,
      cancelUrl:
        request.cancelUrl || `https://memora.vn/claims/${request.claimId}`,
      expiredAt: transaction.expiresAt
        ? Math.floor(transaction.expiresAt.getTime() / 1000)
        : undefined,
    });
    if (
      paymentLink.orderCode !== orderCode ||
      paymentLink.amount !== transaction.amount ||
      paymentLink.currency !== transaction.currency ||
      !paymentLink.paymentLinkId ||
      !paymentLink.checkoutUrl
    ) {
      throw new ServiceUnavailableException(
        'PayOS returned a mismatched payment link',
      );
    }
    const { transaction: saved, supersededQuote } =
      await this.repository.saveOrderPaymentLink(
        transaction.id,
        {
          paymentLinkId: paymentLink.paymentLinkId,
          checkoutUrl: paymentLink.checkoutUrl,
          qrCode: paymentLink.qrCode,
        },
        {
          claimId: request.claimId,
          quoteId: request.expectedQuoteId.toLowerCase(),
          decisionEventId,
        },
      );
    if (supersededQuote && saved.status === 'PENDING') {
      await this.reconcileClaimPayment(saved, orderCode, true, false);
      throw new ConflictException(
        'A previous service payment is still open or requires reconciliation',
      );
    }
    if (saved.status !== 'PENDING') {
      throw new ConflictException('The service payment is no longer pending');
    }
    return toPaymentLinkResponse(
      saved,
      orderCode,
      paymentLink,
      saved.paymentStage,
    );
  }

  private async reconcileClaimPayment(
    transaction: OrderingPaymentTransactionRecord,
    orderCode: number,
    superseded: boolean,
    recoverable: boolean,
    allowNewLink = false,
  ): Promise<void> {
    const lookup = await this.payosGateway.lookupPaymentLink(orderCode);
    const knownLinkId = readPaymentLinkId(transaction.metadataJson);
    if (lookup.outcome === 'NOT_FOUND' && !knownLinkId && allowNewLink) {
      // PayOS confirmed it never created this link (the create call failed before PayOS saved it):
      // close the attempt so the caller can issue exactly one fresh transaction and link.
      await this.repository.closeClaimPaymentAttempt(
        transaction.id,
        'FAILED',
        'PAYOS_LINK_NOT_CREATED',
      );
      if (superseded)
        throw new ConflictException(
          'The previous payment link was closed. Retry to request a new link',
        );
      return;
    }
    let info = lookup.outcome === 'FOUND' ? lookup.info : undefined;
    if (
      !info ||
      info.orderCode !== orderCode ||
      info.amount !== transaction.amount ||
      !info.id ||
      (knownLinkId && info.id !== knownLinkId)
    ) {
      throw new ServiceUnavailableException(
        'The previous PayOS link could not be verified',
      );
    }
    let recovered = false;
    if (
      (superseded || recoverable) &&
      info.status === 'PENDING' &&
      info.amountPaid === 0 &&
      info.amountRemaining === transaction.amount
    ) {
      const closed = await this.payosGateway.cancelPaymentLink(orderCode);
      if (
        !closed ||
        closed.orderCode !== orderCode ||
        closed.id !== info.id ||
        closed.amount !== transaction.amount
      ) {
        throw new ServiceUnavailableException(
          'Unable to verify cancellation of the previous link',
        );
      }
      info = closed;
      recovered = !superseded;
    }
    if (
      info.status === 'PAID' &&
      info.amountPaid === transaction.amount &&
      info.amountRemaining === 0
    ) {
      await this.repository.markPaymentTransactionSucceeded({
        transactionId: transaction.id,
        completedAt: new Date(),
      });
      throw new ConflictException(
        'The previous service payment was already paid',
      );
    }
    if (
      (info.status === 'CANCELLED' || info.status === 'EXPIRED') &&
      info.amountPaid === 0 &&
      info.amountRemaining === transaction.amount
    ) {
      await this.repository.closeClaimPaymentAttempt(
        transaction.id,
        info.status,
      );
      if (recovered) return;
      throw new ConflictException(
        'The previous payment link was closed. Retry to request a new link',
      );
    }
    throw new ConflictException(
      'A previous service payment is still open or requires reconciliation',
    );
  }
}
