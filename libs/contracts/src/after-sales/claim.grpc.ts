// gRPC contracts of the after-sales claims, mirrors proto/after-sales/v1/claim.proto. The package name is
// CLAIMS_PACKAGE. `false`, 0 and an empty list are not on the wire. Amounts are VND, moments ISO 8601.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogAssetLink } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';
import type {
  DepositPayment,
  OrderPaymentStatus,
} from '../ordering/ordering.grpc';
import type { IssuedPartDecision } from '../ordering/shortage.grpc';
import type { WorkOrderState } from '../production/work-order.grpc';
import type { CareServiceType } from './service-price.grpc';

export const CLAIM_SERVICE_NAME = 'ClaimService';
export const CLAIM_STAFF_SERVICE_NAME = 'ClaimStaffService';

export const CLAIM_STATES = [
  'SUBMITTED',
  'NEEDS_INFO',
  'WAITING_PRODUCT',
  'UNDER_REVIEW',
  'WAITING_CONFIRMATION',
  'IN_PROCESS',
  'REFUND_PENDING',
  'READY_FOR_HANDOVER',
  'CLOSED',
  'REJECTED',
  'CANCELLED',
] as const;
export type ClaimState = (typeof CLAIM_STATES)[number];

/** What the customer asks for. The staff choose the services. */
export const CLAIM_WISHES = [
  'WARRANTY',
  'MAINTENANCE',
  'EXCHANGE',
  'RETURN',
] as const;
export type ClaimWish = (typeof CLAIM_WISHES)[number];

export const CLAIM_RESOLUTIONS = [
  'REPAIR',
  'EXCHANGE',
  'REFUND',
  'RETURN_AS_IS',
] as const;
export type ClaimResolution = (typeof CLAIM_RESOLUTIONS)[number];

/** Who pays for a service. Only PAID_MAINTENANCE costs the customer something. */
export const CLAIM_COVERAGES = [
  'WARRANTY',
  'FREE_MAINTENANCE',
  'PAID_MAINTENANCE',
  'SERVICE_WARRANTY',
] as const;
export type ClaimCoverage = (typeof CLAIM_COVERAGES)[number];

export const CLAIM_TRIAGE_ACTIONS = ['ASK_INFO', 'ASK_RING', 'REJECT'] as const;
export type ClaimTriageAction = (typeof CLAIM_TRIAGE_ACTIONS)[number];

/** OVERDUE: the store should have acted. MANAGER: only a Manager decides. STORE: it is the turn of the store. */
export const CLAIM_WAITS = ['OVERDUE', 'MANAGER', 'STORE'] as const;
export type ClaimWait = (typeof CLAIM_WAITS)[number];

/** What the claimant can do now. */
export const CLAIMANT_ACTIONS = [
  'SEND_INFO',
  'BRING_RING',
  'ANSWER_PROPOSAL',
  'CANCEL',
  'PAY_FEE',
  'SHOW_PICKUP_CODE',
] as const;
export type ClaimantAction = (typeof CLAIMANT_ACTIONS)[number];

/** What the state of the claim allows the staff. After an escalation most of it is for a Manager. */
export const CLAIM_STAFF_ACTIONS = [
  ...CLAIM_TRIAGE_ACTIONS,
  'TAKE_RING',
  'PROPOSE',
  'RECORD_ANSWER',
  'CONFIRM_PLAN',
  'ESCALATE',
  'STOP_REPAIR',
  'SHOW_FEE_QR',
  'HAND_BACK',
] as const;
export type ClaimStaffAction = (typeof CLAIM_STAFF_ACTIONS)[number];

/** The timeline a claimant sees. Never who of the staff did it. */
export const CLAIM_TIMELINE_CODES = [
  'SUBMITTED',
  'INFO_ASKED',
  'INFO_SENT',
  'RING_ASKED',
  'RING_RECEIVED',
  'PROPOSED',
  'AGREED',
  'DECLINED',
  'WORK_STARTED',
  'WORK_STOPPED',
  'READY',
  'FEE_PAID',
  'REJECTED',
  'CANCELLED',
  'CLOSED',
] as const;
export type ClaimTimelineCode = (typeof CLAIM_TIMELINE_CODES)[number];

/**
 * Why an agreed claim with its ring here has no work order yet. Stock and people are looked at again soon.
 * STONE_MISSING is for a repair; PART_MISSING and WORKSHOP_BLANK_NOT_READY are for a ring that is made again.
 */
export const CLAIM_START_BLOCKS = [
  'NO_JEWELER',
  'STONE_MISSING',
  'PART_MISSING',
  'WORKSHOP_BLANK_NOT_READY',
] as const;
export type ClaimStartBlock = (typeof CLAIM_START_BLOCKS)[number];

export const CLAIM_LIMITS = {
  TEXT_LENGTH: 2000,
  NOTE_LENGTH: 1000,
  RELATION_LENGTH: 150,
  SERIAL_LENGTH: 100,
  SEARCH_LENGTH: 100,
  PICTURES_AT_ONCE: 5,
  PICTURES: 10,
  /** Technical limits of one proposal. */
  SERVICES: 20,
  QUANTITY: 100,
  METAL_GRAMS: 1000,
  /** Working days to make a ring again. */
  EXCHANGE_DAYS: 365,
} as const;

/**
 * A step answers with one of these when it is refused. An `EMAIL_CODE_INVALID` or a `GUEST_PROFILE_LOCKED`
 * of IAM_ERROR comes from IAM as it is.
 */
export const CLAIM_REASONS = {
  /** 400 with details. */
  DATA_INVALID: 'CLAIM_DATA_INVALID',
  /** 403: staff without a customer profile, or a guest who proved nothing. */
  CUSTOMER_ONLY: 'CLAIM_CUSTOMER_ONLY',
  /** 404: also for a claim of somebody else. */
  NOT_FOUND: 'CLAIM_NOT_FOUND',
  /** 404: also for a ring of somebody else. */
  RING_NOT_FOUND: 'CLAIM_RING_NOT_FOUND',
  /** 409: the order of the ring is not completed. */
  RING_NOT_DELIVERED: 'CLAIM_RING_NOT_DELIVERED',
  /** 409: the ring was given back for a refund. */
  RING_REFUNDED: 'CLAIM_RING_REFUNDED',
  /** 409 with details: `message` of CLAIM_CURRENT_SERIAL is the number the ring has now (AFT-17). */
  SERIAL_REPLACED: 'SERIAL_REPLACED',
  /** 409: one open claim for a ring. */
  ALREADY_OPEN: 'CLAIM_ALREADY_OPEN',
  /** 412: the person is not the buyer, so the store writes down who they are. */
  RELATION_REQUIRED: 'CLAIM_RELATION_REQUIRED',
  /** 409: another step was faster. Load the claim again. */
  STATE_CHANGED: 'CLAIM_STATE_CHANGED',
  /** 403: the claim was handed to a Manager. */
  NEEDS_MANAGER: 'CLAIM_NEEDS_MANAGER',
  /** 409: first take the ring (A9). */
  RING_NOT_IN_STORE: 'CLAIM_RING_NOT_IN_STORE',
  /** 409: a claim holds at most 10 pictures. */
  TOO_MANY_PICTURES: 'CLAIM_TOO_MANY_PICTURES',
  /** 403: only the buyer agrees to money back, also when somebody else brought the ring. */
  OWNER_DECIDES: 'CLAIM_OWNER_DECIDES',
  /** 409: the ring is written off for an exchange. Only another exchange or money back is possible. */
  RING_WRITTEN_OFF: 'CLAIM_RING_WRITTEN_OFF',
  /** 409: the days to give the ring back are over, or its warranty for one that cannot be repaired. */
  RETURN_NOT_POSSIBLE: 'RETURN_NOT_POSSIBLE',
  /** 409: no warranty covers making the ring again. */
  EXCHANGE_NOT_POSSIBLE: 'CLAIM_EXCHANGE_NOT_POSSIBLE',
  /** 409 with details, one for each service: CLAIM_SERVICE_REFUSALS. */
  SERVICE_NOT_POSSIBLE: 'CLAIM_SERVICE_NOT_POSSIBLE',
  /** 409 with details: the metal or the stones without a price. */
  MATERIAL_PRICE_MISSING: 'MATERIAL_PRICE_MISSING',
  /** 409 with details: `message` of CLAIM_CURRENT_AMOUNT is the new amount. Agree again with it. */
  PRICE_CHANGED: 'CLAIM_PRICE_CHANGED',
  /** 412 with details, one for each part the Jeweler has: say RETURN or SCRAP for all of them. */
  PARTS_NOT_DECIDED: 'CLAIM_PARTS_NOT_DECIDED',
  /** 409: nothing is to be paid now, or it is paid already. */
  FEE_NOT_OPEN: 'CLAIM_FEE_NOT_OPEN',
  /** 409: first the fee, then the ring and its code. */
  FEE_NOT_PAID: 'CLAIM_FEE_NOT_PAID',
  /** 409: the claim has no pickup code now. */
  NO_PICKUP_CODE: 'CLAIM_NO_PICKUP_CODE',
  /** 412: this ring is only handed over for the code of its claim. */
  PICKUP_CODE_REQUIRED: 'CLAIM_PICKUP_CODE_REQUIRED',
  /** 404: wrong, replaced, expired, used, or of another claim. */
  PICKUP_CODE_INVALID: 'CLAIM_PICKUP_CODE_INVALID',
  /** 429: this member of the staff sent too many wrong codes. */
  PICKUP_CODE_LOCKED: 'CLAIM_PICKUP_CODE_LOCKED',
  /** 503: nothing is handed over as long as the codes cannot be read. */
  PICKUP_CODE_UNAVAILABLE: 'CLAIM_PICKUP_CODE_UNAVAILABLE',
  /** 503: IAM does not answer, so nobody knows who the person is or what they may do. */
  IDENTITY_UNAVAILABLE: 'CLAIM_IDENTITY_UNAVAILABLE',
} as const;

/** Codes in the details of SERVICE_NOT_POSSIBLE. */
export const CLAIM_SERVICE_REFUSALS = {
  NOT_ACTIVE: 'SERVICE_NOT_ACTIVE',
  /** The service is of another type than the coverage. */
  OTHER_TYPE: 'COVERAGE_OTHER_TYPE',
  WARRANTY_ENDED: 'WARRANTY_ENDED',
  /** This ring never had the service, or only a free one. */
  NOT_DONE_BEFORE: 'SERVICE_NOT_DONE_BEFORE',
  SERVICE_WARRANTY_ENDED: 'SERVICE_WARRANTY_ENDED',
  /** Without a field: the fee of this claim was paid before the store lost the ring. */
  FEE_PAID_BEFORE: 'CLAIM_FEE_PAID_BEFORE',
} as const;

export const CLAIM_CURRENT_SERIAL = 'CURRENT_SERIAL_NO';
export const CLAIM_CURRENT_AMOUNT = 'CURRENT_AMOUNT_VND';
/** In the details of ORDER_REFUND_TOO_MUCH: `message` is the most that can go back. */
export const CLAIM_REFUND_LIMIT = 'REFUND_LIMIT_VND';

/** A claimant who is not the buyer gets the first two only (AFT-16). */
export interface ClaimedRing {
  serialNo: string;
  /** Name of the template. */
  name: string;
  materialName?: string;
  ringSizeCode?: string;
  /** Absent as long as there is no 3D file. */
  model?: CatalogAssetLink;
  orderId?: string;
  orderCode?: string;
  /** Absent: this ring has no warranty. */
  warrantyExpiresAt?: string;
}

/** A ring of a completed order. */
export interface ClaimableRing {
  ringItemId: string;
  ring: ClaimedRing;
  receivedAt?: string;
  underWarranty?: boolean;
  /** Only a claim of the same person. */
  openClaimId?: string;
  /** What a new claim is refused with now: one of CLAIM_REASONS. */
  refusal?: string;
}

export interface ClaimableRingListResponse {
  items?: ClaimableRing[];
}

export interface ClaimLine {
  serviceId: string;
  serviceName: string;
  coverageType: ClaimCoverage;
  quantity: number;
  unitPriceVnd: string;
  materialFeeVnd: string;
  totalVnd: string;
  note?: string;
  /** Both for staff only. */
  metalGrams?: number;
  stones?: ClaimLineStone[];
}

export interface ClaimLineStone {
  componentId: string;
  name: string;
  positionCode: string;
  quantity: number;
}

export interface ClaimProposal {
  resolution: ClaimResolution;
  note: string;
  lines?: ClaimLine[];
  amountVnd: string;
  /** Working days of all services, or to make the ring again. */
  durationDays?: number;
  /**
   * The store lost the ring or broke it. EXCHANGE: free without a warranty too. REFUND: all of the price and
   * the fee that was paid for its repair.
   */
  storeFault?: boolean;
  /** `YYYY-MM-DD`. Only with the ring in the store; no promise. */
  expectedDate?: string;
  acceptedAt?: string;
  /** Both for staff only, and only for a REFUND. */
  sourcePaymentId?: string;
  notRepairable?: boolean;
}

export interface ClaimTimelineEntry {
  code: ClaimTimelineCode;
  at: string;
}

export interface ClaimDetail {
  claimId: string;
  claimCode: string;
  status: ClaimState;
  requestedType: ClaimWish;
  description: string;
  ring: ClaimedRing;
  /** The store has the ring. */
  ringInStore?: boolean;
  actions?: ClaimantAction[];
  /** What the store asks for, or why it says no. */
  storeMessage?: string;
  /** What the customer sent afterwards, the oldest first. */
  answers?: string[];
  proposal?: ClaimProposal;
  pictures?: CatalogAssetLink[];
  /** Oldest first. */
  timeline?: ClaimTimelineEntry[];
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
  /** Only when the agreed work costs something and the ring is ready. */
  fee?: ClaimFee;
  /** Money back is proposed, and only the buyer sees how much and agrees to it. */
  ownerDecides?: boolean;
  /** Of the ring that was made again, from its passed check on. The one of `ring` was written off. */
  newSerialNo?: string;
}

/** What the customer pays before the ring is handed back. */
export interface ClaimFee {
  amountVnd: string;
  /** Absent: not paid yet. */
  paidAt?: string;
}

export interface ClaimListItem {
  claimId: string;
  claimCode: string;
  status: ClaimState;
  requestedType: ClaimWish;
  serialNo: string;
  ringName: string;
  ringInStore?: boolean;
  /** This and `ownerDecides` are not for the staff. */
  actions?: ClaimantAction[];
  /** As in `ClaimDetail`. */
  ownerDecides?: boolean;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
  staff?: ClaimListStaffPart;
}

export interface ClaimListStaffPart {
  requesterName: string;
  requesterPhone?: string;
  requesterEmail?: string;
  /** Absent while the store waits for the customer. */
  dueAt?: string;
  overdue?: boolean;
  needsManager?: boolean;
  /** As in the claim itself. Absent: there is no fee, or its ring is not ready yet. */
  fee?: ClaimFee;
  /** What was proposed last, answered or not. Absent: nothing yet. */
  resolution?: ClaimResolution;
}

export interface ClaimPerson {
  userId: string;
  fullName: string;
  phone?: string;
  email?: string;
  /** False: a guest. */
  hasAccount?: boolean;
}

/** One service and what may cover it for this ring and this claim. */
export interface ClaimServiceOption {
  serviceId: string;
  code: string;
  name: string;
  serviceType: CareServiceType;
  priceVnd: string;
  durationDays?: number;
  coverages?: ClaimCoverage[];
  /** Until when the last time this was done is under warranty (`YYYY-MM-DD`). */
  serviceWarrantyUntil?: string;
}

export interface ClaimMetalPrice {
  materialName: string;
  /** Absent: no price now, so no metal can be added. */
  pricePerGramVnd?: string;
}

/** A place of the ring with its stones. A repair can put in the same stone again. */
export interface ClaimStonePrice {
  componentId: string;
  name: string;
  positionCode: string;
  quantity: number;
  priceVnd?: string;
  /** Stones this place of the ring has lost in a repair that was stopped. */
  missing?: number;
}

/** The repair as Production has it. */
export interface ClaimWorkOrder {
  workOrderId: string;
  workOrderCode: string;
  status: WorkOrderState;
  jewelerName: string;
  /** `YYYY-MM-DD`. */
  dueDate?: string;
  /** What the Jeweler has for this repair: STOP_REPAIR needs a decision for each. */
  issuedParts?: ClaimIssuedPart[];
}

export interface ClaimIssuedPart {
  allocationId: string;
  name: string;
  positionCode?: string;
  quantity: number;
  lotCode: string;
}

export interface ClaimEscalation {
  reason: string;
  at: string;
  by?: string;
}

/** Everything the staff need. `claim` is as the owner of the ring would see it. */
export interface ClaimStaffDetail {
  claim: ClaimDetail;
  ringItemId: string;
  /** Another one than of the claim when the ring was made again. */
  currentSerialNo?: string;
  requester: ClaimPerson;
  owner: ClaimPerson;
  /** Only when the requester is not the owner. */
  relation?: string;
  receivedAt?: string;
  receivedCondition?: string;
  receivedBy?: string;
  dueAt?: string;
  overdue?: boolean;
  escalation?: ClaimEscalation;
  /** Agreed and the ring is here: the work order can be made. */
  readyToStart?: boolean;
  staffActions?: ClaimStaffAction[];
  underWarranty?: boolean;
  services?: ClaimServiceOption[];
  metal?: ClaimMetalPrice;
  stones?: ClaimStonePrice[];
  /** A proposal that no longer waits for an answer and that nobody agreed to. */
  lastProposal?: ClaimProposal;
  /** Only while `readyToStart`. Absent: the work order is about to be made. */
  startBlockedBy?: ClaimStartBlock;
  /** Also after it is COMPLETED. Absent after the repair was stopped. */
  workOrder?: ClaimWorkOrder;
  /** What can be proposed now. Only a Manager proposes EXCHANGE and REFUND. */
  proposals?: ClaimResolution[];
  /** EXCHANGE only with `storeFault`: no warranty covers the ring. */
  exchangeNeedsStoreFault?: boolean;
  /** Only while something can be proposed. */
  refundOffer?: ClaimRefundOffer;
  /** The money that goes back for this claim. */
  refund?: ClaimRefund;
  /** HAND_BACK works only with the code of the customer. Only while HAND_BACK is possible. */
  needsPickupCode?: boolean;
}

export interface ClaimRefundOffer {
  /** The most that can go back for this ring now. */
  maxAmountVnd: string;
  /** `YYYY-MM-DD`: a claim sent until this day gets its money back without another reason. */
  directReturnUntil?: string;
  /** The claim came later: only a ring under warranty that cannot be repaired. */
  needsNotRepairable?: boolean;
  /** REFUND only with `storeFault`: no other reason for it is left. */
  needsStoreFault?: boolean;
  /**
   * What goes back with `storeFault`: `maxAmountVnd` and the fee that was paid for the repair. Absent: the
   * store does not have the ring.
   */
  storeFaultAmountVnd?: string;
}

export interface ClaimRefund {
  paymentId: string;
  amountVnd: string;
  /** After FAILED a Manager opens it again (R4). */
  status: OrderPaymentStatus;
}

/** What the store finds for a serial number. */
export interface ClaimRingLookup {
  ringItemId: string;
  ring: ClaimedRing;
  ownerName: string;
  receivedAt?: string;
  underWarranty?: boolean;
  /** Services that are still under their own warranty. */
  services?: ClaimServiceOption[];
  /** What a new claim is refused with now: one of CLAIM_REASONS. */
  refusal?: string;
  /** Set when the number was replaced by another one. */
  currentSerialNo?: string;
  /** Newest first, the open one too. */
  claims?: ClaimListItem[];
}

export interface ClaimStageCounts {
  submitted?: number;
  needsInfo?: number;
  waitingProduct?: number;
  underReview?: number;
  waitingConfirmation?: number;
  inProcess?: number;
  refundPending?: number;
  readyForHandover?: number;
  closed?: number;
  rejected?: number;
  cancelled?: number;
  overdue?: number;
  needsManager?: number;
}

export interface ClaimEvent {
  eventId: string;
  action: string;
  at: string;
  /** Absent: the system. */
  actor?: { userId: string; fullName: string };
  changesJson?: string;
}

export interface ClaimEventListResponse {
  items?: ClaimEvent[];
}

export interface ClaimCallerRequest {
  actor: VerifiedActor;
}

export interface ClaimCreateRequest {
  actor: VerifiedActor;
  ringItemId: string;
  requestedType: ClaimWish;
  description: string;
  evidenceAssetIds?: string[];
}

export interface OwnClaimListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  /** Absent: all. False: only those that are over. */
  open?: boolean;
}

export interface ClaimRequest {
  actor: VerifiedActor;
  claimId: string;
}

/** At least one of the two. A guest sends text only. */
export interface ClaimEvidenceRequest extends ClaimRequest {
  text?: string;
  evidenceAssetIds?: string[];
}

export interface ClaimAnswerRequest extends ClaimRequest {
  accepted?: boolean;
  /** Needed for a yes: the amount the person saw. */
  expectedAmountVnd?: string;
  /** Of the customer, or what the staff heard. */
  note?: string;
}

export interface ClaimCancelRequest extends ClaimRequest {
  reason?: string;
}

export interface ClaimRingLookupRequest {
  actor: VerifiedActor;
  serialNo: string;
}

/** The person at the counter. */
export interface CounterRequester {
  challengeId: string;
  /** Read to the staff from the email of the person. */
  code: string;
  fullName: string;
  phone?: string;
}

export interface RingIntake {
  /** The staff compared the number in the ring with the one of the claim. */
  serialChecked?: boolean;
  receivedCondition: string;
}

export interface CounterClaimCreateRequest {
  actor: VerifiedActor;
  serialNo: string;
  requestedType: ClaimWish;
  description: string;
  requester: CounterRequester;
  /** Needed when the person is not the buyer. */
  relation?: string;
  /** Absent: the ring is not here. */
  received?: RingIntake;
  evidenceAssetIds?: string[];
}

export interface ClaimStaffListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  status?: ClaimState;
  /** Code, serial number, name, phone or email of the requester. */
  search?: string;
  waiting?: ClaimWait;
}

export interface ClaimTriageRequest extends ClaimRequest {
  action: ClaimTriageAction;
  /** The customer reads it. */
  note: string;
}

export interface ClaimIntakeRequest extends ClaimRequest {
  intake: RingIntake;
  evidenceAssetIds?: string[];
}

export interface ProposedStone {
  componentId: string;
  quantity: number;
}

export interface ProposedService {
  serviceId: string;
  coverageType: ClaimCoverage;
  /** 1 when absent. */
  quantity?: number;
  note?: string;
  /** Decimal text, at most 3 decimals. */
  metalGrams?: string;
  stones?: ProposedStone[];
}

export interface ClaimProposeRequest extends ClaimRequest {
  resolution: ClaimResolution;
  /** The customer reads it. */
  note: string;
  /** Needed for REPAIR, refused for the others. */
  services?: ProposedService[];
  /** The customer stands at the counter and said yes. Only with the ring in the store. */
  customerAgreed?: boolean;
  /** Only for EXCHANGE, and needed there: working days to make the ring again. */
  days?: number;
  /** Only for EXCHANGE and REFUND: the store lost the ring or broke it. `note` says what happened. */
  storeFault?: boolean;
  /** Only for REFUND, and needed there, but never with `storeFault`: that amount is counted. */
  amountVnd?: string;
  /** Only for REFUND: the payment whose account gets the money. Absent: the newest that can. */
  sourcePaymentId?: string;
  /** Only for REFUND: the ring cannot be repaired. */
  notRepairable?: boolean;
}

export interface ClaimEscalateRequest extends ClaimRequest {
  reason: string;
}

export interface ClaimHandBackRequest extends ClaimRequest {
  ringChecked?: boolean;
  note?: string;
  /** The pickup code. Only a free quick service goes without. Never log it. */
  code?: string;
}

export interface ClaimStopRepairRequest extends ClaimRequest {
  reason: string;
  issuedParts?: IssuedPartDecision[];
}

/** Where PayOS sends the customer afterwards. */
export interface ClaimPaymentRequest extends ClaimRequest {
  returnUrl: string;
  cancelUrl: string;
}

export interface ClaimPickupCodeCheckRequest {
  actor: VerifiedActor;
  code: string;
}

/** Whoever shows it gets the ring: never log it, never show it to the staff. */
export interface ClaimPickupCode {
  code: string;
  expiresAt: string;
}

type Handler<Request, Answer> = (request: Request) => Promise<Answer>;
type Call<Request, Answer> = (
  request: Request,
  metadata?: Metadata,
) => Observable<Answer>;

export interface ClaimServiceHandler {
  listClaimableRings: Handler<ClaimCallerRequest, ClaimableRingListResponse>;
  createClaim: Handler<ClaimCreateRequest, ClaimDetail>;
  listOwnClaims: Handler<
    OwnClaimListRequest,
    PaginatedGrpcResult<ClaimListItem>
  >;
  getOwnClaim: Handler<ClaimRequest, ClaimDetail>;
  addClaimEvidence: Handler<ClaimEvidenceRequest, ClaimDetail>;
  answerClaimProposal: Handler<ClaimAnswerRequest, ClaimDetail>;
  cancelClaim: Handler<ClaimCancelRequest, ClaimDetail>;
  openClaimPayment: Handler<ClaimPaymentRequest, DepositPayment>;
  getPickupCode: Handler<ClaimRequest, ClaimPickupCode>;
  renewPickupCode: Handler<ClaimRequest, ClaimPickupCode>;
}

export interface ClaimServiceClient {
  listClaimableRings: Call<ClaimCallerRequest, ClaimableRingListResponse>;
  createClaim: Call<ClaimCreateRequest, ClaimDetail>;
  listOwnClaims: Call<OwnClaimListRequest, PaginatedGrpcResult<ClaimListItem>>;
  getOwnClaim: Call<ClaimRequest, ClaimDetail>;
  addClaimEvidence: Call<ClaimEvidenceRequest, ClaimDetail>;
  answerClaimProposal: Call<ClaimAnswerRequest, ClaimDetail>;
  cancelClaim: Call<ClaimCancelRequest, ClaimDetail>;
  openClaimPayment: Call<ClaimPaymentRequest, DepositPayment>;
  getPickupCode: Call<ClaimRequest, ClaimPickupCode>;
  renewPickupCode: Call<ClaimRequest, ClaimPickupCode>;
}

export interface ClaimStaffServiceHandler {
  lookUpRing: Handler<ClaimRingLookupRequest, ClaimRingLookup>;
  createCounterClaim: Handler<CounterClaimCreateRequest, ClaimStaffDetail>;
  listClaims: Handler<
    ClaimStaffListRequest,
    PaginatedGrpcResult<ClaimListItem>
  >;
  countClaims: Handler<ClaimCallerRequest, ClaimStageCounts>;
  getClaim: Handler<ClaimRequest, ClaimStaffDetail>;
  listClaimEvents: Handler<ClaimRequest, ClaimEventListResponse>;
  triageClaim: Handler<ClaimTriageRequest, ClaimStaffDetail>;
  takeRing: Handler<ClaimIntakeRequest, ClaimStaffDetail>;
  proposeResolution: Handler<ClaimProposeRequest, ClaimStaffDetail>;
  recordAnswer: Handler<ClaimAnswerRequest, ClaimStaffDetail>;
  confirmPlan: Handler<ClaimRequest, ClaimStaffDetail>;
  escalateClaim: Handler<ClaimEscalateRequest, ClaimStaffDetail>;
  handBack: Handler<ClaimHandBackRequest, ClaimStaffDetail>;
  stopRepair: Handler<ClaimStopRepairRequest, ClaimStaffDetail>;
  openCounterPayment: Handler<ClaimPaymentRequest, DepositPayment>;
  checkPickupCode: Handler<ClaimPickupCodeCheckRequest, ClaimStaffDetail>;
}

export interface ClaimStaffServiceClient {
  lookUpRing: Call<ClaimRingLookupRequest, ClaimRingLookup>;
  createCounterClaim: Call<CounterClaimCreateRequest, ClaimStaffDetail>;
  listClaims: Call<ClaimStaffListRequest, PaginatedGrpcResult<ClaimListItem>>;
  countClaims: Call<ClaimCallerRequest, ClaimStageCounts>;
  getClaim: Call<ClaimRequest, ClaimStaffDetail>;
  listClaimEvents: Call<ClaimRequest, ClaimEventListResponse>;
  triageClaim: Call<ClaimTriageRequest, ClaimStaffDetail>;
  takeRing: Call<ClaimIntakeRequest, ClaimStaffDetail>;
  proposeResolution: Call<ClaimProposeRequest, ClaimStaffDetail>;
  recordAnswer: Call<ClaimAnswerRequest, ClaimStaffDetail>;
  confirmPlan: Call<ClaimRequest, ClaimStaffDetail>;
  escalateClaim: Call<ClaimEscalateRequest, ClaimStaffDetail>;
  handBack: Call<ClaimHandBackRequest, ClaimStaffDetail>;
  stopRepair: Call<ClaimStopRepairRequest, ClaimStaffDetail>;
  openCounterPayment: Call<ClaimPaymentRequest, DepositPayment>;
  checkPickupCode: Call<ClaimPickupCodeCheckRequest, ClaimStaffDetail>;
}
