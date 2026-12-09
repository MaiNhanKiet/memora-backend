import type {
  CreateProductionRouteVersionRequest,
  ProductionRouteVersion,
  RouteStepLaserBinding,
} from '@app/contracts';

export const PRODUCTION_ROUTE_REPOSITORY = Symbol(
  'PRODUCTION_ROUTE_REPOSITORY',
);
export const PRODUCTION_ROUTE_CATALOG = Symbol('PRODUCTION_ROUTE_CATALOG');

export type ValidatedRouteStep =
  CreateProductionRouteVersionRequest['steps'][number] & {
    requiredPermission: 'LASER_OPERATE' | 'PRODUCTION_STEP_EXECUTE';
  };

export interface RouteLaserProfileRow {
  id: string;
  materialId: string;
  machineCode: string | null;
  personalizationType: string;
  expectedDepthMm: number;
  status: string;
  approvedAt: Date | null;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
}

export interface NewRouteVersion {
  ringTemplateId: string;
  routeCode: string;
  name: string;
  steps: ValidatedRouteStep[];
  /** ACTIVE route id of this code the Manager reviewed; null when none was active. */
  expectedActiveRouteId: string | null;
  actorUserId: string;
  /** Runs inside the locked transaction against the freshly read profiles. */
  verifyProfiles: (profiles: RouteLaserProfileRow[], now: Date) => void;
  profileIds: string[];
}

export interface ProductionRouteRepository {
  createVersion(input: NewRouteVersion): Promise<ProductionRouteVersion>;
  listActiveVersions(
    ringTemplateId: string,
    routeCode?: string,
  ): Promise<ProductionRouteVersion[]>;
}

export interface TemplateVariantInfo {
  id: string;
  materialId: string;
}

/** Commerce catalog: the ring template and its variants. */
export interface ProductionRouteCatalog {
  assertTemplateExists(
    actor: CreateProductionRouteVersionRequest['actor'],
    templateId: string,
  ): Promise<void>;
  listVariants(templateId: string): Promise<TemplateVariantInfo[]>;
}

export type { RouteStepLaserBinding };
