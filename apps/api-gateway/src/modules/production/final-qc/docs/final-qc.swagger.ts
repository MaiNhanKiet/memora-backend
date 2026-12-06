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
        'QC or production state is invalid, materials are unsupported, or stock is insufficient',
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
    }),
    ApiSuccessResponse({ type: FinalQcResultDto, status: 200 }),
    ApiPayloadTooLargeResponse({ description: 'A QC photo exceeds 10 MB' }),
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
    }),
    ApiSuccessResponse({ type: AttemptFinalQcHistoryDto, status: 200 }),
  );
}
