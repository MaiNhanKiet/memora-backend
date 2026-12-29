import type { DeliveryFailure, NotDeliveredReason } from '@app/contracts';
import type { DeliveredOrder } from '../../../shared/deliveries/delivery-notices';
import type { ToldTime } from '../../shared/domain/told-times';
import type { FailureReason } from '../domain/failure-reasons';

export const DELIVERY_RESULT_REPOSITORY = Symbol('DELIVERY_RESULT_REPOSITORY');

export interface Failure extends FailureReason {
  readonly result: DeliveryFailure;
  readonly reason: NotDeliveredReason;
  readonly note?: string;
  readonly evidenceAssetId?: string;
}

export interface StopState {
  readonly deliveryId: string;
  readonly tripId: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly isDelivered: boolean;
  /** The trip has started, and this stop has no result. */
  readonly isOnTheWay: boolean;
}

interface ResultInput {
  readonly deliveryId: string;
  readonly shipperUserId: string;
  /** `delivery_stop_minutes` of the settings. */
  readonly stopMinutes: number;
  readonly clock: () => Date;
}

/** How a stop ends. A `Refusal` changes nothing. */
export interface DeliveryResultRepository {
  find(deliveryId: string, shipperUserId: string): Promise<StopState>;
  /** The customer has the rings: the order is over. Undefined: it was before. */
  complete(
    input: ResultInput & {
      /** `warranty_months` of the settings. */
      readonly warrantyMonths: number;
    },
  ): Promise<
    | {
        readonly order: DeliveredOrder;
        readonly warrantyUntil: Date;
        /** The next customers, when the trip is late. */
        readonly told: readonly ToldTime[];
      }
    | undefined
  >;
  /** Undefined: the same was said before. */
  fail(
    input: ResultInput & { readonly failure: Failure },
  ): Promise<
    | { readonly order: DeliveredOrder; readonly told: readonly ToldTime[] }
    | undefined
  >;
}
