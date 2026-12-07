import { ConflictException } from '@nestjs/common';
import type {
  DeliveryFeasibility,
  DeliveryPoint,
} from './delivery-feasibility.port';

/** Rejects a pinned point the Store does not serve; 409 with `CODE:<value>`. */
export async function assertDeliveryServiceArea(
  routes: DeliveryFeasibility,
  point: DeliveryPoint,
): Promise<void> {
  const check = await routes.checkServiceArea(point);
  if (check.reason === 'OFF_ROAD')
    throw new ConflictException(
      `DELIVERY_POINT_OFF_ROAD:${check.snapDistanceMeters}`,
    );
  if (check.reason === 'TOO_FAR')
    throw new ConflictException(
      `DELIVERY_POINT_TOO_FAR:${
        check.roadDistanceKm === null
          ? 'unreachable'
          : check.roadDistanceKm.toFixed(1)
      }`,
    );
}
