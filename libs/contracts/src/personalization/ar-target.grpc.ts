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

/** AR scan: frames are at most 3 MB and are compared with at most 200 targets. */
export const AR_FRAME_MAX_BYTES = 3 * 1024 * 1024;
export const AR_FRAME_MAX_TARGETS = 200;
/** 503 code the Gateway keeps visible so the scanner can retry later. */
export const AR_SCAN_UNAVAILABLE = 'AR_SCAN_UNAVAILABLE';

export interface ArFrameTarget {
  /** Caller's id for the target, echoed back as targetId. */
  id: string;
  arTargetAssetKey: string;
}

export interface MatchArFrameRequest {
  /** JPEG or PNG camera frame. */
  frame: Uint8Array;
  targets: ArFrameTarget[];
}

export interface ArFrameMatch {
  matched: boolean;
  targetId?: string;
  confidence?: number;
  inliers?: number;
  correlation?: number;
  /** x0, y0, ..., x3, y3 in frame pixels; empty when not matched. */
  quad: number[];
  frameWidth: number;
  frameHeight: number;
  checkerVersion: string;
}

/** AR scan 3D: the production-locked design of one ring, for the scanner's 3D view. */
export interface GetRingDisplayRequest {
  ringItemId: string;
}

export interface RingDisplayGemstone {
  gemstoneOptionId: string;
  quantity: number;
}

export interface RingDisplayEngraving {
  kind: SignatureArtworkKind;
  /** Signed read URL of the processed engraving SVG (300 s). */
  svgUrl: string;
  expiresAt: string;
  surfaceId: string;
  surfaceType: string;
  centerUMm?: number;
  centerAngleDeg?: number;
  centerVMm: number;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  mappingVersion: string;
  waveStyle?: string;
}

export interface RingDisplay {
  ringItemId: string;
  ringItemVersionId: string;
  ringTemplateId: string;
  templateVariantId: string;
  templateCode?: string;
  templateName?: string;
  templateImageUrl?: string;
  materialId?: string;
  materialName?: string;
  standardSize: number;
  targetSize: number;
  gemstones: RingDisplayGemstone[];
  personalizationPackage: string;
  engraving?: RingDisplayEngraving;
}

export interface PersonalizationArTargetServiceHandler {
  getArTargetUrls(
    request: GetArTargetUrlsRequest,
  ): Promise<GetArTargetUrlsResponse>;
  getSignatureArtworkUrl(
    request: GetSignatureArtworkUrlRequest,
  ): Promise<GetSignatureArtworkUrlResponse>;
  matchArFrame(request: MatchArFrameRequest): Promise<ArFrameMatch>;
  getRingDisplay(request: GetRingDisplayRequest): Promise<RingDisplay>;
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
  matchArFrame(
    request: MatchArFrameRequest,
    metadata?: Metadata,
  ): Observable<ArFrameMatch>;
  getRingDisplay(
    request: GetRingDisplayRequest,
    metadata?: Metadata,
  ): Observable<RingDisplay>;
}
