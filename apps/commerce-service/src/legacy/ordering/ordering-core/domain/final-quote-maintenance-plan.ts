import { POLISHING_3Y_PLAN_CODE } from '@app/contracts';

export const MAINTENANCE_PLAN_COMPONENT = 'MAINTENANCE_PLAN';

export interface FinalQuoteMaintenancePlan {
  readonly planCode: string;
  readonly policyVersion: string;
  readonly coveredServices: readonly string[];
  readonly excludedServices: readonly string[];
  readonly maxCompletedBenefits: number;
  readonly periodMonths: number;
  readonly durationMonths?: number;
}

const LIFETIME_POLISHING_POLICY = {
  planCode: 'LIFETIME_POLISHING',
  policyVersion: 'LIFETIME_POLISHING_V1',
  coveredServices: [
    'STANDARD_CLEANING',
    'STANDARD_POLISHING',
    'LIGHT_SURFACE_REFINISHING',
  ],
  excludedServices: [
    'RESIZE',
    'ENGRAVING',
    'GEMSTONE_REPLACEMENT',
    'MAJOR_REPAIR',
  ],
  maxCompletedBenefits: 2,
  periodMonths: 12,
} satisfies FinalQuoteMaintenancePlan;

export const POLISHING_3Y_POLICY = {
  ...LIFETIME_POLISHING_POLICY,
  planCode: POLISHING_3Y_PLAN_CODE,
  policyVersion: 'POLISHING_3Y_V1',
  excludedServices: [
    'RESIZE',
    'ENGRAVING',
    'GEMSTONE_REPLACEMENT',
    'STONE_SETTING_REPAIR',
    'STRUCTURAL_REBUILD',
  ],
  durationMonths: 36,
} satisfies FinalQuoteMaintenancePlan;

export function findFinalQuoteMaintenancePolicy(
  planCode: string,
): FinalQuoteMaintenancePlan | undefined {
  switch (planCode) {
    case POLISHING_3Y_PLAN_CODE:
      return POLISHING_3Y_POLICY;
    case LIFETIME_POLISHING_POLICY.planCode:
      return LIFETIME_POLISHING_POLICY;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isStringList(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

export function readFinalQuoteMaintenancePlan(
  metadata: unknown,
): FinalQuoteMaintenancePlan | undefined {
  if (!isRecord(metadata) || !isRecord(metadata.maintenancePlan)) {
    return undefined;
  }
  const {
    planCode,
    policyVersion,
    coveredServices,
    excludedServices,
    maxCompletedBenefits,
    periodMonths,
    durationMonths,
  } = metadata.maintenancePlan;
  if (
    typeof planCode !== 'string' ||
    typeof policyVersion !== 'string' ||
    !isStringList(coveredServices) ||
    !isStringList(excludedServices) ||
    typeof maxCompletedBenefits !== 'number' ||
    !Number.isInteger(maxCompletedBenefits) ||
    maxCompletedBenefits <= 0 ||
    typeof periodMonths !== 'number' ||
    !Number.isInteger(periodMonths) ||
    periodMonths <= 0 ||
    (durationMonths !== undefined &&
      (typeof durationMonths !== 'number' ||
        !Number.isInteger(durationMonths) ||
        durationMonths <= 0))
  ) {
    return undefined;
  }
  return {
    planCode,
    policyVersion,
    coveredServices,
    excludedServices,
    maxCompletedBenefits,
    periodMonths,
    ...(durationMonths !== undefined && { durationMonths }),
  };
}
