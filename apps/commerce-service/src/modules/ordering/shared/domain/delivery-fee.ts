import type { ErrorReason } from '@app/common';
import { DELIVERY_ISSUES, type DeliveryFeeBand } from '@app/contracts';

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
    return refused(
      DELIVERY_ISSUES.OFF_ROAD,
      'Điểm giao cách đường đi quá xa, hãy chọn lại trên bản đồ',
    );
  }
  // The distance people see decides: 10.04 km is shown and charged as 10.
  const km = 'km' in distance ? Math.round(distance.km * 10) / 10 : Infinity;
  const band = bands.find(({ max_km }) => km <= max_km);
  if (!band) {
    return refused(
      DELIVERY_ISSUES.TOO_FAR,
      'Địa chỉ này nằm ngoài khu vực giao hàng, hãy chọn nhận tại cửa hàng',
    );
  }
  return { feeVnd: BigInt(band.fee_vnd), distanceKm: km };
}

/** Rings are only delivered in Ho Chi Minh City (FUL-01). */
export function outsideCity(): DeliveryQuote {
  return refused(
    DELIVERY_ISSUES.OUTSIDE_CITY,
    'MEMORA chỉ giao trong Thành phố Hồ Chí Minh, hãy chọn nhận tại cửa hàng',
  );
}

function refused(code: string, message: string): DeliveryQuote {
  return { issue: { code, message, field: 'deliveryAddress' } };
}
