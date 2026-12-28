import type { RingEngravingStatus } from '@app/contracts';

/** Where a print goes. */
export interface PrintPlace {
  readonly ringItemId: string;
  readonly zoneCode: string;
}

/** Locked by the deposit, like the zone. */
export interface PrintLook {
  readonly frame: string;
  /** Absent when neither the design nor the blank says it: only the frame is checked then. */
  readonly sizeMm?: number;
}

/** A fingerprint of a PROCESSING order that the customer has not confirmed. */
export interface OpenPrint extends PrintPlace, PrintLook {
  readonly engravingId: string;
  readonly status: RingEngravingStatus;
  readonly sourceId?: string;
  readonly artworkAssetId?: string;
}

/** What a notice says about an order. */
export interface NoticedOrder {
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
}
