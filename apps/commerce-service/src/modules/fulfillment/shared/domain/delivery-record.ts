import type { ParcelCondition } from '@app/contracts';

/** What the staff wrote about a delivery. */
export interface DeliveryRecord {
  /** What the shipper last said about the parcel, and of which trip it was a stop then. */
  readonly parcelIssue?: { readonly tripId: string; readonly note: string };
  readonly failure?: {
    readonly reasonCode: string;
    readonly note?: string;
    readonly evidence?: Evidence;
  };
  readonly back?: {
    readonly condition: ParcelCondition;
    readonly note?: string;
  };
}

export interface Evidence {
  readonly assetId: string;
  readonly uploadedBy: string;
}
