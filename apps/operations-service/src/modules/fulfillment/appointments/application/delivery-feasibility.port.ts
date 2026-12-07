export interface DeliveryPoint {
  readonly latitude: number;
  readonly longitude: number;
}

export interface DeliveryRoutingStop {
  readonly point: DeliveryPoint;
  readonly windowStart: string;
  readonly windowEnd: string;
}

export function readDeliveryPoint(value: unknown): DeliveryPoint | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    !('latitude' in value) ||
    !('longitude' in value)
  )
    return undefined;
  const { latitude, longitude } = value;
  return typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude)
    ? { latitude, longitude }
    : undefined;
}

export type ServiceAreaReason = 'OFF_ROAD' | 'TOO_FAR';

export interface ServiceAreaCheck {
  readonly inServiceArea: boolean;
  readonly reason?: ServiceAreaReason;
  /** Road distance from the Store in km; null when OSRM finds no route. */
  readonly roadDistanceKm: number | null;
  /** Distance in metres from the point to the nearest routable road. */
  readonly snapDistanceMeters: number;
}

export const DELIVERY_FEASIBILITY = Symbol('DELIVERY_FEASIBILITY');

export interface DeliveryFeasibility {
  /** Throws ServiceUnavailableException when routing is unconfigured or down. */
  checkServiceArea(point: DeliveryPoint): Promise<ServiceAreaCheck>;
  canFit(
    points: readonly DeliveryPoint[],
    tripCapacities: readonly number[],
  ): Promise<boolean>;
  canFollow(stops: readonly DeliveryRoutingStop[]): Promise<boolean>;
  estimate(
    stops: readonly DeliveryPoint[],
    origin?: DeliveryPoint,
  ): Promise<number[]>;
  plan(
    points: readonly DeliveryPoint[],
    tripCapacities: readonly number[],
  ): Promise<{
    routes: number[][];
    unplanned: number[];
    /** Why each entry of `unplanned` (same order) could not be placed. */
    unplannedReasons: ('CAPACITY' | 'TIME_WINDOW' | 'NO_ROUTE')[];
    arrivalSeconds: number[];
  }>;
}
