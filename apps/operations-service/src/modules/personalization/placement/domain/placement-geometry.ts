/**
 * Pure placement geometry for engraved artwork (no framework imports).
 *
 * Plane coordinates are millimetres, +X right, +Y up. The artwork is a square of side `sizeMm`
 * whose real outline is the convex hull of the vector (normalized canvas 0..1, origin top-left, y down).
 * Using the hull instead of the square is what makes the template default placements valid.
 */

export type SurfaceType = 'PLANE' | 'CYLINDER' | 'UNROLLED_ARC';

export interface Violation {
  readonly code: string;
  readonly message: string;
}

export interface EngravingSurfaceSpec {
  readonly surfaceId: string;
  readonly surfaceType: SurfaceType;
  readonly thetaMinDeg?: number;
  readonly thetaMaxDeg?: number;
  readonly vMinMm?: number;
  readonly vMaxMm?: number;
  /** JSON.parse(surface_json) */
  readonly surface: unknown;
}

export interface FingerprintLimits {
  readonly sizeMinMm: number;
  readonly sizeMaxMm: number;
  readonly rotationMinDeg: number;
  readonly rotationMaxDeg: number;
}

export interface FingerprintPlacementInput {
  readonly surfaceId: string;
  readonly centerUMm?: number;
  readonly centerAngleDeg?: number;
  readonly centerVMm: number;
  readonly sizeMm: number;
  readonly rotationDeg: number;
}

type Point = readonly [number, number];
type Polygon = readonly Point[];

interface CircleZone {
  readonly center: Point;
  readonly radius: number;
}

interface RoundedRectBoundary {
  readonly kind: 'rounded_rect';
  readonly center: Point;
  readonly size: Point;
  readonly cornerRadius: number;
}

interface PolygonBoundary {
  readonly kind: 'polygon';
  readonly polygon: Polygon;
}

type PlaneBoundary = PolygonBoundary | RoundedRectBoundary;

const EPS = 1e-9;
const EDGE_SAMPLES = 8;
const DEFAULT_ROTATION_MIN_DEG = -180;
const DEFAULT_ROTATION_MAX_DEG = 180;

// ---------------------------------------------------------------- defensive JSON helpers

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function asFinite(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function asPoint(value: unknown): Point | undefined {
  if (!Array.isArray(value) || value.length < 2) return undefined;
  const x = asFinite(value[0]);
  const y = asFinite(value[1]);
  return x === undefined || y === undefined ? undefined : [x, y];
}

function asPolygon(value: unknown): Polygon | undefined {
  if (!Array.isArray(value) || value.length < 3) return undefined;
  const points: Point[] = [];
  for (const raw of value) {
    const point = asPoint(raw);
    if (!point) return undefined;
    points.push(point);
  }
  return points;
}

// ---------------------------------------------------------------- template packages

function fingerprintPackage(
  packagesJson: unknown,
): Record<string, unknown> | undefined {
  return asRecord(asRecord(packagesJson)?.['FINGERPRINT']);
}

/** FP limits from packages_json; `minEngraveSizeMm` raises the minimum. Undefined when FP is not offered. */
export function fingerprintLimits(
  packagesJson: unknown,
  minEngraveSizeMm: number,
): FingerprintLimits | undefined {
  const fp = fingerprintPackage(packagesJson);
  const scale = asRecord(fp?.['scale_limits_mm']);
  const min = asFinite(scale?.['min']);
  const max = asFinite(scale?.['max']);
  if (!fp || min === undefined || max === undefined) return undefined;

  const rotation = fp['rotation_limits_deg'];
  const rotMin = Array.isArray(rotation) ? asFinite(rotation[0]) : undefined;
  const rotMax = Array.isArray(rotation) ? asFinite(rotation[1]) : undefined;

  return {
    sizeMinMm: Math.max(
      min,
      Number.isFinite(minEngraveSizeMm) ? minEngraveSizeMm : 0,
    ),
    sizeMaxMm: max,
    rotationMinDeg:
      rotMin !== undefined && rotMax !== undefined
        ? rotMin
        : DEFAULT_ROTATION_MIN_DEG,
    rotationMaxDeg:
      rotMin !== undefined && rotMax !== undefined
        ? rotMax
        : DEFAULT_ROTATION_MAX_DEG,
  };
}

/** Default FP placement; the centre key is `center` (SIGNET_001) or `center_mm` (SIGNET_002/003). */
export function fingerprintDefault(packagesJson: unknown):
  | {
      centerUMm: number;
      centerVMm: number;
      sizeMm: number;
      rotationDeg: number;
    }
  | undefined {
  const def = asRecord(fingerprintPackage(packagesJson)?.['default']);
  if (!def) return undefined;
  const center = asPoint(def['center_mm']) ?? asPoint(def['center']);
  const sizeMm = asFinite(def['size_mm']);
  if (!center || sizeMm === undefined) return undefined;
  return {
    centerUMm: center[0],
    centerVMm: center[1],
    sizeMm,
    rotationDeg: asFinite(def['rotation_deg']) ?? 0,
  };
}

/** Fixed SOUNDWAVE geometry; BYPASS_001 stores its centre as `center_mm_unrolled`. */
export function soundwaveFixed(packagesJson: unknown):
  | {
      centerUMm: number;
      centerVMm: number;
      widthMm: number;
      heightMm: number;
      rotationDeg: number;
    }
  | undefined {
  const fixed = asRecord(
    asRecord(asRecord(packagesJson)?.['SOUNDWAVE'])?.['fixed'],
  );
  if (!fixed) return undefined;
  const center =
    asPoint(fixed['center_mm']) ?? asPoint(fixed['center_mm_unrolled']);
  const size = asPoint(fixed['size_mm']);
  if (!center || !size) return undefined;
  return {
    centerUMm: center[0],
    centerVMm: center[1],
    widthMm: size[0],
    heightMm: size[1],
    rotationDeg: asFinite(fixed['rotation_deg']) ?? 0,
  };
}

// ---------------------------------------------------------------- surface parsing

function parseBoundary(surface: unknown): PlaneBoundary | undefined {
  const boundary = asRecord(asRecord(surface)?.['boundary']);
  if (!boundary) return undefined;

  const polygon = asPolygon(boundary['polygon_mm']);
  if (polygon) return { kind: 'polygon', polygon };

  if (boundary['type'] === 'rounded_rect') {
    const center = asPoint(boundary['center']);
    const size = asPoint(boundary['size']);
    if (!center || !size) return undefined;
    return {
      kind: 'rounded_rect',
      center,
      size,
      cornerRadius: asFinite(boundary['corner_radius']) ?? 0,
    };
  }
  return undefined;
}

function parseForbiddenZones(surface: unknown): CircleZone[] {
  const zones = asRecord(surface)?.['forbidden_zones'];
  if (!Array.isArray(zones)) return [];
  const circles: CircleZone[] = [];
  for (const raw of zones as unknown[]) {
    const zone = asRecord(raw);
    const center = asPoint(zone?.['center']);
    const radius = asFinite(zone?.['radius']);
    if (zone?.['type'] === 'circle' && center && radius !== undefined) {
      circles.push({ center, radius });
    }
  }
  return circles;
}

// ---------------------------------------------------------------- geometry primitives

function pointInPolygon(p: Point, polygon: Polygon): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if (
      yi > p[1] !== yj > p[1] &&
      p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  const t =
    lengthSq === 0
      ? 0
      : Math.min(
          1,
          Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq),
        );
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function distanceToPolygonEdges(p: Point, polygon: Polygon): number {
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < polygon.length; i += 1) {
    min = Math.min(
      min,
      distanceToSegment(p, polygon[i], polygon[(i + 1) % polygon.length]),
    );
  }
  return min;
}

/** 0 when the point is inside the polygon, else the distance to its nearest edge. */
function distanceToPolygon(p: Point, polygon: Polygon): number {
  return pointInPolygon(p, polygon) ? 0 : distanceToPolygonEdges(p, polygon);
}

function densify(polygon: Polygon): Point[] {
  const points: Point[] = [];
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    for (let s = 0; s < EDGE_SAMPLES; s += 1) {
      const t = s / EDGE_SAMPLES;
      points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return points;
}

function insideRoundedRect(p: Point, boundary: RoundedRectBoundary): boolean {
  const halfW = boundary.size[0] / 2;
  const halfH = boundary.size[1] / 2;
  const dx = Math.abs(p[0] - boundary.center[0]);
  const dy = Math.abs(p[1] - boundary.center[1]);
  if (dx > halfW + EPS || dy > halfH + EPS) return false;

  const r = Math.min(boundary.cornerRadius, halfW, halfH);
  const cornerDx = dx - (halfW - r);
  const cornerDy = dy - (halfH - r);
  if (cornerDx <= 0 || cornerDy <= 0) return true;
  return Math.hypot(cornerDx, cornerDy) <= r + EPS;
}

function insideBoundary(p: Point, boundary: PlaneBoundary): boolean {
  if (boundary.kind === 'rounded_rect') return insideRoundedRect(p, boundary);
  return (
    pointInPolygon(p, boundary.polygon) ||
    distanceToPolygonEdges(p, boundary.polygon) <= EPS
  );
}

/** Hull (normalized canvas) -> local mm around the artwork centre, rotated CCW by `rotationDeg`. */
function transformHull(
  hull: Polygon,
  sizeMm: number,
  rotationDeg: number,
): Point[] {
  const rad = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return hull.map(([x, y]): Point => {
    const lx = (x - 0.5) * sizeMm;
    const ly = (0.5 - y) * sizeMm;
    return [lx * cos - ly * sin, lx * sin + ly * cos];
  });
}

function parseHull(hull: readonly (readonly number[])[]): Polygon | undefined {
  return asPolygon(hull);
}

// ---------------------------------------------------------------- validation

function violation(code: string, message: string): Violation {
  return { code, message };
}

function validateNumbers(input: FingerprintPlacementInput): Violation[] {
  const values: [string, number | undefined][] = [
    ['centerUMm', input.centerUMm],
    ['centerAngleDeg', input.centerAngleDeg],
    ['centerVMm', input.centerVMm],
    ['sizeMm', input.sizeMm],
    ['rotationDeg', input.rotationDeg],
  ];
  return values
    .filter(([, value]) => value !== undefined && !Number.isFinite(value))
    .map(([name]) =>
      violation('INVALID_NUMBER', `${name} must be a finite number`),
    );
}

function validateRanges(
  input: FingerprintPlacementInput,
  limits: FingerprintLimits,
): Violation[] {
  const result: Violation[] = [];
  if (input.sizeMm < limits.sizeMinMm || input.sizeMm > limits.sizeMaxMm) {
    result.push(
      violation(
        'SIZE_OUT_OF_RANGE',
        `sizeMm must be between ${limits.sizeMinMm} and ${limits.sizeMaxMm}`,
      ),
    );
  }
  if (
    input.rotationDeg < limits.rotationMinDeg ||
    input.rotationDeg > limits.rotationMaxDeg
  ) {
    result.push(
      violation(
        'ROTATION_OUT_OF_RANGE',
        `rotationDeg must be between ${limits.rotationMinDeg} and ${limits.rotationMaxDeg}`,
      ),
    );
  }
  return result;
}

function validatePlane(
  centerUMm: number,
  input: FingerprintPlacementInput,
  surface: EngravingSurfaceSpec,
  hull: Polygon,
): Violation[] {
  const boundary = parseBoundary(surface.surface);
  if (!boundary) {
    return [
      violation(
        'SURFACE_NOT_SUPPORTED',
        'Surface boundary is missing or not supported',
      ),
    ];
  }

  const outline = transformHull(hull, input.sizeMm, input.rotationDeg).map(
    ([x, y]): Point => [x + centerUMm, y + input.centerVMm],
  );
  const result: Violation[] = [];

  let outside = densify(outline).some((p) => !insideBoundary(p, boundary));
  if (!outside && boundary.kind === 'polygon') {
    // A concave notch can poke into the artwork while every outline point still lies inside the boundary.
    outside = boundary.polygon.some(
      (vertex) =>
        pointInPolygon(vertex, outline) &&
        distanceToPolygonEdges(vertex, outline) > 1e-6,
    );
  }
  if (outside) {
    result.push(
      violation(
        'OUTSIDE_BOUNDARY',
        'Artwork must stay inside the engraving boundary',
      ),
    );
  }

  const hitsForbidden = parseForbiddenZones(surface.surface).some(
    (zone) => distanceToPolygon(zone.center, outline) <= zone.radius,
  );
  if (hitsForbidden) {
    result.push(
      violation('FORBIDDEN_ZONE', 'Artwork overlaps a forbidden zone'),
    );
  }
  return result;
}

/**
 * CYLINDER: only the angle window and the v extent are checked. The angular width of the artwork is
 * not checked because the spec carries no radius to convert mm into degrees.
 */
function validateCylinder(
  centerAngleDeg: number,
  input: FingerprintPlacementInput,
  surface: EngravingSurfaceSpec,
  hull: Polygon,
): Violation[] {
  const { thetaMinDeg, thetaMaxDeg, vMinMm, vMaxMm } = surface;
  const angleOut =
    (thetaMinDeg !== undefined && centerAngleDeg < thetaMinDeg) ||
    (thetaMaxDeg !== undefined && centerAngleDeg > thetaMaxDeg);

  const ys = transformHull(hull, input.sizeMm, input.rotationDeg).map(
    ([, y]) => y,
  );
  const halfHeight = (Math.max(...ys) - Math.min(...ys)) / 2;
  const vOut =
    (vMinMm !== undefined && input.centerVMm - halfHeight < vMinMm - EPS) ||
    (vMaxMm !== undefined && input.centerVMm + halfHeight > vMaxMm + EPS);

  return angleOut || vOut
    ? [
        violation(
          'OUTSIDE_BOUNDARY',
          'Artwork must stay inside the engraving band',
        ),
      ]
    : [];
}

/** All violations (empty = valid). hull = artwork convex hull in normalized canvas coords 0..1, y down. */
export function validateFingerprintPlacement(
  input: FingerprintPlacementInput,
  surface: EngravingSurfaceSpec,
  limits: FingerprintLimits,
  hull: readonly (readonly number[])[],
): Violation[] {
  const numberViolations = validateNumbers(input);
  if (numberViolations.length > 0) return numberViolations;

  if (surface.surfaceType === 'UNROLLED_ARC') {
    return [
      violation(
        'SURFACE_NOT_SUPPORTED',
        'Fingerprint is not offered on this surface',
      ),
    ];
  }

  const result = validateRanges(input, limits);
  const { centerUMm, centerAngleDeg } = input;
  const isCylinder = surface.surfaceType === 'CYLINDER';

  if (
    isCylinder
      ? centerAngleDeg === undefined || centerUMm !== undefined
      : centerUMm === undefined || centerAngleDeg !== undefined
  ) {
    result.push(
      violation(
        'CENTER_FIELD_MISMATCH',
        isCylinder
          ? 'CYLINDER surface requires centerAngleDeg and no centerUMm'
          : 'PLANE surface requires centerUMm and no centerAngleDeg',
      ),
    );
    return result;
  }

  const parsedHull = parseHull(hull);
  if (!parsedHull) {
    result.push(
      violation('INVALID_HULL', 'Artwork outline is missing or invalid'),
    );
    return result;
  }

  if (isCylinder && centerAngleDeg !== undefined) {
    return result.concat(
      validateCylinder(centerAngleDeg, input, surface, parsedHull),
    );
  }
  if (centerUMm !== undefined) {
    return result.concat(validatePlane(centerUMm, input, surface, parsedHull));
  }
  return result;
}
