import { Inject, Injectable } from '@nestjs/common';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { deliveryQuote, type DeliveryQuote } from '../domain/delivery-fee';
import type { FulfillmentChoice } from './fulfillment-choice';
import { ROAD_DISTANCES, type RoadDistances } from './road-distances.port';

@Injectable()
export class DeliveryFees {
  constructor(
    @Inject(ROAD_DISTANCES) private readonly roads: RoadDistances,
    private readonly settings: PlatformSettings,
  ) {}

  /** Free at the store. */
  async quote({ address }: FulfillmentChoice): Promise<DeliveryQuote> {
    if (!address) return { feeVnd: 0n };
    const [distance, bands] = await Promise.all([
      this.roads.toPoint(address),
      this.settings.get('delivery_fee_bands'),
    ]);
    return deliveryQuote(distance, bands);
  }
}
