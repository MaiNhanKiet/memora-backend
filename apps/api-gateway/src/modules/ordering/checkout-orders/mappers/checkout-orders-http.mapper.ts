import type {
  CancelOrderRequest,
  CreateOrderRequest,
  GetOrderByIdRequest,
  GetOrderTimelineRequest,
  GetRingItemDetailsRequest,
  ListOrdersRequest,
  ListRingItemVersionsRequest,
  ListRingItemVersionsResponse,
  UpdateCurrentRingItemVersionRequest,
  UpdateCurrentRingItemVersionResponse,
  OpenRingItemDesignDraftRequest,
  DiscardRingItemDesignDraftRequest,
  ConfirmRingItemDesignRequest,
  VerifiedActor,
} from '@app/contracts';
import type {
  CancelOrderBodyDto,
  CreateOrderBodyDto,
  ListOrdersQueryDto,
  ListRingItemVersionsResponseDto,
  UpdateCurrentRingItemVersionBodyDto,
  UpdateCurrentRingItemVersionResponseDto,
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

/**
 * ORDER-008 response. Keeps the wire field names; proto3 drops false and 0 on the wire, so
 * memoryEnabled and isCurrent are always written as booleans here.
 */
export function toListRingItemVersionsHttpResponse(
  response: ListRingItemVersionsResponse,
): ListRingItemVersionsResponseDto {
  return {
    ringItemId: response.ringItemId,
    orderId: response.orderId,
    versions: (response.versions ?? []).map((version) => ({
      id: version.id,
      versionNo: version.versionNo ?? 0,
      status: version.status,
      isCurrent: version.isCurrent === true,
      targetSize: version.targetSize ?? 0,
      personalizationPackage: version.personalizationPackage,
      memoryEnabled: version.memoryEnabled === true,
      ...(version.changeReason ? { changeReason: version.changeReason } : {}),
      templateVariantId: version.templateVariantId,
      templateCode: version.templateCode,
      templateName: version.templateName,
      materialName: version.materialName,
      gemstones: (version.gemstones ?? []).map((gem) => ({
        slotNumber: gem.slotNumber ?? 0,
        gemstoneSlotId: gem.gemstoneSlotId,
        gemstoneOptionId: gem.gemstoneOptionId,
        gemstoneType: gem.gemstoneType,
        gemstoneName: gem.gemstoneName,
        shape: gem.shape,
        caratWeight: gem.caratWeight ?? 0,
        color: gem.color,
        clarity: gem.clarity,
        ...(gem.certifiedGemstoneId
          ? { certifiedGemstoneId: gem.certifiedGemstoneId }
          : {}),
        ...(gem.certificateNumber
          ? { certificateNumber: gem.certificateNumber }
          : {}),
        optionName: gem.optionName,
      })),
      createdAt: version.createdAt,
      revision: version.revision,
      ...(version.revisionKind ? { revisionKind: version.revisionKind } : {}),
      ...(version.submittedAt ? { submittedAt: version.submittedAt } : {}),
      ...(version.customerConfirmedAt
        ? { customerConfirmedAt: version.customerConfirmedAt }
        : {}),
      ...(version.parentVersionId
        ? { parentVersionId: version.parentVersionId }
        : {}),
    })),
    ...(response.designEdit
      ? {
          designEdit: {
            customerEditQuota: response.designEdit.customerEditQuota ?? 0,
            customerEditUsed: response.designEdit.customerEditUsed ?? 0,
            canOpenCustomerEdit:
              response.designEdit.canOpenCustomerEdit === true,
            canOpenRequestedRevision:
              response.designEdit.canOpenRequestedRevision === true,
            canDiscardDraft: response.designEdit.canDiscardDraft === true,
            canConfirm: response.designEdit.canConfirm === true,
            ...(response.designEdit.openDraftVersionId
              ? { openDraftVersionId: response.designEdit.openDraftVersionId }
              : {}),
            ...(response.designEdit.confirmedAt
              ? { confirmedAt: response.designEdit.confirmedAt }
              : {}),
            locked: response.designEdit.locked === true,
          },
        }
      : {}),
  };
}

/** ORDER-009 response with the wire field names. */
export function toUpdateCurrentRingItemVersionHttpResponse(
  response: UpdateCurrentRingItemVersionResponse,
): UpdateCurrentRingItemVersionResponseDto {
  return {
    ringItemId: response.ringItemId,
    versionId: response.versionId,
    versionNo: response.versionNo ?? 0,
    status: response.status,
    targetSize: response.targetSize ?? 0,
    ...(response.changeReason ? { changeReason: response.changeReason } : {}),
    updatedAt: response.updatedAt,
    revision: response.revision,
  };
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
    // Both are proto3 optional: false and 0 are sent as values, undefined stays absent.
    ...(body.targetSize !== undefined ? { targetSize: body.targetSize } : {}),
    changeReason: body.changeReason,
    ...(body.memoryEnabled !== undefined
      ? { memoryEnabled: body.memoryEnabled }
      : {}),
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
