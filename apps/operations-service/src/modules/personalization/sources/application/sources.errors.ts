import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

/**
 * Reason codes travel as the exception message (same convention as Consent).
 * Status mapping: 400 INVALID_ARGUMENT, 403 PERMISSION_DENIED, 404 NOT_FOUND.
 */
export const SourceReason = {
  INVALID_ORDER_ID: 'INVALID_ORDER_ID',
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND',
  ORDER_NOT_OWNED: 'ORDER_NOT_OWNED',
  INVALID_SOURCE_ID: 'INVALID_SOURCE_ID',
  SOURCE_NOT_FOUND: 'SOURCE_NOT_FOUND',
  SOURCE_NOT_READY: 'SOURCE_NOT_READY',
  SOURCE_BUSY: 'SOURCE_BUSY',
  CONSENT_NOT_ACCEPTED: 'CONSENT_NOT_ACCEPTED',
  CONSENT_REVOKED: 'CONSENT_REVOKED',
  SESSION_ALREADY_OPEN: 'SESSION_ALREADY_OPEN',
  RETRY_LIMIT_REACHED: 'RETRY_LIMIT_REACHED',
  DESIGN_LOCKED: 'DESIGN_LOCKED',
  INVALID_RECAPTURE_REASON: 'INVALID_RECAPTURE_REASON',
  ARTWORK_LOCKED: 'ARTWORK_LOCKED',
  ARTWORK_NOT_EDITABLE: 'ARTWORK_NOT_EDITABLE',
  ARTWORK_VERSION_LIMIT_REACHED: 'ARTWORK_VERSION_LIMIT_REACHED',
  VERSION_NOT_FOUND: 'VERSION_NOT_FOUND',
  INVALID_VERSION_ID: 'INVALID_VERSION_ID',
  INVALID_SHAPE: 'INVALID_SHAPE',
  INVALID_OFFSET: 'INVALID_OFFSET',
  INVALID_ZOOM: 'INVALID_ZOOM',
  INVALID_ERASE_STROKES: 'INVALID_ERASE_STROKES',
  ERASE_AREA_TOO_LARGE: 'ERASE_AREA_TOO_LARGE',
  FRAME_COVERAGE_TOO_LOW: 'FRAME_COVERAGE_TOO_LOW',
  RESEGMENT_LIMIT_REACHED: 'RESEGMENT_LIMIT_REACHED',
  SEGMENT_OUT_OF_RANGE: 'SEGMENT_OUT_OF_RANGE',
  INVALID_SEGMENT_START: 'INVALID_SEGMENT_START',
  INVALID_WAVECODE_STYLE: 'INVALID_WAVECODE_STYLE',
  WAVECODE_STYLE_LOCKED: 'WAVECODE_STYLE_LOCKED',
  SOURCE_LOCKED_BY_RING: 'SOURCE_LOCKED_BY_RING',
  PROCESSING_WORKER_UNAVAILABLE: 'PROCESSING_WORKER_UNAVAILABLE',
  STORAGE_UNAVAILABLE: 'STORAGE_UNAVAILABLE',
} as const;

export const sourceErrors = {
  invalid: (reason: string) => new BadRequestException(reason),
  forbidden: (reason: string) => new ForbiddenException(reason),
  notFound: (reason: string) => new NotFoundException(reason),
  conflict: (reason: string) => new ConflictException(reason),
  workerUnavailable: () =>
    new ServiceUnavailableException(SourceReason.PROCESSING_WORKER_UNAVAILABLE),
  storageUnavailable: () =>
    new ServiceUnavailableException(SourceReason.STORAGE_UNAVAILABLE),
};

/** What a source record must carry for the PERSO-01 check (artwork and wavecode records). */
export interface ConsentBackedSource {
  /** Some consent linked to the source is ACCEPTED. */
  readonly consentAccepted: boolean;
  /** Ring items of the active (not released) bindings. */
  readonly ringItemIds: readonly string[];
}

/**
 * PERSO-01. A new signed URL is only issued while the source still has an ACCEPTED consent and
 * at least one active binding; otherwise 409 CONSENT_REVOKED.
 */
export function requireActiveConsent(record: ConsentBackedSource): void {
  if (!record.consentAccepted || record.ringItemIds.length === 0) {
    throw sourceErrors.conflict(SourceReason.CONSENT_REVOKED);
  }
}
