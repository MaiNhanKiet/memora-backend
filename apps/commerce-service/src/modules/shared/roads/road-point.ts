export interface RoadPoint {
  readonly lat: number;
  readonly lng: number;
}

/** Five decimals are about a metre: the same door is the same point. */
export function pointKey(point: RoadPoint): string {
  return `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`;
}
