// gRPC contract for the internal data-rights export of Commerce (DATA-01, WP-C3), mirrors
// proto/commerce/v1/data-rights.proto.

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';

export const COMMERCE_DATA_RIGHTS_SERVICE_NAME = 'CommerceDataRightsService';

export interface ExportCommerceDataSubjectRequest {
  customerIdentityId: string;
}

export interface CommerceDataSubjectExport {
  /** JSON document of the customer's orders and payments. */
  dataJson: string;
}

export interface CommerceDataRightsServiceClient {
  exportDataSubject(
    request: ExportCommerceDataSubjectRequest,
    metadata?: Metadata,
  ): Observable<CommerceDataSubjectExport>;
}
