import type { ConfigService } from '@nestjs/config';
import type { RoadPoint } from './road-point';

/** Where every trip starts. Throws when it is not configured. */
export function storePoint(config: ConfigService): RoadPoint {
  const lat = config.get<number>('commerce.deliveryRouting.storeLatitude');
  const lng = config.get<number>('commerce.deliveryRouting.storeLongitude');
  if (lat === undefined || lng === undefined) {
    throw new Error('The place of the store is not configured');
  }
  return { lat, lng };
}
