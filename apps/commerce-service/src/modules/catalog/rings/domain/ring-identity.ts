import type { GeometrySpec } from '../../../shared/ring-configuration';

export interface RingBlank {
  readonly materialId: string;
  readonly ringSizeId: string;
  /** The file in effect: a variant with the file of its template is the same as one that inherits. */
  readonly glbAssetId: string;
  readonly geometrySpec: GeometrySpec;
}

/** Equal for two variants of one template that are the same blank under two SKUs. */
export function ringIdentity(blank: RingBlank): string {
  return [
    blank.materialId,
    blank.ringSizeId,
    blank.glbAssetId,
    canonical(blank.geometrySpec),
  ].join(' ');
}

/** JSON with sorted keys: PostgreSQL does not keep their order. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    typeof item === 'object' && item !== null && !Array.isArray(item)
      ? Object.fromEntries(
          Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : item,
  );
}
