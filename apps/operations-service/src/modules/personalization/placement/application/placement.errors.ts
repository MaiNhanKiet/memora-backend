import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';

/**
 * Reason codes travel as the exception message (same convention as Sources).
 * 400 INVALID_ARGUMENT, 404 NOT_FOUND, 409 ALREADY_EXISTS (Gateway: 409), 503 UNAVAILABLE.
 * PROCESSING_WORKER_UNAVAILABLE (503) and RING_WAVECODE_FAILED (409) come from the per-ring
 * SoundWave render (PERSO-016). COMMERCE_UNAVAILABLE (503), ENGRAVING_SPEC_MISSING and VERSION_STATUS_CONFLICT (409) come
 * from the Commerce adapters in `shared/order-context`.
 * A rejected placement is INVALID_ARGUMENT `PLACEMENT_INVALID:<CODE>[,<CODE>...]`; the
 * Gateway answers 422 and reads the violation codes after the colon.
 */
export const PlacementReason = {
  INVALID_ORDER_ID: 'INVALID_ORDER_ID',
  INVALID_RING_ITEM_ID: 'INVALID_RING_ITEM_ID',
  INVALID_VERSION_ID: 'INVALID_VERSION_ID',
  INVALID_REVIEW_ID: 'INVALID_REVIEW_ID',
  INVALID_DECISION: 'INVALID_DECISION',
  NOTES_REQUIRED: 'NOTES_REQUIRED',
  INVALID_NOTES: 'INVALID_NOTES',
  REVIEW_NOT_FOUND: 'REVIEW_NOT_FOUND',
  INVALID_PLACEMENT_HASH: 'INVALID_PLACEMENT_HASH',
  INVALID_PLACEMENT_INPUT: 'INVALID_PLACEMENT_INPUT',
  SOUNDWAVE_TRANSFORM_NOT_ALLOWED: 'SOUNDWAVE_TRANSFORM_NOT_ALLOWED',
  PLACEMENT_INVALID: 'PLACEMENT_INVALID',
  ORDER_NOT_FOUND: 'ORDER_NOT_FOUND',
  RING_ITEM_NOT_FOUND: 'RING_ITEM_NOT_FOUND',
  PLACEMENT_NOT_APPLICABLE: 'PLACEMENT_NOT_APPLICABLE',
  VERSION_NOT_EDITABLE: 'VERSION_NOT_EDITABLE',
  VERSION_NOT_CURRENT: 'VERSION_NOT_CURRENT',
  VERSION_STATUS_CONFLICT: 'VERSION_STATUS_CONFLICT',
  SOURCE_NOT_READY: 'SOURCE_NOT_READY',
  ENGRAVING_SPEC_MISSING: 'ENGRAVING_SPEC_MISSING',
  PLACEMENT_NOT_FOUND: 'PLACEMENT_NOT_FOUND',
  PLACEMENT_CHANGED: 'PLACEMENT_CHANGED',
  ARTWORK_NOT_ACCEPTED: 'ARTWORK_NOT_ACCEPTED',
  APPROVAL_REQUIRED: 'APPROVAL_REQUIRED',
  CONSENT_NOT_ACCEPTED: 'CONSENT_NOT_ACCEPTED',
  COMMERCE_UNAVAILABLE: 'COMMERCE_UNAVAILABLE',
  PROCESSING_WORKER_UNAVAILABLE: 'PROCESSING_WORKER_UNAVAILABLE',
  RING_WAVECODE_FAILED: 'RING_WAVECODE_FAILED',
  /** 20 ring wavecode renders ("Try") of one ring item version were used (decision 10/12/2026). */
  RING_WAVECODE_RENDER_LIMIT_REACHED: 'RING_WAVECODE_RENDER_LIMIT_REACHED',
} as const;

/** The gRPC message is capped at 200 characters by the shared safe-message check. */
const MAX_MESSAGE = 190;

export const placementErrors = {
  invalid: (reason: string) => new BadRequestException(reason),
  notFound: (reason: string) => new NotFoundException(reason),
  conflict: (reason: string) => new ConflictException(reason),
  workerUnavailable: () =>
    new ServiceUnavailableException(
      PlacementReason.PROCESSING_WORKER_UNAVAILABLE,
    ),
  invalidPlacement: (violations: readonly { readonly code: string }[]) => {
    let message: string = PlacementReason.PLACEMENT_INVALID;
    let separator = ':';
    for (const violation of violations) {
      const next = `${message}${separator}${violation.code}`;
      if (next.length > MAX_MESSAGE) {
        break;
      }
      message = next;
      separator = ',';
    }
    return new BadRequestException(message);
  },
};
