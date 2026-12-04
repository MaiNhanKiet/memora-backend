import { Inject, Injectable } from '@nestjs/common';
import {
  parseVerifiedActor,
  requireCustomerIdentity,
  type VerifiedActorWire,
} from '@app/common';
import {
  SOUNDWAVE_SEGMENT_MS,
  type PlacementConstraints,
  type VerifiedActor,
  type PlacementInput,
  type PlacementView,
  type PlacementViolation,
  type StoredPlacement,
} from '@app/contracts';
import {
  ENGRAVING_SPEC_PORT,
  type EngravingSpec,
  type EngravingSpecPort,
  type EngravingSurfaceInfo,
} from '../../shared/order-context/engraving-spec.port';
import {
  ORDER_PERSONALIZATION_CONTEXT_PORT,
  type OrderPersonalizationContextPort,
  type RingItemPersonalizationContext,
} from '../../shared/order-context/order-personalization-context.port';
import {
  RING_ITEM_VERSION_PORT,
  type RingItemVersionPort,
} from '../../shared/order-context/ring-item-version.port';
import { readArtworkState } from '../../shared/source-processing/application/artwork-state';
import { readWavecodeState } from '../../shared/source-processing/application/wavecode-state';
import {
  computePlacementHash,
  round3,
  type PlacementHashFields,
} from '../domain/placement-hash';
import {
  fingerprintDefault,
  fingerprintLimits,
  soundwaveFixed,
  validateFingerprintPlacement,
  type FingerprintLimits,
  type FingerprintPlacementInput,
} from '../domain/placement-geometry';
import { placementErrors, PlacementReason } from './placement.errors';
import {
  PLACEMENT_REPOSITORY,
  type BoundSourceRecord,
  type PlacementRecord,
  type PlacementRepository,
} from './placement.repository';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** D-P-20: the customer may change the placement in these statuses. */
export const EDITABLE_STATUSES: readonly string[] = [
  'DRAFT',
  'CHANGES_REQUESTED',
  'READY_FOR_REVIEW',
];

export function requireId(value: unknown, reason: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw placementErrors.invalid(reason);
  }
  return value.toLowerCase();
}

/** Order, ring item and version facts that every placement RPC starts from. */
export interface ItemContext {
  readonly customerIdentityId: string;
  /** The verified actor, forwarded to Commerce (which checks ownership again). */
  readonly actor: VerifiedActor;
  readonly orderId: string;
  readonly ringItemId: string;
  readonly versionId: string;
  readonly versionStatus: string;
  readonly package: 'FINGERPRINT' | 'SOUNDWAVE';
}

export interface VectorFile {
  readonly key: string;
  readonly checksum: string;
}

/** The ready source and the vector the placement sits on. */
export interface SourceContext {
  readonly sourceId: string;
  /** Accepted vector if any, else the current one. */
  readonly vector: VectorFile;
  /** Only set when the customer accepted the artwork / wavecode style. */
  readonly acceptedVector: VectorFile | undefined;
  /** FINGERPRINT only. */
  readonly hull: readonly (readonly number[])[];
  readonly minEngraveSizeMm: number;
  /** SOUNDWAVE only. */
  readonly segmentStartMs: number | undefined;
}

export interface SpecContext {
  readonly spec: EngravingSpec;
  readonly limits: FingerprintLimits | undefined;
}

/** A placement ready to be hashed and stored. */
export interface ComputedPlacement {
  readonly surfaceId: string;
  readonly surfaceType: string;
  readonly centerUMm: number | undefined;
  readonly centerAngleDeg: number | undefined;
  readonly centerVMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly rotationDeg: number;
  readonly segmentStartMs: number | undefined;
  readonly segmentEndMs: number | undefined;
}

export interface Evaluation {
  readonly violations: readonly PlacementViolation[];
  readonly placement: ComputedPlacement | undefined;
}

/** Shared steps of PERSO-015..019 (rules 1..4 of the spec). */
@Injectable()
export class PlacementSupport {
  constructor(
    @Inject(PLACEMENT_REPOSITORY) readonly repository: PlacementRepository,
    @Inject(ORDER_PERSONALIZATION_CONTEXT_PORT)
    private readonly orders: OrderPersonalizationContextPort,
    @Inject(RING_ITEM_VERSION_PORT)
    readonly versions: RingItemVersionPort,
    @Inject(ENGRAVING_SPEC_PORT) private readonly specs: EngravingSpecPort,
  ) {}

  /** Rule 1. Owner mismatch is 404, never 403 (no hint that the order exists). */
  async resolveItem(request: {
    readonly actor: VerifiedActorWire | undefined;
    readonly orderId: unknown;
    readonly ringItemId: unknown;
  }): Promise<ItemContext> {
    const parsed = parseVerifiedActor(request.actor);
    const customerIdentityId = requireCustomerIdentity(parsed);
    const actor: VerifiedActor =
      parsed.kind === 'USER'
        ? { userId: parsed.userId, customerIdentityId }
        : { customerIdentityId };
    const orderId = requireId(
      request.orderId,
      PlacementReason.INVALID_ORDER_ID,
    );
    const ringItemId = requireId(
      request.ringItemId,
      PlacementReason.INVALID_RING_ITEM_ID,
    );
    const order = await this.orders.getOrderPersonalizationContext(orderId);
    if (
      order === undefined ||
      order.ownerCustomerIdentityId.toLowerCase() !==
        customerIdentityId.toLowerCase()
    ) {
      throw placementErrors.notFound(PlacementReason.ORDER_NOT_FOUND);
    }
    const item: RingItemPersonalizationContext | undefined =
      order.ringItems.find(
        (candidate) => candidate.ringItemId.toLowerCase() === ringItemId,
      );
    if (item === undefined) {
      throw placementErrors.notFound(PlacementReason.RING_ITEM_NOT_FOUND);
    }
    if (item.personalizationPackage === 'NONE') {
      throw placementErrors.conflict(PlacementReason.PLACEMENT_NOT_APPLICABLE);
    }
    if (item.currentVersionId === undefined) {
      throw placementErrors.conflict(PlacementReason.VERSION_NOT_EDITABLE);
    }
    return {
      customerIdentityId,
      actor,
      orderId,
      ringItemId,
      versionId: item.currentVersionId.toLowerCase(),
      versionStatus: item.versionStatus,
      package: item.personalizationPackage,
    };
  }

  requireEditable(item: ItemContext): void {
    if (!EDITABLE_STATUSES.includes(item.versionStatus)) {
      throw placementErrors.conflict(PlacementReason.VERSION_NOT_EDITABLE);
    }
  }

  /** Rule 2. Active binding to a READY source of the package's type. */
  async resolveSource(item: ItemContext): Promise<SourceContext> {
    const source = await this.repository.findBoundSource(
      item.ringItemId,
      item.customerIdentityId,
    );
    if (
      source === undefined ||
      source.status !== 'READY' ||
      source.sourceType !== item.package
    ) {
      throw placementErrors.conflict(PlacementReason.SOURCE_NOT_READY);
    }
    return item.package === 'FINGERPRINT'
      ? fingerprintSource(source)
      : soundwaveSource(source);
  }

  /** D-P: the Consent covering the ring item must still be ACCEPTED (not revoked). */
  async requireConsentAccepted(item: ItemContext): Promise<void> {
    const accepted = await this.repository.hasAcceptedConsent(
      item.ringItemId,
      item.customerIdentityId,
    );
    if (!accepted) {
      throw placementErrors.conflict(PlacementReason.CONSENT_NOT_ACCEPTED);
    }
  }

  /** Rule 3. Commerce versions -> template variant -> engraving spec. */
  async resolveSpec(
    item: ItemContext,
    source: SourceContext,
  ): Promise<SpecContext> {
    const versions = await this.versions.listVersions(
      item.actor,
      item.orderId,
      item.ringItemId,
    );
    const current = versions?.find(
      (version) => version.id.toLowerCase() === item.versionId,
    );
    if (current === undefined) {
      throw placementErrors.notFound(PlacementReason.RING_ITEM_NOT_FOUND);
    }
    if (current.templateVariantId === '') {
      throw placementErrors.conflict(PlacementReason.ENGRAVING_SPEC_MISSING);
    }
    const spec = await this.specs.getByTemplateVariant(
      current.templateVariantId,
    );
    return {
      spec,
      limits:
        item.package === 'FINGERPRINT'
          ? fingerprintLimits(spec.packages, source.minEngraveSizeMm)
          : undefined,
    };
  }

  /** Validates `input` against the spec. Never throws for a bad placement: see `violations`. */
  evaluate(
    item: ItemContext,
    source: SourceContext,
    context: SpecContext,
    input: PlacementInput | undefined,
  ): Evaluation {
    return item.package === 'FINGERPRINT'
      ? this.evaluateFingerprint(source, context, input)
      : this.evaluateSoundwave(source, context, input);
  }

  hashOf(
    item: ItemContext,
    source: SourceContext,
    context: SpecContext,
    placement: ComputedPlacement,
  ): string {
    return computePlacementHash(
      hashFields(
        item.versionId,
        source.sourceId,
        placement,
        source.vector.checksum,
        context.spec.mappingVersion,
        context.spec.constraintsHash,
      ),
    );
  }

  /** Rebuilds the hash of a stored row against a vector checksum (PERSO-018). */
  hashOfRecord(record: PlacementRecord, vectorChecksum: string): string {
    return computePlacementHash(
      hashFields(
        record.ringItemVersionId,
        record.sourceId,
        record,
        vectorChecksum,
        record.mappingVersion,
        record.constraintsHash,
      ),
    );
  }

  /** PERSO-015 / PERSO-016 response. */
  toView(
    item: ItemContext,
    source: SourceContext,
    context: SpecContext,
    stored: PlacementRecord | undefined,
    versionStatus: string,
  ): PlacementView {
    return {
      ringItemId: item.ringItemId,
      ringItemVersionId: item.versionId,
      personalizationPackage: item.package,
      versionStatus,
      sourceId: source.sourceId,
      editable: EDITABLE_STATUSES.includes(versionStatus),
      constraints: constraintsOf(item, context),
      ...(stored === undefined ? {} : { placement: storedOf(stored) }),
    };
  }

  private evaluateFingerprint(
    source: SourceContext,
    context: SpecContext,
    input: PlacementInput | undefined,
  ): Evaluation {
    const { limits, spec } = context;
    if (limits === undefined) {
      throw placementErrors.conflict(PlacementReason.PLACEMENT_NOT_APPLICABLE);
    }
    const centerVMm = numberOrUndefined(input?.centerVMm);
    const sizeMm = numberOrUndefined(input?.sizeMm);
    const rotationDeg = numberOrUndefined(input?.rotationDeg);
    if (
      input === undefined ||
      centerVMm === undefined ||
      sizeMm === undefined ||
      rotationDeg === undefined ||
      (input.segmentStartMs !== undefined && input.segmentStartMs !== null)
    ) {
      throw placementErrors.invalid(PlacementReason.INVALID_PLACEMENT_INPUT);
    }
    const requestedSurface = stringOrUndefined(input.surfaceId);
    let surface: EngravingSurfaceInfo | undefined;
    if (requestedSurface === undefined) {
      if (spec.surfaces.length !== 1) {
        return rejected('SURFACE_REQUIRED', 'surfaceId is required');
      }
      surface = spec.surfaces[0];
    } else {
      surface = spec.surfaces.find((s) => s.surfaceId === requestedSurface);
    }
    if (surface === undefined) {
      return rejected('SURFACE_NOT_FOUND', 'The surface does not exist');
    }
    const centerUMm = numberOrUndefined(input.centerUMm);
    const centerAngleDeg = numberOrUndefined(input.centerAngleDeg);
    // 180 and -180 are the same angle; the table CHECK keeps [-180, 180).
    const rotation = round3(rotationDeg) === 180 ? -180 : round3(rotationDeg);
    const rounded: FingerprintPlacementInput = {
      surfaceId: surface.surfaceId,
      ...(centerUMm === undefined ? {} : { centerUMm: round3(centerUMm) }),
      ...(centerAngleDeg === undefined
        ? {}
        : { centerAngleDeg: round3(centerAngleDeg) }),
      centerVMm: round3(centerVMm),
      sizeMm: round3(sizeMm),
      rotationDeg: rotation,
    };
    const violations = validateFingerprintPlacement(
      rounded,
      surface,
      limits,
      source.hull,
    );
    if (violations.length > 0) {
      return { violations: [...violations], placement: undefined };
    }
    return {
      violations: [],
      placement: {
        surfaceId: surface.surfaceId,
        surfaceType: surface.surfaceType,
        centerUMm: rounded.centerUMm,
        centerAngleDeg: rounded.centerAngleDeg,
        centerVMm: rounded.centerVMm,
        widthMm: rounded.sizeMm,
        heightMm: rounded.sizeMm,
        rotationDeg: rounded.rotationDeg,
        segmentStartMs: undefined,
        segmentEndMs: undefined,
      },
    };
  }

  private evaluateSoundwave(
    source: SourceContext,
    context: SpecContext,
    input: PlacementInput | undefined,
  ): Evaluation {
    if (
      input !== undefined &&
      [
        input.surfaceId,
        input.centerUMm,
        input.centerAngleDeg,
        input.centerVMm,
        input.sizeMm,
        input.rotationDeg,
      ].some((value) => value !== undefined && value !== null)
    ) {
      throw placementErrors.invalid(
        PlacementReason.SOUNDWAVE_TRANSFORM_NOT_ALLOWED,
      );
    }
    const { spec } = context;
    const fixed = soundwaveFixed(spec.packages);
    const surface = spec.surfaces[0];
    if (fixed === undefined || surface === undefined) {
      throw placementErrors.conflict(PlacementReason.ENGRAVING_SPEC_MISSING);
    }
    if (surface.surfaceType === 'CYLINDER') {
      throw placementErrors.conflict(PlacementReason.PLACEMENT_NOT_APPLICABLE);
    }
    if (source.segmentStartMs === undefined) {
      throw placementErrors.conflict(PlacementReason.SOURCE_NOT_READY);
    }
    const requested = numberOrUndefined(input?.segmentStartMs);
    if (requested !== undefined && requested !== source.segmentStartMs) {
      return rejected(
        'SEGMENT_MISMATCH',
        'The segment is changed with the re-segment API',
      );
    }
    return {
      violations: [],
      placement: {
        surfaceId: surface.surfaceId,
        surfaceType: surface.surfaceType,
        centerUMm: round3(fixed.centerUMm),
        centerAngleDeg: undefined,
        centerVMm: round3(fixed.centerVMm),
        widthMm: round3(fixed.widthMm),
        heightMm: round3(fixed.heightMm),
        rotationDeg: round3(fixed.rotationDeg),
        segmentStartMs: source.segmentStartMs,
        segmentEndMs: source.segmentStartMs + SOUNDWAVE_SEGMENT_MS,
      },
    };
  }
}

function rejected(code: string, message: string): Evaluation {
  return { violations: [{ code, message }], placement: undefined };
}

function numberOrUndefined(
  value: number | null | undefined,
): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function stringOrUndefined(
  value: string | null | undefined,
): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

interface HashedGeometry {
  readonly surfaceId: string;
  readonly surfaceType: string;
  readonly centerUMm: number | undefined;
  readonly centerAngleDeg: number | undefined;
  readonly centerVMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly rotationDeg: number;
  readonly segmentStartMs: number | undefined;
  readonly segmentEndMs: number | undefined;
}

function hashFields(
  ringItemVersionId: string,
  sourceId: string,
  placement: HashedGeometry,
  vectorChecksum: string,
  mappingVersion: string,
  constraintsHash: string,
): PlacementHashFields {
  return {
    ringItemVersionId,
    sourceId,
    surfaceId: placement.surfaceId,
    surfaceType: placement.surfaceType,
    centerUMm: placement.centerUMm ?? null,
    centerAngleDeg: placement.centerAngleDeg ?? null,
    centerVMm: placement.centerVMm,
    widthMm: placement.widthMm,
    heightMm: placement.heightMm,
    rotationDeg: placement.rotationDeg,
    segmentStartMs: placement.segmentStartMs ?? null,
    segmentEndMs: placement.segmentEndMs ?? null,
    vectorChecksum,
    mappingVersion,
    constraintsHash,
  };
}

function constraintsOf(
  item: ItemContext,
  context: SpecContext,
): PlacementConstraints {
  const { spec, limits } = context;
  const base: PlacementConstraints = {
    surfaces: spec.surfaces.map((surface) => ({
      surfaceId: surface.surfaceId,
      surfaceType: surface.surfaceType,
    })),
    mappingVersion: spec.mappingVersion,
    constraintsHash: spec.constraintsHash,
  };
  if (item.package !== 'FINGERPRINT' || limits === undefined) {
    return base;
  }
  const preset = fingerprintDefault(spec.packages);
  return {
    ...base,
    sizeMinMm: limits.sizeMinMm,
    sizeMaxMm: limits.sizeMaxMm,
    rotationMinDeg: limits.rotationMinDeg,
    rotationMaxDeg: limits.rotationMaxDeg,
    ...(preset === undefined
      ? {}
      : {
          defaultPlacement: {
            centerUMm: preset.centerUMm,
            centerVMm: preset.centerVMm,
            sizeMm: preset.sizeMm,
            rotationDeg: preset.rotationDeg,
          },
        }),
  };
}

export function storedOf(record: PlacementRecord): StoredPlacement {
  return {
    surfaceId: record.surfaceId,
    surfaceType: record.surfaceType,
    ...(record.centerUMm === undefined ? {} : { centerUMm: record.centerUMm }),
    ...(record.centerAngleDeg === undefined
      ? {}
      : { centerAngleDeg: record.centerAngleDeg }),
    centerVMm: record.centerVMm,
    sizeMm: record.widthMm,
    rotationDeg: record.rotationDeg,
    ...(record.segmentStartMs === undefined
      ? {}
      : { segmentStartMs: record.segmentStartMs }),
    ...(record.segmentEndMs === undefined
      ? {}
      : { segmentEndMs: record.segmentEndMs }),
    placementHash: record.placementHash,
    updatedAt: record.updatedAt.toISOString(),
  };
}

function fingerprintSource(source: BoundSourceRecord): SourceContext {
  const artwork = readArtworkState(source.metadata);
  const acceptedId = artwork?.acceptedVersionId;
  const accepted =
    acceptedId === undefined ? undefined : artwork?.versions[acceptedId];
  const currentId = artwork?.currentVersionId;
  const used =
    accepted ??
    (currentId === undefined ? undefined : artwork?.versions[currentId]);
  if (used === undefined) {
    throw placementErrors.conflict(PlacementReason.SOURCE_NOT_READY);
  }
  return {
    sourceId: source.sourceId,
    vector: { key: used.svgKey, checksum: used.svgSha256 },
    acceptedVector:
      accepted === undefined
        ? undefined
        : { key: accepted.svgKey, checksum: accepted.svgSha256 },
    hull: used.hull,
    minEngraveSizeMm: used.minEngraveSizeMm,
    segmentStartMs: undefined,
  };
}

function soundwaveSource(source: BoundSourceRecord): SourceContext {
  const wavecode = readWavecodeState(source.metadata);
  const accepted =
    wavecode?.acceptedStyle === undefined
      ? undefined
      : wavecode.styles[wavecode.acceptedStyle];
  const used = accepted ?? wavecode?.styles[wavecode.style];
  if (wavecode === undefined || used === undefined) {
    throw placementErrors.conflict(PlacementReason.SOURCE_NOT_READY);
  }
  const start = source.metadata.segmentStartMs;
  return {
    sourceId: source.sourceId,
    vector: { key: used.svgKey, checksum: used.svgSha256 },
    acceptedVector:
      accepted === undefined
        ? undefined
        : { key: accepted.svgKey, checksum: accepted.svgSha256 },
    hull: [],
    minEngraveSizeMm: 0,
    segmentStartMs: typeof start === 'number' ? start : undefined,
  };
}
