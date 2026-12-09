import type {
  CancelOrderRequest,
  CreateOrderRequest,
  GetOrderByIdRequest,
  GetOrderTimelineRequest,
  GetRingItemDetailsRequest,
  ListOrdersRequest,
  ListRingItemVersionsRequest,
  UpdateCurrentRingItemVersionRequest,
  OpenRingItemDesignDraftRequest,
  DiscardRingItemDesignDraftRequest,
  ConfirmRingItemDesignRequest,
  VerifiedActor,
} from '@app/contracts';
import type {
  CancelOrderBodyDto,
  CreateOrderBodyDto,
  ListOrdersQueryDto,
  UpdateCurrentRingItemVersionBodyDto,
} from '../dto';

export function toCreateOrderGrpcRequest(
  actor: VerifiedActor,
  body: CreateOrderBodyDto,
  checkoutGuestSessionId?: string,
): CreateOrderRequest {
  return {
    actor,
    selectedDraftIds: body.selectedDraftIds,
    ...(body.requestId ? { requestId: body.requestId } : {}),
    ...(body.expectedDrafts?.length
      ? {
          expectedDrafts: body.expectedDrafts.map(({ draftId, updatedAt }) => ({
            draftId,
            updatedAt,
          })),
        }
      : {}),
    ...(body.confirmFinalQuote
      ? {
          confirmFinalQuote: true,
          expectedTotal: body.expectedTotal,
        }
      : {}),
    fulfillmentMode: body.fulfillmentMode || 'DELIVERY',
    recipientName: body.recipientName,
    recipientPhone: body.recipientPhone,
    recipientEmail: body.recipientEmail,
    deliveryAddressJson: JSON.stringify(body.deliveryAddress),
    sourcePlanMode: body.sourcePlanMode,
    ...(checkoutGuestSessionId ? { checkoutGuestSessionId } : {}),
    preP1Acknowledgement: body.preP1Acknowledgement
      ? {
          noticeVersion: body.preP1Acknowledgement.noticeVersion,
          privacyNoticeAcknowledged:
            body.preP1Acknowledgement.privacyNoticeAcknowledged,
          p1NonrefundAcknowledged:
            body.preP1Acknowledgement.p1NonrefundAcknowledged,
        }
      : undefined,
  };
}

export function toListOrdersGrpcRequest(
  actor: VerifiedActor,
  query: ListOrdersQueryDto,
): ListOrdersRequest {
  return {
    actor,
    page: query.page,
    limit: query.limit,
    status: query.status,
  };
}

export function toGetOrderByIdGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
): GetOrderByIdRequest {
  return { actor, orderId };
}

export function toGetOrderTimelineGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
): GetOrderTimelineRequest {
  return { actor, orderId };
}

export function toGetRingItemDetailsGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
  ringItemId: string,
): GetRingItemDetailsRequest {
  return { actor, orderId, ringItemId };
}

export function toListRingItemVersionsGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
  ringItemId: string,
): ListRingItemVersionsRequest {
  return { actor, orderId, ringItemId };
}

export function toUpdateCurrentRingItemVersionGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
  ringItemId: string,
  body: UpdateCurrentRingItemVersionBodyDto,
): UpdateCurrentRingItemVersionRequest {
  return {
    actor,
    orderId,
    ringItemId,
    targetSize: body.targetSize,
    changeReason: body.changeReason,
    memoryEnabled: body.memoryEnabled,
    ...(body.gemstoneSelections?.length
      ? {
          gemstoneSelections: body.gemstoneSelections.map(
            ({ slotNumber, gemstoneOptionId }) => ({
              slotNumber,
              gemstoneOptionId,
            }),
          ),
        }
      : {}),
    ...(body.expectedVersionId
      ? { expectedVersionId: body.expectedVersionId }
      : {}),
    ...(body.expectedRevision
      ? { expectedRevision: body.expectedRevision }
      : {}),
  };
}

export function toOpenRingItemDesignDraftGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
  ringItemId: string,
  expectedVersionId: string,
): OpenRingItemDesignDraftRequest {
  return { actor, orderId, ringItemId, expectedVersionId };
}

export function toDiscardRingItemDesignDraftGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
  ringItemId: string,
  expectedDraftVersionId: string,
): DiscardRingItemDesignDraftRequest {
  return { actor, orderId, ringItemId, expectedDraftVersionId };
}

export function toConfirmRingItemDesignGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
  ringItemId: string,
  expectedVersionId: string,
): ConfirmRingItemDesignRequest {
  return { actor, orderId, ringItemId, expectedVersionId };
}

export function toCancelOrderGrpcRequest(
  actor: VerifiedActor,
  orderId: string,
  body?: CancelOrderBodyDto,
): CancelOrderRequest {
  return {
    actor,
    orderId,
    reason: body?.reason,
  };
}
