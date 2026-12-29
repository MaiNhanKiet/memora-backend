import type { ErrorReason } from '@app/common';
import { DELIVERY_ISSUES, type DeliveryFeeBand } from '@app/contracts';

const TEXTS = {
  [DELIVERY_ISSUES.OFF_ROAD]:
    'Điểm giao cách đường đi quá xa, hãy chọn lại trên bản đồ',
  [DELIVERY_ISSUES.TOO_FAR]:
    'Địa chỉ này nằm ngoài khu vực giao hàng, hãy chọn nhận tại cửa hàng',
  // Rings are only delivered in Ho Chi Minh City (FUL-01).
  [DELIVERY_ISSUES.OUTSIDE_CITY]:
    'MEMORA chỉ giao trong Thành phố Hồ Chí Minh, hãy chọn nhận tại cửa hàng',
} as const;

/** Why rings cannot be brought to an address. */
export function deliveryIssue(code: keyof typeof TEXTS): ErrorReason {
  return { code, message: TEXTS[code], field: 'deliveryAddress' };
}

/** The distance people see decides: 10.04 km is shown and charged as 10. */
export function shownKm(km: number): number {
  return Math.round(km * 10) / 10;
}

/** Undefined: beyond the last band. `km`: as `shownKm`. */
export function feeBandOf(
  km: number,
  bands: readonly DeliveryFeeBand[],
): DeliveryFeeBand | undefined {
  return bands.find(({ max_km }) => km <= max_km);
}
