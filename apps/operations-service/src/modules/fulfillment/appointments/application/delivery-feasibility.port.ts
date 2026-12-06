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

export const DELIVERY_FEASIBILITY = Symbol('DELIVERY_FEASIBILITY');

export interface DeliveryFeasibility {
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
    arrivalSeconds: number[];
  }>;
}
