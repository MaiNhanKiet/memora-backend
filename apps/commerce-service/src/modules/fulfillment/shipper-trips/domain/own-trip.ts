import type { DeliveryState, TripShift, TripState } from '@app/contracts';
import type { RoadPoint } from '../../../shared/roads/road-point';

/** From then on a trip exists for its shipper. */
export const VISIBLE_STATES: TripState[] = [
  'PUBLISHED',
  'IN_PROGRESS',
  'CLOSED',
];

export interface OwnTrip {
  readonly id: string;
  readonly code: string;
  /** `YYYY-MM-DD` */
  readonly date: string;
  readonly shift: TripShift;
  readonly status: TripState;
  readonly startedAt?: Date;
  readonly closedAt?: Date;
  readonly stops: readonly { readonly status: DeliveryState }[];
}

export interface OwnTripWithStops extends OwnTrip {
  readonly stops: readonly OwnStop[];
}

export interface OwnStop {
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
  readonly deliveredAt?: Date;
  readonly failureReason?: string;
  /** When the Manager settled the parcel: back, or lost. */
  readonly returnedAt?: Date;
  readonly isLost: boolean;
  readonly parcelIssue?: string;
  readonly parcelIssueAt?: Date;
  readonly arrivingToldAt?: Date;
}
