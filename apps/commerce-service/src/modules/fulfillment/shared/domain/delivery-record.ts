import type { ParcelCondition } from '@app/contracts';

/** What the staff wrote about a delivery. */
export interface DeliveryRecord {
  /** What the shipper last said about the parcel, and of which trip it was a stop then. */
  readonly parcelIssue?: {
    readonly tripId: string;
    readonly note: string;
    readonly at: Date;
  };
  /** When the shipper told the customer to be nearly there. */
  readonly arrivingToldAt?: Date;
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

export function isLost(record: DeliveryRecord | undefined): boolean {
  return record?.back?.condition === 'LOST';
}

/** An issue of an earlier trip was put right, or the parcel would not be on this one. */
export function parcelIssueOf(
  record: DeliveryRecord | undefined,
  tripId: string,
): { readonly parcelIssue?: string; readonly parcelIssueAt?: Date } {
  const issue = record?.parcelIssue;
  return issue?.tripId === tripId
    ? { parcelIssue: issue.note, parcelIssueAt: issue.at }
    : {};
}

export interface Evidence {
  readonly assetId: string;
  readonly uploadedBy: string;
}
