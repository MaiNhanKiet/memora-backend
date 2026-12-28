import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { LaserProfile } from '@app/contracts';
import { Prisma } from '../../../../../generated/legacy/client';
import type { laser_process_profiles } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  LaserProfileFilters,
  LaserProfileRepository,
  NewLaserProfile,
} from '../application/laser-profile.repository';

export const LASER_PROFILE_NOT_FOUND = 'LASER_PROFILE_NOT_FOUND';
export const LASER_PROFILE_NOT_DRAFT = 'LASER_PROFILE_NOT_DRAFT';
export const LASER_PROFILE_CHANGED = 'LASER_PROFILE_CHANGED';
export const LASER_PROFILE_CODE_CONFLICT = 'LASER_PROFILE_CODE_CONFLICT';

function num(value: Prisma.Decimal | null): number | undefined {
  return value === null ? undefined : Number(value);
}

export function toLaserProfile(row: laser_process_profiles): LaserProfile {
  return {
    profileId: row.id,
    code: row.code,
    materialId: row.material_id,
    machineCode: row.machine_code ?? '',
    personalizationType: row.personalization_type,
    powerPct: num(row.power_pct),
    speedMmS: num(row.speed_mm_s),
    frequencyKhz: num(row.frequency_khz),
    passes: row.passes,
    focusOffsetMm: num(row.focus_offset_mm),
    expectedDepthMm: Number(row.expected_depth_mm),
    depthToleranceMm: num(row.depth_tolerance_mm),
    versionNo: row.version_no,
    status: row.status,
    effectiveFrom: row.effective_from?.toISOString(),
    effectiveTo: row.effective_to?.toISOString(),
    createdByUserId: row.created_by_user_id ?? undefined,
    approvedByUserId: row.approved_by_user_id ?? undefined,
    approvedAt: row.approved_at?.toISOString(),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

@Injectable()
export class PrismaLaserProfileRepository implements LaserProfileRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async list(filters: LaserProfileFilters) {
    const where: Prisma.laser_process_profilesWhereInput = {
      ...(filters.code && { code: filters.code }),
      ...(filters.materialId && { material_id: filters.materialId }),
      ...(filters.machineCode && { machine_code: filters.machineCode }),
      ...(filters.personalizationType && {
        personalization_type: filters.personalizationType,
      }),
      ...(filters.status && { status: filters.status }),
    };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.laser_process_profiles.findMany({
        where,
        orderBy: [{ code: 'asc' }, { version_no: 'desc' }],
        skip: (filters.page - 1) * filters.limit,
        take: filters.limit,
      }),
      this.prisma.laser_process_profiles.count({ where }),
    ]);
    return { items: rows.map(toLaserProfile), total };
  }

  async createDraft(input: NewLaserProfile): Promise<LaserProfile> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('laser-profile:' || ${input.code}, 0))`;
        const existing = await tx.laser_process_profiles.findMany({
          where: { code: input.code },
          orderBy: { version_no: 'desc' },
        });
        const latest = existing[0];
        if (
          latest &&
          (latest.material_id !== input.materialId ||
            latest.machine_code !== input.machineCode ||
            latest.personalization_type !== input.personalizationType)
        ) {
          throw new ConflictException(LASER_PROFILE_CODE_CONFLICT);
        }
        const row = await tx.laser_process_profiles.create({
          data: {
            code: input.code,
            material_id: input.materialId,
            machine_code: input.machineCode,
            personalization_type: input.personalizationType,
            power_pct: input.powerPct,
            speed_mm_s: input.speedMmS,
            frequency_khz: input.frequencyKhz,
            passes: input.passes,
            focus_offset_mm: input.focusOffsetMm,
            expected_depth_mm: input.expectedDepthMm,
            depth_tolerance_mm: input.depthToleranceMm,
            version_no: (latest?.version_no ?? 0) + 1,
            status: 'DRAFT',
            created_by_user_id: input.createdByUserId,
          },
        });
        return toLaserProfile(row);
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error))
        throw new ConflictException(LASER_PROFILE_CODE_CONFLICT);
      throw error;
    }
  }

  approve(input: {
    profileId: string;
    approvedByUserId: string;
    expectedUpdatedAt?: Date;
  }): Promise<LaserProfile> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM production.laser_process_profiles WHERE id = ${input.profileId}::uuid FOR UPDATE`;
      const row = await tx.laser_process_profiles.findUnique({
        where: { id: input.profileId },
      });
      if (!row) throw new NotFoundException(LASER_PROFILE_NOT_FOUND);
      if (
        input.expectedUpdatedAt &&
        row.updated_at.getTime() !== input.expectedUpdatedAt.getTime()
      ) {
        throw new ConflictException(LASER_PROFILE_CHANGED);
      }
      if (row.status !== 'DRAFT')
        throw new ConflictException(LASER_PROFILE_NOT_DRAFT);
      const now = new Date();
      const updated = await tx.laser_process_profiles.update({
        where: { id: row.id },
        data: {
          status: 'ACTIVE',
          approved_by_user_id: input.approvedByUserId,
          approved_at: now,
          effective_from: now,
          updated_at: now,
        },
      });
      return toLaserProfile(updated);
    });
  }
}
