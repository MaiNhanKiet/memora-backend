import { applyDecorators, HttpStatus } from '@nestjs/common';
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
  KnowledgeDocumentDetailDto,
  KnowledgeDocumentDto,
} from '../dto/knowledge-documents.dto';

const NOT_FOUND = () =>
  ApiNotFoundResponse({ description: '`KNOWLEDGE_DOCUMENT_NOT_FOUND`' });
const WRONG_STATUS = () =>
  ApiConflictResponse({ description: '`KNOWLEDGE_WRONG_STATUS`' });
const QUEUE_AWAY = () =>
  ApiServiceUnavailableResponse({
    description: '`KNOWLEDGE_QUEUE_UNAVAILABLE`: the queue is not set up',
  });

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

export function ApiAddKnowledgeDocumentDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Add a document for the advice chat',
      'PROCESSING, then ACTIVE or FAILED by itself; read it again to see which. A new version is a new document: switch the old one off.',
    ),
    ApiSuccessResponse({
      type: KnowledgeDocumentDto,
      status: HttpStatus.CREATED,
    }),
    ApiBadRequestResponse({
      description:
        'Not valid. `KNOWLEDGE_DOCUMENT_INVALID` with `details`: `TITLE_REQUIRED`, `TITLE_TOO_LONG`, `NOT_CONFIRMED`, `FILE_NOT_FOUND` (also a file of somebody else), `FILE_TYPE_WRONG` (also Word), `FILE_NOT_UPLOADED`, `FILE_EMPTY`, `FILE_UNREADABLE`',
    }),
    ApiConflictResponse({
      description:
        '`KNOWLEDGE_FILE_USED`: one file belongs to one document. `KNOWLEDGE_CONTENT_EXISTS`: a document that is PROCESSING or ACTIVE has the same content; `details` names it',
    }),
    ApiServiceUnavailableResponse({
      description: '`ASSET_STORAGE_UNAVAILABLE`, `KNOWLEDGE_QUEUE_UNAVAILABLE`',
    }),
  );
}

export function ApiListKnowledgeDocumentsDocs() {
  return applyDecorators(
    ApiStaffRoute('The documents of the advice chat', 'Newest first.'),
    ApiSuccessResponse({
      type: KnowledgeDocumentDto,
      isArray: true,
      paginated: true,
    }),
    ApiBadRequestResponse({ description: 'Not valid' }),
  );
}

export function ApiGetKnowledgeDocumentDocs() {
  return applyDecorators(
    ApiStaffRoute('One document, with a link to its file', ''),
    ApiSuccessResponse({ type: KnowledgeDocumentDetailDto }),
    NOT_FOUND(),
  );
}

export function ApiActivateKnowledgeDocumentDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Use a document again',
      'Only an INACTIVE one. PROCESSING, then ACTIVE or FAILED by itself.',
    ),
    ApiSuccessResponse({ type: KnowledgeDocumentDto }),
    NOT_FOUND(),
    WRONG_STATUS(),
    QUEUE_AWAY(),
  );
}

export function ApiDeactivateKnowledgeDocumentDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Stop using a document',
      'Only an ACTIVE one. The chat does not use it from this moment on.',
    ),
    ApiSuccessResponse({ type: KnowledgeDocumentDto }),
    NOT_FOUND(),
    WRONG_STATUS(),
  );
}

export function ApiReindexKnowledgeDocumentDocs() {
  return applyDecorators(
    ApiStaffRoute(
      'Read the file of a document again',
      'A FAILED one, or an ACTIVE one, which the chat then does not use until it is ACTIVE again.',
    ),
    ApiSuccessResponse({ type: KnowledgeDocumentDto }),
    NOT_FOUND(),
    WRONG_STATUS(),
    QUEUE_AWAY(),
  );
}
