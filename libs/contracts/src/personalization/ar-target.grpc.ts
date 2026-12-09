// gRPC contract for the internal AR target signing, mirrors proto/personalization/v1/personalization.proto.

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';

export const PERSONALIZATION_AR_TARGET_SERVICE_NAME = 'ArTargetService';

export interface GetArTargetUrlsRequest {
  /** target.png key as recorded on the memory card (under personalization/ar/). */
  arTargetAssetKey: string;
}

export interface GetArTargetUrlsResponse {
  imageUrl: string;
  manifestUrl: string;
  expiresAt: string;
}

export interface PersonalizationArTargetServiceHandler {
  getArTargetUrls(
    request: GetArTargetUrlsRequest,
  ): Promise<GetArTargetUrlsResponse>;
}

export interface PersonalizationArTargetServiceClient {
  getArTargetUrls(
    request: GetArTargetUrlsRequest,
    metadata?: Metadata,
  ): Observable<GetArTargetUrlsResponse>;
}
