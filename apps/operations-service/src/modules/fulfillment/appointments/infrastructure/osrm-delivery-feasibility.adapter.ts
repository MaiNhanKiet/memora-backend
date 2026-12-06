import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  DeliveryFeasibility,
  DeliveryPoint,
  DeliveryRoutingStop,
} from '../application/delivery-feasibility.port';

const START_TO_FIRST_CUSTOMER_SECONDS = 3600;
const SERVICE_SECONDS = 600;
const RETURN_TO_STORE_SECONDS = 8.5 * 3600;

function isDuration(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function parseMatrix(value: unknown, size: number): (number | null)[][] {
  if (
    !value ||
    typeof value !== 'object' ||
    !('durations' in value) ||
    !Array.isArray(value.durations) ||
    value.durations.length !== size
  ) {
    throw new Error('Invalid OSRM Table response');
  }
  return value.durations.map((row: unknown) => {
    if (
      !Array.isArray(row) ||
      row.length !== size ||
      !row.every((cell: unknown) => cell === null || isDuration(cell))
    ) {
      throw new Error('Invalid OSRM durations');
    }
    return row.map((cell: unknown) => (isDuration(cell) ? cell : null));
  });
}

@Injectable()
export class OsrmDeliveryFeasibility implements DeliveryFeasibility {
  constructor(private readonly config: ConfigService) {}

  async canFit(
    points: readonly DeliveryPoint[],
    tripCapacities: readonly number[],
  ) {
    return (await this.plan(points, tripCapacities)).unplanned.length === 0;
  }

  async plan(
    points: readonly DeliveryPoint[],
    tripCapacities: readonly number[],
  ) {
    const matrix = await this.durationMatrix(points);
    return this.planRoster(matrix, tripCapacities);
  }

  async canFollow(stops: readonly DeliveryRoutingStop[]) {
    const matrix = await this.durationMatrix(stops.map(({ point }) => point));
    let elapsed = 0;
    for (let index = 1; index < matrix.length; index++) {
      const travel = matrix[index - 1][index];
      if (travel === null) return false;
      const { windowStart, windowEnd } = stops[index - 1];
      elapsed =
        Math.max(
          START_TO_FIRST_CUSTOMER_SECONDS,
          this.fromDeparture(windowStart),
          elapsed + travel,
        ) + SERVICE_SECONDS;
      if (elapsed > this.fromDeparture(windowEnd)) return false;
    }
    const returnToStore = matrix[matrix.length - 1][0];
    return (
      returnToStore !== null &&
      elapsed + returnToStore <= RETURN_TO_STORE_SECONDS
    );
  }

  async estimate(stops: readonly DeliveryPoint[], origin?: DeliveryPoint) {
    const matrix = await this.durationMatrix(stops, origin);
    const arrivals: number[] = [];
    let seconds = 0;
    for (let index = 1; index < matrix.length; index++) {
      const travel = matrix[index - 1][index];
      if (travel === null) break;
      seconds += travel;
      arrivals.push(seconds);
      seconds += SERVICE_SECONDS;
    }
    return arrivals;
  }

  private fromDeparture(clockTime: string) {
    const [hours, minutes] = clockTime.split(':').map(Number);
    return (hours - 8) * 3600 + minutes * 60;
  }

  private async durationMatrix(
    points: readonly DeliveryPoint[],
    origin?: DeliveryPoint,
  ) {
    const base = this.config.get<string>(
      'operations.deliveryRouting.osrmBaseUrl',
    );
    const latitude = this.config.get<number>(
      'operations.deliveryRouting.storeLatitude',
    );
    const longitude = this.config.get<number>(
      'operations.deliveryRouting.storeLongitude',
    );
    if (!base || latitude === undefined || longitude === undefined) {
      throw new ServiceUnavailableException(
        'Delivery route planning is unavailable',
      );
    }
    const coordinates = [origin ?? { latitude, longitude }, ...points];
    const path = coordinates
      .map((point) => `${point.longitude},${point.latitude}`)
      .join(';');
    try {
      const url = new URL(
        'table/v1/driving/' + path,
        base.replace(/\/+$/, '') + '/',
      );
      url.searchParams.set('annotations', 'duration');
      const response = await fetch(url, {
        signal: AbortSignal.timeout(2000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('OSRM Table is unavailable');
      return parseMatrix(await response.json(), coordinates.length);
    } catch (cause: unknown) {
      throw new ServiceUnavailableException(
        'Delivery route planning is unavailable',
        { cause },
      );
    }
  }

  private planRoster(
    matrix: (number | null)[][],
    tripCapacities: readonly number[],
  ) {
    const unplanned = new Set(matrix.slice(1).map((_, index) => index + 1));
    const arrivalSeconds = matrix.slice(1).map(() => 0);
    const trips = tripCapacities.map((capacity) => ({
      capacity,
      elapsed: 0,
      last: 0,
      stops: [] as number[],
    }));
    while (unplanned.size) {
      let best:
        | {
            point: number;
            trip: (typeof trips)[number];
            elapsed: number;
            finish: number;
          }
        | undefined;
      for (const point of unplanned) {
        for (const trip of trips) {
          if (trip.capacity <= 0) continue;
          const travel = matrix[trip.last][point];
          const returnToStore = matrix[point][0];
          if (travel === null || returnToStore === null) continue;
          const elapsed =
            Math.max(START_TO_FIRST_CUSTOMER_SECONDS, trip.elapsed + travel) +
            SERVICE_SECONDS;
          const finish = elapsed + returnToStore;
          if (
            finish <= RETURN_TO_STORE_SECONDS &&
            (!best || finish < best.finish)
          ) {
            best = { point, trip, elapsed, finish };
          }
        }
      }
      if (!best) break;
      unplanned.delete(best.point);
      best.trip.capacity--;
      best.trip.last = best.point;
      best.trip.elapsed = best.elapsed;
      best.trip.stops.push(best.point - 1);
      arrivalSeconds[best.point - 1] = best.elapsed - SERVICE_SECONDS;
    }
    return {
      routes: trips.map(({ stops }) => stops),
      unplanned: [...unplanned].map((point) => point - 1),
      arrivalSeconds,
    };
  }
}
