import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CreateOrderRequest, CreateOrderResponse } from '@app/contracts';
import {
  parseRequestId,
  requestIdInUse,
  stableJson,
} from '../../../shared/idempotency/request-id';
import {
  ORDERING_REPOSITORY,
  type CreatedOrderReplayRecord,
  type OrderingRepository,
} from './ordering.repository';
import {
  OPERATIONS_PRIVACY_NOTICE,
  type OperationsPrivacyNotice,
} from './operations-privacy-notice.port';
import { resolveOrderNextPayment } from './ordering-state';
import {
  assertOrderingDraftsOwnedByActor,
  parseDeliveryAddressJson,
  resolveOrderingActorId,
  validateOrderingActor,
} from './ordering.validation';

@Injectable()
export class CreateOrderUseCase {
  constructor(
    @Inject(ORDERING_REPOSITORY)
    private readonly repository: OrderingRepository,
    @Inject(OPERATIONS_PRIVACY_NOTICE)
    private readonly privacyNotice: OperationsPrivacyNotice,
  ) {}

  async execute(request: CreateOrderRequest): Promise<CreateOrderResponse> {
    const actor = validateOrderingActor(request.actor);
    if (actor.kind === 'GUEST_SESSION') {
      throw new ForbiddenException(
        'Verify your email before creating an order',
      );
    }
    if (actor.kind === 'VERIFIED_GUEST' && !request.checkoutGuestSessionId) {
      throw new ForbiddenException(
        'Verify your email with an active guest cart session before checkout',
      );
    }
    const { actorId, guestSessionId } = resolveOrderingActorId(actor);
    if (
      request.confirmFinalQuote &&
      !(
        typeof request.expectedTotal === 'number' &&
        Number.isFinite(request.expectedTotal) &&
        request.expectedTotal >= 0
      )
    ) {
      throw new BadRequestException(
        'expectedTotal is required when confirmFinalQuote is true',
      );
    }

    if (
      !request.selectedDraftIds ||
      request.selectedDraftIds.length < 1 ||
      request.selectedDraftIds.length > 2
    ) {
      throw new BadRequestException(
        'An order must contain between 1 and 2 ring design drafts',
      );
    }

    const requestId = parseRequestId(request.requestId);
    if (requestId) {
      const existing =
        await this.repository.findCreatedOrderByRequestId(requestId);
      if (existing) {
        this.assertSameCreatePayload(existing, actorId, request);
        const replayHasPersonalization = existing.result.items.some(
          (item) =>
            item.personalizationPackage === 'FINGERPRINT' ||
            item.personalizationPackage === 'SOUNDWAVE',
        );
        if (existing.result.finalQuote?.status === 'CONFIRMED') {
          return this.withNextPayment(
            this.toResponse(existing.result, replayHasPersonalization),
            actorId,
            guestSessionId,
          );
        }
        return this.toResponse(
          existing.result,
          replayHasPersonalization,
          request.confirmFinalQuote && !replayHasPersonalization
            ? { status: 'PENDING_MANAGER', reason: 'FINAL_QUOTE_PENDING' }
            : undefined,
        );
      }
    }

    const drafts = await this.repository.findDraftsByIds(
      request.selectedDraftIds,
    );
    if (drafts.length !== request.selectedDraftIds.length) {
      throw new NotFoundException(
        'One or more selected drafts were not found or are no longer in cart',
      );
    }

    assertOrderingDraftsOwnedByActor(
      drafts,
      actor,
      request.checkoutGuestSessionId,
    );
    for (const expected of request.expectedDrafts ?? []) {
      const draft = drafts.find((d) => d.id === expected.draftId);
      if (!draft) {
        throw new BadRequestException(
          'expectedDrafts must only list selected drafts',
        );
      }
      const expectedAt = Date.parse(expected.updatedAt);
      if (Number.isNaN(expectedAt)) {
        throw new BadRequestException(
          'expectedDrafts.updatedAt must be an ISO date',
        );
      }
      if (draft.updatedAt.getTime() !== expectedAt) {
        throw new ConflictException(`DRAFT_CHANGED:${draft.id}`);
      }
    }
    const cartId = drafts[0]?.cartId;
    if (!cartId || drafts.some((draft) => draft.cartId !== cartId)) {
      throw new BadRequestException(
        'Select all drafts from the same active cart',
      );
    }
    if (
      drafts.some(
        (draft) =>
          draft.personalizationPackage === 'NONE' && draft.memoryEnabled,
      )
    ) {
      throw new BadRequestException(
        'Digital Memory requires a personalized ring',
      );
    }

    const hasPersonalization = drafts.some(
      (d) =>
        d.personalizationPackage === 'FINGERPRINT' ||
        d.personalizationPackage === 'SOUNDWAVE',
    );

    if (actor.kind !== 'USER' && hasPersonalization) {
      throw new ForbiddenException(
        'Guest checkout is not permitted for personalized rings (FINGERPRINT / SOUNDWAVE). Please sign in.',
      );
    }

    let preP1NoticeVersion: string | undefined;
    let privacyNoticeAcknowledgedAt: Date | undefined;
    let p1NonrefundAcknowledgedAt: Date | undefined;
    let preP1EvidenceJson: Record<string, unknown> | undefined;

    if (hasPersonalization) {
      if (
        !request.preP1Acknowledgement ||
        !request.preP1Acknowledgement.privacyNoticeAcknowledged ||
        !request.preP1Acknowledgement.p1NonrefundAcknowledged
      ) {
        throw new BadRequestException(
          'Pre-P1 consent and non-refund acknowledgment are mandatory for orders with personalized items',
        );
      }
      const { noticeVersion } = request.preP1Acknowledgement;
      if (
        typeof noticeVersion !== 'string' ||
        !noticeVersion.trim() ||
        noticeVersion.length > 50
      ) {
        throw new BadRequestException(
          'A valid Pre-P1 noticeVersion is required',
        );
      }
      const currentVersion = await this.privacyNotice.getCurrentVersion();
      if (currentVersion !== noticeVersion) {
        throw new ConflictException(
          'The privacy notice changed; reload and acknowledge the current notice',
        );
      }
      preP1NoticeVersion = currentVersion;
      privacyNoticeAcknowledgedAt = new Date();
      p1NonrefundAcknowledgedAt = new Date();
      preP1EvidenceJson = {
        noticeVersion: preP1NoticeVersion,
        privacyNoticeAcknowledged: true,
        p1NonrefundAcknowledged: true,
        acknowledgedAt: privacyNoticeAcknowledgedAt.toISOString(),
      };
    }

    let resolvedSourcePlanMode = 'N/A';
    if (drafts.length === 2) {
      const p1 = drafts[0].personalizationPackage;
      const p2 = drafts[1].personalizationPackage;
      if (
        (p1 === 'FINGERPRINT' && p2 === 'FINGERPRINT') ||
        (p1 === 'SOUNDWAVE' && p2 === 'SOUNDWAVE')
      ) {
        if (
          request.sourcePlanMode !== 'SHARED' &&
          request.sourcePlanMode !== 'SEPARATE'
        ) {
          throw new BadRequestException(
            'sourcePlanMode (SHARED or SEPARATE) is required when both rings use the same personalization package',
          );
        }
        resolvedSourcePlanMode = request.sourcePlanMode;
      }
    }

    const initialStatus = hasPersonalization
      ? 'AWAITING_P1'
      : 'PENDING_FINAL_QUOTE';

    const result = await this.repository.createOrderTransaction({
      ...(requestId ? { requestId } : {}),
      ownerCustomerIdentityId: actorId,
      guestEmail: actor.kind === 'USER' ? undefined : request.recipientEmail,
      guestPhone: actor.kind === 'USER' ? undefined : request.recipientPhone,
      createdFromCartId: cartId,
      status: initialStatus,
      sourcePlanMode: resolvedSourcePlanMode,
      preP1NoticeVersion,
      privacyNoticeAcknowledgedAt,
      p1NonrefundAcknowledgedAt,
      preP1EvidenceJson,
      fulfillmentMode: request.fulfillmentMode || 'DELIVERY',
      recipientName: request.recipientName,
      recipientPhone: request.recipientPhone,
      recipientEmail: request.recipientEmail,
      deliveryAddressJson: parseDeliveryAddressJson(
        request.deliveryAddressJson,
      ),
      selectedDrafts: drafts,
      // FP/SW and mixed orders keep the Manager Final Quote flow; the flag does not apply.
      ...(request.confirmFinalQuote && !hasPersonalization
        ? { autoFinalQuote: { expectedTotal: request.expectedTotal as number } }
        : {}),
    });

    // All-NONE confirmed at checkout waits for P1 (30%); the Production Lock is created only
    // after P1 succeeds, so nothing is authorized here.
    if (result.finalQuote?.status === 'CONFIRMED') {
      return this.withNextPayment(
        this.toResponse(result, hasPersonalization),
        actorId,
        guestSessionId,
      );
    }
    return this.toResponse(result, hasPersonalization);
  }

  /** Adds the P1 payment step using the same resolver as GET /orders/:orderId. */
  private async withNextPayment(
    response: CreateOrderResponse,
    actorId: string,
    guestSessionId?: string,
  ): Promise<CreateOrderResponse> {
    const order = await this.repository.findOrderById(
      response.orderId,
      actorId,
      guestSessionId,
    );
    if (!order) return response;
    const nextPayment = resolveOrderNextPayment(
      order,
      await this.repository.findOrderPayments(order.id),
    );
    return nextPayment ? { ...response, nextPayment } : response;
  }

  private toResponse(
    result: CreatedOrderReplayRecord['result'],
    hasPersonalization: boolean,
    pending?: { status: 'PENDING_MANAGER'; reason: string },
  ): CreateOrderResponse {
    const finalQuote = result.finalQuote ?? pending;
    return {
      orderId: result.orderId,
      orderNo: result.orderNo,
      status: result.status,
      sourcePlanMode: result.sourcePlanMode,
      itemsCount: result.itemsCount,
      totalAmount: result.totalAmount,
      depositAmount:
        hasPersonalization || result.status === 'AWAITING_P1'
          ? Math.round(result.totalAmount * 0.3)
          : 0,
      currency: 'VND',
      createdAt: result.createdAt.toISOString(),
      items: result.items,
      ...(finalQuote?.status === 'CONFIRMED'
        ? {
            finalQuoteId: finalQuote.quoteId,
            finalConfirmationId: finalQuote.confirmationId,
            finalQuoteStatus: 'CONFIRMED',
          }
        : finalQuote
          ? {
              finalQuoteStatus: 'PENDING_MANAGER',
              finalQuoteReason: finalQuote.reason,
            }
          : {}),
    };
  }

  /** Same request id with another owner or payload is a conflict, not a replay. */
  private assertSameCreatePayload(
    existing: CreatedOrderReplayRecord,
    actorId: string,
    request: CreateOrderRequest,
  ): void {
    const requested = {
      drafts: [...(request.selectedDraftIds ?? [])].sort(),
      fulfillmentMode: request.fulfillmentMode || 'DELIVERY',
      recipientName: request.recipientName,
      recipientPhone: request.recipientPhone,
      recipientEmail: request.recipientEmail,
      address: parseDeliveryAddressJson(request.deliveryAddressJson),
    };
    const stored = {
      drafts: [...existing.sourceDraftIds].sort(),
      fulfillmentMode: existing.fulfillmentMode,
      recipientName: existing.recipientName,
      recipientPhone: existing.recipientPhone,
      recipientEmail: existing.recipientEmail,
      address: existing.deliveryAddressJson,
    };
    const planModeDiffers =
      existing.sourcePlanMode !== 'N/A' &&
      request.sourcePlanMode !== existing.sourcePlanMode;
    // An order confirmed at checkout is not a replay of a request that did not ask for it.
    const confirmedMismatch =
      existing.result.finalQuote?.status === 'CONFIRMED' &&
      !request.confirmFinalQuote;
    if (
      existing.ownerCustomerIdentityId !== actorId ||
      planModeDiffers ||
      confirmedMismatch ||
      stableJson(requested) !== stableJson(stored)
    ) {
      throw requestIdInUse();
    }
  }
}
