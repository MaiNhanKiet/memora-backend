import type { ClaimExecutionContext } from '@app/contracts';
import type { StoredQcEvidence } from '../../final-qc/application/final-qc-evidence.use-case';
import type {
  MaterialAllocationProof,
  WorkOrderPlanningRoute,
  AuthorizeLaserExecutionResponse,
  RecordLaserExecutionRequest,
  RecordLaserExecutionResponse,
} from '@app/contracts';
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
  PreviewProductionMaterialsRequest,
  ProductionMaterialPreview,
  ConsumeProductionMaterialsRequest,
  ListProductionAttemptMaterialsRequest,
  ListProductionAttemptMaterialsResponse,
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
  preview(
    request: PreviewProductionMaterialsRequest,
  ): Promise<ProductionMaterialPreview>;
  consume(
    request: ConsumeProductionMaterialsRequest,
  ): Promise<ProductionMaterialAllocations>;
  /** Plan C J-01. Read-only; a Commerce failure is an error, never an empty list. */
  listAttemptMaterials(
    request: ListProductionAttemptMaterialsRequest,
  ): Promise<ListProductionAttemptMaterialsResponse>;
}

/** Locked FINGERPRINT / SOUNDWAVE engraving written into the Production Package. */
export type PackageEngraving = Extract<
  LockedEngravingAsset,
  { kind: 'ENGRAVED' }
> & { readonly svgChecksum: string };

/** Engraving as stored; the use case adds the presigned `svgUrl` before it leaves the service. */
export type StoredEngraving = Omit<ProductionEngraving, 'svgUrl'> & {
  vectorAssetKey: string;
};

export type WorkOrderDetailRecord = Omit<ProductionWorkOrder, 'engraving'> & {
  engraving?: StoredEngraving;
};

/**
 * The jeweler's assigned detail. `originalPackage` comes without its engraving (the use case adds
 * the presigned one); `claimType` is internal and becomes part of `claimContext`.
 */
export type AssignedWorkOrderRecord = WorkOrderDetailRecord & {
  readonly claimType?: string;
  /** J-BE-05, internal: sizes the latest after-sales QC of this Work Order measured. */
  readonly claimQcSizes?: ClaimQcSizes;
  /** J-BE-08, internal: stored QC photos of qcRound and of the corrective source QC. */
  readonly qcEvidence?: {
    readonly round?: readonly StoredQcEvidence[];
    readonly source?: readonly StoredQcEvidence[];
  };
};

/** J-BE-05: ring sizes (Vietnamese ni, like targetSize) recorded by an after-sales QC. */
export interface ClaimQcSizes {
  readonly measuredSizeBefore?: number;
  readonly measuredSizeAfter?: number;
}

export interface JewelerAuthorization {
  requireEligible(userId: string, laser?: boolean): Promise<void>;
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
  laser?: {
    templateVariantId: string;
    materialId: string;
    personalizationType: 'FINGERPRINT' | 'SOUNDWAVE';
    machineCode: string;
    profileId: string;
    depthMeasurementRequired: boolean;
    maximumSafeDepthMm: number;
  };
}

export interface ProductionPreparation {
  orderId: string;
  lockId: string;
  packageId: string;
  attemptId: string;
  routeId: string;
  routeVersion: number;
  /** Requested Work Order id (the client requestId); set for the primary path only. */
  workOrderId?: string;
  existingWorkOrderId?: string;
  ring: ProductionOrderRing;
  steps: PlannedStep[];
  readonly claimWork?: {
    readonly claimId: string;
    readonly requiresMaterials: boolean;
    readonly workOrderNo?: string;
    readonly requestedSize?: number;
  };
}

export interface RemakePreparation extends Omit<
  ProductionPreparation,
  'attemptId'
> {
  sourceWorkOrderId: string;
  /** FP/SW only: the locked SVG and the checksum bound in the package at lock time. */
  readonly lockedLaserFile?: {
    readonly vectorAssetKey: string;
    readonly svgChecksum: string;
  };
}

export interface StepWork {
  orderId: string;
  ringItemId: string;
  attemptId: string;
  materials: ProductionMaterialAllocation[];
  /** Set when the Work Order belongs to a claim; there is then no Commerce order to check. */
  claim?: { id: string; status: string };
  completed?: WorkOrderStepResponse;
  readonly claimId?: string;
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
  findLaserAssetKey(workOrderId: string, jewelerId: string): Promise<string>;
  authorizeLaserExecution(
    workOrderId: string,
    stepId: string,
    jewelerId: string,
    svgChecksum: string,
  ): Promise<Omit<AuthorizeLaserExecutionResponse, 'svgUrl'>>;
  recordLaserExecution(
    request: RecordLaserExecutionRequest,
    jewelerId: string,
    svgChecksum: string,
  ): Promise<RecordLaserExecutionResponse>;
  getMaterialAllocationProof(
    attemptId: string,
  ): Promise<MaterialAllocationProof>;
  listPlanningRoutes(
    orderId: string,
    confirmationId: string,
    ring: ProductionOrderRing,
  ): Promise<WorkOrderPlanningRoute[]>;
  prepare(
    orderId: string,
    confirmationId: string,
    ring: ProductionOrderRing,
    routeId: string,
    managerId: string,
    engraving?: PackageEngraving,
    expectedRouteVersion?: number,
  ): Promise<ProductionPreparation>;
  /** Read-only twin of `prepare` for an original Work Order: nothing is created. */
  previewPrepare(
    orderId: string,
    confirmationId: string,
    ring: ProductionOrderRing,
    routeId: string,
    engraved: boolean,
  ): Promise<{
    lockId: string;
    routeVersion: number;
    steps: PlannedStep[];
    existingWorkOrderId?: string;
  }>;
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
    reason: string | undefined,
    expectedAssignment: string | null,
  ): Promise<WorkOrderAssignmentResponse>;
  list(
    jewelerId: string,
    status: string | undefined,
    page: number,
    limit: number,
  ): Promise<ListAssignedWorkOrdersResponse>;
  get(workOrderId: string, jewelerId: string): Promise<AssignedWorkOrderRecord>;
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
  prepareClaim(
    context: ClaimExecutionContext,
    ring: ProductionOrderRing,
    routeId: string,
    managerId: string,
  ): Promise<ProductionPreparation>;
  findClaimWorkOrder(
    workOrderId: string,
    jewelerId: string,
  ): Promise<string | undefined>;
  findCorrectionStartTarget(
    workOrderId: string,
    jewelerId: string,
  ): Promise<{
    orderId: string;
    finalConfirmationId: string;
    ringItemId: string;
    ringItemVersionId: string;
    started: boolean;
    handoverRecovery: boolean;
  } | null>;
  start(
    workOrderId: string,
    jewelerId: string,
    correctionAuthorized?: boolean,
  ): Promise<ProductionWorkOrder>;
  /** Queues the ORDER_IN_PRODUCTION customer notice (idempotent per order). */
  recordOrderInProduction(orderId: string): Promise<void>;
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
