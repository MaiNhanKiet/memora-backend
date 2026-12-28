import type { RedeliveryFee } from './redelivery-fees.port';
import type {
  PickupOrderRingVersion,
  ReportDeliveryFailedRequest,
  ReportDeliveryFailedResponse,
  PrepareRedeliveryRequest,
  PrepareRedeliveryResponse,
} from '@app/contracts';

export const DELIVERY_HANDOVER = Symbol('DELIVERY_HANDOVER');
export const DELIVERY_VERIFICATION_MS = 15 * 60_000;

export interface DeliverySession {
  sessionId: string;
  deliveryId: string;
  appointmentId: string;
  orderId: string;
  recipientName: string;
  shipperId: string;
  status: string;
  deliveryStatus: string;
  tripStatus: string;
  tripId: string;
  scheduledDate: string;
  attemptNo: number;
  expiresAt: Date;
  nonce: string;
  tokenHash: string;
  verifiedAt?: Date;
  receiptId?: string;
}

export interface DeliveryReceipt {
  handoverId: string;
  completedAt: Date;
}

export interface DeliveryHandoverRepository {
  findBySession(sessionId: string): Promise<DeliverySession | undefined>;
  findByDelivery(deliveryId: string): Promise<DeliverySession | undefined>;
  findForOrder(orderId: string): Promise<DeliverySession | undefined>;
  verify(
    session: DeliverySession,
    actorId: string,
    requestId: string,
  ): Promise<DeliverySession>;
  complete(input: CompleteDeliveryHandover): Promise<DeliveryReceipt>;
  /** M7 R1: whether this requestId already completed the delivery. */
  hasCompletionRequest(deliveryId: string, requestId: string): Promise<boolean>;
  findReissued(
    orderId: string,
    requestId: string,
    oldSessionId: string,
    challengeId: string,
  ): Promise<DeliverySession | undefined>;
  reissue(input: ReissueDeliveryHandover): Promise<DeliverySession>;
  fail(
    session: DeliverySession,
    actorId: string,
    request: Omit<ReportDeliveryFailedRequest, 'actor' | 'deliveryId'>,
  ): Promise<ReportDeliveryFailedResponse>;
  prepareRedelivery(
    request: Omit<PrepareRedeliveryRequest, 'actor'>,
    actorId: string,
    fee: RedeliveryFee,
  ): Promise<PrepareRedeliveryResponse>;
  getRedeliveryPaymentContext(
    orderId: string,
    deliveryId: string,
  ): Promise<{ amountDue: number }>;
  checkPickupFallback(
    orderId: string,
    deliveryId: string,
  ): Promise<{ ready: boolean }>;
}

export interface ReissueDeliveryHandover {
  readonly previous: DeliverySession;
  readonly replacement: DeliverySession;
  readonly requestId: string;
  readonly challengeId: string;
}

export interface CompleteDeliveryHandover {
  readonly session: DeliverySession;
  readonly actorId: string;
  readonly requestId: string;
  readonly finalConfirmationId: string;
  readonly items: readonly PickupOrderRingVersion[];
  readonly actualRecipientName?: string;
  readonly actualRecipientRelation?: string;
}
