import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  StoreQuestionDetailDto,
  StoreQuestionDto,
} from '../dto/store-questions.dto';

const NOT_FOUND = () =>
  ApiNotFoundResponse({ description: '`STORE_QUESTION_NOT_FOUND`' });

function ApiStaffRoute(summary: string, description: string) {
  return applyDecorators(
    ApiBearerAuth('bearer'),
    ApiOperation({
      summary,
      description: `Requires \`knowledge.manage\`. ${description}`,
    }),
    ApiUnauthorizedResponse(),
    ApiForbiddenResponse(),
  );
}

export function ApiListStoreQuestionsDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'The questions customers sent on to the store',
      'WAITING: who waits longest first. ANSWERED: newest answer first.',
    ),
    ApiSuccessResponse({
      type: StoreQuestionDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: 'Not valid' }),
  );
}

export function ApiGetStoreQuestionDocs() {
  return applyDecorators(
    ApiStaffRoute('One question, with what was said before it', ''),
    ApiSuccessResponse({ type: StoreQuestionDetailDto }),
    NOT_FOUND(),
  );
}

export function ApiAnswerStoreQuestionDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Answer a question',
      'Once. The customer finds the answer in the same conversation and gets a notice in the app.',
    ),
    ApiSuccessResponse({ type: StoreQuestionDetailDto }),
    ApiBadRequestResponse({ description: 'Not valid' }),
    NOT_FOUND(),
    ApiConflictResponse({
      description: '`STORE_QUESTION_ANSWERED`: somebody answered it before',
    }),
  );
}
