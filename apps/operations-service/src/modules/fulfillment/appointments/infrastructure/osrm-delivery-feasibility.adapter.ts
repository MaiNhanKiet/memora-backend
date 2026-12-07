import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  DeliveryFeasibility,
  DeliveryPoint,
  DeliveryRoutingStop,
  ServiceAreaCheck,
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

function parseServiceAreaTable(value: unknown) {
  const body = (value ?? {}) as {
    destinations?: { distance?: unknown }[];
    distances?: unknown[];
  };
  const snap = body.destinations?.[1]?.distance;
  const row: unknown = Array.isArray(body.distances)
    ? body.distances[0]
    : undefined;
  const road: unknown = Array.isArray(row) ? (row[1] as unknown) : undefined;
  if (
    typeof snap !== 'number' ||
    !Number.isFinite(snap) ||
    snap < 0 ||
    !(road === null || (typeof road === 'number' && Number.isFinite(road)))
  ) {
    throw new Error('Invalid OSRM service area response');
  }
  return { snapMeters: snap, roadMeters: road };
}

@Injectable()
export class OsrmDeliveryFeasibility implements DeliveryFeasibility {
  constructor(private readonly config: ConfigService) {}

  async checkServiceArea(point: DeliveryPoint): Promise<ServiceAreaCheck> {
    const { base, store } = this.routing();
    const maxSnapMeters =
      this.config.get<number>('operations.deliveryRouting.maxSnapMeters') ??
      500;
    const maxRoadKm =
      this.config.get<number>('operations.deliveryRouting.maxRoadKm') ?? 30;
    let table: ReturnType<typeof parseServiceAreaTable>;
    try {
      const url = new URL(
        `table/v1/driving/${store.longitude},${store.latitude};${point.longitude},${point.latitude}`,
        base.replace(/\/+$/, '') + '/',
      );
      url.searchParams.set('annotations', 'duration,distance');
      const response = await fetch(url, {
        signal: AbortSignal.timeout(2000),
        redirect: 'error',
      });
      if (!response.ok) throw new Error('OSRM Table is unavailable');
      table = parseServiceAreaTable(await response.json());
    } catch (cause: unknown) {
      throw new ServiceUnavailableException(
        'Delivery route planning is unavailable',
        { cause },
      );
    }
    const snapDistanceMeters = Math.round(table.snapMeters);
    const roadDistanceKm =
      table.roadMeters === null
        ? null
        : Math.round(table.roadMeters / 100) / 10;
    const reason =
      table.snapMeters > maxSnapMeters
        ? ('OFF_ROAD' as const)
        : roadDistanceKm === null || table.roadMeters! > maxRoadKm * 1000
          ? ('TOO_FAR' as const)
          : undefined;
    return {
      inServiceArea: reason === undefined,
      ...(reason && { reason }),
      roadDistanceKm,
      snapDistanceMeters,
    };
  }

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

  private routing() {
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
    return { base, store: { latitude, longitude } };
  }

  private async durationMatrix(
    points: readonly DeliveryPoint[],
    origin?: DeliveryPoint,
  ) {
    const { base, store } = this.routing();
    const coordinates = [origin ?? store, ...points];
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
    // No route from or to the Store beats a full roster, which beats the time limit.
    const reasonOf = (point: number) =>
      matrix[0][point] === null || matrix[point][0] === null
        ? ('NO_ROUTE' as const)
        : trips.every((trip) => trip.capacity <= 0)
          ? ('CAPACITY' as const)
          : ('TIME_WINDOW' as const);
    return {
      routes: trips.map(({ stops }) => stops),
      unplanned: [...unplanned].map((point) => point - 1),
      unplannedReasons: [...unplanned].map(reasonOf),
      arrivalSeconds,
    };
  }
}
