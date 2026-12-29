/** Up to here every set is looked at that can win. */
const EXACT_UP_TO = 10;

export interface ChosenRequests<T> {
  readonly chosen: readonly T[];
  /** Those with room when nobody else asks. */
  readonly alone: ReadonlySet<T>;
}

/** The whole day with these requests, in minutes of driving and stops. Undefined: not all have room. */
export type MinutesWith<T> = (
  requests: readonly T[],
) => Promise<number | undefined>;

interface Fit {
  /** Places in `asked`, ascending. */
  readonly places: readonly number[];
  readonly minutes: number;
}

/**
 * As many requests as possible, then the least driving, then the earlier ones. `asked`: the oldest first.
 * With more than ten it is one after the other, which can be a few less than possible.
 */
export async function chooseRequests<T>(
  asked: readonly T[],
  minutesWith: MinutesWith<T>,
): Promise<ChosenRequests<T>> {
  if (!asked.length || (await minutesWith(asked)) !== undefined) {
    return { chosen: asked, alone: new Set(asked) };
  }
  const alone = await fitting(
    asked.map((_, place) => [place]),
    asked,
    minutesWith,
  );
  const places =
    asked.length > EXACT_UP_TO
      ? await oneByOne(alone, asked, minutesWith)
      : await best(alone, asked, minutesWith);
  return {
    chosen: at(asked, places),
    alone: new Set(alone.flatMap((fit) => at(asked, fit.places))),
  };
}

/** What has no room gets none with one more, so only sets that grow out of fitting ones are asked. */
async function best<T>(
  alone: readonly Fit[],
  asked: readonly T[],
  minutesWith: MinutesWith<T>,
): Promise<readonly number[]> {
  let fits = alone;
  for (;;) {
    const bigger = await fitting(
      oneMore(fits, asked.length),
      asked,
      minutesWith,
    );
    if (!bigger.length) break;
    fits = bigger;
  }
  // Of the same length the sets of the earlier requests come first.
  return (
    fits.reduce<Fit | undefined>(
      (least, fit) => (least && least.minutes <= fit.minutes ? least : fit),
      undefined,
    )?.places ?? []
  );
}

async function oneByOne<T>(
  alone: readonly Fit[],
  asked: readonly T[],
  minutesWith: MinutesWith<T>,
): Promise<readonly number[]> {
  let chosen: readonly number[] = [];
  for (const { places } of alone) {
    const more = [...chosen, ...places];
    if ((await minutesWith(at(asked, more))) !== undefined) chosen = more;
  }
  return chosen;
}

/** Each set with one later place, when all sets it is made of fit. The set of all is known not to. */
function oneMore(fits: readonly Fit[], count: number): number[][] {
  const known = new Set(fits.map(({ places }) => places.join()));
  return fits.flatMap(({ places }) => {
    const more: number[][] = [];
    for (let next = places[places.length - 1] + 1; next < count; next += 1) {
      const set = [...places, next];
      const isPossible =
        set.length < count &&
        set.every((left) =>
          known.has(set.filter((place) => place !== left).join()),
        );
      if (isPossible) more.push(set);
    }
    return more;
  });
}

async function fitting<T>(
  sets: readonly (readonly number[])[],
  asked: readonly T[],
  minutesWith: MinutesWith<T>,
): Promise<Fit[]> {
  const fits: Fit[] = [];
  for (const places of sets) {
    const minutes = await minutesWith(at(asked, places));
    if (minutes !== undefined) fits.push({ places, minutes });
  }
  return fits;
}

function at<T>(asked: readonly T[], places: readonly number[]): T[] {
  return places.map((place) => asked[place]);
}
