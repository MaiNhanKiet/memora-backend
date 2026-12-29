// gRPC contracts of the blanks from a workshop and of the parts of a ring, mirrors
// proto/inventory/v1/workshop-blank.proto. int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogAssetLink } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';

export const WORKSHOP_BLANK_SERVICE_NAME = 'WorkshopBlankService';
export const ALLOCATION_SERVICE_NAME = 'AllocationService';

export const WORKSHOP_BLANK_STATUSES = [
  'ORDERED',
  'QC_PASSED',
  'QC_FAILED',
  'ISSUED',
  'SCRAPPED',
  'CANCELLED',
] as const;
export type WorkshopBlankStatus = (typeof WORKSHOP_BLANK_STATUSES)[number];

/** TO_ORDER: a ring that needs one. It is stored nowhere. */
export const WORKSHOP_BLANK_FILTERS = [
  'TO_ORDER',
  ...WORKSHOP_BLANK_STATUSES,
] as const;
export type WorkshopBlankFilter = (typeof WORKSHOP_BLANK_FILTERS)[number];

export const WORKSHOP_BLANK_CHECKS = ['PASSED', 'FAILED'] as const;
export type WorkshopBlankCheck = (typeof WORKSHOP_BLANK_CHECKS)[number];

export const CAD_REFERENCE_LENGTH = 200;

export const WORKSHOP_BLANK_REASONS = {
  /** 404 */
  NOT_FOUND: 'WORKSHOP_BLANK_NOT_FOUND',
  /** 404: no such part of a ring. */
  PART_NOT_FOUND: 'WORKSHOP_BLANK_PART_NOT_FOUND',
  /** 400 with details. */
  DATA_INVALID: 'WORKSHOP_BLANK_DATA_INVALID',
  /** 409: the blank of this ring comes from the stock. */
  NOT_FROM_WORKSHOP: 'WORKSHOP_BLANK_NOT_FROM_WORKSHOP',
  /** 409: the order is not paid yet, or it is over. */
  ORDER_NOT_PROCESSING: 'WORKSHOP_BLANK_ORDER_NOT_PROCESSING',
  /** 409: one is ordered or there already. */
  ALREADY_ORDERED: 'WORKSHOP_BLANK_ALREADY_ORDERED',
  /** 409: not possible in the state it is in. */
  STATE_CHANGED: 'WORKSHOP_BLANK_STATE_CHANGED',
  /** 409: the Jeweler has the blank and does not work on the ring now, so it stays in it. */
  RING_NOT_IN_WORK: 'WORKSHOP_BLANK_RING_NOT_IN_WORK',
} as const;

export const ALLOCATION_REASONS = {
  /** 404 */
  NOT_FOUND: 'ALLOCATION_NOT_FOUND',
  /** 400 with details. */
  DATA_INVALID: 'ALLOCATION_DATA_INVALID',
  /** 409: scrapped or released already, or not issued yet (scrap). */
  STATE_CHANGED: 'ALLOCATION_STATE_CHANGED',
  /** 409: nobody works on the ring now, so its parts stay in it. */
  RING_NOT_IN_WORK: 'ALLOCATION_RING_NOT_IN_WORK',
  /** 409: more pieces than the allocation has. */
  QUANTITY_TOO_LARGE: 'ALLOCATION_QUANTITY_TOO_LARGE',
  /** 409: no other lot has enough. Write off the broken pieces or block the lot. */
  NO_OTHER_LOT: 'ALLOCATION_NO_OTHER_LOT',
} as const;

export interface WorkshopPerson {
  userId: string;
  fullName: string;
}

export interface WorkshopBlankFigures {
  supplierName?: string;
  unitCostVnd?: string;
  leadTimeDays?: number;
  weightG?: number;
  bandWidthMm?: number;
  bandThicknessMm?: number;
  faceWidthMm?: number;
  /** `YYYY-MM-DD` */
  promisedDate?: string;
}

export interface WorkshopBlank {
  /** Absent with TO_ORDER, as everything from `supplierName` on. */
  workshopBlankId?: string;
  status: WorkshopBlankFilter;
  ringItemComponentId: string;
  orderId: string;
  orderCode: string;
  ringItemId: string;
  itemNo: number;
  templateName: string;
  materialName: string;
  ringSizeCode: string;
  model?: CatalogAssetLink;
  quoted: WorkshopBlankFigures;
  supplierName?: string;
  unitCostVnd?: string;
  cadReference?: string;
  /** `YYYY-MM-DD` */
  expectedAt?: string;
  checkedAt?: string;
  checkedBy?: WorkshopPerson;
  reason?: string;
  orderedBy?: WorkshopPerson;
  createdAt?: string;
  updatedAt?: string;
  /** A Jeweler is making the ring now: only then an issued blank can be reported as broken. */
  ringInWork?: boolean;
  /** Both only while the ring is made again (EXCHANGE). */
  claimId?: string;
  claimCode?: string;
}

export interface WorkshopBlankListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  status?: WorkshopBlankFilter;
}

export interface WorkshopBlankOrderRequest {
  actor: VerifiedActor;
  ringItemComponentId: string;
  supplierName: string;
  unitCostVnd?: string;
  cadReference?: string;
  expectedAt?: string;
}

export interface WorkshopBlankChangeRequest {
  actor: VerifiedActor;
  workshopBlankId: string;
  supplierName?: string;
  unitCostVnd?: string;
  /** Empty: removes it. */
  cadReference?: string;
  expectedAt?: string;
}

export interface WorkshopBlankCheckRequest {
  actor: VerifiedActor;
  workshopBlankId: string;
  result: WorkshopBlankCheck;
  reason?: string;
}

export interface WorkshopBlankCancelRequest {
  actor: VerifiedActor;
  workshopBlankId: string;
  reason: string;
}

export interface AllocationScrapRequest {
  actor: VerifiedActor;
  allocationId: string;
  quantity: number;
  reason: string;
}

export interface AllocationReleaseRequest {
  actor: VerifiedActor;
  allocationId: string;
  reason: string;
  /** 0 is not on the wire. */
  damagedQuantity?: number;
}

export interface RingStock {
  ringItemComponentId: string;
  ringItemId: string;
  orderId: string;
  sku: string;
  name: string;
  positionCode?: string;
  quantity: number;
  quantityMissing?: number;
  allocations?: {
    allocationId: string;
    lotId: string;
    lotCode: string;
    quantity: number;
    status: 'RESERVED' | 'ISSUED';
  }[];
}

type Call<Request, Response> = (
  request: Request,
  metadata?: Metadata,
) => Observable<Response>;

export interface WorkshopBlankServiceClient {
  listWorkshopBlanks: Call<
    WorkshopBlankListRequest,
    PaginatedGrpcResult<WorkshopBlank>
  >;
  orderWorkshopBlank: Call<WorkshopBlankOrderRequest, WorkshopBlank>;
  changeWorkshopBlank: Call<WorkshopBlankChangeRequest, WorkshopBlank>;
  checkWorkshopBlank: Call<WorkshopBlankCheckRequest, WorkshopBlank>;
  cancelWorkshopBlank: Call<WorkshopBlankCancelRequest, WorkshopBlank>;
}

export interface AllocationServiceClient {
  scrapAllocation: Call<AllocationScrapRequest, RingStock>;
  releaseAllocation: Call<AllocationReleaseRequest, RingStock>;
}
