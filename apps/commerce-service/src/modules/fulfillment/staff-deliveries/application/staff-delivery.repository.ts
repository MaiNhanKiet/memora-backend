import type { DeliveryShift, DeliveryState } from '@app/contracts';
import type { ShortenedTrip } from '../../../shared/deliveries/close-gap';

export const STAFF_DELIVERY_REPOSITORY = Symbol('STAFF_DELIVERY_REPOSITORY');

export interface ListedDelivery {
  readonly id: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  readonly recipientName: string;
  readonly recipientPhone: string;
  /** Undefined: the customer collects the order since then. */
  readonly address?: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly shift: DeliveryShift;
  readonly status: DeliveryState;
  readonly trip?: { readonly id: string; readonly code: string };
  readonly stopNo?: number;
  readonly arrivesAt?: Date;
  readonly deliveredAt?: Date;
  readonly failureReason?: string;
  readonly faultParty?: string;
  readonly returnedAt?: Date;
  readonly createdAt: Date;
}

export interface DeliveryFilter {
  readonly status?: DeliveryState;
  /** `YYYY-MM-DD`, both included. */
  readonly from?: string;
  readonly to?: string;
  readonly search?: string;
}

export interface StaffDeliveryRepository {
  list(
    filter: DeliveryFilter,
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ readonly items: ListedDelivery[]; readonly total: number }>;
  /**
   * The store cannot keep the day: the booking ends and leaves its trip. `isNew` is false when it was
   * cancelled before. A `Refusal` with a code of STAFF_DELIVERY_REASONS changes nothing.
   */
  cancel(input: {
    readonly deliveryId: string;
    readonly reason: string;
    readonly actorUserId: string;
    readonly now: Date;
  }): Promise<{
    readonly delivery: ListedDelivery;
    readonly isNew: boolean;
    readonly shortenedTrip?: ShortenedTrip;
  }>;
}
