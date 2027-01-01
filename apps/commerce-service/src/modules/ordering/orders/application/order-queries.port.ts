import type {
  DeliveryShift,
  FulfillmentMethod,
  OrderActionCounts,
  OrderStageCounts,
  OrderStatus,
} from '@app/contracts';
import type { DeliveryProgress } from '../../shared/domain/delivery-progress';
import type { TimelineStep } from '../domain/order-timeline';

export const ORDER_QUERIES = Symbol('ORDER_QUERIES');

/** What a staff list asks for. */
export type WaitFilter =
  | { readonly for: 'STOCK' | 'FINGERPRINT' }
  | {
      readonly for: 'PICKUP' | 'DELIVERY_DATE';
      /** `delivery_max_customer_failures` of the settings. */
      readonly maxFailures: number;
    };

export interface OrderFilter {
  /** Absent: the orders of everybody, for staff. */
  readonly customerId?: string;
  readonly status?: OrderStatus;
  /** Part of the order code, of the name or of the phone number of the recipient. */
  readonly search?: string;
  readonly waiting?: WaitFilter;
}

export interface ListedOrder {
  readonly id: string;
  readonly orderCode: string;
  readonly status: OrderStatus;
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly recipientName: string;
  readonly recipientPhone?: string;
  readonly createdAt: Date;
  readonly ringCount: number;
  readonly firstRingName: string;
  readonly totalVnd: bigint;
  /** Of the open deposit. */
  readonly depositExpiresAt?: Date;
  readonly waitingForStock: boolean;
  readonly waitingForFingerprint: boolean;
  readonly hasEngravingToConfirm: boolean;
  readonly hasShortageToDecide: boolean;
  /** The next two only say something once the rings are ready. */
  readonly paidVnd: bigint;
  readonly delivery: DeliveryProgress;
  readonly isFetchable: boolean;
  /** The delivery that is booked or on its way. `date`: `YYYY-MM-DD` */
  readonly booked?: { readonly date: string; readonly shift: DeliveryShift };
}

export interface RecordedEvent {
  readonly id: string;
  readonly action: string;
  readonly at: Date;
  /** Absent: the system. */
  readonly actor?: { readonly userId: string; readonly fullName: string };
  readonly changes?: unknown;
}

export interface OrderQueries {
  /** Newest first. */
  list(
    filter: OrderFilter,
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ items: ListedOrder[]; total: number }>;
  stageCounts(): Promise<Required<OrderStageCounts>>;
  actionCounts(): Promise<Required<OrderActionCounts>>;
  /** Newest first. */
  events(orderId: string): Promise<RecordedEvent[]>;
  /** What happened to its deliveries, in no order. */
  deliverySteps(orderId: string): Promise<TimelineStep[]>;
}
