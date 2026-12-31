// gRPC contracts of payments for staff, refunds and the documents of a buyer, mirrors
// proto/ordering/v1/refund.proto. int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';
import type { PriceEstimateLine } from '../pricing/pricing.grpc';
import type {
  FulfillmentMethod,
  OrderAmounts,
  OrderPaymentRequest,
  OrderPaymentStatus,
  OrderPaymentType,
  OrderRequest,
  OrderStaffRequest,
  OrderStatus,
} from './ordering.grpc';

export const PAYMENT_STAFF_SERVICE_NAME = 'PaymentStaffService';
export const ORDER_DOCUMENT_SERVICE_NAME = 'OrderDocumentService';

/** How far a refund is (section 5.1 of the Ordering document). */
export const REFUND_STAGES = [
  /** A Manager has to send it, or to pay it by hand. */
  'WAITING',
  /** Sent, and PayOS has not answered. */
  'SENT',
  /** PayOS has it. */
  'PROCESSING',
  'SUCCEEDED',
  'FAILED',
] as const;
export type RefundStage = (typeof REFUND_STAGES)[number];

export const NAME_CHECKS = ['MATCHED', 'TO_CONFIRM'] as const;
export type NameCheck = (typeof NAME_CHECKS)[number];

export const REFUND_LIMITS = {
  TRANSACTION_CODE_LENGTH: 100,
  /** Days a payout has to be without an answer before it can be marked as failed. */
  UNKNOWN_DAYS: 7,
} as const;

export const REFUND_REASONS = {
  /** 503: a file cannot be made or opened now. */
  DOCUMENTS_UNAVAILABLE: 'ORDER_DOCUMENTS_UNAVAILABLE',
  /** 503: PayOS payouts are not configured, switched off, or do not answer. */
  PAYOUT_UNAVAILABLE: 'PAYOUT_UNAVAILABLE',
  /** 409: it was money that came in. */
  NOT_A_REFUND: 'PAYMENT_NOT_A_REFUND',
  /** 409: only a deposit or a payout can be asked for at PayOS. */
  NOT_REFRESHABLE: 'PAYMENT_NOT_REFRESHABLE',
  /** 409: it has succeeded or failed. */
  CLOSED: 'REFUND_CLOSED',
  /** 409: a payout was sent, so nobody pays by hand. */
  PAYOUT_SENT: 'REFUND_PAYOUT_SENT',
  /** 409: nothing was sent yet. */
  PAYOUT_NOT_SENT: 'REFUND_PAYOUT_NOT_SENT',
  /** 409: PayOS has no such payout, or not yet. */
  PAYOUT_UNKNOWN: 'REFUND_PAYOUT_UNKNOWN',
  /** 409: PayOS knows the payout, so it is not lost. */
  PAYOUT_KNOWN: 'REFUND_PAYOUT_KNOWN',
  /** 409: fewer than REFUND_LIMITS.UNKNOWN_DAYS since it was sent. */
  TOO_EARLY: 'REFUND_TOO_EARLY',
  /** 412 with details: PAYOUT_BLOCKERS and PAYER_PROBLEMS. */
  PAYOUT_BLOCKED: 'REFUND_PAYOUT_BLOCKED',
  /** 412: a Manager has to confirm the name of the account. */
  NAME_NOT_CONFIRMED: 'REFUND_NAME_NOT_CONFIRMED',
  /** 412: not a private picture that this Manager uploaded. */
  EVIDENCE_NOT_USABLE: 'REFUND_EVIDENCE_NOT_USABLE',
  /** 409: only of a payment that succeeded. */
  RECEIPT_NOT_READY: 'ORDER_RECEIPT_NOT_READY',
  /** 409: only from the paid deposit on. */
  INVOICE_NOT_READY: 'ORDER_INVOICE_NOT_READY',
} as const;

/** Why the account that paid cannot get the money back through PayOS. */
export const PAYER_PROBLEMS = [
  'PAYOS_UNAVAILABLE',
  'PAYMENT_NOT_PAID',
  'PAYER_UNKNOWN',
  'AMOUNT_MISMATCH',
  'PAYER_ACCOUNT_INCOMPLETE',
  'BANK_UNKNOWN',
  'CONFLICTING_PAYERS',
  'BANK_DIRECTORY_UNAVAILABLE',
] as const;
export type PayerProblem = (typeof PAYER_PROBLEMS)[number];

/** What else keeps a payout from being sent. After the first two nothing can be sent any more. */
export const PAYOUT_BLOCKERS = [
  'REFUND_CLOSED',
  'REFUND_PAYOUT_SENT',
  'PAYOUT_UNAVAILABLE',
  'ACCOUNT_LOOKUP_MISCONFIGURED',
  'ACCOUNT_LOOKUP_UNSUPPORTED_BANK',
  'ACCOUNT_LOOKUP_FAILED',
  'ACCOUNT_NAME_MISMATCH',
  'PAYER_NAME_MISSING',
  'PAYOUT_BALANCE_UNAVAILABLE',
  'PAYOUT_BALANCE_INSUFFICIENT',
] as const;
export type PayoutBlockerCode = (typeof PAYOUT_BLOCKERS)[number];

export interface SentPayout {
  bankName: string;
  /** Never more of the number than this. */
  accountLast4: string;
  recipientName?: string;
  nameVerified?: boolean;
  estimatedFeeVnd?: string;
  submittedAt: string;
  payoutId?: string;
}

export interface RefundProgress {
  stage: RefundStage;
  reason: string;
  sourcePaymentId: string;
  openedBy: { userId: string; fullName: string };
  payout?: SentPayout;
  failureReason?: string;
  evidenceAssetId?: string;
}

export interface StaffPayment {
  paymentId: string;
  orderId: string;
  orderCode: string;
  orderStatus: OrderStatus;
  paymentType: OrderPaymentType;
  amountVnd: string;
  status: OrderPaymentStatus;
  requestCode?: string;
  transactionCode?: string;
  expiresAt?: string;
  paidAt?: string;
  createdAt: string;
  refund?: RefundProgress;
}

export interface PaymentListRequest {
  pagination: GrpcPaginationRequest;
  paymentType?: OrderPaymentType;
  status?: OrderPaymentStatus;
  search?: string;
  from?: string;
  to?: string;
}

export interface PaymentSummaryRequest {
  from: string;
  to: string;
}

export interface PaymentTotal {
  /** 0 is not on the wire. */
  count?: number;
  amountVnd?: string;
}

export interface PaymentSummary {
  deposits: PaymentTotal;
  balances: PaymentTotal;
  serviceFees: PaymentTotal;
  refunds: PaymentTotal;
  inVnd: string;
  outVnd: string;
  netVnd: string;
  refundsToSend: PaymentTotal;
  refundsSent: PaymentTotal;
}

export interface BankAccount {
  bankName: string;
  accountLast4: string;
  accountName?: string;
}

export interface RefundDestinationItem {
  paymentId: string;
  paymentType: OrderPaymentType;
  amountVnd: string;
  paidAt: string;
  /** Only of a SERVICE_FEE: what of it nobody asked for. `refundableVnd` of the order does not count it. */
  refundableVnd?: string;
  account?: BankAccount;
  problem?: PayerProblem;
}

export interface RefundDestinations {
  refundableVnd: string;
  openRefundId?: string;
  items?: RefundDestinationItem[];
}

export interface RefundOpenRequest {
  actor: VerifiedActor;
  orderId: string;
  amountVnd?: string;
  reason: string;
  sourcePaymentId?: string;
}

export interface StaffPaymentRequest {
  actor: VerifiedActor;
  paymentId: string;
}

export interface PayoutBlocker {
  code: PayoutBlockerCode | PayerProblem;
  message: string;
}

export interface PayoutPreview {
  payment: StaffPayment;
  account?: BankAccount;
  nameCheck?: NameCheck;
  nameAtBank?: string;
  feeVnd?: string;
  balanceVnd?: string;
  blockers?: PayoutBlocker[];
  canSend?: boolean;
}

export interface PayoutSendRequest extends StaffPaymentRequest {
  confirmAccountName?: boolean;
}

export interface ManualRefundRequest extends StaffPaymentRequest {
  transactionCode: string;
  evidenceAssetId: string;
}

export interface PayoutFailedRequest extends StaffPaymentRequest {
  note: string;
}

export interface PayoutAccount {
  balanceVnd: string;
  accountName?: string;
  accountLast4?: string;
  canSend?: boolean;
}

export interface PaymentReceipt {
  paymentId: string;
  paymentType: OrderPaymentType;
  amountVnd: string;
  paidAt: string;
  orderId: string;
  orderCode: string;
  buyerName: string;
  reason?: string;
  bankName?: string;
  accountLast4?: string;
}

export interface InvoiceRing {
  itemNo: number;
  templateName: string;
  materialName: string;
  ringSizeCode: string;
  engravingTypes?: string[];
  priceVnd: string;
  priceLines?: PriceEstimateLine[];
  serialNo?: string;
}

export interface OrderInvoice {
  orderId: string;
  orderCode: string;
  orderStatus: OrderStatus;
  orderedAt: string;
  buyerName: string;
  recipientName: string;
  recipientPhone?: string;
  fulfillmentMethod: FulfillmentMethod;
  deliveryAddress?: string;
  rings?: InvoiceRing[];
  amounts: OrderAmounts;
  payments?: {
    paymentId: string;
    paymentType: OrderPaymentType;
    amountVnd: string;
    paidAt: string;
  }[];
}

export const ORDER_DOCUMENT_TYPES = ['RECEIPT', 'INVOICE'] as const;
export type OrderDocumentType = (typeof ORDER_DOCUMENT_TYPES)[number];

/** A PDF, made once when the money came. */
export interface OrderDocumentFile {
  documentId: string;
  paymentId: string;
  /** INVOICE: of the payment that left nothing to pay. */
  documentType: OrderDocumentType;
  issuedAt: string;
  fileName: string;
  sizeBytes: string;
  /** A credential until it expires: never log it. */
  url: string;
  urlExpiresAt: string;
}

export interface OrderDocumentList {
  /** Oldest first. */
  items?: OrderDocumentFile[];
}

type Call<Request, Response> = (
  request: Request,
  metadata?: Metadata,
) => Observable<Response>;

export interface PaymentStaffServiceClient {
  listPayments: Call<PaymentListRequest, PaginatedGrpcResult<StaffPayment>>;
  getPaymentSummary: Call<PaymentSummaryRequest, PaymentSummary>;
  getRefundDestinations: Call<OrderStaffRequest, RefundDestinations>;
  openRefund: Call<RefundOpenRequest, StaffPayment>;
  previewPayout: Call<StaffPaymentRequest, PayoutPreview>;
  sendPayout: Call<PayoutSendRequest, StaffPayment>;
  refreshPayment: Call<StaffPaymentRequest, StaffPayment>;
  confirmManualRefund: Call<ManualRefundRequest, StaffPayment>;
  markPayoutFailed: Call<PayoutFailedRequest, StaffPayment>;
  getPayoutAccount: Call<Record<string, never>, PayoutAccount>;
  listStaffOrderDocuments: Call<OrderStaffRequest, OrderDocumentList>;
}

export interface OrderDocumentServiceClient {
  getPaymentReceipt: Call<OrderPaymentRequest, PaymentReceipt>;
  getOrderInvoice: Call<OrderRequest, OrderInvoice>;
  listOrderDocuments: Call<OrderRequest, OrderDocumentList>;
}
