// gRPC contracts of the V3 work orders, mirrors proto/production/v1/production.proto. `false`, 0 and an empty list are not on the wire.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogAssetLink, CatalogIssue } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';
import type { DesignType } from '../design/design.grpc';
import type {
  OrderComponentType,
  RingEngravingStatus,
  RingItemStatus,
} from '../ordering/ordering.grpc';
import type { PricedEngravingType } from '../pricing/pricing.grpc';

export const PRODUCTION_PACKAGE = 'memora.production.v1';
export const WORK_ORDER_STAFF_SERVICE_NAME = 'WorkOrderStaffService';
export const JEWELER_WORK_SERVICE_NAME = 'JewelerWorkService';

export const RING_WORK_TYPES = ['PRODUCTION', 'REWORK', 'WARRANTY'] as const;
export type RingWorkType = (typeof RING_WORK_TYPES)[number];

export const WORK_ORDER_STATES = [
  'ASSIGNED',
  'IN_PROGRESS',
  'PENDING_QC',
  'COMPLETED',
  'CANCELLED',
] as const;
export type WorkOrderState = (typeof WORK_ORDER_STATES)[number];

export const QC_RESULTS = ['PASSED', 'FAILED'] as const;
export type QcResult = (typeof QC_RESULTS)[number];

export const WORK_ORDER_LIMITS = {
  INSTRUCTIONS_LENGTH: 1000,
  /** What a person writes about an issue, a check or a delay. */
  NOTE_LENGTH: 500,
  SEARCH_LENGTH: 100,
} as const;

/** What keeps a ring from being made, in the details of an error and in the list of rings. */
export const RING_BLOCK_CODES = {
  PART_MISSING: 'PART_MISSING',
  /** The part is held in a lot that is blocked. */
  PART_LOT_BLOCKED: 'PART_LOT_BLOCKED',
  /** Held, and the Jeweler did not receive it yet. Only while a ring is made. */
  PART_NOT_RECEIVED: 'PART_NOT_RECEIVED',
  WORKSHOP_BLANK_NOT_ORDERED: 'WORKSHOP_BLANK_NOT_ORDERED',
  /** Ordered, and not received and checked yet. */
  WORKSHOP_BLANK_NOT_READY: 'WORKSHOP_BLANK_NOT_READY',
  ENGRAVING_NOT_CONFIRMED: 'ENGRAVING_NOT_CONFIRMED',
} as const;

export const WORK_ORDER_REASONS = {
  /** 404: also for a work order of another Jeweler. */
  NOT_FOUND: 'WORK_ORDER_NOT_FOUND',
  RING_NOT_FOUND: 'WORK_ORDER_RING_NOT_FOUND',
  /** 400 with details. */
  DATA_INVALID: 'WORK_ORDER_DATA_INVALID',
  /** 412 with details: every RING_BLOCK_CODES of the ring. */
  RING_NOT_READY: 'WORK_ORDER_RING_NOT_READY',
  /** 409: the ring has an open work order. */
  ALREADY_OPEN: 'WORK_ORDER_ALREADY_OPEN',
  /** 409: the order is not being made, or the ring is done. */
  RING_NOT_WAITING: 'WORK_ORDER_RING_NOT_WAITING',
  /** 409: not an active user with the role JEWELER. */
  JEWELER_NOT_AVAILABLE: 'WORK_ORDER_JEWELER_NOT_AVAILABLE',
  /** 409: it was changed in the meantime, or this is not possible in its state. */
  STATE_CHANGED: 'WORK_ORDER_STATE_CHANGED',
  /** 409: a Manager has to resolve the issue first. */
  ISSUE_OPEN: 'WORK_ORDER_ISSUE_OPEN',
  /** 409 */
  NO_ISSUE: 'WORK_ORDER_NO_ISSUE',
  /** 412 with details: the parts that are missing or were not received. */
  PARTS_MISSING: 'WORK_ORDER_PARTS_MISSING',
  /** 412 with details: `message` of PROMISED_DATE is the day the customer was told. */
  DELAY_REASON_REQUIRED: 'WORK_ORDER_DELAY_REASON_REQUIRED',
  /** 403: nobody checks their own work. */
  OWN_WORK: 'WORK_ORDER_OWN_WORK',
  /** 503: who is a Jeweler cannot be asked now. */
  STAFF_UNAVAILABLE: 'STAFF_UNAVAILABLE',
} as const;

/** Code of the only detail of DELAY_REASON_REQUIRED. */
export const PROMISED_DATE = 'PROMISED_DATE';

/** LOST: the parcel is gone. REFUSED: the customer did not take the ring. */
export const REWORK_REASONS = ['LOST', 'REFUSED'] as const;
export type ReworkReason = (typeof REWORK_REASONS)[number];

export interface ProductionPerson {
  userId: string;
  fullName: string;
}

export interface MadeRing {
  designType: DesignType;
  templateName: string;
  materialName: string;
  ringSizeCode: string;
  weightG?: number;
  model?: CatalogAssetLink;
}

export interface RingToMakeListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
}

export interface RingToMake {
  ringItemId: string;
  itemNo: number;
  orderId: string;
  orderCode: string;
  depositPaidAt: string;
  ring: MadeRing;
  /** `YYYY-MM-DD`: the day the customer was told. Only for a ring with a quote. */
  promisedDate?: string;
  ready?: boolean;
  /** It was finished once and came back. */
  isRework?: boolean;
  /** What the Manager wrote then. */
  reworkNote?: string;
  blocks?: CatalogIssue[];
  /** Who reviewed the design, or has the least to do. Absent: nobody is there. */
  suggestedJewelerUserId?: string;
  /** `YYYY-MM-DD`: the day the customer was told. Absent: none, or it is over. */
  suggestedDueDate?: string;
}

export interface JewelerListRequest {
  actor: VerifiedActor;
}

export interface JewelerLoad extends ProductionPerson {
  assigned?: number;
  inProgress?: number;
  pendingQc?: number;
}

export interface JewelerListResponse {
  items?: JewelerLoad[];
}

export interface WorkOrderAssignRequest {
  actor: VerifiedActor;
  ringItemId: string;
  jewelerUserId: string;
  dueDate?: string;
  instructions?: string;
  delayReason?: string;
}

export interface WorkOrderRequest {
  actor: VerifiedActor;
  workOrderId: string;
}

export interface WorkOrderChangeRequest extends WorkOrderRequest {
  jewelerUserId?: string;
  dueDate?: string;
  /** Empty: removes them. */
  instructions?: string;
  delayReason?: string;
}

export interface WorkOrderNoteRequest extends WorkOrderRequest {
  note?: string;
}

export interface WorkOrderListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  status?: WorkOrderState;
  jewelerUserId?: string;
  overdue?: boolean;
  search?: string;
}

export interface OwnWorkOrderListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  status?: WorkOrderState;
}

export interface WorkOrderSummary {
  workOrderId: string;
  workOrderCode: string;
  workType: RingWorkType;
  status: WorkOrderState;
  /** Staff only. */
  orderId?: string;
  orderCode: string;
  ringItemId: string;
  itemNo: number;
  ring: MadeRing;
  jeweler: ProductionPerson;
  dueDate?: string;
  late?: boolean;
  issueNote?: string;
  failedChecks?: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  updatedAt: string;
  /** Staff only. */
  promisedDate?: string;
  /** WARRANTY: the claim it repairs. */
  claimCode?: string;
  /** Staff only. */
  claimId?: string;
  /** Staff only: the open one of the ring. */
  workshopBlankId?: string;
  /** REWORK: why the ring is made again. */
  reworkReason?: ReworkReason;
  /** WARRANTY: the ring is made again, not repaired. */
  isExchange?: boolean;
}

export interface WorkOrderAllocation {
  allocationId: string;
  lotCode: string;
  quantity: number;
  status: 'RESERVED' | 'ISSUED';
  lotBlocked?: boolean;
}

export interface WorkOrderPart {
  componentId: string;
  componentType: OrderComponentType;
  sku?: string;
  name?: string;
  positionCode?: string;
  quantity: number;
  allocations?: WorkOrderAllocation[];
  workshopBlank?: {
    status: 'ORDERED' | 'QC_PASSED' | 'ISSUED';
    cadReference?: string;
    /** Staff only. */
    supplierName?: string;
  };
}

export interface WorkOrderEngraving {
  engravingId: string;
  engravingType: PricedEngravingType;
  zoneCode: string;
  status: RingEngravingStatus;
  text?: string;
  font?: string;
  heightMm?: number;
  style?: string;
  artwork?: CatalogAssetLink;
}

export interface ApprovedSpec {
  weightG: number;
  bandWidthMm: number;
  bandThicknessMm: number;
  faceWidthMm?: number;
}

/** The last two are absent for a ring without stones or without an engraving. */
export interface QcChecklist {
  size?: boolean;
  material?: boolean;
  surface?: boolean;
  stones?: boolean;
  engraving?: boolean;
}

export interface QcCheck {
  checkId: string;
  result: QcResult;
  checklist: QcChecklist;
  note?: string;
  checkedBy: ProductionPerson;
  checkedAt: string;
}

export interface WorkOrderDetail {
  summary: WorkOrderSummary;
  instructions?: string;
  /** REWORK: what the Manager wrote when the ring came back. */
  reworkNote?: string;
  ringStatus: RingItemStatus;
  serialNo?: string;
  approvedSpec?: ApprovedSpec;
  parts?: WorkOrderPart[];
  engravings?: WorkOrderEngraving[];
  checks?: QcCheck[];
  /** WARRANTY: what the staff photographed when they took the ring. */
  pictures?: CatalogAssetLink[];
  /** Staff only. Absent: the system. */
  assignedBy?: ProductionPerson;
}

export interface QcCheckRequest extends WorkOrderRequest {
  result: QcResult;
  checklist: QcChecklist;
  note?: string;
}

export interface ProductionCountsRequest {
  actor: VerifiedActor;
}

export interface ProductionCounts {
  readyToAssign?: number;
  blocked?: number;
  assigned?: number;
  inProgress?: number;
  pendingQc?: number;
  late?: number;
  withIssue?: number;
}

type Call<Request, Response> = (
  request: Request,
  metadata?: Metadata,
) => Observable<Response>;

export interface WorkOrderStaffServiceClient {
  listRingsToMake: Call<RingToMakeListRequest, PaginatedGrpcResult<RingToMake>>;
  listJewelers: Call<JewelerListRequest, JewelerListResponse>;
  assignWorkOrder: Call<WorkOrderAssignRequest, WorkOrderDetail>;
  listWorkOrders: Call<
    WorkOrderListRequest,
    PaginatedGrpcResult<WorkOrderSummary>
  >;
  getWorkOrder: Call<WorkOrderRequest, WorkOrderDetail>;
  changeWorkOrder: Call<WorkOrderChangeRequest, WorkOrderDetail>;
  resolveWorkOrderIssue: Call<WorkOrderNoteRequest, WorkOrderDetail>;
  recordQcCheck: Call<QcCheckRequest, WorkOrderDetail>;
  getProductionCounts: Call<ProductionCountsRequest, ProductionCounts>;
}

export interface JewelerWorkServiceClient {
  listOwnWorkOrders: Call<
    OwnWorkOrderListRequest,
    PaginatedGrpcResult<WorkOrderSummary>
  >;
  getOwnWorkOrder: Call<WorkOrderRequest, WorkOrderDetail>;
  startWork: Call<WorkOrderRequest, WorkOrderDetail>;
  reportWorkIssue: Call<WorkOrderNoteRequest, WorkOrderDetail>;
  completeWork: Call<WorkOrderRequest, WorkOrderDetail>;
}
