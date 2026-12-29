// gRPC contracts of the code a customer gives the shipper, mirrors proto/fulfillment/v1/handover-code.proto.
// The package name is FULFILLMENT_PACKAGE. `false` is not on the wire.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';

export const HANDOVER_CODE_SERVICE_NAME = 'HandoverCodeService';

export interface HandoverCodeRequest {
  actor: VerifiedActor;
  orderId: string;
}

/** Only for the buyer. It is not in any other answer, notice or log. */
export interface HandoverCode {
  /** Six digits. Absent while it is locked. */
  code?: string;
  /** Too many wrong tries: the store makes a new one. */
  isLocked?: boolean;
}

/**
 * ORDER_NOT_FOUND (404), DELIVERY_NOT_ON_THE_WAY (409) and DELIVERY_CODES_UNAVAILABLE (503) of
 * ORDER_REASONS and SHIPPER_TRIP_REASONS.
 */
export interface HandoverCodeServiceHandler {
  getHandoverCode(request: HandoverCodeRequest): Promise<HandoverCode>;
}

export interface HandoverCodeServiceClient {
  getHandoverCode(
    request: HandoverCodeRequest,
    metadata?: Metadata,
  ): Observable<HandoverCode>;
}
