import type { ErrorReason } from '@app/common';
import { DELIVERY_ISSUES, type DeliveryFeeBand } from '@app/contracts';
import {
  deliveryIssue,
  feeBandOf,
  shownKm,
} from '../../../shared/deliveries/delivery-issues';

/** What the routing service knows about a point. */
export type RoadDistance =
  { readonly km: number } | { readonly problem: 'OFF_ROAD' | 'NO_ROAD' };

export type DeliveryQuote =
  /** No distance: collected at the store. */
  | { readonly feeVnd: bigint; readonly distanceKm?: number }
  | { readonly issue: ErrorReason };

export function deliveryQuote(
  distance: RoadDistance,
  bands: readonly DeliveryFeeBand[],
): DeliveryQuote {
  if ('problem' in distance && distance.problem === 'OFF_ROAD') {
    return { issue: deliveryIssue(DELIVERY_ISSUES.OFF_ROAD) };
  }
  const km = 'km' in distance ? shownKm(distance.km) : Infinity;
  const band = feeBandOf(km, bands);
  if (!band) return { issue: deliveryIssue(DELIVERY_ISSUES.TOO_FAR) };
  return { feeVnd: BigInt(band.fee_vnd), distanceKm: km };
}

export function outsideCity(): DeliveryQuote {
  return { issue: deliveryIssue(DELIVERY_ISSUES.OUTSIDE_CITY) };
}
