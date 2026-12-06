import { ConflictException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { ProductionOrderRing } from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';

export interface LaserRouteBinding {
  templateVariantId: string;
  materialId: string;
  personalizationType: 'FINGERPRINT' | 'SOUNDWAVE';
  machineCode: string;
  profileId: string;
  depthMeasurementRequired: boolean;
  maximumSafeDepthMm: number;
}

export interface LockedLaserBinding extends LaserRouteBinding {
  profileVersion: number;
  expectedDepthMm: number;
  depthToleranceMm: number;
  svgChecksum: string;
}

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function getRouteBinding(value: unknown): LaserRouteBinding | undefined {
  if (
    !object(value) ||
    typeof value.templateVariantId !== 'string' ||
    !isUUID(value.templateVariantId) ||
    typeof value.materialId !== 'string' ||
    !isUUID(value.materialId) ||
    (value.personalizationType !== 'FINGERPRINT' &&
      value.personalizationType !== 'SOUNDWAVE') ||
    typeof value.machineCode !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(value.machineCode) ||
    typeof value.laserProcessProfileId !== 'string' ||
    !isUUID(value.laserProcessProfileId) ||
    typeof value.depthMeasurementRequired !== 'boolean' ||
    typeof value.maximumSafeDepthMm !== 'number' ||
    !Number.isFinite(value.maximumSafeDepthMm) ||
    value.maximumSafeDepthMm <= 0
  )
    return undefined;
  return {
    templateVariantId: value.templateVariantId,
    materialId: value.materialId,
    personalizationType: value.personalizationType,
    machineCode: value.machineCode,
    profileId: value.laserProcessProfileId,
    depthMeasurementRequired: value.depthMeasurementRequired,
    maximumSafeDepthMm: value.maximumSafeDepthMm,
  };
}

export function readLaserRouteBinding(
  value: unknown,
  ring: ProductionOrderRing,
): LaserRouteBinding {
  if (!Array.isArray(value) || !ring.materialId)
    throw new ConflictException('Laser route configuration is missing');
  const candidates = (value as unknown[])
    .map(getRouteBinding)
    .filter(
      (candidate) =>
        candidate &&
        candidate.templateVariantId === ring.templateVariantId &&
        candidate.materialId === ring.materialId &&
        candidate.personalizationType === ring.personalizationPackage,
    );
  if (candidates.length !== 1 || !candidates[0])
    throw new ConflictException(
      'Laser route must specify one approved machine and profile for the locked variant',
    );
  return candidates[0];
}

export async function verifyLaserProfile(
  tx: Prisma.TransactionClient,
  binding: LaserRouteBinding,
  personalizationPackage: string | undefined,
  now: Date,
) {
  const profile = await tx.laser_process_profiles.findFirst({
    where: {
      id: binding.profileId,
      material_id: binding.materialId,
      machine_code: binding.machineCode,
      personalization_type: personalizationPackage,
      status: 'ACTIVE',
      approved_at: { not: null },
      AND: [
        { OR: [{ effective_from: null }, { effective_from: { lte: now } }] },
        { OR: [{ effective_to: null }, { effective_to: { gt: now } }] },
      ],
    },
  });
  if (!profile || binding.personalizationType !== personalizationPackage) {
    throw new ConflictException(
      'An approved Laser Profile is required for the locked ring',
    );
  }
  const expectedDepthMm = Number(profile.expected_depth_mm);
  const depthToleranceMm = Number(profile.depth_tolerance_mm ?? 0);
  if (expectedDepthMm > binding.maximumSafeDepthMm) {
    throw new ConflictException(
      'Laser Profile exceeds the approved limit for the locked variant',
    );
  }
  return {
    profileVersion: profile.version_no,
    expectedDepthMm,
    depthToleranceMm,
  };
}

export function storedLaserBinding(value: unknown): LockedLaserBinding {
  if (!object(value))
    throw new ConflictException(
      'Production Package has no laser configuration',
    );
  const fields = getRouteBinding({
    ...value,
    laserProcessProfileId: value.profileId,
  });
  if (
    !fields ||
    typeof value.profileVersion !== 'number' ||
    typeof value.expectedDepthMm !== 'number' ||
    typeof value.depthToleranceMm !== 'number' ||
    typeof value.svgChecksum !== 'string' ||
    !/^[a-f0-9]{64}$/.test(value.svgChecksum)
  ) {
    throw new ConflictException(
      'Production Package has no valid laser configuration',
    );
  }
  return {
    ...fields,
    profileVersion: value.profileVersion,
    expectedDepthMm: value.expectedDepthMm,
    depthToleranceMm: value.depthToleranceMm,
    svgChecksum: value.svgChecksum,
  };
}
