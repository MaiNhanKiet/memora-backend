import {
  PERSONALIZATION_KEY_PREFIX,
  orderSourceObjectPrefixes,
} from '../../source-retention/domain/order-source-retention';

/**
 * DATA-01 (WP-C3, decisions approved 09/12/2026) — classification of a locked order's objects:
 *
 * - Deleted at once: every object under `personalization/fingerprint/{orderId}/` and
 *   `personalization/soundwave/{orderId}/` that is not locked artwork, i.e. the raw capture
 *   attempts (`.../sessions/`), the raw audio uploads (`.../uploads/`), the processing outputs
 *   of the sources (`.../selected/{sourceId}/`: manifests, PNG previews, artwork versions that
 *   were not locked, audio segments) and the ring renders of versions that were not locked
 *   (`.../rings/{versionId}/`), plus any such key the DB still references.
 * - Kept until the warranty ends and no claim of the ring is open: the locked engraving artwork
 *   of each locked ring item — `production_packages.laser_svg_asset_key` / `laser_dxf_asset_key`
 *   of the lock and the `vector_asset_key` of the locked version's placement (normally the same
 *   SVG). The artwork-retention job deletes them later.
 * - Kept (not personalization source data under this request): the AR target
 *   `personalization/ar/{orderId}/{ringItemId}/target.png|json`, so the AR scanner keeps
 *   recognizing the ring.
 */
export const DATA_SUBJECT_ERASURE_REASON = 'DATA_SUBJECT_REQUEST';

/** Source / attempt metadata fields that are audit, not file references or derived data. */
const AUDIT_METADATA_FIELDS: readonly string[] = [
  'consentId',
  'orderId',
  'recaptureApproval',
];

const HCMC_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Warranty of a sold ring: 12 calendar months (Ho Chi Minh City) from the sale handover. */
export const RING_WARRANTY_MONTHS = 12;

/** Prefixes erased at once: the order's fingerprint and soundwave folders, never `ar/`. */
export function orderErasurePrefixes(orderId: string): string[] {
  return orderSourceObjectPrefixes(orderId).filter(
    (prefix) => !prefix.startsWith(`${PERSONALIZATION_KEY_PREFIX}ar/`),
  );
}

/** True when the key belongs to the order's erasable folders and is not kept artwork. */
export function isErasableKey(
  key: string,
  prefixes: readonly string[],
  keep: ReadonlySet<string>,
): boolean {
  return !keep.has(key) && prefixes.some((prefix) => key.startsWith(prefix));
}

/** Adds calendar months in Ho Chi Minh City time, clamping to the last day of the month. */
export function addMonthsHcmc(fromMs: number, months: number): number {
  const local = new Date(fromMs + HCMC_OFFSET_MS);
  const target = local.getUTCMonth() + months;
  const year = local.getUTCFullYear() + Math.floor(target / 12);
  const month = ((target % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return (
    local.setUTCFullYear(year, month, Math.min(local.getUTCDate(), lastDay)) -
    HCMC_OFFSET_MS
  );
}

export function warrantyEndsAt(handedOverAt: Date): Date {
  return new Date(addMonthsHcmc(handedOverAt.getTime(), RING_WARRANTY_MONTHS));
}

/**
 * The kept artwork may be deleted once the ring was handed over, its warranty has ended and no
 * claim of the ring is open. Not handed over yet: the warranty has not started, keep it.
 */
export function isArtworkDeletionDue(
  handedOverAt: Date | undefined,
  hasOpenClaim: boolean,
  now: Date,
): boolean {
  return (
    handedOverAt !== undefined &&
    !hasOpenClaim &&
    now.getTime() >= warrantyEndsAt(handedOverAt).getTime()
  );
}

/** Source metadata after the erasure: audit fields plus the erasure marker. */
export function erasedSourceMetadata(
  metadata: unknown,
  requestId: string,
  erasedAt: Date,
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
    erasure: {
      reason: DATA_SUBJECT_ERASURE_REASON,
      requestId,
      erasedAt: erasedAt.toISOString(),
    },
  };
}

/** Audit-only view of a source's metadata for the data export (no keys, checksums or state). */
export function auditMetadataOf(metadata: unknown): Record<string, unknown> {
  if (
    metadata === null ||
    typeof metadata !== 'object' ||
    Array.isArray(metadata)
  )
    return {};
  const current = metadata as Record<string, unknown>;
  return Object.fromEntries(
    AUDIT_METADATA_FIELDS.flatMap((field) =>
      current[field] === undefined ? [] : [[field, current[field]]],
    ),
  );
}

/** File extension of an object key (`bmp`, `wav`...), `bin` when it has none. */
export function keyExtension(key: string): string {
  const name = key.slice(key.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
  return /^[a-z0-9]{1,8}$/.test(ext) ? ext : 'bin';
}
