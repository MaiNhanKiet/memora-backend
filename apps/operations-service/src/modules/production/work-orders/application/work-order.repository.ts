import type {
  CertifiedStoneDecision,
  ProductionMaterialAllocation,
  ProductionEngraving,
  ProductionOrderRing,
  ProductionWorkOrder,
  ProductionIncidentType,
  ListManagedWorkOrdersRequest,
  ListManagedWorkOrdersResponse,
  ListAssignedWorkOrdersResponse,
  WorkOrderAssignmentResponse,
  WorkOrderStepResponse,
} from '@app/contracts';
import type { LockedEngravingAsset } from '../../../personalization/placement/application/engraving-asset.port';
import type {
  AllocateProductionMaterialsRequest,
  ConsumeProductionMaterialsRequest,
  ProductionMaterialAllocations,
  WriteOffProductionMaterialsRequest,
  WriteOffProductionMaterialsResponse,
} from '@app/contracts';

export const WORK_ORDER_REPOSITORY = Symbol('WORK_ORDER_REPOSITORY');
export const PRODUCTION_MATERIALS = Symbol('PRODUCTION_MATERIALS');
export const JEWELER_AUTHORIZATION = Symbol('JEWELER_AUTHORIZATION');

export interface ProductionMaterials {
  writeOff(
    request: WriteOffProductionMaterialsRequest,
  ): Promise<WriteOffProductionMaterialsResponse>;
  allocate(
    request: AllocateProductionMaterialsRequest,
  ): Promise<ProductionMaterialAllocations>;
  consume(
    request: ConsumeProductionMaterialsRequest,
  ): Promise<ProductionMaterialAllocations>;
}

/** Locked FINGERPRINT / SOUNDWAVE engraving written into the Production Package. */
export type PackageEngraving = Extract<
  LockedEngravingAsset,
  { kind: 'ENGRAVED' }
>;

/** Engraving as stored; the use case adds the presigned `svgUrl` before it leaves the service. */
export type StoredEngraving = Omit<ProductionEngraving, 'svgUrl'> & {
  vectorAssetKey: string;
};

export type WorkOrderDetailRecord = Omit<ProductionWorkOrder, 'engraving'> & {
  engraving?: StoredEngraving;
};

export interface JewelerAuthorization {
  requireEligible(userId: string): Promise<void>;
}

export interface WorkSkill {
  skillCode: string;
  minLevel: number;
}

export interface PlannedStep {
  code: string;
  name: string;
  sequenceNo: number;
  instructions?: string;
  requiredSkills: WorkSkill[];
}

export interface ProductionPreparation {
  orderId: string;
  lockId: string;
  packageId: string;
  attemptId: string;
  routeId: string;
  routeVersion: number;
  ring: ProductionOrderRing;
  steps: PlannedStep[];
}

export interface RemakePreparation extends Omit<
  ProductionPreparation,
  'attemptId'
> {
  sourceWorkOrderId: string;
}

export interface StepWork {
  orderId: string;
  ringItemId: string;
  attemptId: string;
  materials: ProductionMaterialAllocation[];
  /** Set when the Work Order belongs to a claim; there is then no Commerce order to check. */
  claim?: { id: string; status: string };
  completed?: WorkOrderStepResponse;
}

export interface ProductionIncidentTarget {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly finalConfirmationId: string;
}

export interface ProductionIncidentRecord {
  readonly exceptionId: string;
  readonly workOrderId: string;
  readonly stepId: string;
  readonly exceptionType: string;
  readonly evidence: string;
  readonly status: string;
  readonly reportedBy: string;
  readonly reviewedBy?: string;
  readonly createdAt: string;
  readonly resolution?: string;
  readonly resolvedAt?: string;
}

export interface ReportIncident {
  readonly workOrderId: string;
  readonly stepId: string;
  readonly requestId: string;
  readonly exceptionType: ProductionIncidentType;
  readonly evidence: string;
  readonly jewelerId: string;
}

export interface ResolveIncident {
  readonly exceptionId: string;
  readonly workOrderId: string;
  readonly managerId: string;
  readonly reason: string;
}

export function matchesIncidentReport(
  existing: ProductionIncidentRecord,
  input: ReportIncident,
): boolean {
  return (
    existing.workOrderId === input.workOrderId &&
    existing.stepId === input.stepId &&
    existing.exceptionType === input.exceptionType &&
    existing.evidence === input.evidence &&
    existing.reportedBy === input.jewelerId
  );
}

export function matchesIncidentResolution(
  existing: ProductionIncidentRecord,
  input: ResolveIncident,
): boolean {
  return (
    existing.reviewedBy === input.managerId &&
    existing.resolution === input.reason
  );
}

export interface WorkOrderRepository {
  prepare(
    orderId: string,
    confirmationId: string,
    ring: ProductionOrderRing,
    routeId: string,
    managerId: string,
    engraving?: PackageEngraving,
  ): Promise<ProductionPreparation>;
  prepareRemake(
    orderId: string,
    confirmationId: string,
    sourceAttemptId: string,
    ring: ProductionOrderRing,
  ): Promise<RemakePreparation>;
  plan(
    input: ProductionPreparation,
    materials: ProductionMaterialAllocation[],
    managerId: string,
    remakeQcResultId?: string,
    acceptedStones?: CertifiedStoneDecision[],
  ): Promise<ProductionWorkOrder>;
  assign(
    workOrderId: string,
    jewelerId: string,
    managerId: string,
    reason?: string,
  ): Promise<WorkOrderAssignmentResponse>;
  list(
    jewelerId: string,
    status: string | undefined,
    page: number,
    limit: number,
  ): Promise<ListAssignedWorkOrdersResponse>;
  get(workOrderId: string, jewelerId: string): Promise<WorkOrderDetailRecord>;
  listManaged(
    filters: Omit<ListManagedWorkOrdersRequest, 'actor'>,
  ): Promise<ListManagedWorkOrdersResponse>;
  getManaged(workOrderId: string): Promise<WorkOrderDetailRecord>;
  getIncidentTarget(
    workOrderId: string,
    jewelerId?: string,
  ): Promise<ProductionIncidentTarget>;
  findIncident(exceptionId: string): Promise<ProductionIncidentRecord | null>;
  reportIncident(
    input: ReportIncident,
    target: ProductionIncidentTarget,
  ): Promise<ProductionIncidentRecord>;
  resolveIncident(
    input: ResolveIncident,
    target: ProductionIncidentTarget,
  ): Promise<ProductionIncidentRecord>;
  /** The claim of a Work Order assigned to this jeweler, or null for a sales Work Order. */
  findClaimWorkOrder(
    workOrderId: string,
    jewelerId: string,
  ): Promise<{ id: string; status: string } | null>;
  findCorrectionStartTarget(
    workOrderId: string,
    jewelerId: string,
  ): Promise<{
    orderId: string;
    finalConfirmationId: string;
    ringItemId: string;
    ringItemVersionId: string;
    started: boolean;
  } | null>;
  start(
    workOrderId: string,
    jewelerId: string,
    correctionAuthorized?: boolean,
  ): Promise<ProductionWorkOrder>;
  getStep(
    workOrderId: string,
    stepId: string,
    jewelerId: string,
    notes?: string,
  ): Promise<StepWork>;
  beginMaterialStepCompletion(
    workOrderId: string,
    stepId: string,
    jewelerId: string,
    notes?: string,
  ): Promise<StepWork & { firstAttempt?: boolean }>;
  releaseRejectedMaterialStepCompletion(
    workOrderId: string,
    stepId: string,
    jewelerId: string,
    notes?: string,
  ): Promise<void>;
  completeStep(
    workOrderId: string,
    stepId: string,
    jewelerId: string,
    notes?: string,
  ): Promise<WorkOrderStepResponse>;
  complete(
    workOrderId: string,
    jewelerId: string,
  ): Promise<ProductionWorkOrder>;
}
