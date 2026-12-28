import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import { ClaimQcResultDto } from '../dto/claim-qc.dto';

export function ApiRecordClaimQc() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[PRODU-023] Record the immutable Final QC decision',
      description:
        'Each ring is checked by its own type: a FINGERPRINT or SOUNDWAVE ring must answer checklist.engraving, a NONE ring must not. Claim QC (claimId set) must answer checklist.engraving only when the claim work re-engraved the ring (REMAKE or RE_ENGRAVING of a FINGERPRINT or SOUNDWAVE ring, i.e. the Work Order had LASER_ENGRAVE); other claim work must not. PASS needs every applicable item true and no photo; FAIL needs a note and one to five photos. The order moves to READY_FOR_HANDOVER only when every ring has passed.',
    }),
    ApiSuccessResponse({ type: ClaimQcResultDto, status: 200 }),
    ApiPayloadTooLargeResponse({ description: 'A QC photo exceeds 10 MB' }),
    ApiBadRequestResponse({
      description:
        'Invalid request. FINAL_QC_ENGRAVING_REQUIRED: a FINGERPRINT or SOUNDWAVE ring, or claim work that re-engraved one, without checklist.engraving. FINAL_QC_ENGRAVING_NOT_APPLICABLE: checklist.engraving sent for a NONE ring or for claim work without re-engraving.',
    }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'Permission is required' }),
    ApiNotFoundResponse({ description: 'Resource not found' }),
    ApiConflictResponse({
      description: 'The operation is invalid for the current state',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}
