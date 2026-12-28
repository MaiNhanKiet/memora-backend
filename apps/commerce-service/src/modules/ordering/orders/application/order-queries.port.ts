import type {
  FulfillmentMethod,
  OrderActionCounts,
  OrderStageCounts,
  OrderStatus,
  OrderWait,
} from '@app/contracts';

export const ORDER_QUERIES = Symbol('ORDER_QUERIES');

export interface OrderFilter {
  /** Absent: the orders of everybody, for staff. */
  readonly customerId?: string;
  readonly status?: OrderStatus;
  /** Part of the order code, of the name or of the phone number of the recipient. */
  readonly search?: string;
  readonly waiting?: OrderWait;
}

export interface ListedOrder {
  readonly id: string;
  readonly orderCode: string;
  readonly status: OrderStatus;
  readonly fulfillmentMethod: FulfillmentMethod;
  readonly recipientName: string;
  readonly recipientPhone: string;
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
}
