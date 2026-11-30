import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  FinalQcDispositionResultDto,
  FinalQcQueueDto,
  FinalQcResultDto,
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
