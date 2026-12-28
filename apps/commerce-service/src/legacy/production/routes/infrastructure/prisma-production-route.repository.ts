import { ConflictException, Injectable } from '@nestjs/common';
import type { ProductionRouteVersion } from '@app/contracts';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type {
  NewRouteVersion,
  ProductionRouteRepository,
  ValidatedRouteStep,
} from '../application/production-route.repository';

export const PRODUCTION_ROUTE_CONFLICT = 'PRODUCTION_ROUTE_CONFLICT';
export const PRODUCTION_ROUTE_CHANGED = 'PRODUCTION_ROUTE_CHANGED';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'P2002'
  );
}

@Injectable()
export class PrismaProductionRouteRepository implements ProductionRouteRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async createVersion(input: NewRouteVersion): Promise<ProductionRouteVersion> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('production-route:' || ${input.ringTemplateId}::uuid::text, 0))`;
        const now = new Date();
        const previous = await tx.production_routes.findMany({
          where: {
            ring_template_id: input.ringTemplateId,
            route_code: input.routeCode,
            status: 'ACTIVE',
          },
          select: { id: true },
        });
        if (
          !activeRouteMatchesExpectation(
            previous.map(({ id }) => id),
            input.expectedActiveRouteId,
          )
        ) {
          throw new ConflictException(PRODUCTION_ROUTE_CHANGED);
        }
        if (input.profileIds.length) {
          const rows = await tx.laser_process_profiles.findMany({
            where: { id: { in: input.profileIds } },
          });
          input.verifyProfiles(
            rows.map((row) => ({
              id: row.id,
              materialId: row.material_id,
              machineCode: row.machine_code,
              personalizationType: row.personalization_type,
              expectedDepthMm: Number(row.expected_depth_mm),
              status: row.status,
              approvedAt: row.approved_at,
              effectiveFrom: row.effective_from,
              effectiveTo: row.effective_to,
            })),
            now,
          );
        }
        const latest = await tx.production_routes.aggregate({
          where: { ring_template_id: input.ringTemplateId },
          _max: { version_no: true },
        });
        const deactivatedRouteIds = previous.map(({ id }) => id);
        if (deactivatedRouteIds.length) {
          await tx.production_routes.updateMany({
            where: { id: { in: deactivatedRouteIds } },
            data: { status: 'INACTIVE', effective_to: now },
          });
        }
        const row = await tx.production_routes.create({
          data: {
            ring_template_id: input.ringTemplateId,
            route_code: input.routeCode,
            name: input.name,
            version_no: (latest._max.version_no ?? 0) + 1,
            status: 'ACTIVE',
            effective_from: now,
            steps_json: toStepsJson(input.steps),
            created_by_user_id: input.actorUserId,
            approved_by_user_id: input.actorUserId,
            created_at: now,
          },
        });
        return toRouteVersion(
          row,
          input.steps.map(({ requiredPermission: _p, ...step }) => step),
          deactivatedRouteIds,
        );
      });
    } catch (error: unknown) {
      if (isUniqueViolation(error))
        throw new ConflictException(PRODUCTION_ROUTE_CONFLICT);
      throw error;
    }
  }

  async listActiveVersions(
    ringTemplateId: string,
    routeCode?: string,
  ): Promise<ProductionRouteVersion[]> {
    const rows = await this.prisma.production_routes.findMany({
      where: {
        ring_template_id: ringTemplateId,
        status: 'ACTIVE',
        ...(routeCode !== undefined && { route_code: routeCode }),
      },
      orderBy: [{ route_code: 'asc' }, { version_no: 'desc' }],
    });
    return rows.map((row) =>
      toRouteVersion(row, fromStepsJson(row.steps_json), []),
    );
  }
}

/** The ACTIVE route of the code must be exactly the one the Manager reviewed. */
export function activeRouteMatchesExpectation(
  activeIds: string[],
  expectedActiveRouteId: string | null,
): boolean {
  if (expectedActiveRouteId === null) return activeIds.length === 0;
  return activeIds.includes(expectedActiveRouteId);
}

interface RouteRow {
  id: string;
  ring_template_id: string;
  route_code: string;
  name: string;
  version_no: number;
  status: string;
  effective_from: Date | null;
  effective_to: Date | null;
  created_by_user_id: string | null;
  approved_by_user_id: string | null;
  created_at: Date;
}

function toRouteVersion(
  row: RouteRow,
  steps: ProductionRouteVersion['steps'],
  deactivatedRouteIds: string[],
): ProductionRouteVersion {
  return {
    routeId: row.id,
    ringTemplateId: row.ring_template_id,
    routeCode: row.route_code,
    name: row.name,
    versionNo: row.version_no,
    status: row.status,
    effectiveFrom: row.effective_from?.toISOString(),
    effectiveTo: row.effective_to?.toISOString(),
    createdByUserId: row.created_by_user_id ?? undefined,
    approvedByUserId: row.approved_by_user_id ?? undefined,
    createdAt: row.created_at.toISOString(),
    steps,
    deactivatedRouteIds,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Reads steps_json (written by `toStepsJson`) back into the step contract. */
function fromStepsJson(value: unknown): ProductionRouteVersion['steps'] {
  if (!Array.isArray(value)) return [];
  const items: unknown[] = value;
  return items.filter(isRecord).map((item) => {
    const skills = Array.isArray(item.requiredSkills)
      ? (item.requiredSkills as unknown[]).filter(isRecord)
      : [];
    const bindings = Array.isArray(item.laserProfiles)
      ? (item.laserProfiles as unknown[]).filter(isRecord)
      : [];
    return {
      code: String(item.code),
      name: String(item.name),
      sequenceNo: Number(item.sequenceNo),
      ...(typeof item.instructions === 'string' && {
        instructions: item.instructions,
      }),
      requiredSkills: skills.map((skill) => ({
        skillCode: String(skill.skillCode),
        minLevel: Number(skill.minLevel),
      })),
      laserProfiles: bindings.map((binding) => ({
        templateVariantId: String(binding.templateVariantId),
        materialId: String(binding.materialId),
        personalizationType: String(binding.personalizationType),
        machineCode: String(binding.machineCode),
        laserProcessProfileId: String(binding.laserProcessProfileId),
        depthMeasurementRequired: binding.depthMeasurementRequired === true,
        maximumSafeDepthMm: Number(binding.maximumSafeDepthMm),
      })),
    };
  });
}

/** steps_json exactly as `resolveProductionSteps` reads it. */
function toStepsJson(steps: ValidatedRouteStep[]): Prisma.InputJsonArray {
  return steps.map((step) => ({
    code: step.code,
    name: step.name,
    sequenceNo: step.sequenceNo,
    ...(step.instructions !== undefined && { instructions: step.instructions }),
    requiredSkills: step.requiredSkills.map(({ skillCode, minLevel }) => ({
      skillCode,
      minLevel,
    })),
    ...(step.code === 'LASER_ENGRAVE' && {
      laserProfiles: step.laserProfiles.map((binding) => ({
        templateVariantId: binding.templateVariantId,
        materialId: binding.materialId,
        personalizationType: binding.personalizationType,
        machineCode: binding.machineCode,
        laserProcessProfileId: binding.laserProcessProfileId,
        depthMeasurementRequired: binding.depthMeasurementRequired,
        maximumSafeDepthMm: binding.maximumSafeDepthMm,
      })),
    }),
    requiredPermission: step.requiredPermission,
  }));
}
