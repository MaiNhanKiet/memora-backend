import type {
  DeliveryRequestState,
  DeliveryRequestType,
  ListedDeliveryRequest,
} from '@app/contracts';
import type { DeliveredOrder } from '../../../shared/deliveries/delivery-notices';
import type { KnownRoads } from '../../../shared/roads/driving-times';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type {
  DeliveryChoice,
  DeliveryRules,
} from '../../delivery-booking/domain/delivery-choice';

export const STAFF_REQUEST_REPOSITORY = Symbol('STAFF_REQUEST_REPOSITORY');

/** A request with its order, as it is stored. */
export interface ListedRequest {
  readonly view: Omit<ListedDeliveryRequest, 'distanceKm'>;
  readonly order: DeliveredOrder;
  /** Where the customer wants it. Absent: the order is collected at the store now. */
  readonly point?: RoadPoint;
}

export interface RequestFilter {
  readonly requestType?: DeliveryRequestType;
  readonly status?: DeliveryRequestState;
}

export interface StaffRequestRepository {
  /** Oldest first. */
  list(
    filter: RequestFilter,
    page: { skip: number; take: number },
  ): Promise<{ items: ListedRequest[]; total: number }>;
  /** Where to go on that day, with the place of the request. */
  points(requestId: string, date: string): Promise<RoadPoint[]>;
  /**
   * The offer takes no place. Undefined: a way is needed that `roads` does not know. Not new: the same
   * offer was made before and still stands.
   */
  propose(input: {
    readonly requestId: string;
    readonly choice: DeliveryChoice;
    readonly feeVnd?: bigint;
    readonly note?: string;
    readonly rules: DeliveryRules;
    readonly shipperUserIds: readonly string[];
    readonly roads: KnownRoads;
    readonly actorUserId: string;
    readonly clock: () => Date;
  }): Promise<{ item: ListedRequest; isNew: boolean } | undefined>;
  /** The same words again: the same answer. */
  reject(input: {
    readonly requestId: string;
    readonly replyNote: string;
    readonly actorUserId: string;
    readonly clock: () => Date;
  }): Promise<{ item: ListedRequest; isNew: boolean }>;
}
