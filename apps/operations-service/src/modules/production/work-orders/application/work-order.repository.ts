import type {
  CertifiedStoneDecision,
  ProductionMaterialAllocation,
  ProductionOrderRing,
  ProductionWorkOrder,
  ListAssignedWorkOrdersResponse,
  WorkOrderAssignmentResponse,
  WorkOrderStepResponse,
} from '@app/contracts';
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
  completed?: WorkOrderStepResponse;
}

export interface WorkOrderRepository {
  prepare(
    orderId: string,
    confirmationId: string,
    ring: ProductionOrderRing,
    routeId: string,
    managerId: string,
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
  get(workOrderId: string, jewelerId: string): Promise<ProductionWorkOrder>;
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
