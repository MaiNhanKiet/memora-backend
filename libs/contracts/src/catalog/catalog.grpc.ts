// gRPC contracts of the V3 catalog, mirrors proto/catalog/v1/catalog.proto.
// int64 is a string on the wire (`longs: String`).

import type { Metadata } from '@grpc/grpc-js';
import type { Observable } from 'rxjs';
import type { VerifiedActor } from '../common/actor';
import type {
  GrpcPaginationRequest,
  PaginatedGrpcResult,
} from '../common/pagination';

export const CATALOG_PACKAGE = 'memora.catalog.v1';
export const CATALOG_BROWSE_SERVICE_NAME = 'CatalogBrowseService';
export const CATALOG_ADVICE_SERVICE_NAME = 'CatalogAdviceService';
export const CATALOG_ADMIN_SERVICE_NAME = 'CatalogAdminService';

export const GEMSTONE_ORIGINS = ['NATURAL', 'LAB_GROWN', 'SYNTHETIC'] as const;
export type GemstoneOrigin = (typeof GEMSTONE_ORIGINS)[number];

export const VARIANT_USAGES = ['PRESET', 'CUSTOM'] as const;
export type CatalogVariantUsage = (typeof VARIANT_USAGES)[number];

export const CATALOG_LIMITS = {
  CODE_LENGTH: 50,
  SKU_LENGTH: 80,
  NAME_LENGTH: 150,
  DESCRIPTION_LENGTH: 2000,
  GALLERY_IMAGES: 20,
  VARIANTS_PER_CALL: 200,
  /** Largest millimetre or gram value: NUMERIC(10,3). */
  MEASURE: 9_999_999.999,
} as const;

/** Codes of templates, materials and gemstone types, and the shape and color of a gemstone. */
export const CATALOG_CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]*$/;
export const CATALOG_SKU_PATTERN = /^[A-Z0-9][A-Z0-9._-]*$/;
export const RENDER_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

export const CATALOG_REASONS = {
  /** 404 */
  TEMPLATE_NOT_FOUND: 'TEMPLATE_NOT_FOUND',
  VARIANT_NOT_FOUND: 'VARIANT_NOT_FOUND',
  MATERIAL_NOT_FOUND: 'MATERIAL_NOT_FOUND',
  GEMSTONE_NOT_FOUND: 'GEMSTONE_NOT_FOUND',
  GEMSTONE_TYPE_NOT_FOUND: 'GEMSTONE_TYPE_NOT_FOUND',
  /** 409: the code or SKU is taken. */
  TEMPLATE_CODE_EXISTS: 'TEMPLATE_CODE_EXISTS',
  MATERIAL_CODE_EXISTS: 'MATERIAL_CODE_EXISTS',
  GEMSTONE_TYPE_EXISTS: 'GEMSTONE_TYPE_EXISTS',
  /** 409: also with details, one per SKU of a batch. */
  SKU_EXISTS: 'SKU_EXISTS',
  /** 409 with details: same template, material, size, geometry and GLB as another variant. */
  VARIANT_DUPLICATE: 'VARIANT_DUPLICATE',
  /** 409: somebody saved the row after the caller read it. */
  TEMPLATE_CHANGED: 'TEMPLATE_CHANGED',
  VARIANT_CHANGED: 'VARIANT_CHANGED',
  MATERIAL_CHANGED: 'MATERIAL_CHANGED',
  GEMSTONE_CHANGED: 'GEMSTONE_CHANGED',
  GEMSTONE_TYPE_CHANGED: 'GEMSTONE_TYPE_CHANGED',
  /** 400 with details: a field or a JSON column breaks its rules. */
  DATA_INVALID: 'CATALOG_DATA_INVALID',
  /** 400: a PATCH without a field to change. */
  NOTHING_TO_CHANGE: 'NOTHING_TO_CHANGE',
  /** 412 with details: missing, private, deleted, not uploaded or of another type. */
  ASSET_NOT_USABLE: 'ASSET_NOT_USABLE',
  /** 412 with details: the geometry does not match the nodes of the GLB. */
  GLB_MISMATCH: 'GLB_MISMATCH',
  /** 412 with details: an active variant that inherits the template would break. */
  TEMPLATE_BREAKS_VARIANTS: 'TEMPLATE_BREAKS_VARIANTS',
  /** 412 with details: what is missing before the template can be published. */
  TEMPLATE_NOT_READY: 'TEMPLATE_NOT_READY',
  /** 503: the file service does not answer, so a file cannot be checked. */
  ASSET_CHECK_UNAVAILABLE: 'ASSET_CHECK_UNAVAILABLE',
} as const;

export interface CatalogIssue {
  code: string;
  /** Vietnamese, ready to show. */
  message: string;
  /** Path in the request body. */
  field?: string;
}

export interface CatalogAssetLink {
  assetId: string;
  /** Absent: the file service does not answer, or the file is not public. */
  url?: string;
}

/** Only in answers of CatalogAdminService. */
export interface CatalogRowState {
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CatalogMaterialRef {
  materialId: string;
  code: string;
  name: string;
  renderColorHex: string;
}

export interface CatalogMaterial extends CatalogMaterialRef {
  displayInfoJson: string;
  /** Absent: no price in effect. */
  pricePerGramVnd?: string;
  state?: CatalogRowState;
}

export interface CatalogMaterialCreateRequest {
  actor: VerifiedActor;
  code: string;
  name: string;
  renderColorHex: string;
  displayInfoJson?: string;
}

export interface CatalogMaterialUpdateRequest {
  actor: VerifiedActor;
  materialId: string;
  expectedUpdatedAt?: string;
  name?: string;
  renderColorHex?: string;
  displayInfoJson?: string;
  isActive?: boolean;
}

export interface CatalogRingSize {
  ringSizeId: string;
  code: string;
  innerDiameterMm: number;
}

export interface CatalogGemstoneType {
  code: string;
  name: string;
  displayInfoJson: string;
  state?: CatalogRowState;
}

export interface CatalogGemstoneTypeCreateRequest {
  actor: VerifiedActor;
  code: string;
  name: string;
  displayInfoJson?: string;
}

export interface CatalogGemstoneTypeUpdateRequest {
  actor: VerifiedActor;
  code: string;
  expectedUpdatedAt?: string;
  name?: string;
  displayInfoJson?: string;
  isActive?: boolean;
}

/** One SKU, not one stone. */
export interface CatalogGemstone {
  gemstoneId: string;
  sku: string;
  name: string;
  gemstoneType: string;
  origin: GemstoneOrigin;
  shape: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  color: string;
  glb?: CatalogAssetLink;
  /** Absent: no price in effect. */
  unitPriceVnd?: string;
  inStock: boolean;
  state?: CatalogRowState;
  /** Only for the admin. */
  quantityAvailable?: number;
}

export interface CatalogGemstoneListRequest {
  pagination: GrpcPaginationRequest;
  gemstoneType?: string;
  shape?: string;
  color?: string;
  search?: string;
}

export interface CatalogGemstoneCreateRequest {
  actor: VerifiedActor;
  sku: string;
  name: string;
  gemstoneType: string;
  origin: GemstoneOrigin;
  shape: string;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  color: string;
  glbAssetId?: string;
}

export interface CatalogGemstoneUpdateRequest {
  actor: VerifiedActor;
  gemstoneId: string;
  expectedUpdatedAt?: string;
  name?: string;
  /** '' : remove it. */
  glbAssetId?: string;
  isActive?: boolean;
}

export interface CatalogVariantAdmin {
  state: CatalogRowState;
  /** Absent: inherits. */
  stoneRulesOverrideJson?: string;
  glbAssetId?: string;
  /** Absent: no labor price in effect. */
  laborSource?: 'VARIANT' | 'TEMPLATE';
  quantityAvailable: number;
}

/** A blank SKU. */
export interface CatalogVariant {
  variantId: string;
  templateId: string;
  sku: string;
  usage: CatalogVariantUsage;
  material: CatalogMaterialRef;
  ringSize: CatalogRingSize;
  standardWeightG: number;
  stoneCount: number;
  /** The file in effect: its own, else the one of the template. */
  glb: CatalogAssetLink;
  geometrySpecJson: string;
  /** Template rules with the override merged in. */
  stoneRulesJson: string;
  engravingFiles?: CatalogAssetLink[];
  /** Absent: the material or the labor has no price in effect. */
  blankPriceVnd?: string;
  inStock: boolean;
  admin?: CatalogVariantAdmin;
}

export interface CatalogVariantListRequest {
  pagination: GrpcPaginationRequest;
  templateId: string;
  materialId?: string;
  ringSizeId?: string;
  usage?: CatalogVariantUsage;
}

export interface CatalogVariantDraft {
  materialId: string;
  ringSizeId: string;
  sku: string;
  standardWeightG: number;
  glbAssetId?: string;
  geometrySpecJson: string;
  stoneRulesOverrideJson?: string;
  /** Absent: active. */
  isActive?: boolean;
}

export interface CatalogVariantsCreateRequest {
  actor: VerifiedActor;
  templateId: string;
  variants?: CatalogVariantDraft[];
}

export interface CatalogVariantUpdateRequest {
  actor: VerifiedActor;
  variantId: string;
  expectedUpdatedAt?: string;
  standardWeightG?: number;
  /** '' : inherit the file of the template. */
  glbAssetId?: string;
  geometrySpecJson?: string;
  /** 'null': inherit the rules of the template. */
  stoneRulesOverrideJson?: string;
  isActive?: boolean;
}

export interface CatalogTemplate {
  templateId: string;
  code: string;
  name: string;
  description?: string;
  /** The first gallery image. */
  coverImage?: CatalogAssetLink;
  ringType: string;
  hasStones: boolean;
  hasEngraving: boolean;
  /** The cheapest ring that can be ordered. Absent: none has all its prices. */
  priceFromVnd?: string;
  inStock: boolean;
  /** Of the Preset variants on sale. */
  materials?: CatalogMaterialRef[];
  state?: CatalogRowState;
  /** Only for the admin: every variant, also the inactive ones. */
  variantCount?: number;
}

export interface CatalogTemplateDetail {
  template: CatalogTemplate;
  gallery?: CatalogAssetLink[];
  glb: CatalogAssetLink;
  geometrySchemaJson: string;
  stoneRulesJson: string;
  materials?: CatalogMaterial[];
  ringSizes?: CatalogRingSize[];
  gemstoneTypes?: CatalogGemstoneType[];
  /** Those that fit at least one stone group. */
  gemstones?: CatalogGemstone[];
  /** Only for the admin. */
  variants?: CatalogVariant[];
  /** Only for the admin: what is missing before it can be published. */
  publishIssues?: CatalogIssue[];
}

export interface CatalogTemplateListRequest {
  pagination: GrpcPaginationRequest;
  search?: string;
  materialId?: string;
  ringSizeId?: string;
  /** Only for the admin. */
  isActive?: boolean;
}

export interface CatalogTemplateCreateRequest {
  actor: VerifiedActor;
  code: string;
  name: string;
  description?: string;
  galleryAssetIds?: string[];
  glbAssetId: string;
  geometrySchemaJson: string;
  stoneRulesJson: string;
}

export interface CatalogTemplateUpdateRequest {
  actor: VerifiedActor;
  templateId: string;
  expectedUpdatedAt?: string;
  name?: string;
  /** '' : remove it. */
  description?: string;
  /** The whole gallery in order. */
  gallery?: { ids?: string[] };
  glbAssetId?: string;
  geometrySchemaJson?: string;
  stoneRulesJson?: string;
  isActive?: boolean;
}

export interface CatalogConfigurationRequest {
  ringVariantId: string;
  stones?: { positionCode: string; gemstoneId: string; quantity: number }[];
  engravings?: { zoneCode: string; engravingType: string }[];
}

export interface CatalogConfigurationResponse {
  /** Empty: it can be ordered. Stock is not checked. */
  errors?: CatalogIssue[];
}

type CatalogEmptyRequest = Record<string, never>;

export interface CatalogBrowseServiceGrpcController {
  listTemplates(
    request: CatalogTemplateListRequest,
  ): Promise<PaginatedGrpcResult<CatalogTemplate>>;
  getTemplate(request: { templateId: string }): Promise<CatalogTemplateDetail>;
  listTemplateVariants(
    request: CatalogVariantListRequest,
  ): Promise<PaginatedGrpcResult<CatalogVariant>>;
  listMaterials(
    request: CatalogEmptyRequest,
  ): Promise<{ data: CatalogMaterial[] }>;
  listRingSizes(
    request: CatalogEmptyRequest,
  ): Promise<{ data: CatalogRingSize[] }>;
  listGemstones(
    request: CatalogGemstoneListRequest,
  ): Promise<PaginatedGrpcResult<CatalogGemstone>>;
  checkConfiguration(
    request: CatalogConfigurationRequest,
  ): Promise<CatalogConfigurationResponse>;
}

/** What became of a ring the customer named. */
export const RING_NAME_STATUSES = [
  'MATCHED',
  'AMBIGUOUS',
  /** Not published, or without a ring that can be bought. */
  'NOT_SOLD',
  'NOT_FOUND',
] as const;
export type RingNameStatus = (typeof RING_NAME_STATUSES)[number];

export const RING_SEARCH_LIMITS = {
  NAME_LENGTH: 120,
  RINGS: 10,
  DEFAULT_RINGS: 4,
} as const;

export interface CatalogRingChoices {
  materialFamilies: string[];
  gemstoneTypes: string[];
}

export interface CatalogRingSearchRequest {
  budgetMaxVnd?: string;
  materials?: string[];
  gemstoneTypes?: string[];
  engravingType?: string;
  templateId?: string;
  ringName?: string;
  limit?: number;
}

export interface CatalogAdvisedMaterial {
  code: string;
  name: string;
  family: string;
  priceFromVnd: string;
}

export interface CatalogAdvisedRing {
  templateId: string;
  code: string;
  name: string;
  priceFromVnd: string;
  priceFromVariantId: string;
  inStock: boolean;
  materials: CatalogAdvisedMaterial[];
  gemstoneTypes: string[];
  engravingTypes: string[];
}

export interface CatalogRingSearchResponse {
  data: CatalogAdvisedRing[];
  soldOutCount: number;
  nameStatus?: RingNameStatus;
}

export interface CatalogAdviceServiceGrpcController {
  getRingChoices(request: CatalogEmptyRequest): Promise<CatalogRingChoices>;
  searchRings(
    request: CatalogRingSearchRequest,
  ): Promise<CatalogRingSearchResponse>;
}

export interface CatalogAdminServiceGrpcController {
  listTemplates(
    request: CatalogTemplateListRequest,
  ): Promise<PaginatedGrpcResult<CatalogTemplate>>;
  getTemplate(request: { templateId: string }): Promise<CatalogTemplateDetail>;
  createTemplate(
    request: CatalogTemplateCreateRequest,
  ): Promise<CatalogTemplateDetail>;
  updateTemplate(
    request: CatalogTemplateUpdateRequest,
  ): Promise<CatalogTemplateDetail>;
  createVariants(
    request: CatalogVariantsCreateRequest,
  ): Promise<{ data: CatalogVariant[] }>;
  updateVariant(request: CatalogVariantUpdateRequest): Promise<CatalogVariant>;
  listMaterials(
    request: CatalogEmptyRequest,
  ): Promise<{ data: CatalogMaterial[] }>;
  createMaterial(
    request: CatalogMaterialCreateRequest,
  ): Promise<CatalogMaterial>;
  updateMaterial(
    request: CatalogMaterialUpdateRequest,
  ): Promise<CatalogMaterial>;
  listGemstones(
    request: CatalogGemstoneListRequest,
  ): Promise<PaginatedGrpcResult<CatalogGemstone>>;
  createGemstone(
    request: CatalogGemstoneCreateRequest,
  ): Promise<CatalogGemstone>;
  updateGemstone(
    request: CatalogGemstoneUpdateRequest,
  ): Promise<CatalogGemstone>;
  listGemstoneTypes(
    request: CatalogEmptyRequest,
  ): Promise<{ data: CatalogGemstoneType[] }>;
  createGemstoneType(
    request: CatalogGemstoneTypeCreateRequest,
  ): Promise<CatalogGemstoneType>;
  updateGemstoneType(
    request: CatalogGemstoneTypeUpdateRequest,
  ): Promise<CatalogGemstoneType>;
}

/** The same methods as the caller sees them. */
type GrpcClientOf<Controller> = {
  [Method in keyof Controller]: Controller[Method] extends (
    request: infer Request,
  ) => Promise<infer Response>
    ? (request: Request, metadata?: Metadata) => Observable<Response>
    : never;
};

export type CatalogBrowseServiceClient =
  GrpcClientOf<CatalogBrowseServiceGrpcController>;
/** Empty lists and zeros may be missing: proto3 does not send them. */
export type CatalogAdviceServiceClient =
  GrpcClientOf<CatalogAdviceServiceGrpcController>;
export type CatalogAdminServiceClient =
  GrpcClientOf<CatalogAdminServiceGrpcController>;
