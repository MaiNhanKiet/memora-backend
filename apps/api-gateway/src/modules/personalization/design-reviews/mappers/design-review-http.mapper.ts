import type {
  DesignReviewDetail,
  DesignReviewSummary,
  DesignTransitionResponse,
} from '@app/contracts';
import {
  toArResponse,
  toStoredPlacementResponse,
} from '../../placement/mappers/placement-http.mapper';
import type {
  DecideDesignReviewResponseDto,
  DesignReviewDetailResponseDto,
  DesignReviewSummaryResponseDto,
  StartDesignReviewResponseDto,
} from '../dto/design-review.dto';

export function toDesignReviewSummary(
  summary: DesignReviewSummary,
): DesignReviewSummaryResponseDto {
  return {
    reviewId: summary.reviewId,
    orderId: summary.orderId,
    ringItemId: summary.ringItemId,
    ringItemVersionId: summary.ringItemVersionId,
    personalizationPackage: summary.personalizationPackage,
    submittedAt: summary.submittedAt,
    versionStatus: summary.versionStatus,
    versionNo: summary.versionNo,
    revisionKind: summary.revisionKind,
    ...toArResponse(summary),
  };
}

export function toDesignReviewDetail(
  detail: DesignReviewDetail,
): DesignReviewDetailResponseDto {
  return {
    ...toDesignReviewSummary(detail),
    versionStatus: detail.versionStatus,
    placement:
      detail.placement === undefined
        ? undefined
        : toStoredPlacementResponse(detail.placement),
    placementHash: detail.placementHash,
    customerApproval: {
      approvedAt: detail.customerApproval.approvedAt,
      placementHash: detail.customerApproval.placementHash,
    },
    sources: (detail.sources ?? []).map((source) => ({
      sourceId: source.sourceId,
      sourceType: source.sourceType,
      status: source.status,
    })),
    preview:
      detail.preview === undefined
        ? undefined
        : {
            svgUrl: detail.preview.svgUrl,
            expiresInSeconds: detail.preview.expiresInSeconds,
            matchesCustomerApproval: detail.preview.matchesCustomerApproval,
          },
    template:
      detail.template === undefined
        ? undefined
        : {
            ringTemplateId: detail.template.ringTemplateId,
            templateVariantId: detail.template.templateVariantId,
            templateCode: detail.template.templateCode,
          },
  };
}

export function toDecideDesignReviewResponse(
  response: DesignTransitionResponse,
): DecideDesignReviewResponseDto {
  return {
    ringItemVersionId: response.ringItemVersionId,
    status: response.status,
  };
}

export function toStartDesignReviewResponse(
  response: DesignTransitionResponse,
): StartDesignReviewResponseDto {
  return {
    ringItemVersionId: response.ringItemVersionId,
    status: response.status,
  };
}
