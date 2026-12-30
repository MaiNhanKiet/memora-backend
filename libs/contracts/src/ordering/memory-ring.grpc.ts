// gRPC contract of what experience-service asks about the rings of a Digital Memory, mirrors
// proto/ordering/v1/memory-ring.proto. Internal: the Gateway never calls it.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogAssetLink } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type { DesignType, WireVector } from '../design/design.grpc';

export const MEMORY_RING_SERVICE_NAME = 'MemoryRingService';

export interface OwnRingsRequest {
  actor: VerifiedActor;
  /** Absent: all of them. */
  ringItemIds?: string[];
}

export interface MemoryRing {
  ringItemId: string;
  orderId: string;
  orderCode: string;
  itemNo: number;
  templateName: string;
  materialName: string;
  ringSizeCode: string;
  /** Absent: not made yet. */
  serialNo?: string;
}

export interface OwnRingsResponse {
  items?: MemoryRing[];
}

export interface RingMatchRequest {
  frame: Uint8Array;
  ringItemIds: string[];
}

export interface ScannedPlacement {
  position?: WireVector;
  rotation?: WireVector;
}

export interface ScannedStone {
  positionCode: string;
  gemstoneId: string;
  name: string;
  quantity: number;
  placements?: ScannedPlacement[];
}

export interface ScannedEngraving {
  zoneCode: string;
  style?: string;
  artwork: CatalogAssetLink;
  placement?: ScannedPlacement;
  widthMm?: number;
}

/** What a scanner needs to draw the ring. Everybody with a camera sees it. */
export interface ScannedRing {
  designType: DesignType;
  templateId?: string;
  templateName: string;
  materialId?: string;
  materialName: string;
  materialColorHex?: string;
  ringSizeCode: string;
  model?: CatalogAssetLink;
  glbScale?: number;
  stones?: ScannedStone[];
  engraving?: ScannedEngraving;
}

export interface RingMatch {
  /** Absent: no ring was recognised, and so are the three below. */
  ringItemId?: string;
  confidence?: number;
  /** x0, y0, ..., x3, y3 in pixels of the frame. */
  quad?: number[];
  /** Also absent when it cannot be read now. */
  ring?: ScannedRing;
  frameWidth?: number;
  frameHeight?: number;
}

export interface UsedFilesRequest {
  assetIds: string[];
}

export interface UsedFilesResponse {
  assetIds?: string[];
}

export interface RingSignatureRequest {
  ringItemId: string;
}

export const RING_SIGNATURE_TYPES = ['SOUNDWAVE', 'FINGERPRINT'] as const;
export type RingSignatureType = (typeof RING_SIGNATURE_TYPES)[number];

/** Both or none: a ring without such an engraving, or it is not drawn yet. */
export interface RingSignature {
  engravingType?: RingSignatureType;
  artworkAssetId?: string;
}

type Call<Request, Response> = (
  request: Request,
  metadata?: Metadata,
) => Observable<Response>;

export interface MemoryRingServiceClient {
  listOwnRings: Call<OwnRingsRequest, OwnRingsResponse>;
  matchRing: Call<RingMatchRequest, RingMatch>;
  listUsedFiles: Call<UsedFilesRequest, UsedFilesResponse>;
  getRingSignature: Call<RingSignatureRequest, RingSignature>;
}
