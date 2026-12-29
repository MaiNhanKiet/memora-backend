import { Injectable, Logger } from '@nestjs/common';
import type { ListedDeliveryRequest } from '@app/contracts';
import { shownKm } from '../../../shared/deliveries/delivery-issues';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { Osrm } from '../../../shared/roads/osrm';
import { pointKey, type RoadPoint } from '../../../shared/roads/road-point';
import { TimedCache } from '../../../shared/timed-cache';
import type { ListedRequest } from './staff-request.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
const POINTS_REMEMBERED = 1000;

/** What the shop sees of the requests, with the distance: a fee for a far address starts from it. */
@Injectable()
export class RequestViews {
  private readonly logger = new Logger(RequestViews.name);
  private readonly distances = new TimedCache<number | null>(
    DAY_MS,
    POINTS_REMEMBERED,
  );

  constructor(private readonly osrm: Osrm) {}

  show(items: readonly ListedRequest[]): Promise<ListedDeliveryRequest[]> {
    return Promise.all(
      items.map(async ({ view, point }) => ({
        ...view,
        distanceKm: point && (await this.distanceKm(point)),
      })),
    );
  }

  /** Without OSRM the request is still worth showing. */
  private async distanceKm(point: RoadPoint): Promise<number | undefined> {
    const key = pointKey(point);
    const known = this.distances.get(key);
    if (known !== undefined) return known ?? undefined;
    try {
      const { roadMeters } = await this.osrm.reach(point);
      const km = roadMeters === null ? null : shownKm(roadMeters / 1000);
      this.distances.set(key, km);
      return km ?? undefined;
    } catch (error: unknown) {
      this.logger.warn(`A distance was not asked (${codeOf(error)})`);
      return undefined;
    }
  }
}
