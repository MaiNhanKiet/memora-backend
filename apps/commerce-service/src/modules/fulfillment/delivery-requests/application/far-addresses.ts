import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DELIVERY_ISSUES,
  DELIVERY_REASONS,
  DELIVERY_REQUEST_REASONS,
  ORDER_REASONS,
} from '@app/contracts';
import { DeliveryCity } from '../../../shared/addresses/delivery-city';
import {
  deliveryIssue,
  feeBandOf,
  shownKm,
} from '../../../shared/deliveries/delivery-issues';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { orOutage } from '../../../shared/outage';
import { Refusal } from '../../../shared/refusal';
import { DEFAULT_MAX_SNAP_METERS } from '../../../shared/roads/max-snap';
import { Osrm } from '../../../shared/roads/osrm';
import type { RoadPoint } from '../../../shared/roads/road-point';

/** An address the store has no fee for. A person of the store names one. */
@Injectable()
export class FarAddresses {
  private readonly logger = new Logger(FarAddresses.name);

  constructor(
    private readonly city: DeliveryCity,
    private readonly osrm: Osrm,
    private readonly settings: PlatformSettings,
    private readonly config: ConfigService,
  ) {}

  /** Refused where nobody can drive to, and where the customer can order without asking. */
  async require(point: RoadPoint): Promise<void> {
    if (!(await this.city.includes(point))) {
      throw notPossible(DELIVERY_ISSUES.OUTSIDE_CITY);
    }
    const [{ snapMeters, roadMeters }, bands] = await Promise.all([
      orOutage(DELIVERY_REASONS.ROUTE_UNAVAILABLE, this.logger, () =>
        this.osrm.reach(point),
      ),
      this.settings.get('delivery_fee_bands'),
    ]);
    const maxSnapMeters =
      this.config.get<number>('commerce.deliveryRouting.maxSnapMeters') ??
      DEFAULT_MAX_SNAP_METERS;
    if (snapMeters > maxSnapMeters) throw notPossible(DELIVERY_ISSUES.OFF_ROAD);
    if (roadMeters === null) throw notPossible(DELIVERY_ISSUES.TOO_FAR);
    if (feeBandOf(shownKm(roadMeters / 1000), bands)) {
      throw new Refusal(DELIVERY_REQUEST_REASONS.ADDRESS_IN_AREA);
    }
  }
}

function notPossible(code: Parameters<typeof deliveryIssue>[0]): Refusal {
  return new Refusal(ORDER_REASONS.DELIVERY_NOT_POSSIBLE, [
    deliveryIssue(code),
  ]);
}
