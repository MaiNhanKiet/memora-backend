import {
  AttemptFinalQcHistoryDto,
  QcEvidenceUploadsResponseDto,
} from '../dto/final-qc.dto';
import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  FinalQcDispositionResultDto,
  FinalQcQueueDto,
  FinalQcResultDto,
  ResolveProductionExceptionResultDto,
  HandoverProductionExceptionResultDto,
  ResumeProductionExceptionResultDto,
} from '../dto/final-qc.dto';

export function ApiListFinalQcQueue() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[PRODU-022] List work orders in the Final QC flow',
      description:
        'NONE, FINGERPRINT and SOUNDWAVE rings of PICKUP and DELIVERY orders. For a FINGERPRINT or SOUNDWAVE ring the item carries engraving (locked artwork with a presigned svgUrl valid 300 seconds) and, once the laser step succeeded, laserExecution (result, measured and locked depth, executedAt). Sent with Cache-Control: private, no-store; never cache or log the URL.',
    }),
    ApiSuccessResponse({ type: FinalQcQueueDto, status: 200 }),
    ApiBadRequestResponse({ description: 'Invalid request' }),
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

export function ApiApplyFinalQcDisposition() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary:
        '[PRODU-024] Decide rework, remake or scrap after failed Final QC',
      description:
        'Works for NONE, FINGERPRINT and SOUNDWAVE rings of PICKUP and DELIVERY orders. REWORK never reopens the laser step; a failed engraving (checklist.engraving=false) needs REMAKE. REMAKE of a FINGERPRINT or SOUNDWAVE ring rebuilds the Work Order with LASER_ENGRAVE from the same locked artwork package; the new laser step needs a new laser authorization. SCRAP writes off the blank and stones only; personalization data and the locked artwork stay for the remake.',
    }),
    ApiSuccessResponse({ type: FinalQcDispositionResultDto, status: 200 }),
    ApiBadRequestResponse({
      description: 'Invalid disposition, step, reason or scrap evidence',
    }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({ description: 'Permission is required' }),
    ApiNotFoundResponse({ description: 'Final QC result not found' }),
    ApiConflictResponse({
      description:
        'QC or production state is invalid, materials are unsupported, or stock is insufficient. FINAL_QC_ENGRAVING_REMAKE_ONLY: REWORK was requested for a failed engraving; use REMAKE.',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}

export function ApiRecordFinalQc() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[PRODU-023] Record the immutable Final QC decision',
      description:
        'Each ring is checked by its own type: a FINGERPRINT or SOUNDWAVE ring must answer checklist.engraving, a NONE ring must not. Claim QC (claimId set) must answer checklist.engraving only when the claim work re-engraved the ring (REMAKE or RE_ENGRAVING of a FINGERPRINT or SOUNDWAVE ring, i.e. the Work Order had LASER_ENGRAVE); other claim work must not. PASS needs every applicable item true and no photo; FAIL needs a note and one to five photos. The order moves to READY_FOR_HANDOVER only when every ring has passed.',
    }),
    ApiSuccessResponse({ type: FinalQcResultDto, status: 200 }),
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

export function ApiResolveProductionException() {
  return applyDecorators(
    ApiBearerAuth(),
    ApiOperation({
      summary: '[PRODU-026] Resolve a production or pre-handover exception',
    }),
    ApiExtraModels(
      ResolveProductionExceptionResultDto,
      ResumeProductionExceptionResultDto,
      HandoverProductionExceptionResultDto,
    ),
    ApiOkResponse({
      schema: {
        type: 'object',
        required: ['statusCode', 'message', 'data'],
        properties: {
          statusCode: { type: 'number', example: 200 },
          message: { type: 'string' },
          data: {
            oneOf: [
              { $ref: getSchemaPath(ResolveProductionExceptionResultDto) },
              { $ref: getSchemaPath(ResumeProductionExceptionResultDto) },
              { $ref: getSchemaPath(HandoverProductionExceptionResultDto) },
            ],
          },
        },
      },
    }),
    ApiBadRequestResponse({ description: 'Invalid decision or evidence' }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({
      description: 'Production exception permission is required',
    }),
    ApiNotFoundResponse({
      description: 'Production incident or scrap exception not found',
    }),
    ApiConflictResponse({
      description: 'The source, decision or materials are ineligible',
    }),
    ApiServiceUnavailableResponse({
      description: 'Operations or Commerce is unavailable',
    }),
  );
}

export function ApiCreateFinalQcEvidenceUploads() {
  return applyDecorators(
    ApiOperation({
      summary: 'Sign private uploads for one to five Final QC photos',
    }),
    ApiSuccessResponse({ type: QcEvidenceUploadsResponseDto, status: 201 }),
    ApiBadRequestResponse({
      description: 'Invalid file count, size or media type',
    }),
    ApiPayloadTooLargeResponse({ description: 'A QC photo exceeds 10 MB' }),
    ApiConflictResponse({
      description: 'Attempt is not open for independent Final QC',
    }),
    ApiServiceUnavailableResponse({
      description: 'QC evidence storage unavailable',
    }),
  );
}

export function ApiListAttemptFinalQcResults() {
  return applyDecorators(
    ApiOperation({
      summary: 'Read Final QC history and evidence for a production attempt',
      description:
        'For a FINGERPRINT or SOUNDWAVE ring also returns engraving (locked artwork, presigned svgUrl valid 300 seconds) and laserExecution of the attempt. Never cache or log the URL. ' +
        'For a claim attempt (claimId set) the results are the after-sales QC of that claim and the evidence comes from the claim Work Order of this attempt only, never from the original order or an earlier attempt.',
    }),
    ApiSuccessResponse({ type: AttemptFinalQcHistoryDto, status: 200 }),
  );
}
