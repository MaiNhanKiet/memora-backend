import { readLaserRouteBinding } from './laser-route-configuration';
import { ConflictException } from '@nestjs/common';
import type {
  ProductionOrderRing,
  ProductionMaterialAllocation,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import type {
  PlannedStep,
  StoredEngraving,
  WorkSkill,
} from '../application/work-order.repository';

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/** Production Package columns that carry the locked FP/SW engraving. */
export interface EngravingPackageColumns {
  laser_svg_asset_key: string | null;
  placement_snapshot_json: Prisma.JsonValue;
  mapping_version: string | null;
}

/** NONE packages (no svg key) have no engraving; a half-filled one is a data fault. */
export function readStoredEngraving(
  pkg: EngravingPackageColumns | null | undefined,
): StoredEngraving | undefined {
  if (!pkg || !pkg.laser_svg_asset_key) return undefined;
  const raw = pkg.placement_snapshot_json;
  if (
    !raw ||
    typeof raw !== 'object' ||
    Array.isArray(raw) ||
    (raw.sourceType !== 'FINGERPRINT' && raw.sourceType !== 'SOUNDWAVE') ||
    typeof raw.placementHash !== 'string' ||
    typeof raw.surfaceId !== 'string' ||
    typeof raw.surfaceType !== 'string' ||
    typeof raw.centerVMm !== 'number' ||
    typeof raw.widthMm !== 'number' ||
    typeof raw.heightMm !== 'number' ||
    typeof raw.rotationDeg !== 'number' ||
    !pkg.mapping_version
  ) {
    throw new ConflictException(
      'Production Package has an invalid engraving snapshot',
    );
  }
  return {
    sourceType: raw.sourceType,
    vectorAssetKey: pkg.laser_svg_asset_key,
    placementHash: raw.placementHash,
    mappingVersion: pkg.mapping_version,
    placement: {
      surfaceId: raw.surfaceId,
      surfaceType: raw.surfaceType,
      centerUMm: numberOrUndefined(raw.centerUMm),
      centerAngleDeg: numberOrUndefined(raw.centerAngleDeg),
      centerVMm: raw.centerVMm,
      widthMm: raw.widthMm,
      heightMm: raw.heightMm,
      rotationDeg: raw.rotationDeg,
      segmentStartMs: numberOrUndefined(raw.segmentStartMs),
      segmentEndMs: numberOrUndefined(raw.segmentEndMs),
      waveStyle: stringOrUndefined(raw.waveStyle),
    },
  };
}

export function readRequiredSkills(value: unknown): WorkSkill[] {
  if (!Array.isArray(value))
    throw new ConflictException('Invalid production skill requirements');
  const items: unknown[] = value;
  return items.map((item) => {
    if (
      !item ||
      typeof item !== 'object' ||
      !('skillCode' in item) ||
      typeof item.skillCode !== 'string' ||
      !/^[A-Z][A-Z0-9_]{0,59}$/.test(item.skillCode) ||
      !('minLevel' in item) ||
      typeof item.minLevel !== 'number' ||
      !Number.isInteger(item.minLevel) ||
      item.minLevel < 1 ||
      item.minLevel > 3
    ) {
      throw new ConflictException('Invalid production skill requirement');
    }
    return { skillCode: item.skillCode, minLevel: item.minLevel };
  });
}

/** PRODU-012 route rule: an ACTIVE route inside its effective window. */
export function assertActiveRoute(
  route: {
    status: string;
    effective_from: Date | null;
    effective_to: Date | null;
  },
  now = new Date(),
): void {
  if (
    route.status !== 'ACTIVE' ||
    (route.effective_from && route.effective_from > now) ||
    (route.effective_to && route.effective_to <= now)
  ) {
    throw new ConflictException('An active Production Route is required');
  }
}

export function resolveProductionSteps(
  value: unknown,
  ring: ProductionOrderRing,
  engravingRequired = false,
): PlannedStep[] {
  if (!Array.isArray(value) || !value.length || value.length > 100)
    throw new ConflictException('Production route has no valid steps');
  const items: unknown[] = value;
  const steps = items
    .map((item): PlannedStep => {
      if (
        !item ||
        typeof item !== 'object' ||
        !('code' in item) ||
        typeof item.code !== 'string' ||
        !/^[A-Z][A-Z0-9_]{0,59}$/.test(item.code) ||
        ((item.code.includes('LASER') || item.code.includes('ENGRAV')) &&
          !(engravingRequired && item.code === 'LASER_ENGRAVE')) ||
        !('name' in item) ||
        typeof item.name !== 'string' ||
        !item.name.trim() ||
        item.name.length > 150 ||
        !('sequenceNo' in item) ||
        typeof item.sequenceNo !== 'number' ||
        !Number.isInteger(item.sequenceNo) ||
        item.sequenceNo < 1 ||
        item.sequenceNo > 32767
      ) {
        throw new ConflictException('Invalid production route step');
      }
      if (
        'requiredPermission' in item &&
        item.requiredPermission !==
          (item.code === 'LASER_ENGRAVE'
            ? 'LASER_OPERATE'
            : 'PRODUCTION_STEP_EXECUTE')
      ) {
        throw new ConflictException(
          'Route requires an unsupported execution permission',
        );
      }
      if (
        'instructions' in item &&
        (typeof item.instructions !== 'string' ||
          item.instructions.length > 4000)
      ) {
        throw new ConflictException('Invalid production step instructions');
      }
      const requiredSkills = readRequiredSkills(
        'requiredSkills' in item ? item.requiredSkills : [],
      );
      const laser =
        item.code === 'LASER_ENGRAVE'
          ? readLaserRouteBinding(
              'laserProfiles' in item ? item.laserProfiles : undefined,
              ring,
            )
          : undefined;
      if (
        laser &&
        !requiredSkills.some(({ skillCode }) => skillCode === 'LASER_ENGRAVING')
      ) {
        throw new ConflictException(
          'Laser steps require an approved engraving skill',
        );
      }
      return {
        code: item.code,
        name: item.name,
        sequenceNo: item.sequenceNo,
        instructions:
          'instructions' in item && typeof item.instructions === 'string'
            ? item.instructions
            : undefined,
        requiredSkills,
        ...(laser && { laser }),
      };
    })
    .sort((a, b) => a.sequenceNo - b.sequenceNo);
  if (
    new Set(steps.map((step) => step.sequenceNo)).size !== steps.length ||
    new Set(steps.map((step) => step.code)).size !== steps.length
  )
    throw new ConflictException('Production route has duplicate steps');
  const applicable = steps.filter(
    ({ code }) =>
      !(code === 'RESIZE' && ring.standardSize === ring.targetSize) &&
      !(code === 'GEMSTONE_SETTING' && !ring.gemstones?.length),
  );
  const codes = applicable.map((step) => step.code);
  if (
    codes[0] !== 'PREPARE' ||
    codes.at(-1) !== 'FINISHING' ||
    (engravingRequired && !codes.includes('LASER_ENGRAVE')) ||
    (ring.standardSize !== ring.targetSize && !codes.includes('RESIZE')) ||
    (ring.gemstones?.length && !codes.includes('GEMSTONE_SETTING'))
  ) {
    throw new ConflictException(
      'Production route is missing required steps for this ring',
    );
  }
  return applicable;
}

export function readStepMaterials(
  snapshot: unknown,
): ProductionMaterialAllocation[] {
  if (
    !snapshot ||
    typeof snapshot !== 'object' ||
    !('materials' in snapshot) ||
    !Array.isArray(snapshot.materials)
  ) {
    throw new ConflictException('Work Order is missing its material snapshot');
  }
  const items: unknown[] = snapshot.materials;
  return items.map((item) => {
    if (
      !item ||
      typeof item !== 'object' ||
      !('allocationId' in item) ||
      typeof item.allocationId !== 'string' ||
      !('kind' in item) ||
      typeof item.kind !== 'string' ||
      !('quantity' in item) ||
      typeof item.quantity !== 'number' ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1
    ) {
      throw new ConflictException('Invalid Work Order material snapshot');
    }
    return {
      allocationId: item.allocationId,
      kind: item.kind,
      quantity: item.quantity,
      certifiedGemstoneId:
        'certifiedGemstoneId' in item &&
        typeof item.certifiedGemstoneId === 'string'
          ? item.certifiedGemstoneId
          : undefined,
    };
  });
}
