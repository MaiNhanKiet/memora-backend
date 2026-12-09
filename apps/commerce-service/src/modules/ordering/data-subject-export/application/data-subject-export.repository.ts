/**
 * DATA-01 (WP-C3): read side of the Commerce data-subject export. Returns plain JSON-ready
 * records (Decimal as string, dates as ISO strings) of one customer identity only.
 */
export const COMMERCE_DATA_SUBJECT_EXPORT_REPOSITORY = Symbol(
  'COMMERCE_DATA_SUBJECT_EXPORT_REPOSITORY',
);

/** Orders read per export; a customer with more is reported as truncated. */
export const DATA_SUBJECT_EXPORT_MAX_ORDERS = 500;
/** Payment transactions read per export (payments and refunds of the exported orders). */
export const DATA_SUBJECT_EXPORT_MAX_PAYMENTS = 2000;

export type ExportRecord = Record<string, unknown>;

export interface CommerceDataSubjectRecords {
  readonly orders: ExportRecord[];
  readonly payments: ExportRecord[];
  readonly ordersTruncated: boolean;
  readonly paymentsTruncated: boolean;
}

export interface CommerceDataSubjectExportRepository {
  readCustomerRecords(
    customerIdentityId: string,
  ): Promise<CommerceDataSubjectRecords>;
}
