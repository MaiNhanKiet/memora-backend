import { applyDecorators } from '@nestjs/common';
import { ApiOperation, ApiServiceUnavailableResponse } from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { CurrentPoliciesResponseDto } from '../dto/current-policies.response.dto';

export function ApiGetCurrentPoliciesDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Read the policy versions currently in force (public)',
      description:
        'No authentication. Returns only version strings: the FE keeps the policy text per version. `POST /engraving-sources` and `POST /orders/:orderId/fingerprint/capture-sessions` refuse another consent version with 412 CONSENT_VERSION_OUTDATED, so read this before showing the consent screen. Cacheable for 5 minutes.',
    }),
    ApiSuccessResponse({
      type: CurrentPoliciesResponseDto,
      description: 'Current consent policy and privacy notice versions',
    }),
    ApiServiceUnavailableResponse({ description: 'Commerce is unavailable' }),
  );
}
