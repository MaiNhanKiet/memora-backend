import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  LASER_PERSONALIZATION_TYPES,
  LASER_PROFILE_STATUSES,
  type CreateLaserProfileRequest,
  type ListLaserProfilesRequest,
} from '@app/contracts';
import type {
  LaserProfileFilters,
  NewLaserProfile,
} from './laser-profile.repository';

const CODE = /^[A-Z][A-Z0-9_]{0,79}$/;
const MACHINE = /^[a-zA-Z0-9_-]{1,80}$/;

function invalid(field: string): never {
  throw new BadRequestException(`Invalid laser profile ${field}`);
}

function optionalNumber(
  value: unknown,
  field: string,
  ok: (n: number) => boolean,
): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'number' || !Number.isFinite(value) || !ok(value))
    invalid(field);
  return value;
}

export function parseListFilters(
  request: ListLaserProfilesRequest,
): LaserProfileFilters {
  const { code, materialId, machineCode, personalizationType, status } =
    request;
  const { page, limit } = request;
  if (
    (code !== undefined && !CODE.test(code)) ||
    (materialId !== undefined && !isUUID(materialId)) ||
    (machineCode !== undefined && !MACHINE.test(machineCode)) ||
    (personalizationType !== undefined &&
      !(LASER_PERSONALIZATION_TYPES as readonly string[]).includes(
        personalizationType,
      )) ||
    (status !== undefined &&
      !(LASER_PROFILE_STATUSES as readonly string[]).includes(status)) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    !Number.isSafeInteger((page - 1) * limit)
  ) {
    throw new BadRequestException('Invalid laser profile filters');
  }
  return {
    code,
    materialId: materialId?.toLowerCase(),
    machineCode,
    personalizationType,
    status,
    page,
    limit,
  };
}

export function parseNewProfile(
  request: CreateLaserProfileRequest,
  createdByUserId: string,
): NewLaserProfile {
  const { code, materialId, machineCode, personalizationType } = request;
  if (typeof code !== 'string' || !CODE.test(code)) invalid('code');
  if (typeof materialId !== 'string' || !isUUID(materialId))
    invalid('materialId');
  if (typeof machineCode !== 'string' || !MACHINE.test(machineCode))
    invalid('machineCode');
  if (
    typeof personalizationType !== 'string' ||
    !(LASER_PERSONALIZATION_TYPES as readonly string[]).includes(
      personalizationType,
    )
  )
    invalid('personalizationType');
  const passes = request.passes ?? 1;
  if (!Number.isInteger(passes) || passes < 1 || passes > 1000)
    invalid('passes');
  const expectedDepthMm = optionalNumber(
    request.expectedDepthMm,
    'expectedDepthMm',
    (n) => n > 0 && n < 100000,
  );
  if (expectedDepthMm === undefined) invalid('expectedDepthMm');
  return {
    code,
    materialId: materialId.toLowerCase(),
    machineCode,
    personalizationType,
    powerPct: optionalNumber(
      request.powerPct,
      'powerPct',
      (n) => n >= 0 && n <= 100,
    ),
    speedMmS: optionalNumber(
      request.speedMmS,
      'speedMmS',
      (n) => n > 0 && n < 10_000_000,
    ),
    frequencyKhz: optionalNumber(
      request.frequencyKhz,
      'frequencyKhz',
      (n) => n > 0 && n < 10_000_000,
    ),
    passes,
    focusOffsetMm: optionalNumber(
      request.focusOffsetMm,
      'focusOffsetMm',
      (n) => Math.abs(n) < 100000,
    ),
    expectedDepthMm,
    depthToleranceMm: optionalNumber(
      request.depthToleranceMm,
      'depthToleranceMm',
      (n) => n >= 0 && n < 100000,
    ),
    createdByUserId,
  };
}
