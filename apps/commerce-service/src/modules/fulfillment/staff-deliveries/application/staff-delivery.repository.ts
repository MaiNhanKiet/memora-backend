import type {
  DeliveryShift,
  DeliveryState,
  FaultParty,
  ParcelCondition,
} from '@app/contracts';
import type { ShortenedTrip } from '../../../shared/deliveries/close-gap';
import type { RingsBack } from '../../../shared/deliveries/rebook-notice';
import type { DeliveryRecord } from '../../shared/domain/delivery-record';

export const STAFF_DELIVERY_REPOSITORY = Symbol('STAFF_DELIVERY_REPOSITORY');

export interface ListedDelivery {
  readonly id: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  readonly recipientName: string;
  readonly recipientPhone?: string;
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
  /** When the Manager settled the parcel: back, or lost by `record`. */
  readonly returnedAt?: Date;
  readonly createdAt: Date;
  /** What the shipper wrote when it failed, and the Manager when it came back. */
  readonly record?: DeliveryRecord;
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
  /** Writes down that the customer gets another code. Only while the rings are on their way. */
  noteNewCode(input: {
    readonly deliveryId: string;
    readonly actorUserId: string;
  }): Promise<ListedDelivery>;
  /** The store has the rings, or they are LOST. `ringsBack`: the customer can get them again. */
  takeBack(input: {
    readonly deliveryId: string;
    readonly condition: ParcelCondition;
    readonly faultParty?: FaultParty;
    readonly note?: string;
    /** Refused when the Manager has to decide about the parcel. */
    readonly byStoreStaff: boolean;
    /** `delivery_max_customer_failures` of the settings. */
    readonly maxFailures: number;
    readonly actorUserId: string;
    readonly now: Date;
  }): Promise<{
    readonly delivery: ListedDelivery;
    readonly ringsBack?: RingsBack;
  }>;
}
