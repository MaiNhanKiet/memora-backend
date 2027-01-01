import {
  DELIVERY_REQUEST_LIMITS,
  DELIVERY_REQUEST_REASONS,
  MAX_PRICE_VND,
  ORDER_LIMITS,
  type DeliveryRequestAddress,
} from '@app/contracts';
import { refused } from '../../shared/application/fulfillment-input';

const { DATA_INVALID } = DELIVERY_REQUEST_REASONS;
const { NOTE_LENGTH } = DELIVERY_REQUEST_LIMITS;

/** As `orders.delivery_address`. */
export interface AskedAddress {
  readonly address: string;
  readonly lat: number;
  readonly lng: number;
  readonly note?: string;
}

/** Undefined for an empty one. */
export function readText(
  field: string,
  value: string | undefined,
  maxLength: number = NOTE_LENGTH,
): string | undefined {
  const text = value?.trim();
  if (text && text.length > maxLength) {
    throw refused(field, `tối đa ${maxLength} ký tự`, DATA_INVALID);
  }
  return text || undefined;
}

export function requireText(
  field: string,
  value: string | undefined,
  maxLength: number = NOTE_LENGTH,
): string {
  const text = readText(field, value, maxLength);
  if (!text) throw refused(field, 'cần được ghi rõ', DATA_INVALID);
  return text;
}

export function readAskedAddress(
  value: DeliveryRequestAddress | null | undefined,
): AskedAddress | undefined {
  if (!value) return undefined;
  // 0 is not on the wire.
  const { lat = 0, lng = 0 } = value;
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) {
    throw refused('deliveryAddress', 'không có trên bản đồ', DATA_INVALID);
  }
  const { ADDRESS_LENGTH, NOTE_LENGTH: ADDRESS_NOTE_LENGTH } = ORDER_LIMITS;
  const note = readText(
    'deliveryAddress.note',
    value.note,
    ADDRESS_NOTE_LENGTH,
  );
  return {
    address: requireText(
      'deliveryAddress.address',
      value.address,
      ADDRESS_LENGTH,
    ),
    lat,
    lng,
    ...(note && { note }),
  };
}

export function readFee(value: string | undefined): bigint | undefined {
  if (value === undefined || value === '') return undefined;
  const isAmount =
    /^\d{1,15}$/.test(value) && BigInt(value) <= BigInt(MAX_PRICE_VND);
  if (!isAmount) {
    throw refused('feeVnd', 'phải là số tiền từ 0 đồng', DATA_INVALID);
  }
  return BigInt(value);
}
