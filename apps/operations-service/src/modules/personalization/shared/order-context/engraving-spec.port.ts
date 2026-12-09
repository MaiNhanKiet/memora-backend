/**
 * Engraving surfaces and limits of a template (D-P-15), read from Commerce
 * `CatalogService.GetTemplateEngravingSpec`. No Nest, Prisma or gRPC types here.
 * Commerce unavailable throws 503 COMMERCE_UNAVAILABLE; ENGRAVING_SPEC_MISSING throws
 * 409 ENGRAVING_SPEC_MISSING.
 */
export interface EngravingSurfaceInfo {
  readonly surfaceId: string;
  readonly surfaceType: 'PLANE' | 'CYLINDER' | 'UNROLLED_ARC';
  readonly thetaMinDeg?: number;
  readonly thetaMaxDeg?: number;
  readonly vMinMm?: number;
  readonly vMaxMm?: number;
  /** JSON.parse(surface_json). */
  readonly surface: unknown;
}

export interface EngravingSpec {
  /** Template code from Commerce (e.g. SIGNET_001_FP); unset when Commerce does not send it. */
  readonly templateCode?: string;
  readonly mappingVersion: string;
  readonly constraintsHash: string;
  readonly surfaces: readonly EngravingSurfaceInfo[];
  /** JSON.parse(packages_json). */
  readonly packages: unknown;
}

export interface EngravingSpecPort {
  getByTemplateVariant(templateVariantId: string): Promise<EngravingSpec>;
}

export const ENGRAVING_SPEC_PORT = Symbol('ENGRAVING_SPEC_PORT');
