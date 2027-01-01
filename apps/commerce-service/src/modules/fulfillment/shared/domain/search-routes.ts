import type { DeliveryShift, TripShift } from '@app/contracts';
import { STORE, type TravelTimes } from './travel-times';

/** One round takes well under a hundredth of a millisecond per stop; only a full day needs them all. */
export const SEARCH_ROUNDS = 4000;
/** When everything has a place already: only for shorter ways. */
const POLISH_ROUNDS = 40;
const MAX_ROUTES_OPENED = 4;
const MAX_STOPS_TAKEN = 12;
/** A new plan may drive a 64th more than the best one: small steps back lead out of dead ends. */
const DETOUR_BITS = 6;

export interface RouteDraft {
  readonly shift: TripShift;
  path: number[];
  /** Driving and stops, until back in the store. */
  seconds: number;
}

interface Draft {
  readonly routes: RouteDraft[];
  unplaced: number[];
  seconds: number;
}

export interface RoutesToFill {
  readonly times: TravelTimes;
  readonly routes: readonly { shift: TripShift; seconds: number }[];
  /** What the customer of place 1, 2, 3 chose. */
  readonly shifts: readonly DeliveryShift[];
  /** Fewer than SEARCH_ROUNDS: what finds a place then finds the same one with all of them. */
  readonly rounds?: number;
}

/**
 * Every stop goes where it adds the least driving. Then a few neighbouring routes lose a part of their
 * stops, which look for a place again together with what was left out, many times over. The best plan
 * leaves out the fewest stops, then drives the least.
 */
export function searchRoutes(
  day: RoutesToFill,
): Pick<Draft, 'routes' | 'unplaced'> {
  const limits = day.routes.map((route) => route.seconds);
  const places = day.shifts.map((_, index) => index + 1);
  const orders = new InsertionOrders(day);
  // A stop too far for a whole shift, or in a shift nobody works, has no place however long we search.
  const possible = places.filter((place) =>
    day.routes.some(
      (route) =>
        takes(route.shift, day.shifts[place - 1]) &&
        day.times.thereAndBack(STORE, place) <= route.seconds,
    ),
  );
  const impossible = places.filter((place) => !possible.includes(place));

  let best = emptyDraft(day);
  best.unplaced = possible;
  for (const order of orders.toStart(possible)) {
    const draft = emptyDraft(day);
    insert(draft, order, day, limits);
    if (isBetter(draft, best)) best = draft;
  }
  if (possible.length > 1) best = improve(best, possible, day, limits, orders);
  return {
    routes: best.routes,
    unplaced: [...best.unplaced, ...impossible].sort((a, b) => a - b),
  };
}

function improve(
  start: Draft,
  places: readonly number[],
  day: RoutesToFill,
  limits: readonly number[],
  orders: InsertionOrders,
): Draft {
  const pick = picker();
  const near = neighbours(places, day.times);
  // How often a stop was left out: the difficult ones win against the easy ones in the end.
  const missed = new Map(places.map((place) => [place, 1]));
  const weight = (left: readonly number[]) =>
    left.reduce((sum, place) => sum + missed.get(place)!, 0);

  let best = start;
  let current = start;
  const rounds = day.rounds ?? SEARCH_ROUNDS;
  for (let round = 0; round < rounds; round += 1) {
    if (!best.unplaced.length && round >= POLISH_ROUNDS) break;
    const draft = copyOf(current);
    const centre =
      current.unplaced.length && pick(2)
        ? current.unplaced[pick(current.unplaced.length)]
        : places[pick(places.length)];
    const taken = takeOut(draft, near.get(centre)!, day.times, pick);
    insert(
      draft,
      orders.anyOf([...current.unplaced, ...taken], pick),
      day,
      limits,
    );
    const isAccepted =
      weight(draft.unplaced) < weight(current.unplaced) ||
      (draft.unplaced.length <= current.unplaced.length &&
        draft.seconds <= best.seconds + (best.seconds >> DETOUR_BITS));
    for (const place of draft.unplaced) {
      missed.set(place, missed.get(place)! + 1);
    }
    if (isAccepted) current = draft;
    if (isBetter(draft, best)) best = draft;
  }
  return best;
}

/** Puts each stop where it adds least; what fits nowhere is `unplaced`. */
function insert(
  draft: Draft,
  order: readonly number[],
  { times, shifts }: RoutesToFill,
  limits: readonly number[],
): void {
  draft.unplaced = [];
  for (const place of order) {
    let least = Infinity;
    let into: RouteDraft | undefined;
    let position = 0;
    const emptySeen = new Set<TripShift>();
    draft.routes.forEach((route, index) => {
      if (!takes(route.shift, shifts[place - 1])) return;
      if (!route.path.length) {
        // One empty route is as good as the next.
        if (emptySeen.has(route.shift)) return;
        emptySeen.add(route.shift);
      }
      const room = limits[index] - route.seconds;
      let before = STORE;
      for (let at = 0; at <= route.path.length; at += 1) {
        const after = at < route.path.length ? route.path[at] : STORE;
        const added =
          times.between(before, place) +
          times.between(place, after) -
          times.between(before, after);
        if (added <= room && added < least) {
          least = added;
          into = route;
          position = at;
        }
        before = after;
      }
    });
    if (!into) {
      draft.unplaced.push(place);
      continue;
    }
    into.path.splice(position, 0, place);
    into.seconds += least;
    draft.seconds += least;
  }
}

/** A run of neighbouring stops out of each of a few routes that pass near the centre. */
function takeOut(
  draft: Draft,
  near: readonly number[],
  times: TravelTimes,
  pick: Picker,
): number[] {
  const taken: number[] = [];
  const opened = new Set<RouteDraft>();
  const routes = 1 + pick(MAX_ROUTES_OPENED);
  for (const place of near) {
    if (opened.size === routes) break;
    const route = draft.routes.find(({ path }) => path.includes(place));
    if (!route || opened.has(route)) continue;
    opened.add(route);
    const length = 1 + pick(Math.min(route.path.length, MAX_STOPS_TAKEN));
    const at = route.path.indexOf(place);
    const first = Math.max(0, at - length + 1);
    const last = Math.min(at, route.path.length - length);
    taken.push(...route.path.splice(first + pick(last - first + 1), length));
    draft.seconds -= route.seconds;
    route.seconds = times.ofPath(route.path);
    draft.seconds += route.seconds;
  }
  return taken;
}

class InsertionOrders {
  constructor(private readonly day: RoutesToFill) {}

  toStart(places: readonly number[]): number[][] {
    return [
      this.fixedShiftFirst(places),
      this.farthestFirst(places),
      this.farthestFirst(places).reverse(),
    ];
  }

  anyOf(places: readonly number[], pick: Picker): number[] {
    switch (pick(4)) {
      case 0:
        return this.farthestFirst(places);
      case 1:
        return this.fixedShiftFirst(places);
      case 2:
        return this.farthestFirst(places).reverse();
      default:
        return shuffled(this.farthestFirst(places), pick);
    }
  }

  private farthestFirst(places: readonly number[]): number[] {
    return [...places].sort(
      (a, b) => this.distance(b) - this.distance(a) || a - b,
    );
  }

  private fixedShiftFirst(places: readonly number[]): number[] {
    const isFree = (place: number) =>
      this.day.shifts[place - 1] === 'ALL_DAY' ? 1 : 0;
    return this.farthestFirst(places).sort((a, b) => isFree(a) - isFree(b));
  }

  private distance(place: number): number {
    return this.day.times.thereAndBack(STORE, place);
  }
}

function takes(trip: TripShift, chosen: DeliveryShift): boolean {
  return chosen === 'ALL_DAY' || chosen === trip;
}

function emptyDraft(day: RoutesToFill): Draft {
  return {
    routes: day.routes.map(({ shift }) => ({ shift, path: [], seconds: 0 })),
    unplaced: [],
    seconds: 0,
  };
}

function copyOf(draft: Draft): Draft {
  return {
    ...draft,
    routes: draft.routes.map((route) => ({ ...route, path: [...route.path] })),
  };
}

function isBetter(draft: Draft, than: Draft): boolean {
  const fewer = draft.unplaced.length - than.unplaced.length;
  return fewer < 0 || (fewer === 0 && draft.seconds < than.seconds);
}

/** For each stop all of them, itself first, then by the way there and back. */
function neighbours(
  places: readonly number[],
  times: TravelTimes,
): ReadonlyMap<number, readonly number[]> {
  return new Map(
    places.map((centre) => {
      const away = (place: number) =>
        place === centre ? -1 : times.thereAndBack(centre, place);
      return [centre, [...places].sort((a, b) => away(a) - away(b) || a - b)];
    }),
  );
}

/** A number from 0 up to but not `below`. */
type Picker = (below: number) => number;

/** Looks like chance, but every search makes the same choices (splitmix32). */
function picker(): Picker {
  let state = 1;
  return (below) => {
    state = (state + 0x9e3779b9) | 0;
    let mixed = state ^ (state >>> 16);
    mixed = Math.imul(mixed, 0x21f0aaad);
    mixed ^= mixed >>> 15;
    mixed = Math.imul(mixed, 0x735a2d97);
    mixed ^= mixed >>> 15;
    return (mixed >>> 0) % below;
  };
}

function shuffled(places: number[], pick: Picker): number[] {
  for (let last = places.length - 1; last > 0; last -= 1) {
    const other = pick(last + 1);
    [places[last], places[other]] = [places[other], places[last]];
  }
  return places;
}
