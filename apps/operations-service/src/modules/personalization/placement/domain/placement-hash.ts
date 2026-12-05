import { createHash } from 'node:crypto';

/** Everything the customer approves (PERSO-016/018). Numbers are mm / degrees. */
export interface PlacementHashFields {
  readonly ringItemVersionId: string;
  readonly sourceId: string;
  readonly surfaceId: string;
  readonly surfaceType: string;
  readonly centerUMm: number | null;
  readonly centerAngleDeg: number | null;
  readonly centerVMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly rotationDeg: number;
  readonly segmentStartMs: number | null;
  readonly segmentEndMs: number | null;
  /**
   * SOUNDWAVE wave style of the ring. Left out of the canonical JSON while null/undefined, so
   * the hashes stored before the column existed (and FINGERPRINT hashes) stay the same.
   */
  readonly waveStyle?: string | null;
  readonly vectorChecksum: string;
  readonly mappingVersion: string;
  readonly constraintsHash: string;
}

/** Numbers are stored with 3 decimals; the hash uses the same value. */
export function round3(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** sha256 hex of the canonical JSON (sorted keys, numbers with at most 3 decimals). */
export function computePlacementHash(fields: PlacementHashFields): string {
  const entries = (
    Object.entries(fields) as [string, string | number | null | undefined][]
  ).filter(
    (entry): entry is [string, string | number | null] =>
      entry[0] !== 'waveStyle' || typeof entry[1] === 'string',
  );
  const sorted = entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const body = sorted
    .map(([key, value]) => `${JSON.stringify(key)}:${canonical(value)}`)
    .join(',');
  return createHash('sha256').update(`{${body}}`).digest('hex');
}

function canonical(value: string | number | null): string {
  return typeof value === 'number'
    ? String(round3(value))
    : JSON.stringify(value);
}
