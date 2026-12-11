import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type {
  CertifiedStoneDecision,
  MaterialIdentity,
  MaterialQuantityUnit,
  ProductionWriteOffItem,
  ProductionWriteOffMovement,
  ReplacementCertificate,
} from '../commerce/inventory.grpc';

export const PRODUCTION_PACKAGE = 'memora.production.v1';
export const PRODUCTION_SERVICE_NAME = 'ProductionService';

export interface ProductionVersionRef {
  ringItemId: string;
  ringItemVersionId: string;
}

export interface CreateProductionLockRequest {
  orderId: string;
  finalQuoteId: string;
  finalConfirmationId: string;
  items: ProductionVersionRef[];
  digest: string;
  invalidatedConfirmationIds?: string[];
}

export interface ProductionLockProof {
  lockId: string;
  orderId: string;
  finalConfirmationId: string;
  digest: string;
  items: ProductionVersionRef[];
}

export interface GetWorkOrderStartProofRequest {
  orderId: string;
  workOrderId: string;
}

export interface WorkOrderStartProof {
  orderId: string;
  workOrderId: string;
  lockId: string;
  finalConfirmationId: string;
  ringItemId: string;
  ringItemVersionId: string;
}

export interface CreateWorkOrderRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  routeId: string;
  claimId?: string;
  requestId?: string;
  expectedRouteVersion?: number;
  expectedPlanFingerprint?: string;
}

/** G08.1a. Read-only preview of CreateWorkOrder. */
export interface PreviewWorkOrderRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  routeId: string;
}

export interface PreviewMaterialLot {
  stockLotId: string;
  stockCode: string;
  kind: string;
  quantity: number;
}

export interface PreviewMaterialShortage {
  kind: string;
  referenceId: string;
  missing: number;
}

export interface WorkOrderPreview {
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
  routeId: string;
  routeVersion: number;
  lockId: string;
  finalConfirmationId: string;
  steps: WorkOrderPlanningRoute['steps'];
  lots: PreviewMaterialLot[];
  certifiedGemstoneIds: string[];
  shortages: PreviewMaterialShortage[];
  certifiedReady: boolean;
  existingWorkOrderId?: string;
  planFingerprint: string;
}

export interface AssignWorkOrderRequest {
  actor: VerifiedActor;
  workOrderId: string;
  jewelerUserId: string;
  reason?: string;
  expectedAssignmentId?: string;
  expectUnassigned?: boolean;
}

export interface WorkOrderAssignmentResponse {
  assignmentId: string;
  status: string;
  assignedAt: string;
}

export interface ListAssignedWorkOrdersRequest {
  actor: VerifiedActor;
  status?: string;
  page: number;
  limit: number;
}

export interface WorkOrderActorRequest {
  actor: VerifiedActor;
  workOrderId: string;
}

export const WORK_ORDER_STATUSES = [
  'PLANNED',
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
] as const;
export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

export interface ListManagedWorkOrdersRequest {
  actor: VerifiedActor;
  status?: WorkOrderStatus;
  jewelerId?: string;
  hasOpenIncident?: boolean;
  page: number;
  limit: number;
  orderId?: string;
  ringItemId?: string;
  productionAttemptId?: string;
}

export interface ManagedWorkOrderSummary {
  workOrderId: string;
  workOrderNo: string;
  orderId: string;
  ringItemId: string;
  attemptId: string;
  status: string;
  jewelerId?: string;
  activeAssignmentId?: string;
  openIncidentCount: number;
  createdAt: string;
  claimId?: string;
}

export interface ListManagedWorkOrdersResponse {
  items?: ManagedWorkOrderSummary[];
  page: number;
  limit: number;
  total: number;
}

export const PRODUCTION_INCIDENT_TYPES = [
  'MATERIAL_SHORTAGE',
  'TOLERANCE_FAIL',
  'OTHER',
] as const;
export type ProductionIncidentType = (typeof PRODUCTION_INCIDENT_TYPES)[number];

export interface ReportProductionExceptionRequest extends WorkOrderActorRequest {
  stepId: string;
  requestId: string;
  exceptionType: ProductionIncidentType;
  evidence: string;
}

export interface ReportProductionExceptionResponse {
  exceptionId: string;
  workOrderId: string;
  stepId: string;
  status: string;
  createdAt: string;
}

export interface ProductionIncident {
  exceptionId: string;
  stepId: string;
  exceptionType: string;
  status: string;
  evidence: string;
  createdAt: string;
  reportedBy?: string;
  reviewedBy?: string;
  resolvedAt?: string;
  resolution?: string;
  /** J-05c: RESOLVED and no other PENDING incident blocks the same step. */
  canContinue?: boolean;
}

export interface CompleteWorkOrderStepRequest {
  actor: VerifiedActor;
  workOrderId: string;
  stepId: string;
  result: string;
  note?: string;
}

export interface ProductionWorkStep {
  stepId: string;
  code: string;
  name: string;
  sequence: number;
  status: string;
  instructions?: string;
  blockedByIncident?: boolean;
  activeIncidentId?: string;
  /** Assigned (jeweler) detail only. */
  completedAt?: string;
  result?: string;
  note?: string;
  /** Set only when the signed-in jeweler completed the step. */
  completedByUserId?: string;
  /** LASER_ENGRAVE step of the assigned detail only. */
  laser?: ProductionWorkStepLaser;
  /** Assigned detail only: a material step completion was started but not finished. */
  completionPending?: boolean;
  /** Note of that pending completion; only when the signed-in jeweler started it. */
  pendingCompletionNote?: string;
  /**
   * J-BE-09 (assigned detail, with completionPending): the signed-in jeweler started this
   * completion and may resend it now, with pendingCompletionNote or with no note when absent.
   */
  canResumePendingCompletion?: boolean;
}

export interface ProductionWorkStepLaser {
  activeAuthorization?: ProductionLaserAuthorization;
  executions?: ProductionStepLaserExecution[];
}

export interface ProductionLaserAuthorization {
  authorizationId: string;
  expiresAt: string;
}

export interface ProductionStepLaserExecution {
  executionId: string;
  result: string;
  executedAt: string;
  measuredDepthMm?: number;
  depthMeasurementMethod?: string;
}

export interface ProductionWorkOrder {
  workOrderId: string;
  orderId: string;
  ringItemId: string;
  attemptId: string;
  lockId: string;
  packageId: string;
  status: string;
  attemptStatus: string;
  startedAt?: string;
  orderStatus?: string;
  steps?: ProductionWorkStep[];
  ringItemVersionId: string;
  templateVariantId: string;
  targetSize: number;
  gemstones?: ProductionWorkGemstone[];
  incidents?: ProductionIncident[];
  packageVersion?: number;
  routeId?: string;
  routeVersion?: number;
  jewelerId?: string;
  engraving?: ProductionEngraving;
  activeAssignmentId?: string;
  claimId?: string;
  workOrderNo?: string;
  /** Commerce order number from the production context; absent when Commerce does not answer. */
  orderNo?: string;
  templateName?: string;
  materialName?: string;
  /** NONE | FINGERPRINT | SOUNDWAVE from the locked Production Package snapshot. */
  personalizationPackage?: string;
  /**
   * J-BE-03: the template's primary catalog image (public CDN URL). thumbnailKind is always
   * CATALOG_REFERENCE: a reference picture, not the customer's final design.
   */
  thumbnailUrl?: string;
  thumbnailKind?: 'CATALOG_REFERENCE';
  workType?: ProductionWorkType;
  claimServiceCode?: string;
  currentStep?: ProductionWorkStep;
  progress?: ProductionWorkProgress;
  /** The signed-in jeweler's current assignment (assigned list and detail only). */
  assignmentId?: string;
  assignedAt?: string;
  /** J-05a (assigned detail only). */
  completedAt?: string;
  qcRound?: ProductionQcRound;
  /** J-02 (assigned detail only). */
  originalPackage?: ProductionOriginalPackage;
  /** J-04 (assigned detail of a CLAIM Work Order only). */
  claimContext?: ProductionClaimContext;
  /** J-BE-01 (assigned list and detail): PENDING incidents of this Work Order. */
  pendingIncidentCount?: number;
  /** J-BE-01 (assigned list and detail). */
  workState?: JewelerWorkState;
  /** J-BE-01, ENDED only. */
  endReason?: JewelerWorkEndReason;
  /** J-BE-02 (assigned detail of a REWORK or REMAKE Work Order). */
  correctiveContext?: ProductionCorrectiveContext;
}

export const JEWELER_WORK_STATES = [
  'TO_DO',
  'IN_PROGRESS',
  'BLOCKED',
  'AWAITING_QC',
  'QC_FAILED_AWAITING_DECISION',
  'ENDED',
] as const;
export type JewelerWorkState = (typeof JEWELER_WORK_STATES)[number];

export const JEWELER_WORK_END_REASONS = [
  'QC_PASSED',
  'REWORK_ISSUED',
  'REMAKE_ISSUED',
  'SCRAPPED',
  'CANCELLED',
] as const;
export type JewelerWorkEndReason = (typeof JEWELER_WORK_END_REASONS)[number];

export const QC_CHECKLIST_CRITERIA = [
  'design',
  'gemstone',
  'size',
  'finishing',
  'safety',
  'engraving',
] as const;

/**
 * J-BE-10: what a REWORK or REMAKE Work Order answers. QC: a QC result (FAIL, or the QC behind a
 * post-SCRAP REMAKE). HANDOVER_INCIDENT: a HANDOVER_DAMAGE_EXCEPTION decided on a handover
 * recovery after a QC PASS. UNKNOWN: the source could not be resolved (no ids are returned).
 */
export const CORRECTIVE_SOURCE_TYPES = [
  'QC',
  'HANDOVER_INCIDENT',
  'UNKNOWN',
] as const;
export type CorrectiveSourceType = (typeof CORRECTIVE_SOURCE_TYPES)[number];

/** J-BE-02 / J-BE-10: the source and the Manager's instruction behind a REWORK or REMAKE Work Order. */
export interface ProductionCorrectiveContext {
  kind: 'REWORK' | 'REMAKE';
  sourceType: CorrectiveSourceType;
  /** sourceType QC only. */
  sourceQcResultId?: string;
  /** sourceType HANDOVER_INCIDENT only: the production incident id and what was reported. */
  sourceIncidentId?: string;
  sourceIncidentReason?: string;
  sourceIncidentOccurredAt?: string;
  /** sourceType QC only: the source QC round. */
  sourceResult?: string;
  sourceInspectedAt?: string;
  sourceNotes?: string;
  sourceFailedCriteria?: string[];
  /** REWORK: the Manager's reason; REMAKE: the remake reason. */
  reason?: string;
  /** REWORK only: what to fix. */
  evidenceNote?: string;
  /** REWORK only: the step to redo. */
  reworkStepName?: string;
  /** J-BE-08, sourceType QC only: photos of the source QC round. */
  evidence?: ProductionQcEvidence[];
}

/** J-05a: the QC round the Work Order completion submitted; present once it is COMPLETED. */
export interface ProductionQcRound {
  attemptId: string;
  attemptNo: number;
  /** 1-based round among the QC results of the attempt (a REWORK reuses the attempt). */
  round: number;
  awaitingQc: boolean;
  qcResultId?: string;
  result?: string;
  inspectedAt?: string;
  /** J-BE-01/02: REWORK | REMAKE | SCRAP once the Manager decided a FAIL. */
  disposition?: string;
  /** J-BE-02 (detail only): the QC reviewer's notes. */
  notes?: string;
  /** J-BE-02 (detail only): checklist criteria that failed. */
  failedCriteria?: string[];
  /** J-BE-08 (detail only): the QC photos, 300 s presigned; absent when none or unavailable. */
  evidence?: ProductionQcEvidence[];
}

/** J-BE-08: one QC photo the Manager stored, readable through a short-lived URL. */
export interface ProductionQcEvidence {
  evidenceId: string;
  contentType: string;
  sizeBytes: number;
  /** Presigned GET URL, valid until expiresAt (300 s); read the Work Order again for a new one. */
  url: string;
  expiresAt: string;
}

export const ORIGINAL_PACKAGE_SOURCES = [
  'LOCK',
  'LATEST_COMPLETED_ATTEMPT',
] as const;
export type OriginalPackageSource = (typeof ORIGINAL_PACKAGE_SOURCES)[number];

/** J-02: the Production Package of the Work Order. */
export interface ProductionOriginalPackage {
  packageId: string;
  packageVersion: number;
  ringItemVersionId: string;
  lockId: string;
  source: OriginalPackageSource;
  /** NONE | FINGERPRINT | SOUNDWAVE */
  personalizationPackage: string;
  /** Presigned (300 s) svgUrl; absent for NONE rings. */
  engraving?: ProductionEngraving;
}

export const CLAIM_WORK_BLOCKERS = [
  'CLAIM_NOT_IN_RESOLUTION',
  'RING_NOT_HELD_BY_ME',
  'SERVICE_QUOTE_UNPAID',
  'SERVICE_QUOTE_STATUS_UNKNOWN',
] as const;
export type ClaimWorkBlocker = (typeof CLAIM_WORK_BLOCKERS)[number];

/** J-04: claim facts for the jeweler; never amounts. */
export interface ProductionClaimContext {
  claimType: string;
  serviceCode?: string;
  /** J-BE-05: the Manager's approved decision (e.g. WARRANTY_APPROVED) and its reason. */
  approvedDecisionCode?: string;
  approvedDecisionReason?: string;
  targetSize?: number;
  /** J-BE-05, resize only: the size of the ring's Production Package (Vietnamese ni). */
  originalSize?: number;
  /** J-BE-05: sizes the after-sales QC of this Work Order recorded (Vietnamese ni). */
  measuredSizeBefore?: number;
  measuredSizeAfter?: number;
  /** Holder type of the latest custody event; NONE before any. */
  custodyHolder: string;
  holderIsMe: boolean;
  /** Only while a paid service quote gates the work; absent when Commerce did not answer. */
  quotePaid?: boolean;
  blockers: ClaimWorkBlocker[];
}

/** J-01: materials of the Work Order's current production attempt. */
export interface WorkOrderMaterials {
  workOrderId: string;
  attemptId: string;
  materials: WorkOrderMaterialLine[];
  /** MATERIAL_SHORTAGE incidents of the Work Order, open and resolved. */
  shortageReports: ProductionIncident[];
}

/** J-BE-04: identity fields come from Commerce; quantityUnit is absent without an allocation. */
export interface WorkOrderMaterialLine extends MaterialIdentity {
  quantityUnit?: MaterialQuantityUnit;
  allocationId: string;
  kind: string;
  /** PLANNED (step snapshot of the attempt) or ADDITIONAL (allocated to the attempt later). */
  source: 'PLANNED' | 'ADDITIONAL';
  stepId?: string;
  stepCode?: string;
  plannedQuantity: number;
  allocatedQuantity: number;
  consumedQuantity: number;
  missingQuantity: number;
  allocationStatus?: string;
  certifiedGemstoneId?: string;
  gemstoneOptionId?: string;
}

/** J-03: the jeweler's own history (ACTIVE or ENDED assignments, last 90 days). */
export interface ListWorkOrderHistoryRequest {
  actor: VerifiedActor;
  page: number;
  limit: number;
}

export interface WorkOrderHistoryItem {
  workOrderId: string;
  workOrderNo: string;
  workType: ProductionWorkType;
  orderId: string;
  claimId?: string;
  ringItemId: string;
  attemptId: string;
  attemptNo: number;
  attemptType: string;
  /** The jeweler's latest assignment on the Work Order: ACTIVE or ENDED. */
  assignmentStatus: string;
  assignedAt: string;
  unassignedAt?: string;
  /** Only while the jeweler's assignment is ACTIVE. */
  status?: string;
  completedAt?: string;
  stepsCompletedByMe: number;
  /** J-BE-06: labels from the Commerce production context; absent when Commerce did not answer. */
  orderNo?: string;
  templateName?: string;
  materialName?: string;
  /**
   * J-BE-03: the template's primary catalog image (public CDN URL). thumbnailKind is always
   * CATALOG_REFERENCE: a reference picture, not the customer's final design.
   */
  thumbnailUrl?: string;
  thumbnailKind?: 'CATALOG_REFERENCE';
  /** J-BE-06: NONE | FINGERPRINT | SOUNDWAVE from the Work Order's Production Package. */
  personalizationPackage?: string;
  /** J-BE-06, CLAIM work only: the approved service code of the claim attempt. */
  claimServiceCode?: string;
  /**
   * J-BE-06: the latest QC of this Work Order the jeweler may see. Absent when it has not been
   * inspected yet or was inspected after the jeweler's assignment ended.
   */
  qcSummary?: WorkOrderHistoryQcSummary;
}

/** J-BE-06: same round numbering as the history detail qcRounds. */
export interface WorkOrderHistoryQcSummary {
  qcResultId: string;
  round: number;
  qcType: string;
  result: string;
  inspectedAt: string;
  disposition?: string;
}

export interface ListWorkOrderHistoryResponse {
  items: WorkOrderHistoryItem[];
  page: number;
  limit: number;
  total: number;
}

export interface WorkOrderHistoryAssignment {
  assignmentId: string;
  status: string;
  assignedAt: string;
  unassignedAt?: string;
}

export interface WorkOrderHistoryStep {
  stepId: string;
  code: string;
  name: string;
  sequence: number;
  completedAt: string;
  result?: string;
  note?: string;
}

export interface WorkOrderHistoryQcRound {
  qcResultId: string;
  round: number;
  qcType: string;
  result: string;
  disposition?: string;
  inspectedAt: string;
  /** J-BE-02: the reviewer's notes and the failed checklist criteria. */
  notes?: string;
  failedCriteria?: string[];
  /** J-BE-08: photos of this round, only for rounds inside the jeweler's history window. */
  evidence?: ProductionQcEvidence[];
}

export interface WorkOrderHistoryLink {
  workOrderId: string;
  workOrderNo: string;
  workType: ProductionWorkType;
  attemptId: string;
  attemptNo: number;
  relation: 'SOURCE' | 'FOLLOW_UP';
  createdAt: string;
  assignedToMe: boolean;
}

export interface WorkOrderHistoryDetail {
  workOrder: WorkOrderHistoryItem;
  parentAttemptId?: string;
  assignments: WorkOrderHistoryAssignment[];
  steps: WorkOrderHistoryStep[];
  qcRounds: WorkOrderHistoryQcRound[];
  lineage: WorkOrderHistoryLink[];
}

export type ProductionWorkType = 'SALES' | 'REWORK' | 'REMAKE' | 'CLAIM';

export interface ProductionWorkProgress {
  completed: number;
  total: number;
}

export interface ProductionEngravingPlacement {
  surfaceId: string;
  surfaceType: string;
  centerUMm?: number;
  centerAngleDeg?: number;
  centerVMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  segmentStartMs?: number;
  segmentEndMs?: number;
  waveStyle?: string;
}

export interface ProductionEngraving {
  sourceType: string;
  placement: ProductionEngravingPlacement;
  placementHash: string;
  mappingVersion: string;
  svgUrl: string;
}

export interface ProductionWorkGemstone {
  gemstoneOptionId: string;
  certifiedGemstoneId?: string;
  quantity: number;
}

export interface ListAssignedWorkOrdersResponse {
  items: ProductionWorkOrder[];
  page: number;
  limit: number;
  total: number;
}

export interface WorkOrderStepResponse {
  stepId: string;
  status: string;
  completedAt: string;
}

export const PRODUCTION_LOCK_SERVICE_NAME = 'ProductionLockService';

export interface GetProductionLockRequest {
  actor: VerifiedActor;
  orderId: string;
}

export interface ProductionLockDetail {
  orderId: string;
  lockId: string;
  lockVersion: number;
  status: string;
  lockedAt: string;
  finalConfirmationId: string;
  quoteId: string;
  items: ProductionVersionRef[];
  /** Only when status is NOT_LOCKED. */
  blockedReason?: 'CONFLICT' | 'RETRYING';
  blockedCode?: string;
}

export interface ProductionLockServiceClient {
  getProductionLock(
    request: GetProductionLockRequest,
    metadata?: Metadata,
  ): Observable<ProductionLockDetail>;
  createProductionLock(
    request: CreateProductionLockRequest,
    metadata?: Metadata,
  ): Observable<ProductionLockProof>;
  getWorkOrderStartProof(
    request: GetWorkOrderStartProofRequest,
    metadata?: Metadata,
  ): Observable<WorkOrderStartProof>;
}

export interface ProductionLockServiceHandler {
  getProductionLock(
    request: GetProductionLockRequest,
  ): Promise<ProductionLockDetail>;
  createProductionLock(
    request: CreateProductionLockRequest,
  ): Promise<ProductionLockProof>;
  getWorkOrderStartProof(
    request: GetWorkOrderStartProofRequest,
  ): Promise<WorkOrderStartProof>;
}

export const WORK_ORDERS_SERVICE_NAME = 'WorkOrdersService';

export interface GetMaterialAllocationProofRequest {
  attemptId: string;
}

export interface MaterialAllocationProof {
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
  lockId: string;
  finalConfirmationId: string;
  attemptId: string;
  openForAllocation: boolean;
}

export interface ListWorkOrderPlanningOptionsRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
}
export interface WorkOrderPlanningRoute {
  routeId: string;
  routeCode: string;
  name: string;
  version: number;
  steps: {
    code: string;
    name: string;
    sequenceNo: number;
    requiredSkills: { skillCode: string; minLevel: number }[];
    depthMeasurementRequired?: boolean;
  }[];
  eligibleJewelerIds: string[];
}
export interface ListWorkOrderPlanningOptionsResponse {
  routes: WorkOrderPlanningRoute[];
}
export interface AuthorizeLaserExecutionRequest {
  actor: VerifiedActor;
  workOrderId: string;
  stepId: string;
}
export interface AuthorizeLaserExecutionResponse {
  authorizationId: string;
  expiresAt: string;
  packageId: string;
  profileId: string;
  machineCode: string;
  svgUrl: string;
  depthMeasurementRequired: boolean;
}
export interface RecordLaserExecutionRequest {
  actor: VerifiedActor;
  workOrderId: string;
  authorizationId: string;
  result: string;
  machineCode?: string;
  evidence?: string;
  measuredDepthMm?: number;
  depthMeasurementMethod?: string;
}
export interface RecordLaserExecutionResponse {
  executionId: string;
  stepId: string;
  result: string;
  exceptionId?: string;
}

export interface WorkOrdersServiceClient {
  listWorkOrderPlanningOptions(
    request: ListWorkOrderPlanningOptionsRequest,
    metadata?: Metadata,
  ): Observable<ListWorkOrderPlanningOptionsResponse>;
  authorizeLaserExecution(
    request: AuthorizeLaserExecutionRequest,
    metadata?: Metadata,
  ): Observable<AuthorizeLaserExecutionResponse>;
  recordLaserExecution(
    request: RecordLaserExecutionRequest,
    metadata?: Metadata,
  ): Observable<RecordLaserExecutionResponse>;
  getMaterialAllocationProof(
    request: GetMaterialAllocationProofRequest,
    metadata?: Metadata,
  ): Observable<MaterialAllocationProof>;
  createWorkOrder(
    request: CreateWorkOrderRequest,
    metadata?: Metadata,
  ): Observable<ProductionWorkOrder>;
  previewWorkOrder(
    request: PreviewWorkOrderRequest,
    metadata?: Metadata,
  ): Observable<WorkOrderPreview>;
  assignWorkOrder(
    request: AssignWorkOrderRequest,
    metadata?: Metadata,
  ): Observable<WorkOrderAssignmentResponse>;
  listAssignedWorkOrders(
    request: ListAssignedWorkOrdersRequest,
    metadata?: Metadata,
  ): Observable<ListAssignedWorkOrdersResponse>;
  getAssignedWorkOrder(
    request: WorkOrderActorRequest,
    metadata?: Metadata,
  ): Observable<ProductionWorkOrder>;
  startWorkOrder(
    request: WorkOrderActorRequest,
    metadata?: Metadata,
  ): Observable<ProductionWorkOrder>;
  completeWorkOrderStep(
    request: CompleteWorkOrderStepRequest,
    metadata?: Metadata,
  ): Observable<WorkOrderStepResponse>;
  completeWorkOrder(
    request: WorkOrderActorRequest,
    metadata?: Metadata,
  ): Observable<ProductionWorkOrder>;
  listManagedWorkOrders(
    request: ListManagedWorkOrdersRequest,
    metadata?: Metadata,
  ): Observable<ListManagedWorkOrdersResponse>;
  getManagedWorkOrder(
    request: WorkOrderActorRequest,
    metadata?: Metadata,
  ): Observable<ProductionWorkOrder>;
  reportProductionException(
    request: ReportProductionExceptionRequest,
    metadata?: Metadata,
  ): Observable<ReportProductionExceptionResponse>;
  getAssignedWorkOrderMaterials(
    request: WorkOrderActorRequest,
    metadata?: Metadata,
  ): Observable<WorkOrderMaterials>;
  listWorkOrderHistory(
    request: ListWorkOrderHistoryRequest,
    metadata?: Metadata,
  ): Observable<ListWorkOrderHistoryResponse>;
  getWorkOrderHistory(
    request: WorkOrderActorRequest,
    metadata?: Metadata,
  ): Observable<WorkOrderHistoryDetail>;
}

export interface WorkOrdersServiceHandler {
  listWorkOrderPlanningOptions(
    request: ListWorkOrderPlanningOptionsRequest,
  ): Promise<ListWorkOrderPlanningOptionsResponse>;
  authorizeLaserExecution(
    request: AuthorizeLaserExecutionRequest,
  ): Promise<AuthorizeLaserExecutionResponse>;
  recordLaserExecution(
    request: RecordLaserExecutionRequest,
  ): Promise<RecordLaserExecutionResponse>;
  getMaterialAllocationProof(
    request: GetMaterialAllocationProofRequest,
  ): Promise<MaterialAllocationProof>;
  createWorkOrder(
    request: CreateWorkOrderRequest,
  ): Promise<ProductionWorkOrder>;
  previewWorkOrder(request: PreviewWorkOrderRequest): Promise<WorkOrderPreview>;
  assignWorkOrder(
    request: AssignWorkOrderRequest,
  ): Promise<WorkOrderAssignmentResponse>;
  listAssignedWorkOrders(
    request: ListAssignedWorkOrdersRequest,
  ): Promise<ListAssignedWorkOrdersResponse>;
  getAssignedWorkOrder(
    request: WorkOrderActorRequest,
  ): Promise<ProductionWorkOrder>;
  startWorkOrder(request: WorkOrderActorRequest): Promise<ProductionWorkOrder>;
  completeWorkOrderStep(
    request: CompleteWorkOrderStepRequest,
  ): Promise<WorkOrderStepResponse>;
  completeWorkOrder(
    request: WorkOrderActorRequest,
  ): Promise<ProductionWorkOrder>;
  listManagedWorkOrders(
    request: ListManagedWorkOrdersRequest,
  ): Promise<ListManagedWorkOrdersResponse>;
  getManagedWorkOrder(
    request: WorkOrderActorRequest,
  ): Promise<ProductionWorkOrder>;
  reportProductionException(
    request: ReportProductionExceptionRequest,
  ): Promise<ReportProductionExceptionResponse>;
  getAssignedWorkOrderMaterials(
    request: WorkOrderActorRequest,
  ): Promise<WorkOrderMaterials>;
  listWorkOrderHistory(
    request: ListWorkOrderHistoryRequest,
  ): Promise<ListWorkOrderHistoryResponse>;
  getWorkOrderHistory(
    request: WorkOrderActorRequest,
  ): Promise<WorkOrderHistoryDetail>;
}

export const FINAL_QC_QUEUE_STATUSES = [
  'AWAITING_QC',
  'AWAITING_DISPOSITION',
  'REWORK_IN_PROGRESS',
  'REMAKE_IN_PROGRESS',
  'SCRAP_PENDING',
  'SCRAPPED',
] as const;
export type FinalQcQueueStatus = (typeof FINAL_QC_QUEUE_STATUSES)[number];

export interface ListFinalQcQueueRequest {
  actor: VerifiedActor;
  orderId?: string;
  page: number;
  limit: number;
  status?: FinalQcQueueStatus;
}
export interface FinalQcQueueItem {
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
  attemptId: string;
  workOrderId: string;
  status?: FinalQcQueueStatus;
  qcResultId?: string;
  eligibleSteps?: FinalQcReworkStep[];
  workOrderStatus?: string;
  newAttemptId?: string;
  newWorkOrderId?: string;
  remakeReason?: string;
  scrapEligibleMaterials?: FinalQcScrapEligibleMaterial[];
  scrapDecision?: FinalQcScrapDecision;
  scrapExceptionId?: string;
  remakeStatus?:
    'AVAILABLE' | 'PENDING' | 'PLANNED' | 'REQUIRES_MATERIAL_DECISION';
  certifiedStones?: { sourceAllocationId: string; writtenOff: boolean }[];
  certifiedStoneDecisions?: CertifiedStoneDecision[];
  /** FINGERPRINT / SOUNDWAVE rings only: the locked artwork with a short-lived signed SVG URL. */
  engraving?: ProductionEngraving;
  /** FINGERPRINT / SOUNDWAVE rings only, once the laser step of the current attempt succeeded. */
  laserExecution?: FinalQcLaserExecution;
}

/** Laser run that completed the LASER_ENGRAVE step, with the limits locked in the package. */
export interface FinalQcLaserExecution {
  executionId: string;
  result: string;
  executedAt: string;
  measuredDepthMm?: number;
  depthMeasurementMethod?: string;
  expectedDepthMm?: number;
  depthToleranceMm?: number;
  machineCode?: string;
}

/** Stable Final QC error codes carried in the gRPC status message. */
export const FINAL_QC_ERROR_CODES = [
  'FINAL_QC_ENGRAVING_REQUIRED',
  'FINAL_QC_ENGRAVING_NOT_APPLICABLE',
  'FINAL_QC_ENGRAVING_REMAKE_ONLY',
] as const;
export type FinalQcErrorCode = (typeof FINAL_QC_ERROR_CODES)[number];

export interface ResolveScrapExceptionRequest {
  actor: VerifiedActor;
  exceptionId: string;
  decision: 'REMAKE';
  reason: string;
  certifiedStoneDecisions?: CertifiedStoneDecision[];
}

export interface ResolveScrapExceptionResponse {
  exceptionId: string;
  decision: 'REMAKE';
  sourceAttemptId: string;
  newAttemptId: string;
  workOrderId: string;
  workOrderStatus: string;
}

export interface ResumeProductionExceptionRequest {
  actor: VerifiedActor;
  exceptionId: string;
  decision: 'RESUME';
  reason: string;
  certifiedStoneDecisions?: never;
}

export interface ResumeProductionExceptionResponse {
  exceptionId: string;
  decision: 'RESUME';
  workOrderId: string;
  stepId: string;
  status: 'RESOLVED';
  resolvedAt: string;
}

export interface ResolveHandoverExceptionRequest {
  actor: VerifiedActor;
  exceptionId: string;
  decision: 'PROCEED' | 'REWORK';
  reason: string;
  requestId: string;
  stepId?: string;
  certifiedStoneDecisions?: never;
}
export interface ResolveHandoverExceptionResponse {
  exceptionId: string;
  decision: 'PROCEED' | 'REWORK';
  recoveryId: string;
  ringItemId: string;
  sourceAttemptId: string;
  workOrderId?: string;
  workOrderStatus?: string;
}

export type ResolveProductionExceptionRequest =
  | ResolveScrapExceptionRequest
  | ResumeProductionExceptionRequest
  | ResolveHandoverExceptionRequest;

export type ResolveProductionExceptionResponse =
  | ResolveScrapExceptionResponse
  | ResumeProductionExceptionResponse
  | ResolveHandoverExceptionResponse;
export interface FinalQcScrapEligibleMaterial extends ProductionWriteOffItem {
  kind: string;
  stepCode: string;
}
export interface FinalQcScrapDecision {
  reason: string;
  evidenceNote: string;
  materials: ProductionWriteOffItem[];
  decidedAt: string;
  completedAt?: string;
  writeOffs?: ProductionWriteOffMovement[];
}
export interface FinalQcReworkStep {
  stepId: string;
  code: string;
  name: string;
}
export interface ListFinalQcQueueResponse {
  items: FinalQcQueueItem[];
  page: number;
  limit: number;
  total: number;
}
export interface FinalQcChecklist {
  design: boolean;
  gemstone: boolean;
  size: boolean;
  finishing: boolean;
  safety: boolean;
  /** Required for FINGERPRINT / SOUNDWAVE rings, rejected for NONE rings and claim QC. */
  engraving?: boolean;
}
export interface RecordFinalQcRequest {
  actor: VerifiedActor;
  attemptId: string;
  result: string;
  checklist: FinalQcChecklist;
  notes?: string;
  workOrderId?: string;
  evidenceIds?: string[];
  claimId?: string;
  requestId?: string;
  measuredSizeBefore?: number;
  measuredSizeAfter?: number;
}
export interface RecordFinalQcResponse {
  qcResultId: string;
  result: string;
  orderStatus: string;
}
export type FinalQcDisposition = 'REWORK' | 'REMAKE' | 'SCRAP';

export interface ApplyFinalQcDispositionRequest {
  actor: VerifiedActor;
  qcResultId: string;
  disposition: FinalQcDisposition;
  stepId?: string;
  reason: string;
  evidenceNote?: string;
  materials?: ProductionWriteOffItem[];
}
export interface ApplyFinalQcDispositionResponse {
  qcResultId: string;
  disposition: FinalQcDisposition;
  attemptId: string;
  newAttemptId?: string;
  workOrderId: string;
  workOrderStatus: string;
  attemptStatus?: 'SCRAPPED';
  writeOffs?: ProductionWriteOffMovement[];
}
export interface GetOrderFinalQcProofRequest {
  orderId: string;
  finalConfirmationId: string;
  recoveryId?: string;
  purpose?: 'BEGIN_HANDOVER_RECOVERY';
}
export interface FinalQcProofItem {
  ringItemId: string;
  ringItemVersionId: string;
  qcResultId: string;
  replacementCertificates?: ReplacementCertificate[];
}
export interface GetOrderFinalQcProofResponse {
  ready: boolean;
  lockId?: string;
  items?: FinalQcProofItem[];
  recoveryId?: string;
  recoveryApproved?: boolean;
}
export interface CreateFinalQcEvidenceUploadsRequest {
  actor: VerifiedActor;
  attemptId: string;
  files: { contentType: string; sizeBytes: number }[];
}
export interface CreateFinalQcEvidenceUploadsResponse {
  uploads: {
    evidenceId: string;
    uploadUrl: string;
    uploadHeaders: Record<string, string>;
    expiresAt: string;
  }[];
}
export interface ListAttemptFinalQcResultsRequest {
  actor: VerifiedActor;
  attemptId: string;
}
export interface FinalQcEvidenceView {
  evidenceId: string;
  contentType: string;
  sizeBytes: number;
  url: string;
}
export interface AttemptFinalQcResult {
  qcResultId: string;
  workOrderId: string;
  result: string;
  checklist: FinalQcChecklist;
  notes?: string;
  inspectedAt: string;
  disposition?: string;
  evidence: FinalQcEvidenceView[];
  reworkEvidenceNote?: string;
}
export interface ListAttemptFinalQcResultsResponse {
  results: AttemptFinalQcResult[];
  /** FINGERPRINT / SOUNDWAVE rings only: the locked artwork with a short-lived signed SVG URL. */
  engraving?: ProductionEngraving;
  laserExecution?: FinalQcLaserExecution;
  /** Set when the attempt is claim work: results and evidence belong to that claim only. */
  claimId?: string;
}

export interface ProductionServiceHandler {
  createFinalQcEvidenceUploads(
    request: CreateFinalQcEvidenceUploadsRequest,
  ): Promise<CreateFinalQcEvidenceUploadsResponse>;
  listAttemptFinalQcResults(
    request: ListAttemptFinalQcResultsRequest,
  ): Promise<ListAttemptFinalQcResultsResponse>;
  listFinalQcQueue(
    request: ListFinalQcQueueRequest,
  ): Promise<ListFinalQcQueueResponse>;
  recordFinalQc(request: RecordFinalQcRequest): Promise<RecordFinalQcResponse>;
  applyFinalQcDisposition(
    request: ApplyFinalQcDispositionRequest,
  ): Promise<ApplyFinalQcDispositionResponse>;
  resolveProductionException(
    request: ResolveProductionExceptionRequest,
  ): Promise<ResolveProductionExceptionResponse>;
  getOrderFinalQcProof(
    request: GetOrderFinalQcProofRequest,
  ): Promise<GetOrderFinalQcProofResponse>;
}

export interface ProductionServiceClient {
  createFinalQcEvidenceUploads(
    request: CreateFinalQcEvidenceUploadsRequest,
    metadata?: Metadata,
  ): Observable<CreateFinalQcEvidenceUploadsResponse>;
  listAttemptFinalQcResults(
    request: ListAttemptFinalQcResultsRequest,
    metadata?: Metadata,
  ): Observable<ListAttemptFinalQcResultsResponse>;
  listFinalQcQueue(
    request: ListFinalQcQueueRequest,
    metadata?: Metadata,
  ): Observable<ListFinalQcQueueResponse>;
  recordFinalQc(
    request: RecordFinalQcRequest,
    metadata?: Metadata,
  ): Observable<RecordFinalQcResponse>;
  applyFinalQcDisposition(
    request: ApplyFinalQcDispositionRequest,
    metadata?: Metadata,
  ): Observable<ApplyFinalQcDispositionResponse>;
  resolveProductionException(
    request: ResolveProductionExceptionRequest,
    metadata?: Metadata,
  ): Observable<ResolveProductionExceptionResponse>;
  getOrderFinalQcProof(
    request: GetOrderFinalQcProofRequest,
    metadata?: Metadata,
  ): Observable<GetOrderFinalQcProofResponse>;
}

// PRODU-004/005/006/007/009/010/027/028: Manager production setup and reads.
export const PRODUCTION_SETUP_SERVICE_NAME = 'ProductionSetupService';

export const LASER_PROFILE_STATUSES = ['DRAFT', 'ACTIVE', 'INACTIVE'] as const;
export type LaserProfileStatus = (typeof LASER_PROFILE_STATUSES)[number];
export const LASER_PERSONALIZATION_TYPES = [
  'FINGERPRINT',
  'SOUNDWAVE',
] as const;
export type LaserPersonalizationType =
  (typeof LASER_PERSONALIZATION_TYPES)[number];

export interface GetProductionPackageRequest {
  actor: VerifiedActor;
  packageId: string;
}

export interface ProductionPackageWorkOrderRef {
  workOrderId: string;
  workOrderNo: string;
  status: string;
}

export interface ProductionPackageDetail {
  packageId: string;
  packageNo: string;
  ringItemId: string;
  designLockId: string;
  ringItemVersionId: string;
  templateVariantId: string;
  laserProcessProfileId?: string;
  effectiveWallThicknessMm?: number;
  maxSafeEngravingDepthMm?: number;
  expectedEngravingDepthMm?: number;
  depthToleranceMm?: number;
  /** JSON object text; the Gateway parses it. */
  laserProcessSnapshotJson?: string;
  placementSnapshotJson?: string;
  packageVersion: number;
  status: string;
  hasLaserSvg: boolean;
  hasLaserDxf: boolean;
  mappingVersion?: string;
  fileChecksum: string;
  generatedByUserId?: string;
  generatedAt: string;
  supersedesPackageId?: string;
  createdAt: string;
  workOrders: ProductionPackageWorkOrderRef[];
}

export interface LaserProfile {
  profileId: string;
  code: string;
  materialId: string;
  machineCode: string;
  personalizationType: string;
  powerPct?: number;
  speedMmS?: number;
  frequencyKhz?: number;
  passes: number;
  focusOffsetMm?: number;
  expectedDepthMm: number;
  depthToleranceMm?: number;
  versionNo: number;
  status: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  createdByUserId?: string;
  approvedByUserId?: string;
  approvedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ListLaserProfilesRequest {
  actor: VerifiedActor;
  code?: string;
  materialId?: string;
  machineCode?: string;
  personalizationType?: string;
  status?: string;
  page: number;
  limit: number;
}

export interface ListLaserProfilesResponse {
  items: LaserProfile[];
  page: number;
  limit: number;
  total: number;
}

export interface CreateLaserProfileRequest {
  actor: VerifiedActor;
  code: string;
  materialId: string;
  machineCode: string;
  personalizationType: string;
  powerPct?: number;
  speedMmS?: number;
  frequencyKhz?: number;
  passes?: number;
  focusOffsetMm?: number;
  expectedDepthMm: number;
  depthToleranceMm?: number;
}

export interface ApproveLaserProfileRequest {
  actor: VerifiedActor;
  profileId: string;
  expectedUpdatedAt?: string;
}

export interface RouteStepLaserBinding {
  templateVariantId: string;
  materialId: string;
  personalizationType: string;
  machineCode: string;
  laserProcessProfileId: string;
  depthMeasurementRequired: boolean;
  maximumSafeDepthMm: number;
}

export interface ProductionRouteSkill {
  skillCode: string;
  minLevel: number;
}

export interface ProductionRouteStepInput {
  code: string;
  name: string;
  sequenceNo: number;
  instructions?: string;
  requiredSkills: ProductionRouteSkill[];
  laserProfiles: RouteStepLaserBinding[];
}

export interface CreateProductionRouteVersionRequest {
  actor: VerifiedActor;
  ringTemplateId: string;
  routeCode: string;
  name: string;
  steps: ProductionRouteStepInput[];
  /** ACTIVE route id of this code the Manager reviewed; absent means none. */
  expectedActiveRouteId?: string;
}

export interface ListProductionRouteVersionsRequest {
  actor: VerifiedActor;
  ringTemplateId: string;
  routeCode?: string;
}

export interface ListProductionRouteVersionsResponse {
  routes: ProductionRouteVersion[];
}

export interface ProductionRouteVersion {
  routeId: string;
  ringTemplateId: string;
  routeCode: string;
  name: string;
  versionNo: number;
  status: string;
  effectiveFrom?: string;
  effectiveTo?: string;
  createdByUserId?: string;
  approvedByUserId?: string;
  createdAt: string;
  steps: ProductionRouteStepInput[];
  deactivatedRouteIds: string[];
}

export interface GetProductionDashboardRequest {
  actor: VerifiedActor;
}

export interface DashboardStatusCount {
  status: string;
  count: number;
}

export interface DashboardJewelerLoad {
  jewelerId: string;
  assigned: number;
  inProgress: number;
}

export interface ProductionDashboard {
  workOrdersByStatus: DashboardStatusCount[];
  completedToday: number;
  completedLast7Days: number;
  awaitingQc: number;
  /** Attempts awaiting QC whose latest earlier QC result failed. */
  awaitingQcRecheck: number;
  openExceptionsPending: number;
  openExceptionsApproved: number;
  jewelerLoad: DashboardJewelerLoad[];
  generatedAt: string;
}

export interface JewelerSkill {
  skillId: string;
  jewelerId: string;
  skillCode: string;
  level: number;
  active: boolean;
  verifiedByUserId?: string;
  verifiedAt?: string;
  expiresAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  /** True when active, verified and not expired (what assignment checks use). */
  effective: boolean;
}

export interface ListJewelerSkillsRequest {
  actor: VerifiedActor;
  jewelerId?: string;
  skillCode?: string;
  active?: boolean;
  effectiveOnly?: boolean;
  page: number;
  limit: number;
}

export interface ListJewelerSkillsResponse {
  items: JewelerSkill[];
  page: number;
  limit: number;
  total: number;
}

export interface UpsertJewelerSkillRequest {
  actor: VerifiedActor;
  jewelerId: string;
  skillCode: string;
  level: number;
  active?: boolean;
  /** PUT replaces the row: absent expiresAt / notes are stored as null. */
  expiresAt?: string;
  notes?: string;
  expectedUpdatedAt?: string;
}

export interface ProductionSetupServiceClient {
  getProductionPackage(
    request: GetProductionPackageRequest,
    metadata?: Metadata,
  ): Observable<ProductionPackageDetail>;
  listLaserProfiles(
    request: ListLaserProfilesRequest,
    metadata?: Metadata,
  ): Observable<ListLaserProfilesResponse>;
  createLaserProfile(
    request: CreateLaserProfileRequest,
    metadata?: Metadata,
  ): Observable<LaserProfile>;
  approveLaserProfile(
    request: ApproveLaserProfileRequest,
    metadata?: Metadata,
  ): Observable<LaserProfile>;
  createProductionRouteVersion(
    request: CreateProductionRouteVersionRequest,
    metadata?: Metadata,
  ): Observable<ProductionRouteVersion>;
  listProductionRouteVersions(
    request: ListProductionRouteVersionsRequest,
    metadata?: Metadata,
  ): Observable<ListProductionRouteVersionsResponse>;
  getProductionDashboard(
    request: GetProductionDashboardRequest,
    metadata?: Metadata,
  ): Observable<ProductionDashboard>;
  listJewelerSkills(
    request: ListJewelerSkillsRequest,
    metadata?: Metadata,
  ): Observable<ListJewelerSkillsResponse>;
  upsertJewelerSkill(
    request: UpsertJewelerSkillRequest,
    metadata?: Metadata,
  ): Observable<JewelerSkill>;
}

export interface ProductionSetupServiceHandler {
  getProductionPackage(
    request: GetProductionPackageRequest,
  ): Promise<ProductionPackageDetail>;
  listLaserProfiles(
    request: ListLaserProfilesRequest,
  ): Promise<ListLaserProfilesResponse>;
  createLaserProfile(request: CreateLaserProfileRequest): Promise<LaserProfile>;
  approveLaserProfile(
    request: ApproveLaserProfileRequest,
  ): Promise<LaserProfile>;
  createProductionRouteVersion(
    request: CreateProductionRouteVersionRequest,
  ): Promise<ProductionRouteVersion>;
  listProductionRouteVersions(
    request: ListProductionRouteVersionsRequest,
  ): Promise<ListProductionRouteVersionsResponse>;
  getProductionDashboard(
    request: GetProductionDashboardRequest,
  ): Promise<ProductionDashboard>;
  listJewelerSkills(
    request: ListJewelerSkillsRequest,
  ): Promise<ListJewelerSkillsResponse>;
  upsertJewelerSkill(request: UpsertJewelerSkillRequest): Promise<JewelerSkill>;
}
