import type {
  DeliveryShift,
  DeliveryState,
  NoTripCause,
  TripShift,
  TripState,
} from '@app/contracts';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type { Evidence } from '../../shared/domain/delivery-record';

export interface StoredTrip {
  readonly id: string;
  readonly code: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly shift: TripShift;
  readonly status: TripState;
  readonly shipperUserId: string;
  readonly shipperName: string;
  /** In the order of driving. */
  readonly stops: readonly { readonly point: RoadPoint }[];
}

export interface TripWithStops extends StoredTrip {
  readonly stops: readonly StoredStop[];
}

export interface StoredStop {
  readonly stopNo: number;
  readonly deliveryId: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly recipientName: string;
  readonly recipientPhone?: string;
  readonly address: string;
  readonly addressNote?: string;
  readonly point: RoadPoint;
  readonly arrivesAt?: Date;
  readonly ringCount: number;
  readonly status: DeliveryState;
  readonly isPaid: boolean;
  readonly deliveredAt?: Date;
  readonly failureReason?: string;
  readonly faultParty?: string;
  readonly failureNote?: string;
  readonly evidence?: Evidence;
  /** When the Manager settled the parcel: back, or lost. */
  readonly returnedAt?: Date;
  readonly isLost: boolean;
  readonly parcelIssue?: string;
  readonly parcelIssueAt?: Date;
  readonly arrivingToldAt?: Date;
}

/** A booking without a trip. */
export interface WaitingBooking {
  readonly deliveryId: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly recipientName: string;
  readonly recipientPhone?: string;
  readonly address: string;
  readonly shift: DeliveryShift;
}

export interface StoredDay {
  readonly trips: readonly StoredTrip[];
  readonly waiting: readonly WaitingBooking[];
  /** By delivery, what the last plan of the day had no place for. Absent: the day is not planned. */
  readonly leftOut?: ReadonlyMap<string, NoTripCause>;
  /** Deliveries that were a stop of a trip of the day once. */
  readonly hadTrip: ReadonlySet<string>;
  /** Requests for this very day that nobody has decided. */
  readonly waitingSameDayCount: number;
}
