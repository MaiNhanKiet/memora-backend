import { createHash } from 'node:crypto';
import type {
  EngravingSurface,
  EngravingSurfaceType,
  TemplateEngravingSpecResponse,
} from '@app/contracts';

/** Template fields needed for GetTemplateEngravingSpec (D-P-15). */
export interface EngravingTemplateRow {
  id: string;
  code: string;
  status: string;
  design_supported_personalization_packages: string[];
  theta_min_deg: unknown;
  theta_max_deg: unknown;
  v_min_mm: unknown;
  v_max_mm: unknown;
  engrave_spec_json: unknown;
}

/** Surface id of a plain band described only by theta / v limits. */
export const BAND_SURFACE_ID = 'BAND_OUTER';

export class EngravingSpecMissingError extends Error {
  constructor(code: string) {
    super(`Template ${code} has no engraving surface`);
    this.name = 'EngravingSpecMissingError';
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toNumber = (value: unknown): number | undefined => {
  if (value === null || value === undefined) {
    return undefined;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
};

/**
 * Builds the engraving spec under the MEMORA engraving coordinate convention v1:
 * - template JSON present -> one surface per `engrave_surface` (PLANE, or UNROLLED_ARC when the UV
 *   mapping is an unrolled arc; an explicit `surface_type` in the JSON wins);
 * - no template JSON but theta / v limits -> one CYLINDER surface `BAND_OUTER`;
 * - neither -> EngravingSpecMissingError.
 */
export function buildEngravingSpec(
  row: EngravingTemplateRow,
): TemplateEngravingSpecResponse {
  const spec = isRecord(row.engrave_spec_json)
    ? row.engrave_spec_json
    : undefined;
  const surfaces: EngravingSurface[] = [];
  let packages: unknown = {};
  let mappingVersion = '';

  if (spec !== undefined && isRecord(spec.engrave_surface)) {
    const surface = spec.engrave_surface;
    surfaces.push({
      surfaceId:
        typeof surface.node === 'string' && surface.node !== ''
          ? surface.node
          : 'ENGRAVE_SURFACE',
      surfaceType: surfaceTypeOf(surface),
      surfaceJson: JSON.stringify(surface),
    });
    packages = isRecord(spec.packages) ? spec.packages : {};
    mappingVersion = typeof spec.version === 'string' ? spec.version : '';
  } else {
    const thetaMin = toNumber(row.theta_min_deg);
    const thetaMax = toNumber(row.theta_max_deg);
    const vMin = toNumber(row.v_min_mm);
    const vMax = toNumber(row.v_max_mm);
    if (
      thetaMin === undefined ||
      thetaMax === undefined ||
      vMin === undefined ||
      vMax === undefined
    ) {
      throw new EngravingSpecMissingError(row.code);
    }
    surfaces.push({
      surfaceId: BAND_SURFACE_ID,
      surfaceType: 'CYLINDER',
      thetaMinDeg: thetaMin,
      thetaMaxDeg: thetaMax,
      vMinMm: vMin,
      vMaxMm: vMax,
      surfaceJson: '{}',
    });
  }

  return {
    ringTemplateId: row.id,
    code: row.code,
    status: row.status,
    supportedPersonalizationPackages:
      row.design_supported_personalization_packages,
    surfaces,
    packagesJson: JSON.stringify(packages),
    mappingVersion,
    constraintsHash: constraintsHash(surfaces, packages),
  };
}

/**
 * The engraving surface node of a template's GLB, from `engrave_spec_json` (read from the GLB's
 * ENGRAVE_SURFACE extras when the model was registered). Undefined when the template has no
 * engraving surface in its spec: a band described only by theta / v limits has no GLB node.
 */
export function engravingAnchorOf(
  engraveSpecJson: unknown,
): { nodeName: string; surfaceType: EngravingSurfaceType } | undefined {
  if (
    !isRecord(engraveSpecJson) ||
    !isRecord(engraveSpecJson.engrave_surface)
  ) {
    return undefined;
  }
  const surface = engraveSpecJson.engrave_surface;
  return {
    nodeName:
      typeof surface.node === 'string' && surface.node !== ''
        ? surface.node
        : 'ENGRAVE_SURFACE',
    surfaceType: surfaceTypeOf(surface),
  };
}

function surfaceTypeOf(surface: Record<string, unknown>): EngravingSurfaceType {
  const explicit =
    typeof surface.surface_type === 'string'
      ? surface.surface_type.toUpperCase()
      : '';
  if (
    explicit === 'CYLINDER' ||
    explicit === 'PLANE' ||
    explicit === 'UNROLLED_ARC'
  ) {
    return explicit;
  }
  const uv = isRecord(surface.uv) ? surface.uv : undefined;
  const mapping =
    uv !== undefined && typeof uv.mapping === 'string'
      ? uv.mapping.toLowerCase()
      : '';
  return mapping.startsWith('unrolled') || surface.boundary_uv !== undefined
    ? 'UNROLLED_ARC'
    : 'PLANE';
}

/** sha256 of the canonical JSON (sorted keys) of the surfaces and packages. */
export function constraintsHash(
  surfaces: EngravingSurface[],
  packages: unknown,
): string {
  const payload = {
    surfaces: surfaces.map((s) => ({
      surfaceId: s.surfaceId,
      surfaceType: s.surfaceType,
      thetaMinDeg: s.thetaMinDeg ?? null,
      thetaMaxDeg: s.thetaMaxDeg ?? null,
      vMinMm: s.vMinMm ?? null,
      vMaxMm: s.vMaxMm ?? null,
      surface: JSON.parse(s.surfaceJson) as unknown,
    })),
    packages,
  };
  return createHash('sha256').update(canonicalJson(payload)).digest('hex');
}

export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}
