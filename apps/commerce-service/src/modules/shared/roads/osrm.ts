import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isRecord } from '@app/common';
import type { RoadPoint } from './road-point';
import { storePoint } from './store-point';

const TIMEOUT_MS = 3000;
/** More is refused by OSRM (`max-table-size`). */
export const MAX_TABLE_POINTS = 100;

/**
 * The table service of OSRM. It gets the points, never the address or who lives there. Throws when it
 * is not configured or does not answer.
 */
@Injectable()
export class Osrm {
  constructor(private readonly config: ConfigService) {}

  /** Driving seconds by row and column. Null: no road. */
  async durations(points: readonly RoadPoint[]): Promise<(number | null)[][]> {
    const { durations } = await this.table(points, 'duration');
    return listOf(durations, points.length).map((row) =>
      listOf(row, points.length).map(numberOrNull),
    );
  }

  /** How a point is reached from the store. No `roadMeters`: no road. */
  async reach(
    point: RoadPoint,
  ): Promise<{ snapMeters: number; roadMeters: number | null }> {
    const { destinations, distances } = await this.table(
      [storePoint(this.config), point],
      'duration,distance',
    );
    const [, place] = listOf(destinations, 2);
    const [fromStore] = listOf(distances, 2);
    return {
      snapMeters: numberOf(isRecord(place) ? place.distance : undefined),
      roadMeters: numberOrNull(listOf(fromStore, 2)[1]),
    };
  }

  private async table(
    points: readonly RoadPoint[],
    annotations: string,
  ): Promise<Record<string, unknown>> {
    const baseUrl = this.config.get<string>(
      'commerce.deliveryRouting.osrmBaseUrl',
    );
    if (!baseUrl) throw new Error('OSRM is not configured');
    const path = points.map(({ lat, lng }) => `${lng},${lat}`).join(';');
    const url = new URL(
      `table/v1/driving/${path}`,
      `${baseUrl.replace(/\/+$/, '')}/`,
    );
    url.searchParams.set('annotations', annotations);
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    });
    if (!response.ok) throw new Error(`OSRM answered ${response.status}`);
    const body: unknown = await response.json();
    return isRecord(body) ? body : {};
  }
}

function listOf(value: unknown, size: number): unknown[] {
  if (!Array.isArray(value) || value.length !== size) throw unreadable();
  return value;
}

function numberOrNull(value: unknown): number | null {
  return value === null ? null : numberOf(value);
}

function numberOf(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw unreadable();
  }
  return value;
}

function unreadable(): Error {
  return new Error('OSRM answered something else');
}
