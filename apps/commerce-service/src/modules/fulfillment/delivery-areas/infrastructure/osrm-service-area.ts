import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { DEFAULT_MAX_SNAP_METERS } from '../../../shared/roads/max-snap';
import { Osrm } from '../../../shared/roads/osrm';
import type { RoadPoint } from '../../../shared/roads/road-point';
import type { AreaCheck, ServiceArea } from '../application/service-area.port';

const DEFAULT_MAX_ROAD_KM = 30;

@Injectable()
export class OsrmServiceArea implements ServiceArea {
  private readonly logger = new Logger(OsrmServiceArea.name);

  constructor(
    private readonly osrm: Osrm,
    private readonly config: ConfigService,
  ) {}

  async check(point: RoadPoint): Promise<AreaCheck> {
    try {
      return this.assess(await this.osrm.reach(point));
    } catch (error: unknown) {
      this.logger.error(`A point was not checked (${codeOf(error)})`);
      return { inServiceArea: false, outOfAreaReason: 'ROUTING_UNAVAILABLE' };
    }
  }

  private assess({
    snapMeters,
    roadMeters,
  }: Awaited<ReturnType<Osrm['reach']>>): AreaCheck {
    const reason =
      snapMeters > this.limit('maxSnapMeters', DEFAULT_MAX_SNAP_METERS)
        ? 'OFF_ROAD'
        : roadMeters === null ||
            roadMeters > this.limit('maxRoadKm', DEFAULT_MAX_ROAD_KM) * 1000
          ? 'TOO_FAR'
          : undefined;
    return {
      inServiceArea: reason === undefined,
      outOfAreaReason: reason,
      roadDistanceKm:
        roadMeters === null ? undefined : Math.round(roadMeters / 100) / 10,
      snapDistanceMeters: Math.round(snapMeters),
    };
  }

  private limit(name: 'maxSnapMeters' | 'maxRoadKm', otherwise: number) {
    return (
      this.config.get<number>(`commerce.deliveryRouting.${name}`) ?? otherwise
    );
  }
}
