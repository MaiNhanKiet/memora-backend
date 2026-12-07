import { applyDecorators } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  InitiateKnowledgeUploadResponseDto,
  KnowledgeDocumentResponseDto,
} from '../dto/knowledge-document.response.dto';

const DOCUMENT_ID = {
  name: 'documentId',
  type: String,
  format: 'uuid',
  description: 'Knowledge document id',
} as const;

function adminErrors(options: {
  notFound?: string;
  conflict?: string;
  unprocessable?: string;
  unavailable: string;
}) {
  return [
    ApiBearerAuth(),
    ApiBadRequestResponse({ description: 'Validation failed' }),
    ApiUnauthorizedResponse({ description: 'Missing or invalid credentials' }),
    ApiForbiddenResponse({
      description: 'Missing permission KNOWLEDGE_MANAGE',
    }),
    ...(options.notFound === undefined
      ? []
      : [ApiNotFoundResponse({ description: options.notFound })]),
    ...(options.conflict === undefined
      ? []
      : [ApiConflictResponse({ description: options.conflict })]),
    ...(options.unprocessable === undefined
      ? []
      : [
          ApiResponse({
            status: 422,
            description: options.unprocessable,
          }),
        ]),
    ApiServiceUnavailableResponse({ description: options.unavailable }),
  ];
}

export function ApiInitiateKnowledgeUploadDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[KNOW-001] Start a knowledge document upload (Manager)',
      description:
        'Requires Bearer auth and permission KNOWLEDGE_MANAGE. Returns a presigned PUT URL (300 s) bound to the content type and length, the headers the PUT must send, and a signed uploadId. The browser PUTs the file, then calls the create endpoint with the uploadId. Accepted types: application/pdf, text/markdown, text/plain, up to 20 MB. The bucket must allow CORS for the PUT. The response is sent with Cache-Control: no-store; never log or cache the URL.',
    }),
    ...adminErrors({
      unavailable: 'Experience or object storage is unavailable',
    }),
    ApiSuccessResponse({
      type: InitiateKnowledgeUploadResponseDto,
      status: 201,
      description: 'Upload started',
    }),
  );
}

export function ApiCreateKnowledgeDocumentDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[KNOW-002] Create a knowledge document (DRAFT) (Manager)',
      description:
        'Requires Bearer auth and permission KNOWLEDGE_MANAGE. Verifies the uploadId (signature, expiry, same uploader), reads the uploaded object, checks size, content type and basic content, stores its SHA-256 and creates a DRAFT. An existing documentKey creates its next version, linked to the ACTIVE version it will replace. containsNoPersonalData must be true. 404: unknown, expired or foreign uploadId, or the file was never uploaded (PUT again). 422: the file does not match what was declared, is not a valid PDF / UTF-8 text, or is empty (the object is removed; start over). The response carries a presigned sourceUrl and is sent with Cache-Control: no-store.',
    }),
    ...adminErrors({
      notFound: 'KNOWLEDGE_UPLOAD_NOT_FOUND',
      conflict: 'KNOWLEDGE_DOCUMENT_DUPLICATE (the upload was already used)',
      unprocessable:
        'KNOWLEDGE_UPLOAD_INVALID or KNOWLEDGE_DOCUMENT_EMPTY in the message',
      unavailable: 'Experience or object storage is unavailable',
    }),
    ApiSuccessResponse({
      type: KnowledgeDocumentResponseDto,
      status: 201,
      description: 'Document created as DRAFT',
    }),
  );
}

export function ApiListKnowledgeDocumentsDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[KNOW-003] List knowledge documents (Manager)',
      description:
        'Requires Bearer auth and permission KNOWLEDGE_MANAGE. Newest first, filtered by status, documentType and documentKey, with the standard pagination meta.',
    }),
    ...adminErrors({ unavailable: 'Experience is unavailable' }),
    ApiSuccessResponse({
      type: KnowledgeDocumentResponseDto,
      isArray: true,
      paginated: true,
      description: 'Knowledge documents (no sourceUrl in the list)',
    }),
  );
}

export function ApiGetKnowledgeDocumentDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[KNOW-004] Get a knowledge document (Manager)',
      description:
        'Requires Bearer auth and permission KNOWLEDGE_MANAGE. Includes a presigned GET sourceUrl (300 s); sourceUrl is omitted when signing fails (retry for a fresh link); the response is sent with Cache-Control: no-store.',
    }),
    ApiParam(DOCUMENT_ID),
    ...adminErrors({
      notFound: 'KNOWLEDGE_DOCUMENT_NOT_FOUND',
      unavailable: 'Experience or object storage is unavailable',
    }),
    ApiSuccessResponse({
      type: KnowledgeDocumentResponseDto,
      description: 'The document',
    }),
  );
}

export function ApiActivateKnowledgeDocumentDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[KNOW-005] Review and activate a knowledge document (Manager)',
      description:
        'Requires Bearer auth and permission KNOWLEDGE_MANAGE. Only DRAFT or INACTIVE. The caller is recorded as the reviewer (the uploader may activate their own document). The document becomes ACTIVE with ingestionStatus QUEUED and is indexed in the background; the previous ACTIVE version of the same documentKey stays ACTIVE and keeps serving until this new version reaches ingestionStatus INDEXED; only then is the old version marked SUPERSEDED and queued for removal from the index. If indexing fails (ingestionStatus FAILED) the old version stays active and nothing is superseded. 409 KNOWLEDGE_INVALID_STATE for any other state. 503 when the indexing queue is not configured.',
    }),
    ApiParam(DOCUMENT_ID),
    ...adminErrors({
      notFound: 'KNOWLEDGE_DOCUMENT_NOT_FOUND',
      conflict: 'KNOWLEDGE_INVALID_STATE',
      unavailable: 'Experience or the indexing queue is unavailable',
    }),
    ApiSuccessResponse({
      type: KnowledgeDocumentResponseDto,
      description: 'The activated document',
    }),
  );
}

export function ApiDeactivateKnowledgeDocumentDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[KNOW-006] Deactivate a knowledge document (Manager)',
      description:
        'Requires Bearer auth and permission KNOWLEDGE_MANAGE. ACTIVE becomes INACTIVE with ingestionStatus REMOVING; the document is removed from the LightRAG index in the background (then REMOVED). Idempotent: repeating it on an INACTIVE (or SUPERSEDED) document returns it unchanged, or queues the removal again when that removal is still open or failed. 409 KNOWLEDGE_INVALID_STATE for a DRAFT.',
    }),
    ApiParam(DOCUMENT_ID),
    ...adminErrors({
      notFound: 'KNOWLEDGE_DOCUMENT_NOT_FOUND',
      conflict: 'KNOWLEDGE_INVALID_STATE',
      unavailable: 'Experience or the indexing queue is unavailable',
    }),
    ApiSuccessResponse({
      type: KnowledgeDocumentResponseDto,
      description: 'The deactivated document',
    }),
  );
}

export function ApiReindexKnowledgeDocumentDocs() {
  return applyDecorators(
    ApiOperation({
      summary: '[KNOW-007] Re-index a knowledge document (Manager)',
      description:
        'Requires Bearer auth and permission KNOWLEDGE_MANAGE. Only an ACTIVE document whose indexing FAILED, or an INDEXED one when force is true (for example after an embedding model change). The document goes back to QUEUED. 409 KNOWLEDGE_INVALID_STATE otherwise, including while an index is still running.',
    }),
    ApiParam(DOCUMENT_ID),
    ...adminErrors({
      notFound: 'KNOWLEDGE_DOCUMENT_NOT_FOUND',
      conflict: 'KNOWLEDGE_INVALID_STATE',
      unavailable: 'Experience or the indexing queue is unavailable',
    }),
    ApiSuccessResponse({
      type: KnowledgeDocumentResponseDto,
      description: 'The document, queued again',
    }),
  );
}
