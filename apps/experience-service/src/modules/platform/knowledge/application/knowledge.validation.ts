import {
  KNOWLEDGE_CONTENT_TYPES,
  KNOWLEDGE_DOCUMENT_KEY_PATTERN,
  KNOWLEDGE_DOCUMENT_STATUSES,
  KNOWLEDGE_DOCUMENT_TYPES,
  KNOWLEDGE_FILE_NAME_MAX_LENGTH,
  KNOWLEDGE_MAX_SIZE_BYTES,
  KNOWLEDGE_TITLE_MAX_LENGTH,
  type KnowledgeContentType,
  type KnowledgeDocumentStatus,
} from '@app/contracts';
import { knowledgeErrors, KnowledgeReason } from './knowledge.errors';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// eslint-disable-next-line no-control-regex
const CONTROL_OR_PATH = /[\u0000-\u001f\u007f/\\]/;

export const KNOWLEDGE_DEFAULT_PAGE = 1;
export const KNOWLEDGE_DEFAULT_LIMIT = 20;
export const KNOWLEDGE_MAX_LIMIT = 100;
export const KNOWLEDGE_MAX_UPLOAD_ID_LENGTH = 2048;

export function requireFileName(value: string): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (
    name === '' ||
    name.length > KNOWLEDGE_FILE_NAME_MAX_LENGTH ||
    CONTROL_OR_PATH.test(name)
  ) {
    throw knowledgeErrors.invalid(KnowledgeReason.INVALID_FILE_NAME);
  }
  return name;
}

export function requireContentType(value: string): KnowledgeContentType {
  const found = KNOWLEDGE_CONTENT_TYPES.find((type) => type === value);
  if (found === undefined) {
    throw knowledgeErrors.invalid(KnowledgeReason.INVALID_CONTENT_TYPE);
  }
  return found;
}

export function requireSizeBytes(value: number): number {
  if (
    !Number.isInteger(value) ||
    value < 1 ||
    value > KNOWLEDGE_MAX_SIZE_BYTES
  ) {
    throw knowledgeErrors.invalid(KnowledgeReason.INVALID_SIZE);
  }
  return value;
}

export function requireUploadId(value: string): string {
  if (
    typeof value !== 'string' ||
    value === '' ||
    value.length > KNOWLEDGE_MAX_UPLOAD_ID_LENGTH
  ) {
    throw knowledgeErrors.invalid(KnowledgeReason.INVALID_UPLOAD_ID);
  }
  return value;
}

export function requireDocumentKey(value: string): string {
  if (
    typeof value !== 'string' ||
    !KNOWLEDGE_DOCUMENT_KEY_PATTERN.test(value)
  ) {
    throw knowledgeErrors.invalid(KnowledgeReason.INVALID_DOCUMENT_KEY);
  }
  return value;
}

export function requireTitle(value: string): string {
  const title = typeof value === 'string' ? value.trim() : '';
  if (title === '' || title.length > KNOWLEDGE_TITLE_MAX_LENGTH) {
    throw knowledgeErrors.invalid(KnowledgeReason.INVALID_TITLE);
  }
  return title;
}

export function requireDocumentType(value: string): string {
  const found = KNOWLEDGE_DOCUMENT_TYPES.find((type) => type === value);
  if (found === undefined) {
    throw knowledgeErrors.invalid(KnowledgeReason.INVALID_DOCUMENT_TYPE);
  }
  return found;
}

export function requirePersonalDataConfirmation(value: boolean): void {
  if (value !== true) {
    throw knowledgeErrors.invalid(
      KnowledgeReason.PERSONAL_DATA_CONFIRMATION_REQUIRED,
    );
  }
}

export function requireDocumentId(value: string): string {
  if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
    throw knowledgeErrors.invalid(KnowledgeReason.INVALID_DOCUMENT_ID);
  }
  return value.toLowerCase();
}

export function optionalStatus(
  value: string | undefined,
): KnowledgeDocumentStatus | undefined {
  if (value === undefined || value === '') {
    return undefined;
  }
  const found = KNOWLEDGE_DOCUMENT_STATUSES.find((status) => status === value);
  if (found === undefined) {
    throw knowledgeErrors.invalid(KnowledgeReason.INVALID_STATUS_FILTER);
  }
  return found;
}

export function optionalDocumentType(
  value: string | undefined,
): string | undefined {
  return value === undefined || value === ''
    ? undefined
    : requireDocumentType(value);
}

export function optionalDocumentKey(
  value: string | undefined,
): string | undefined {
  return value === undefined || value === ''
    ? undefined
    : requireDocumentKey(value);
}

/** proto3 sends 0 for an unset page or limit. */
export function pagination(
  page: number | undefined,
  limit: number | undefined,
): { page: number; limit: number } {
  const resolvedPage =
    page === undefined || page === 0 ? KNOWLEDGE_DEFAULT_PAGE : page;
  const resolvedLimit =
    limit === undefined || limit === 0 ? KNOWLEDGE_DEFAULT_LIMIT : limit;
  if (
    !Number.isInteger(resolvedPage) ||
    !Number.isInteger(resolvedLimit) ||
    resolvedPage < 1 ||
    resolvedLimit < 1 ||
    resolvedLimit > KNOWLEDGE_MAX_LIMIT
  ) {
    throw knowledgeErrors.invalid(KnowledgeReason.INVALID_PAGINATION);
  }
  return { page: resolvedPage, limit: resolvedLimit };
}
