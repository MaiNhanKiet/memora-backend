import type { RoadPoint } from '../../../shared/roads/road-point';

/** The place every route starts from and comes back to; the stops are 1, 2, 3. */
export const STORE = 0;
const NO_ROAD_SECONDS = 1e7;

/** Whole seconds between the places of one day. The time spent at a stop is part of the way to it. */
export class TravelTimes {
  private readonly size: number;
  private readonly seconds: Int32Array;

  constructor(
    places: readonly RoadPoint[],
    stopSeconds: number,
    secondsBetween: (from: RoadPoint, to: RoadPoint) => number | null,
  ) {
    this.size = places.length;
    this.seconds = new Int32Array(this.size * this.size);
    places.forEach((from, row) =>
      places.forEach((to, column) => {
        if (row === column) return;
        const driving = secondsBetween(from, to);
        this.seconds[row * this.size + column] =
          (driving === null ? NO_ROAD_SECONDS : Math.ceil(driving)) +
          (column === STORE ? 0 : stopSeconds);
      }),
    );
  }

  between(from: number, to: number): number {
    return this.seconds[from * this.size + to];
  }

  thereAndBack(from: number, to: number): number {
    return this.between(from, to) + this.between(to, from);
  }

  /** From the store past these stops and back. */
  ofPath(path: readonly number[]): number {
    if (!path.length) return 0;
    let total = 0;
    let at = STORE;
    for (const next of path) {
      total += this.between(at, next);
      at = next;
    }
    return total + this.between(at, STORE);
  }
}
