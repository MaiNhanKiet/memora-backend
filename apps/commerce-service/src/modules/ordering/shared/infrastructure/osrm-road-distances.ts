import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isRecord } from '@app/common';
import { ORDER_REASONS } from '@app/contracts';
import { orOutage } from '../../../shared/outage';
import { DEFAULT_MAX_SNAP_METERS } from '../../../shared/roads/max-snap';
import type { RoadDistances } from '../application/road-distances.port';
import type { RoadDistance } from '../domain/delivery-fee';

const TIMEOUT_MS = 2000;

/** `OPERATIONS_DELIVERY_*`, the same settings the delivery trips use. */
interface RoutingConfig {
  readonly osrmBaseUrl?: string;
  readonly storeLatitude?: number;
  readonly storeLongitude?: number;
  readonly maxSnapMeters?: number;
}

/** The table service of OSRM. It gets the two points, never the address or who lives there. */
@Injectable()
export class OsrmRoadDistances implements RoadDistances {
  private readonly logger = new Logger(OsrmRoadDistances.name);

  constructor(private readonly config: ConfigService) {}

  toPoint(point: { lat: number; lng: number }): Promise<RoadDistance> {
    return orOutage(ORDER_REASONS.ROUTING_UNAVAILABLE, this.logger, () =>
      this.measure(point),
    );
  }

  private async measure({
    lat,
    lng,
  }: {
    lat: number;
    lng: number;
  }): Promise<RoadDistance> {
    const {
      osrmBaseUrl,
      storeLatitude,
      storeLongitude,
      maxSnapMeters = DEFAULT_MAX_SNAP_METERS,
    } = this.config.get<RoutingConfig>('commerce.deliveryRouting') ?? {};
    if (
      !osrmBaseUrl ||
      storeLatitude === undefined ||
      storeLongitude === undefined
    ) {
      throw new Error('Routing is not configured');
    }
    const url = new URL(
      `table/v1/driving/${storeLongitude},${storeLatitude};${lng},${lat}`,
      `${osrmBaseUrl.replace(/\/+$/, '')}/`,
    );
    url.searchParams.set('annotations', 'duration,distance');
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`OSRM answered ${response.status}`);
    const { snapMeters, roadMeters } = readTable(await response.json());
    if (snapMeters > maxSnapMeters) return { problem: 'OFF_ROAD' };
    return roadMeters === null
      ? { problem: 'NO_ROAD' }
      : { km: roadMeters / 1000 };
  }
}

/** `null`: no road leads there. */
function readTable(body: unknown): {
  snapMeters: number;
  roadMeters: number | null;
} {
  const { destinations, distances } = isRecord(body) ? body : {};
  const [, point] = Array.isArray(destinations)
    ? (destinations as unknown[])
    : [];
  const snapMeters = isRecord(point) ? point.distance : undefined;
  const [row] = Array.isArray(distances) ? (distances as unknown[]) : [];
  const roadMeters = Array.isArray(row) ? (row as unknown[])[1] : undefined;
  if (
    !isDistance(snapMeters) ||
    !(roadMeters === null || isDistance(roadMeters))
  ) {
    throw new Error('OSRM answered something else');
  }
  return { snapMeters, roadMeters };
}

function isDistance(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
