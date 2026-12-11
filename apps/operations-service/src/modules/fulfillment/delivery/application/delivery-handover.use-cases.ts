import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  REDELIVERY_FEES,
  redeliveryReasonOf,
  type RedeliveryFees,
} from './redelivery-fees.port';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import {
  DELIVERY_FAILURE_REASONS,
  type CompleteDeliveryRequest,
  type GetPickupOrderContextResponse,
  type IssueDeliveryQrReissueChallengeRequest,
  type ReissueDeliveryQrRequest,
  type ReportDeliveryFailedRequest,
  type PrepareRedeliveryRequest,
  type GetRedeliveryPaymentContextRequest,
  type DeliveryPickupFallbackRequest,
  type VerifyDeliveryRecipientRequest,
} from '@app/contracts';
import { FinalQcUseCases } from '../../../production/final-qc/application/final-qc.use-cases';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import { DeliveryQrSigner } from './delivery-qr-signer';
import { DELIVERY_QR_OTP, type DeliveryQrOtp } from './delivery-qr-otp.port';
import {
  DELIVERY_HANDOVER,
  DELIVERY_VERIFICATION_MS,
  type DeliveryHandoverRepository,
  type DeliverySession,
} from './delivery-handover.repository';
import { REQUEST_ID_IN_USE } from './delivery-trip.repository';

@Injectable()
export class DeliveryHandoverUseCases {
  constructor(
    @Inject(DELIVERY_HANDOVER)
    private readonly repository: DeliveryHandoverRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly finalQc: FinalQcUseCases,
    private readonly qr: DeliveryQrSigner,
    @Inject(DELIVERY_QR_OTP) private readonly otp: DeliveryQrOtp,
    private readonly config: ConfigService,
    @Inject(REDELIVERY_FEES) private readonly fees: RedeliveryFees,
  ) {}

  async issueReissueChallenge(
    request: IssueDeliveryQrReissueChallengeRequest,
    ownerIdentityId: string,
  ) {
    const { session, order } = await this.loadReissue(request, ownerIdentityId);
    return this.otp.issue({
      actor: request.actor,
      orderId: order.orderId,
      sessionId: session.sessionId,
      qrBinding: session.tokenHash,
    });
  }

  async reissue(request: ReissueDeliveryQrRequest, ownerIdentityId: string) {
    const requestId = this.uuid(request.requestId);
    const challengeId = this.uuid(request.challengeId);
    const expected = this.uuid(request.expectedSessionId);
    if (!/^\d{6}$/.test(request.otp))
      throw new BadRequestException('Invalid delivery QR verification code');
    const order = await this.requireOwner(
      this.uuid(request.orderId),
      ownerIdentityId,
    );
    const replay = await this.repository.findReissued(
      order.orderId,
      requestId,
      expected,
      challengeId,
    );
    if (replay)
      return {
        sessionId: replay.sessionId,
        expiresAt: replay.expiresAt.toISOString(),
      };
    const session = await this.requireReissuable(order, expected);
    const result = await this.otp.consume({
      scope: {
        actor: request.actor,
        orderId: order.orderId,
        sessionId: session.sessionId,
        qrBinding: session.tokenHash,
      },
      challengeId,
      otp: request.otp,
    });
    if (!result.verified)
      throw new UnauthorizedException(
        'Delivery QR verification was not confirmed',
      );
    const now = Date.now();
    const ttl = this.config.getOrThrow<number>('operations.pickupQrTtlSeconds');
    const endOfDay = Date.parse(session.scheduledDate + 'T23:59:59+07:00');
    const replacement = {
      ...session,
      sessionId: randomUUID(),
      nonce: randomUUID(),
      expiresAt: new Date(
        Math.min(
          endOfDay,
          Math.max(session.expiresAt.getTime(), now + ttl * 1000),
        ),
      ),
      status: 'CREATED',
      tokenHash: '',
      verifiedAt: undefined,
    };
    if (replacement.expiresAt.getTime() <= now)
      throw new ConflictException('Delivery day has ended');
    replacement.tokenHash = this.qr.hash(this.tokenFor(replacement, order));
    const saved = await this.repository.reissue({
      previous: session,
      replacement,
      requestId,
      challengeId,
    });
    return {
      sessionId: saved.sessionId,
      expiresAt: saved.expiresAt.toISOString(),
    };
  }

  private async loadReissue(
    request: IssueDeliveryQrReissueChallengeRequest,
    ownerIdentityId: string,
  ) {
    const expected = this.uuid(request.expectedSessionId);
    const order = await this.requireOwner(
      this.uuid(request.orderId),
      ownerIdentityId,
    );
    return { order, session: await this.requireReissuable(order, expected) };
  }

  private async requireOwner(orderId: string, ownerIdentityId: string) {
    const order = await this.orders.getContext(orderId);
    if (order.ownerIdentityId !== ownerIdentityId.toLowerCase())
      throw new NotFoundException('Delivery order not found');
    return order;
  }

  private async requireReissuable(
    order: GetPickupOrderContextResponse,
    expected: string,
  ) {
    this.requireEligible(order);
    const session = await this.repository.findForOrder(order.orderId);
    const today = new Date(Date.now() + 7 * 60 * 60_000)
      .toISOString()
      .slice(0, 10);
    if (
      !session ||
      session.sessionId !== expected ||
      session.receiptId ||
      !['PUBLISHED', 'IN_PROGRESS'].includes(session.tripStatus) ||
      today > session.scheduledDate ||
      (session.verifiedAt &&
        session.verifiedAt.getTime() + DELIVERY_VERIFICATION_MS > Date.now())
    )
      throw new ConflictException(
        'Delivery QR is no longer available for reissue',
      );
    return session;
  }

  async currentForOrder(orderId: string) {
    const session = await this.repository.findForOrder(orderId);
    return session && this.response(session);
  }

  async getBySession(sessionId: string, customerIdentityId: string) {
    const session = await this.repository.findBySession(this.uuid(sessionId));
    if (!session) return undefined;
    const order = await this.orders.getContext(session.orderId);
    if (order.ownerIdentityId !== customerIdentityId.toLowerCase())
      throw new NotFoundException('Delivery session not found');
    const response = this.response(session);
    if (response.status !== 'CREATED') return response;
    if (!['PUBLISHED', 'IN_PROGRESS'].includes(session.tripStatus))
      throw new ConflictException('Delivery trip is no longer active');
    this.requireEligible(order);
    const token = this.tokenFor(session, order);
    if (!this.qr.matches(token, session.tokenHash))
      throw new ConflictException('Delivery QR no longer matches the order');
    return { ...response, qrToken: token };
  }

  async verify(request: VerifyDeliveryRecipientRequest, actorId: string) {
    if (!/^[A-Za-z0-9_-]{43}$/.test(request.qrCode))
      throw new BadRequestException('Invalid delivery QR');
    const requestId = this.uuid(request.requestId);
    const session = await this.requireAssigned(request.deliveryId, actorId);
    const order = await this.orders.getContext(session.orderId);
    this.requireEligible(order);
    if (
      !this.qr.matches(request.qrCode, session.tokenHash) ||
      !this.qr.matches(this.tokenFor(session, order), session.tokenHash)
    )
      throw new ConflictException(
        'Delivery QR is invalid for the current session',
      );
    return this.response(
      await this.repository.verify(session, actorId, requestId),
    );
  }

  async fail(request: ReportDeliveryFailedRequest, actorId: string) {
    const requestId = this.uuid(request.requestId);
    const note = request.note?.trim();
    if (
      !DELIVERY_FAILURE_REASONS.includes(request.reasonCode) ||
      (note?.length ?? 0) > 1000
    )
      throw new BadRequestException('Invalid delivery failure reason');
    const session = await this.requireAssigned(request.deliveryId, actorId);
    return this.repository.fail(session, actorId, {
      requestId,
      reasonCode: request.reasonCode,
      note,
    });
  }

  async prepareRedelivery(request: PrepareRedeliveryRequest, actorId: string) {
    const reason = request.reason?.trim();
    if (
      !reason ||
      reason.length > 1000 ||
      typeof request.customerAtFault !== 'boolean' ||
      (request.confirmMemoraFault !== undefined &&
        typeof request.confirmMemoraFault !== 'boolean')
    )
      throw new BadRequestException(
        'Redelivery requires an accident decision and reason',
      );
    // Pricing rules: the REDELIVERY_FEE rule of the decision's reason (409 PRICING_RULE_MISSING
    // when none, 503 when Commerce is down); nothing is opened without it.
    const fee = await this.fees.feeFor(redeliveryReasonOf(request));
    // B10: whether confirmMemoraFault is required or allowed depends on the recorded failure
    // reason, so the repository checks it inside the order lock.
    return this.repository.prepareRedelivery(
      {
        deliveryId: this.uuid(request.deliveryId),
        requestId: this.uuid(request.requestId),
        customerAtFault: request.customerAtFault,
        reason,
        confirmMemoraFault: request.confirmMemoraFault,
      },
      actorId,
      fee,
    );
  }

  getRedeliveryPaymentContext(request: GetRedeliveryPaymentContextRequest) {
    return this.repository.getRedeliveryPaymentContext(
      this.uuid(request.orderId),
      this.uuid(request.deliveryId),
    );
  }

  checkPickupFallback(request: DeliveryPickupFallbackRequest) {
    return this.repository.checkPickupFallback(
      this.uuid(request.orderId),
      this.uuid(request.deliveryId),
    );
  }

  async complete(request: CompleteDeliveryRequest, actorId: string) {
    const requestId = this.uuid(request.requestId);
    const sessionId = this.uuid(request.sessionId);
    const actualRecipientName =
      request.actualRecipientName?.trim() || undefined;
    const actualRecipientRelation =
      request.actualRecipientRelation?.trim() || undefined;
    if (
      (actualRecipientName?.length ?? 0) > 100 ||
      (actualRecipientRelation?.length ?? 0) > 100
    )
      throw new BadRequestException('Invalid actual recipient details');
    const session = await this.requireAssigned(request.deliveryId, actorId);
    if (session.sessionId !== sessionId)
      throw new ConflictException(
        // M7 R1: a requestId that already completed this delivery with its own session.
        (await this.repository.hasCompletionRequest(
          session.deliveryId,
          requestId,
        ))
          ? REQUEST_ID_IN_USE
          : 'Delivery session changed',
      );
    const order = await this.orders.getContext(session.orderId);
    this.requireEligible(order, Boolean(session.receiptId));
    const { finalConfirmationId, items } = order;
    if (!finalConfirmationId || !items?.length)
      throw new ConflictException('Delivery has no confirmed ring items');
    if (!session.receiptId) {
      if (!this.qr.matches(this.tokenFor(session, order), session.tokenHash))
        throw new ConflictException('Delivery QR no longer matches the order');
      const proof = await this.finalQc.getProof({
        orderId: order.orderId,
        finalConfirmationId,
      });
      const versions = new Map(
        proof.items?.map(({ ringItemId, ringItemVersionId }) => [
          ringItemId,
          ringItemVersionId,
        ]),
      );
      if (
        !proof.ready ||
        versions.size !== items.length ||
        items.some(
          (item) => versions.get(item.ringItemId) !== item.ringItemVersionId,
        )
      )
        throw new ConflictException(
          'Latest Final QC must match every confirmed ring',
        );
    }
    const receipt = await this.repository.complete({
      session,
      actorId,
      requestId,
      finalConfirmationId,
      items,
      actualRecipientName,
      actualRecipientRelation,
    });
    try {
      const transition = await this.orders.complete({
        orderId: order.orderId,
        ringItemId: items[0].ringItemId,
        handoverId: receipt.handoverId,
      });
      return {
        handoverRecordId: receipt.handoverId,
        orderStatus: transition.status,
        benefitActivationStatus: 'PENDING',
      };
    } catch (error: unknown) {
      if (!(error instanceof ServiceUnavailableException)) throw error;
      return {
        handoverRecordId: receipt.handoverId,
        orderStatus: order.status,
        benefitActivationStatus: 'PENDING',
      };
    }
  }

  private async requireAssigned(deliveryId: string, actorId: string) {
    const session = await this.repository.findByDelivery(this.uuid(deliveryId));
    if (!session || session.shipperId !== actorId)
      throw new NotFoundException('Delivery not found');
    return session;
  }

  private requireEligible(order: GetPickupOrderContextResponse, retry = false) {
    if (
      order.fulfillmentMode !== 'DELIVERY' ||
      order.pickupBlocked ||
      !order.finalConfirmationId ||
      !(
        (order.status === 'READY_FOR_HANDOVER' &&
          order.finalPaymentSatisfied &&
          order.invoiceIssued) ||
        (retry && order.status === 'COMPLETED')
      )
    )
      throw new ConflictException(
        'Delivery requires a confirmed order and an issued sales invoice',
      );
  }

  private tokenFor(
    session: DeliverySession,
    order: GetPickupOrderContextResponse,
  ) {
    if (!order.finalConfirmationId)
      throw new ConflictException('Delivery confirmation is missing');
    return this.qr.issue({
      ...session,
      ownerIdentityId: order.ownerIdentityId,
      finalConfirmationId: order.finalConfirmationId,
    });
  }

  private response(session: DeliverySession) {
    return {
      sessionId: session.sessionId,
      status:
        session.status === 'CREATED' &&
        session.expiresAt.getTime() <= Date.now()
          ? 'EXPIRED'
          : session.status,
      expiresAt: session.expiresAt.toISOString(),
      verifiedAt: session.verifiedAt?.toISOString(),
      verificationExpiresAt:
        session.verifiedAt &&
        new Date(
          session.verifiedAt.getTime() + DELIVERY_VERIFICATION_MS,
        ).toISOString(),
    };
  }

  private uuid(value: string) {
    if (!isUUID(value))
      throw new BadRequestException('Invalid delivery resource ID');
    return value.toLowerCase();
  }
}
