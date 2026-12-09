// gRPC contract for the internal data-rights RPCs of Operations (DATA-01, WP-C3), mirrors
// proto/personalization/v1/personalization.proto (PersonalizationDataRightsService).

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';

export const PERSONALIZATION_DATA_RIGHTS_SERVICE_NAME =
  'PersonalizationDataRightsService';

export const PERSONALIZATION_ERASURE_OUTCOMES = [
  'ERASED',
  'NOT_LOCKED',
  'NOTHING_TO_ERASE',
] as const;
export type PersonalizationErasureOutcome =
  (typeof PERSONALIZATION_ERASURE_OUTCOMES)[number];

export interface ExportDataSubjectRequest {
  customerIdentityId: string;
}

export interface DataSubjectExportFile {
  /** Relative path inside the export archive. */
  path: string;
  /** Short-lived presigned read URL: a credential, never log it. */
  downloadUrl: string;
  contentType: string;
  sizeBytes: number;
}

export interface OperationsDataSubjectExport {
  dataJson: string;
  files?: DataSubjectExportFile[];
  filesExpireAt: string;
}

export interface ErasePersonalizationDataRequest {
  customerIdentityId: string;
  requestId: string;
}

export interface ErasePersonalizationDataResult {
  outcome: PersonalizationErasureOutcome;
  unlockedOrderIds?: string[];
  ordersErased: number;
  objectsDeleted: number;
  artworkRetained: number;
}

export interface PersonalizationDataRightsServiceClient {
  exportDataSubject(
    request: ExportDataSubjectRequest,
    metadata?: Metadata,
  ): Observable<OperationsDataSubjectExport>;
  erasePersonalizationData(
    request: ErasePersonalizationDataRequest,
    metadata?: Metadata,
  ): Observable<ErasePersonalizationDataResult>;
}
