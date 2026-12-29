import type { DeliveryOutOfAreaReason } from '@app/contracts';
import type { RoadPoint } from '../../../shared/roads/road-point';

export const SERVICE_AREA = Symbol('SERVICE_AREA');

/** What the map shows about a point. It decides nothing: the fee and the city are checked with the order. */
export interface AreaCheck {
  readonly inServiceArea: boolean;
  readonly outOfAreaReason?: DeliveryOutOfAreaReason;
  readonly roadDistanceKm?: number;
  readonly snapDistanceMeters?: number;
}

export interface ServiceArea {
  /** Never fails: `ROUTING_UNAVAILABLE` when OSRM does not answer. */
  check(point: RoadPoint): Promise<AreaCheck>;
}
