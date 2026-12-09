import { applyDecorators, type Type } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiSuccessResponse } from '../../../../common/docs/api-success-response';
import {
  JewelerSkillDto,
  LaserProfileDto,
  ProductionDashboardDto,
  ProductionPackageDto,
  ProductionRouteVersionDto,
} from '../dto/production-setup.dto';

interface SetupDocOptions {
  summary: string;
  permission: 'PRODUCTION_PLAN' | 'PRODUCTION_ASSIGN';
  type: Type<unknown>;
  status?: number;
  paginated?: boolean;
  notFound?: string;
  conflict?: string;
  badRequest?: string;
}

function setupDocs(options: SetupDocOptions) {
  const decorators = [
    ApiBearerAuth(),
    ApiOperation({
      summary: options.summary,
      description: `Requires permission ${options.permission}.`,
    }),
    ApiSuccessResponse({
      type: options.type,
      status: options.status ?? 200,
      paginated: options.paginated,
      isArray: options.paginated,
    }),
    ApiBadRequestResponse({
      description: options.badRequest ?? 'Invalid input',
    }),
    ApiUnauthorizedResponse({ description: 'Authentication is required' }),
    ApiForbiddenResponse({
      description: `The ${options.permission} permission is missing`,
    }),
    ApiServiceUnavailableResponse({
      description: 'A service required for this request is unavailable',
    }),
  ];
  if (options.notFound) {
    decorators.push(ApiNotFoundResponse({ description: options.notFound }));
  }
  if (options.conflict) {
    decorators.push(ApiConflictResponse({ description: options.conflict }));
  }
  return applyDecorators(...decorators);
}

export function ApiGetProductionPackage() {
  return setupDocs({
    summary:
      '[PRODU-004] Read a production package (metadata only, no file links)',
    permission: 'PRODUCTION_PLAN',
    type: ProductionPackageDto,
    notFound: 'PRODUCTION_PACKAGE_NOT_FOUND',
  });
}

export function ApiListLaserProfiles() {
  return setupDocs({
    summary:
      '[PRODU-005] List laser profiles (code ascending, newest version first)',
    permission: 'PRODUCTION_PLAN',
    type: LaserProfileDto,
    paginated: true,
  });
}

export function ApiCreateLaserProfile() {
  return setupDocs({
    summary:
      '[PRODU-006] Create a DRAFT laser profile (next version of the code)',
    permission: 'PRODUCTION_PLAN',
    type: LaserProfileDto,
    status: 201,
    notFound: 'MATERIAL_NOT_FOUND',
    conflict:
      'LASER_PROFILE_CODE_CONFLICT: the code already belongs to another material/machine/type set',
  });
}

export function ApiApproveLaserProfile() {
  return setupDocs({
    summary:
      '[PRODU-007] Approve a DRAFT laser profile (becomes ACTIVE; older versions stay as they are)',
    permission: 'PRODUCTION_PLAN',
    type: LaserProfileDto,
    notFound: 'LASER_PROFILE_NOT_FOUND',
    conflict:
      'LASER_PROFILE_NOT_DRAFT: the profile is not a DRAFT. LASER_PROFILE_CHANGED: expectedUpdatedAt differs.',
  });
}

export function ApiCreateProductionRoute() {
  return setupDocs({
    summary:
      '[PRODU-009] Create a new ACTIVE production route version (previous ACTIVE version of the route code becomes INACTIVE)',
    permission: 'PRODUCTION_PLAN',
    type: ProductionRouteVersionDto,
    status: 201,
    badRequest:
      'PRODUCTION_ROUTE_INVALID: steps, skills or laser bindings are inconsistent',
    notFound: 'RING_TEMPLATE_NOT_FOUND (or MATERIAL_NOT_FOUND)',
    conflict:
      'PRODUCTION_ROUTE_CHANGED: the current ACTIVE version of this route code differs from expectedActiveRouteId. LASER_PROFILE_NOT_ACTIVE: a binding points to a profile that is not ACTIVE or does not match',
  });
}

export function ApiGetProductionDashboard() {
  return setupDocs({
    summary: '[PRODU-010] Production dashboard counters and jeweler load',
    permission: 'PRODUCTION_PLAN',
    type: ProductionDashboardDto,
  });
}

export function ApiListJewelerSkills() {
  return setupDocs({
    summary: '[PRODU-027] List jeweler skills',
    permission: 'PRODUCTION_ASSIGN',
    type: JewelerSkillDto,
    paginated: true,
  });
}

export function ApiUpsertJewelerSkill() {
  return setupDocs({
    summary:
      '[PRODU-028] Create or replace one skill of a jeweler (verified by the Manager now)',
    permission: 'PRODUCTION_ASSIGN',
    type: JewelerSkillDto,
    notFound: 'JEWELER_NOT_FOUND',
    conflict:
      'JEWELER_SKILL_CHANGED: with expectedUpdatedAt, the skill was changed or no longer exists (conditional update matched no row); without expectedUpdatedAt, the skill already exists (create only)',
  });
}
