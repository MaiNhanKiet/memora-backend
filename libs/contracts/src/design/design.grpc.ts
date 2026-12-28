// gRPC contracts of the V3 saved designs, mirrors proto/design/v1/design.proto.
// int64 is a string on the wire (`longs: String`). Lengths are millimetres, angles degrees.

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { CatalogAssetLink, CatalogIssue } from '../catalog/catalog.grpc';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';
import {
  SOUNDWAVE_MAX_DURATION_MS,
  SOUNDWAVE_SEGMENT_MS,
  type SoundwaveWavecodeStyle,
} from '../personalization/soundwave-upload.grpc';
import type { FingerprintShape } from '../personalization/source.grpc';
import type {
  PricedEngravingType,
  PriceEstimateLine,
} from '../pricing/pricing.grpc';

export const DESIGN_SERVICE_NAME = 'DesignService';

export const DESIGN_TYPES = ['PRESET', 'CUSTOM'] as const;
export type DesignType = (typeof DESIGN_TYPES)[number];

export const DESIGN_STATUSES = ['DRAFT', 'IN_CART', 'ORDERED'] as const;
export type DesignStatus = (typeof DESIGN_STATUSES)[number];

/** Limits of what a customer may send, besides CART_LIMITS. */
export const DESIGN_LIMITS = {
  NAME_LENGTH: 100,
  /** Technical limit per customer. */
  DRAFTS: 100,
  ENGRAVINGS: 30,
  /** Of a text in a zone that says nothing about it. */
  TEXT_LENGTH: 50,
  TEXT_HEIGHT_MM: 20,
  ENGRAVING_WIDTH_MM: 100,
  /** Technical limit: placed stones of one Custom ring. */
  PLACEMENTS: 300,
  /** A ring fits in a cube of this half side. */
  REACH_MM: 60,
  GLB_SCALE: 10_000,
  SEGMENT_START_MS: SOUNDWAVE_MAX_DURATION_MS - SOUNDWAVE_SEGMENT_MS,
} as const;

/** Name of a font: the server knows no list of them. */
export const ENGRAVING_FONT_PATTERN = /^[A-Za-z0-9 -]{1,60}$/;

export const DESIGN_REASONS = {
  /** 403: only a signed-in customer has designs and engraving sources. */
  CUSTOMER_ONLY: 'DESIGN_CUSTOMER_ONLY',
  /** 404: also for a design of somebody else. */
  NOT_FOUND: 'DESIGN_NOT_FOUND',
  /** 400: no field to change. */
  NOTHING_TO_CHANGE: 'DESIGN_NOTHING_TO_CHANGE',
  /** 400 with details: a value of the wrong type, or fields that do not go together. */
  DATA_INVALID: 'DESIGN_DATA_INVALID',
  /** 412 with details: a choice no ring can have. */
  NOT_ALLOWED: 'DESIGN_NOT_ALLOWED',
  /** 412 with details: a Preset with something only a Custom ring may have. */
  NEEDS_CUSTOM: 'DESIGN_NEEDS_CUSTOM',
  /** 412: a Custom design never becomes a Preset again. */
  STAYS_CUSTOM: 'DESIGN_STAYS_CUSTOM',
  /** 409: an ordered design is never changed or deleted. */
  ORDERED: 'DESIGN_ORDERED',
  /** 409: another change was saved first. */
  CHANGED: 'DESIGN_CHANGED',
  /** 409: DESIGN_LIMITS.DRAFTS. */
  LIMIT_REACHED: 'DESIGN_LIMIT_REACHED',
  /** 409: take it out of the cart before deleting it. */
  IN_CART: 'DESIGN_IN_CART',
  /** 409: a design with a quote request is kept. */
  HAS_QUOTE_REQUEST: 'DESIGN_HAS_QUOTE_REQUEST',
} as const;

/** x, y, z. */
export type WireVector = number[];

export interface StonePlacement {
  position?: WireVector;
  rotation?: WireVector;
}

export interface DesignStone {
  positionCode: string;
  gemstoneId: string;
  quantity: number;
  /** Not on the wire when empty. */
  placements?: StonePlacement[];
  /** Only in answers. */
  sku?: string;
  name?: string;
}

export interface EngravingPlacement {
  position?: WireVector;
  rotation?: WireVector;
  widthMm: number;
}

export interface DesignEngraving {
  engravingType: PricedEngravingType;
  zoneCode: string;
  text?: string;
  font?: string;
  heightMm?: number;
  engravingSourceId?: string;
  /** A sound wave has a SoundwaveWavecodeStyle, a fingerprint a FingerprintShape. */
  style?: SoundwaveWavecodeStyle | FingerprintShape;
  segmentStartMs?: number;
  placement?: EngravingPlacement;
  /** Only in answers. */
  sourceName?: string;
}

export interface DesignChanges {
  bandWidthMm?: number;
  bandThicknessMm?: number;
  faceWidthMm?: number;
}

/** Each field replaces the saved one as a whole; an absent one stays. */
export interface DesignFields {
  designType?: DesignType;
  /** '' removes it. The same for the three ids. */
  name?: string;
  ringVariantId?: string;
  materialId?: string;
  ringSizeId?: string;
  changes?: DesignChanges;
  /** 0 removes it. */
  glbScale?: number;
  stones?: { items?: DesignStone[] };
  engravings?: { items?: DesignEngraving[] };
  memoryEnabled?: boolean;
  quantity?: number;
}

export interface DesignRing {
  sku: string;
  templateId: string;
  templateName: string;
  materialName: string;
  ringSizeCode: string;
  innerDiameterMm: number;
  coverImage?: CatalogAssetLink;
}

export interface Design {
  designId: string;
  name?: string;
  designType: DesignType;
  status: DesignStatus;
  ringVariantId?: string;
  materialId?: string;
  materialName?: string;
  ringSizeId?: string;
  ringSizeCode?: string;
  changes: DesignChanges;
  glbScale?: number;
  stones?: DesignStone[];
  engravings?: DesignEngraving[];
  memoryEnabled: boolean;
  quantity: number;
  glb?: CatalogAssetLink;
  ring?: DesignRing;
  issues?: CatalogIssue[];
  createdAt: string;
  updatedAt: string;
}

export interface DesignListRequest {
  actor: VerifiedActor;
  pagination: GrpcPaginationRequest;
  status?: DesignStatus;
  designType?: DesignType;
}

export interface DesignRequest {
  actor: VerifiedActor;
  designId: string;
}

export interface DesignCreateRequest {
  actor: VerifiedActor;
  fields: DesignFields;
}

export interface DesignUpdateRequest {
  actor: VerifiedActor;
  designId: string;
  expectedUpdatedAt?: string;
  fields: DesignFields;
}

export type DesignDeleteResponse = Record<string, never>;

export interface CustomRingEstimateRequest {
  actor: VerifiedActor;
  ringVariantId?: string;
  materialId?: string;
  ringSizeId?: string;
  stones?: DesignStone[];
  engravings?: DesignEngraving[];
}

export const ESTIMATE_WEIGHT_SOURCES = [
  'PLAIN_VARIANT',
  'BASE_VARIANT',
  'AI_MINIMUM',
] as const;
export type EstimateWeightSource = (typeof ESTIMATE_WEIGHT_SOURCES)[number];

export interface CustomRingEstimate {
  weightSource: EstimateWeightSource;
  weightG: number;
  lines?: PriceEstimateLine[];
  /** Absent when a part has no price. */
  totalVnd?: string;
  missing?: CatalogIssue[];
  pricedAt: string;
}

export interface DesignServiceClient {
  listDesigns(
    request: DesignListRequest,
    metadata?: Metadata,
  ): Observable<PaginatedGrpcResult<Design>>;
  createDesign(
    request: DesignCreateRequest,
    metadata?: Metadata,
  ): Observable<Design>;
  getDesign(request: DesignRequest, metadata?: Metadata): Observable<Design>;
  updateDesign(
    request: DesignUpdateRequest,
    metadata?: Metadata,
  ): Observable<Design>;
  deleteDesign(
    request: DesignRequest,
    metadata?: Metadata,
  ): Observable<DesignDeleteResponse>;
  estimateCustomRing(
    request: CustomRingEstimateRequest,
    metadata?: Metadata,
  ): Observable<CustomRingEstimate>;
}
