import type { RoadDistance } from '../domain/delivery-fee';

export const ROAD_DISTANCES = Symbol('ROAD_DISTANCES');

export interface RoadDistances {
  /** From the store. 503 `DELIVERY_ROUTING_UNAVAILABLE` when it cannot be measured. */
  toPoint(point: {
    readonly lat: number;
    readonly lng: number;
  }): Promise<RoadDistance>;
}
