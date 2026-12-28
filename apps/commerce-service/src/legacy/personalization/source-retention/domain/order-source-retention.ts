/**
 * C2 (Leader decision 09/12/2026): the fingerprint / soundwave source data of an order cancelled
 * before the Production Lock is kept 30 days after the cancellation, then deleted. Only audit
 * records stay (consents, capture sessions, design reviews, change requests, the DELETED source
 * rows without keys, and the purge row itself).
 */
export const ORDER_SOURCE_RETENTION_DAYS = 30;

/** `order_source_purges.reason` and `personalization_sources.delete_reason` of the purge. */
export const ORDER_CANCELLED_BEFORE_LOCK = 'ORDER_CANCELLED_BEFORE_LOCK';

/** Every object key of personalization source data starts with this (worker contract). */
export const PERSONALIZATION_KEY_PREFIX = 'personalization/';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Source-data metadata fields that are audit, not file references or derived data. */
const AUDIT_METADATA_FIELDS: readonly string[] = [
  'consentId',
  'orderId',
  'recaptureApproval',
];

const DAY_MS = 24 * 60 * 60 * 1000;

export function orderSourcePurgeDueAt(cancelledAt: Date): Date {
  return new Date(cancelledAt.getTime() + ORDER_SOURCE_RETENTION_DAYS * DAY_MS);
}

/**
 * Object-storage prefixes that hold only this order's source data: raw fingerprint attempts
 * (`fingerprint/{orderId}/sessions/`), selected fingerprint outputs (`fingerprint/{orderId}/selected/`),
 * raw soundwave uploads (`soundwave/{orderId}/uploads/`), soundwave outputs
 * (`soundwave/{orderId}/selected/`, `soundwave/{orderId}/rings/`) and AR targets (`ar/{orderId}/`).
 */
export function orderSourceObjectPrefixes(orderId: string): string[] {
  const id = orderId.toLowerCase();
  if (!UUID.test(id)) {
    throw new Error('A purge needs a UUID order id');
  }
  return ['fingerprint', 'soundwave', 'ar'].map(
    (folder) => `${PERSONALIZATION_KEY_PREFIX}${folder}/${id}/`,
  );
}

/** Every personalization object key referenced anywhere inside a DB value (columns or JSON). */
export function collectPersonalizationObjectKeys(value: unknown): string[] {
  const keys = new Set<string>();
  const visit = (item: unknown): void => {
    if (typeof item === 'string') {
      if (item.startsWith(PERSONALIZATION_KEY_PREFIX)) keys.add(item);
    } else if (Array.isArray(item)) {
      item.forEach(visit);
    } else if (item !== null && typeof item === 'object') {
      Object.values(item).forEach(visit);
    }
  };
  visit(value);
  return [...keys];
}

/**
 * Source metadata after the purge: only the audit fields and the purge marker remain. Artwork
 * and wavecode state, segment keys, audio facts and processing details are dropped.
 */
export function purgedSourceMetadata(
  metadata: unknown,
  purgedAt: Date,
): Record<string, unknown> {
  const current =
    metadata !== null &&
    typeof metadata === 'object' &&
    !Array.isArray(metadata)
      ? (metadata as Record<string, unknown>)
      : {};
  const kept = Object.fromEntries(
    AUDIT_METADATA_FIELDS.flatMap((field) =>
      current[field] === undefined ? [] : [[field, current[field]]],
    ),
  );
  return {
    ...kept,
    purge: {
      reason: ORDER_CANCELLED_BEFORE_LOCK,
      purgedAt: purgedAt.toISOString(),
    },
  };
}

/** Capture-attempt metadata without the raw image reference and its fingerprint (hash, size). */
export function purgedAttemptMetadata(
  metadata: unknown,
  purgedAt: Date,
): Record<string, unknown> | undefined {
  if (
    metadata === null ||
    typeof metadata !== 'object' ||
    Array.isArray(metadata)
  )
    return undefined;
  const { imageKey, imageSha256, imageBytes, ...kept } = metadata as Record<
    string,
    unknown
  >;
  if (
    imageKey === undefined &&
    imageSha256 === undefined &&
    imageBytes === undefined
  )
    return undefined;
  return { ...kept, imagePurgedAt: purgedAt.toISOString() };
}
