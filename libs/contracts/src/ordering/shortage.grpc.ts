// gRPC contracts of missing parts and of cancelling a paid order, mirrors
// proto/ordering/v1/shortage.proto. int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogAssetLink, GemstoneOrigin } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';
import type { StockLotKind } from '../inventory/inventory.grpc';
import type { OrderDetail, OrderRequest } from './ordering.grpc';

export const ORDER_SHORTAGE_SERVICE_NAME = 'OrderShortageService';
export const SHORTAGE_STAFF_SERVICE_NAME = 'ShortageStaffService';
export const ORDER_CANCELLATION_SERVICE_NAME = 'OrderCancellationService';

export const SHORTAGE_CHOICES = ['WAIT', 'SUBSTITUTE', 'CANCEL'] as const;
export type ShortageChoice = (typeof SHORTAGE_CHOICES)[number];

/** Of the answer to the customer. */
export const SHORTAGE_NOTE_LENGTH = 500;

/** The customer reads the `details` of the first five. */
export const SHORTAGE_REASONS = {
  /** 404: also for a shortage of somebody else. */
  NOT_FOUND: 'SHORTAGE_NOT_FOUND',
  /** 409: the part is there, the stone was swapped or the order is over. */
  CLOSED: 'SHORTAGE_CLOSED',
  /** 409: before the Manager answered only CANCEL is possible. */
  NOT_ANSWERED: 'SHORTAGE_NOT_ANSWERED',
  /** 409: WAIT for a part that cannot be bought, or SUBSTITUTE for a blank. */
  CHOICE_NOT_POSSIBLE: 'SHORTAGE_CHOICE_NOT_POSSIBLE',
  /** 409: not in the list of substitutes any more. */
  SUBSTITUTE_NOT_AVAILABLE: 'SHORTAGE_SUBSTITUTE_NOT_AVAILABLE',
  /** 400 with details. */
  DATA_INVALID: 'SHORTAGE_DATA_INVALID',
} as const;

/** Code of the only detail of ORDER_PRICE_CHANGED after SUBSTITUTE; `message` is the new price. */
export const SHORTAGE_CURRENT_PRICE = 'CURRENT_RING_PRICE_VND';

export const ISSUED_PART_ACTIONS = ['RETURN', 'SCRAP'] as const;
export type IssuedPartAction = (typeof ISSUED_PART_ACTIONS)[number];

/** What happens to a part a Jeweler has when the order is cancelled. */
export interface IssuedPartDecision {
  allocationId: string;
  action: IssuedPartAction;
}

/** An open shortage in an order. Those that are over are not shown. */
export interface OrderShortage {
  shortageId: string;
  ringItemId: string;
  itemNo: number;
  kind: StockLotKind;
  name: string;
  /** Of a gemstone. */
  positionCode?: string;
  /** `YYYY-MM-DD`. Without it and without `unavailable`: the Manager did not answer yet. */
  expectedAt?: string;
  unavailable?: boolean;
  managerNote?: string;
  customerChoice?: ShortageChoice;
  /** What the customer can choose now. */
  choices?: ShortageChoice[];
  createdAt: string;
  /** Staff only: it says how many are left. */
  missingQuantity?: number;
}

export interface ShortageRequest extends OrderRequest {
  shortageId: string;
}

export interface ShortageChoiceRequest extends ShortageRequest {
  choice: ShortageChoice;
  gemstoneId?: string;
  expectedPriceVnd?: string;
}

export interface SubstituteStone {
  gemstoneId: string;
  sku: string;
  name: string;
  gemstoneType: string;
  origin: GemstoneOrigin;
  shape: string;
  lengthMm: number;
  widthMm: number;
  color: string;
  model?: CatalogAssetLink;
  /** 0 is not on the wire. */
  priceDifferenceVnd?: string;
  ringPriceVnd: string;
}

export interface SubstituteListResponse {
  items?: SubstituteStone[];
}

export interface ShortageListRequest {
  pagination: GrpcPaginationRequest;
  kind?: StockLotKind;
}

export interface MissingRingPart {
  shortageId: string;
  orderId: string;
  orderCode: string;
  ringItemId: string;
  itemNo: number;
  positionCode?: string;
  missingQuantity: number;
  /** For a ring that is made again (EXCHANGE): when that was agreed. */
  depositPaidAt: string;
  expectedAt?: string;
  unavailable?: boolean;
  managerNote?: string;
  customerChoice?: ShortageChoice;
  chosenAt?: string;
  createdAt: string;
  /** Both only for a ring that is made again (EXCHANGE): the customer has nothing to choose. */
  claimId?: string;
  claimCode?: string;
}

export interface MissingPart {
  kind: StockLotKind;
  ringVariantId?: string;
  gemstoneId?: string;
  sku: string;
  name: string;
  totalMissing: number;
  shortages?: MissingRingPart[];
}

export interface ShortageAnswerRequest {
  actor: VerifiedActor;
  shortageId: string;
  expectedAt?: string;
  unavailable?: boolean;
  note?: string;
}

export interface OrderStaffCancelRequest extends OrderRequest {
  reason: string;
  /** 0 is not on the wire. */
  refundAmountVnd?: string;
  customerAgreed?: boolean;
  /** Every part a Jeweler has. */
  issuedParts?: IssuedPartDecision[];
}

type Call<Request, Response> = (
  request: Request,
  metadata?: Metadata,
) => Observable<Response>;

export interface OrderShortageServiceClient {
  listSubstitutes: Call<ShortageRequest, SubstituteListResponse>;
  chooseForShortage: Call<ShortageChoiceRequest, OrderDetail>;
}

export interface ShortageStaffServiceClient {
  listShortages: Call<ShortageListRequest, PaginatedGrpcResult<MissingPart>>;
  answerShortage: Call<ShortageAnswerRequest, MissingRingPart>;
}

export interface OrderCancellationServiceClient {
  cancelOrderByStaff: Call<OrderStaffCancelRequest, OrderDetail>;
}
