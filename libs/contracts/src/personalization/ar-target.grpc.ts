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

export const SIGNATURE_ARTWORK_KINDS = ['FINGERPRINT', 'SOUNDWAVE'] as const;
export type SignatureArtworkKind = (typeof SIGNATURE_ARTWORK_KINDS)[number];

/** MK-SIG: the ring whose production-locked artwork Experience shows on the memory poster. */
export interface GetSignatureArtworkUrlRequest {
  ringItemId: string;
}

export interface GetSignatureArtworkUrlResponse {
  /** Signed read URL of the processed engraving SVG (never the raw fingerprint or audio). */
  svgUrl: string;
  kind: SignatureArtworkKind;
  expiresAt: string;
}

export interface PersonalizationArTargetServiceHandler {
  getArTargetUrls(
    request: GetArTargetUrlsRequest,
  ): Promise<GetArTargetUrlsResponse>;
  getSignatureArtworkUrl(
    request: GetSignatureArtworkUrlRequest,
  ): Promise<GetSignatureArtworkUrlResponse>;
}

export interface PersonalizationArTargetServiceClient {
  getArTargetUrls(
    request: GetArTargetUrlsRequest,
    metadata?: Metadata,
  ): Observable<GetArTargetUrlsResponse>;
  getSignatureArtworkUrl(
    request: GetSignatureArtworkUrlRequest,
    metadata?: Metadata,
  ): Observable<GetSignatureArtworkUrlResponse>;
}
