import type {
  DataSubjectExportFile,
  ErasePersonalizationDataResult,
} from '@app/contracts';

/**
 * DATA-01 (WP-C3): the data-subject RPCs of the services that own the data (IAM account,
 * Commerce orders and payments, Operations claims, consents and personalization sources).
 * The adapter maps gRPC failures to `DataSubjectRecordsError` with a stable code.
 */
export interface DataSubjectRecordsPort {
  exportAccount(
    customerIdentityId: string,
  ): Promise<{ dataJson: string; verifiedEmail?: string }>;
  exportOrders(customerIdentityId: string): Promise<{ dataJson: string }>;
  exportOperations(customerIdentityId: string): Promise<{
    dataJson: string;
    files: readonly DataSubjectExportFile[];
  }>;
  erasePersonalization(
    customerIdentityId: string,
    requestId: string,
  ): Promise<ErasePersonalizationDataResult>;
  /**
   * Downloads one file of `exportOperations` from its short-lived signed URL. Undefined when the
   * object no longer exists; rejects with `DataSubjectRecordsError('EXPORT_TOO_LARGE')` above
   * `maxBytes`.
   */
  downloadFile(url: string, maxBytes: number): Promise<Uint8Array | undefined>;
}

export class DataSubjectRecordsError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'DataSubjectRecordsError';
  }
}

export const DATA_SUBJECT_RECORDS = Symbol('DATA_SUBJECT_RECORDS');
