import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DELIVERY_REASONS } from '@app/contracts';
import { orOutage } from '../outage';
import { TimedCache } from '../timed-cache';
import { MAX_TABLE_POINTS, Osrm } from './osrm';
import { pointKey, type RoadPoint } from './road-point';
import { storePoint } from './store-point';

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
const PAIRS_REMEMBERED = 100_000;

/** The driving times asked for, as they were at that moment. */
export interface KnownRoads {
  readonly store: RoadPoint;
  /** Null: no road. */
  readonly secondsBetween: (from: RoadPoint, to: RoadPoint) => number | null;
  /** False: one of the ways between these points and the store was not asked for. */
  readonly covers: (points: readonly RoadPoint[]) => boolean;
}

/** How long the ways between the store and the customers take. Only what is not known yet is asked. */
@Injectable()
export class DrivingTimes {
  private readonly logger = new Logger(DrivingTimes.name);
  private readonly answers = new TimedCache<number | null>(
    SIX_HOURS_MS,
    PAIRS_REMEMBERED,
  );

  constructor(
    private readonly config: ConfigService,
    private readonly osrm: Osrm,
  ) {}

  /**
   * The ways between all points of one group and the store, for each group: a group is a day.
   * 503 `ROUTE_SERVICE_UNAVAILABLE` when OSRM does not answer.
   */
  async within(groups: readonly (readonly RoadPoint[])[]): Promise<KnownRoads> {
    return orOutage(
      DELIVERY_REASONS.ROUTE_UNAVAILABLE,
      this.logger,
      async () => {
        const store = storePoint(this.config);
        const places = groups.flatMap((group) =>
          tables(unique([store, ...group])),
        );
        const known = new Map<string, number | null>();
        const missing = places.filter((group) => !this.recall(group, known));
        await Promise.all(
          merged(missing).map((table) => this.ask(table, known)),
        );
        return knownRoads(store, known);
      },
    );
  }

  /** False: at least one way has to be asked for. */
  private recall(
    points: readonly RoadPoint[],
    known: Map<string, number | null>,
  ): boolean {
    let isComplete = true;
    for (const from of points) {
      for (const to of points) {
        const pair = pairKey(from, to);
        const seconds = from === to ? 0 : this.answers.get(pair);
        if (seconds === undefined) isComplete = false;
        else known.set(pair, seconds);
      }
    }
    return isComplete;
  }

  private async ask(
    points: readonly RoadPoint[],
    known: Map<string, number | null>,
  ): Promise<void> {
    const seconds = await this.osrm.durations(points);
    points.forEach((from, row) =>
      points.forEach((to, column) => {
        const pair = pairKey(from, to);
        known.set(pair, seconds[row][column]);
        this.answers.set(pair, seconds[row][column]);
      }),
    );
  }
}

function knownRoads(
  store: RoadPoint,
  known: ReadonlyMap<string, number | null>,
): KnownRoads {
  return {
    store,
    secondsBetween: (from, to) => {
      const seconds = known.get(pairKey(from, to));
      if (seconds === undefined) throw new Error('This way was not asked for');
      return seconds;
    },
    covers: (points) => {
      const places = [store, ...points];
      return places.every((from) =>
        places.every((to) => known.has(pairKey(from, to))),
      );
    },
  };
}

function pairKey(from: RoadPoint, to: RoadPoint): string {
  return `${pointKey(from)};${pointKey(to)}`;
}

/** One of each, as precise as its key: the answer does not depend on who asked first. */
function unique(points: readonly RoadPoint[]): RoadPoint[] {
  const byKey = new Map<string, RoadPoint>();
  for (const point of points) {
    const [lat, lng] = pointKey(point).split(',').map(Number);
    byKey.set(pointKey(point), { lat, lng });
  }
  return [...byKey.values()];
}

/** A group too big for one table becomes several that have every pair in one of them. */
function tables(points: RoadPoint[]): RoadPoint[][] {
  if (points.length <= MAX_TABLE_POINTS) return [points];
  const half = MAX_TABLE_POINTS / 2;
  const parts = Array.from(
    { length: Math.ceil(points.length / half) },
    (_, index) => points.slice(index * half, (index + 1) * half),
  );
  return parts.flatMap((part, index) =>
    parts.slice(index + 1).map((other) => [...part, ...other]),
  );
}

/** As few tables as it takes, instead of one for each day. */
function merged(groups: readonly RoadPoint[][]): RoadPoint[][] {
  const result: RoadPoint[][] = [];
  for (const group of groups) {
    const last = result.at(-1);
    const both = unique([...(last ?? []), ...group]);
    if (last && both.length <= MAX_TABLE_POINTS) {
      result[result.length - 1] = both;
    } else {
      result.push(group);
    }
  }
  return result;
}
