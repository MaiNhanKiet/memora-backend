// Contract gRPC của Commerce Catalog, khớp proto/commerce/v1/catalog.proto.

import type {
  GrpcPaginationRequest,
  PaginationMeta,
} from '../common/pagination';
import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { VerifiedActor } from '../common/actor';

// -----------------------------------------------------------------------------
// Templates
// -----------------------------------------------------------------------------

export interface ListTemplatesRequest {
  pagination?: GrpcPaginationRequest;
  gender?: string;
  search?: string;
}

export interface TemplateResponse {
  id: string;
  templateCode: string;
  name: string;
  description: string;
  gender: string;
  engraveSurfaceType: string;
  model3dAssetKey: string;
  glbUrl: string;
  mappingVersion: string;
  defaultMaterialId: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  /** Admin detail only: variants of every status. */
  variants?: TemplateVariantResponse[];
  /** Gallery sorted by sortOrder; url = CDN base + asset key. */
  galleryImages: TemplateGalleryImage[];
  /** Short sha256 of the stored gallery; send it back as expectedRevision. */
  galleryRevision: string;
}

export interface TemplateGalleryImage {
  id: string;
  url: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ListTemplatesResponse {
  data: TemplateResponse[];
  pagination: PaginationMeta;
}

export interface GetTemplateByIdRequest {
  templateId: string;
}

export interface ListAdminTemplatesRequest {
  actor: VerifiedActor;
  filters?: ListTemplatesRequest;
  status?: string;
}

export interface GetAdminTemplateByIdRequest extends GetTemplateByIdRequest {
  actor: VerifiedActor;
}

// -----------------------------------------------------------------------------
// Materials
// -----------------------------------------------------------------------------

export interface ListMaterialsRequest {
  status?: string;
}

export interface MaterialResponse {
  id: string;
  materialCode: string;
  name: string;
  metalType: string;
  purityKarat: number;
  densityGCm3: number;
  status: string;
  color?: string;
  purityPercent?: number;
  updatedAt: string;
}

export interface ListMaterialsResponse {
  data: MaterialResponse[];
}

// -----------------------------------------------------------------------------
// Template Variants
// -----------------------------------------------------------------------------

export interface ListTemplateVariantsRequest {
  templateId: string;
  materialId?: string;
}

export interface TemplateVariantResponse {
  id: string;
  ringTemplateId: string;
  materialId: string;
  standardSize: number;
  maxUpDelta?: number;
  maxDownDelta?: number;
  resizeMethod?: string;
  addedMetalAllowed: boolean;
  localWallThicknessMm: number;
  minRemainingWallThicknessMm: number;
  maxSafeEngravingDepthMm: number;
  status: string;
  updatedAt: string;
  /** Retail collections the variant is sold in; empty when none. */
  collectionCodes: string[];
  /** Sellable ring blanks > 0; omitted when not evaluated. */
  inStock?: boolean;
}

export interface ListTemplateVariantsResponse {
  data: TemplateVariantResponse[];
}

// -----------------------------------------------------------------------------
// Retail collections (fixed in code; renaming or reordering needs a deploy)
// -----------------------------------------------------------------------------

export const CATALOG_COLLECTIONS = [
  { code: 'AURELIA', name: 'Aurelia', sortOrder: 1 },
  { code: 'ROSERAIE', name: 'Roseraie', sortOrder: 2 },
  { code: 'NOCTURNE', name: 'Nocturne', sortOrder: 3 },
  { code: 'LUMIERE', name: 'Lumière', sortOrder: 4 },
] as const;

export type CatalogCollectionCode =
  (typeof CATALOG_COLLECTIONS)[number]['code'];

export const CATALOG_COLLECTION_CODES: readonly string[] =
  CATALOG_COLLECTIONS.map((c) => c.code);

export type ListCollectionsRequest = Record<string, never>;

export interface CollectionSummaryResponse {
  code: string;
  name: string;
  sortOrder: number;
  templateCount: number;
  variantCount: number;
}

export interface ListCollectionsResponse {
  data: CollectionSummaryResponse[];
}

export interface GetCollectionByCodeRequest {
  code: string;
}

export interface CollectionTemplateResponse {
  templateId: string;
  templateCode: string;
  name: string;
  variantIds: string[];
}

export interface CollectionDetailResponse {
  code: string;
  name: string;
  sortOrder: number;
  templates: CollectionTemplateResponse[];
}

// -----------------------------------------------------------------------------
// Gemstone Options
// -----------------------------------------------------------------------------

export interface ListGemstoneOptionsRequest {
  pagination?: GrpcPaginationRequest;
  stoneType?: string;
  shape?: string;
  isCertified?: boolean;
}

export interface GemstoneOptionResponse {
  id: string;
  stoneCode: string;
  name: string;
  stoneType: string;
  shape: string;
  color: string;
  clarity: string;
  dimensionLengthMm: number;
  dimensionWidthMm: number;
  isCertified: boolean;
  status: string;
  /** Sellable units > 0 for ordinary stones in configuration options; omitted for certified options. */
  inStock?: boolean;
}

export interface ListGemstoneOptionsResponse {
  data: GemstoneOptionResponse[];
  pagination: PaginationMeta;
}

// -----------------------------------------------------------------------------
// Gemstone Slots
// -----------------------------------------------------------------------------

export interface ListGemstoneSlotsRequest {
  templateId: string;
}

export interface GemstoneSlotResponse {
  id: string;
  ringTemplateId: string;
  slotNumber: number;
  slotType: string;
  gemstoneGroupId: string;
  anchorNodeName: string;
  isRequired: boolean;
}

export interface ListGemstoneSlotsResponse {
  data: GemstoneSlotResponse[];
}

// -----------------------------------------------------------------------------
// 3D Assets & Anchors
// -----------------------------------------------------------------------------

export interface GetTemplate3DAssetsRequest {
  templateId: string;
}

export interface AnchorNode {
  nodeName: string;
  slotNumber?: number;
  slotType?: string;
  surfaceType?: string;
}

export interface Template3DAssetsResponse {
  templateId: string;
  model3dAssetKey: string;
  glbUrl: string;
  mappingVersion: string;
  anchors: AnchorNode[];
}

// -----------------------------------------------------------------------------
// Configuration Options (Aggregated for 3D Configurator)
// -----------------------------------------------------------------------------

export interface GetTemplateConfigurationOptionsRequest {
  templateId: string;
}

export interface TemplateConfigurationOptionsResponse {
  templateId: string;
  availableMaterials: MaterialResponse[];
  availableVariants: TemplateVariantResponse[];
  gemstoneSlots: GemstoneSlotResponse[];
  allowedPersonalizationPackages: string[];
  variantSlotOptions: VariantSlotOptions[];
  gemstoneOptions: GemstoneOptionResponse[];
}

export interface VariantSlotOptions {
  templateVariantId: string;
  slotId: string;
  slotNumber: number;
  gemstoneOptionIds: string[];
  revision: string;
}

// -----------------------------------------------------------------------------
// Configuration Validation
// -----------------------------------------------------------------------------

export interface GemstoneSelection {
  slotNumber: number;
  gemstoneOptionId: string;
}

export interface ValidateConfigurationRequest {
  templateId: string;
  materialId: string;
  standardSize: number;
  targetSize: number;
  gemstoneSelections: GemstoneSelection[];
  personalizationPackage: string;
}

export interface ValidationError {
  code: string;
  message: string;
  field: string;
}

/** SearchTemplatesForAdvice (consultation chat, D-AI-02 phase 2). Empty list = any. */
export interface SearchTemplatesForAdviceRequest {
  budgetMaxVnd?: number;
  materialFamilies?: string[];
  materialCodes?: string[];
  gemstoneTypes?: string[];
  personalizationPackage?: string;
  /** 1..10, default 4. */
  limit?: number;
  /** A template the customer names (max 120 characters). At most one of ref / id. */
  templateRef?: string;
  /** A template id sent by the FE from a product page. */
  templateId?: string;
}

export interface AdviceTemplateMaterial {
  code: string;
  name: string;
  family: string;
  /** Cheapest matching configuration in this material (estimate, BR09). */
  priceFromVnd?: number;
}

export const TEMPLATE_REF_STATUS_VALUES = [
  'MATCHED',
  'AMBIGUOUS',
  'NOT_SOLD',
  'NOT_FOUND',
] as const;

export interface AdviceTemplate {
  templateId: string;
  code: string;
  name: string;
  description: string;
  stoneLayout: string;
  supportedPersonalizationPackages: string[];
  /** Cheapest matching configuration; estimated price (BR09), not a quote. */
  priceFromVnd: number;
  currency: string;
  priceFromVariantId: string;
  priceFromMaterial?: AdviceTemplateMaterial;
  /** Matching materials of this template, cheapest first. */
  materials: AdviceTemplateMaterial[];
  /** READY | MADE_TO_ORDER; empty or absent = stock unknown. Snapshot, nothing is held. */
  availability?: string;
  /** Stone types with an ACTIVE price on the matching variants (uppercase). */
  gemstoneTypes?: string[];
}

export const ADVICE_AVAILABILITY_VALUES = ['READY', 'MADE_TO_ORDER'] as const;
export type AdviceAvailability = (typeof ADVICE_AVAILABILITY_VALUES)[number];

/** GetTemplateEngravingSpec (D-P-15). Exactly one id. */
export interface GetTemplateEngravingSpecRequest {
  ringTemplateId?: string;
  templateVariantId?: string;
}

/** Engraving coordinate convention v1. */
export const ENGRAVING_SURFACE_TYPES = [
  'CYLINDER',
  'PLANE',
  'UNROLLED_ARC',
] as const;
export type EngravingSurfaceType = (typeof ENGRAVING_SURFACE_TYPES)[number];

export interface EngravingSurface {
  surfaceId: string;
  surfaceType: string;
  thetaMinDeg?: number;
  thetaMaxDeg?: number;
  vMinMm?: number;
  vMaxMm?: number;
  /** JSON text of the template surface object. */
  surfaceJson: string;
}

/** proto3 without loader defaults: empty lists may be absent. */
export interface TemplateEngravingSpecResponse {
  ringTemplateId: string;
  code: string;
  status: string;
  supportedPersonalizationPackages?: string[];
  surfaces?: EngravingSurface[];
  /** JSON text of the template "packages" object. */
  packagesJson: string;
  mappingVersion: string;
  constraintsHash: string;
}

/** proto3 without loader defaults: empty `items` and zero `totalMatched` may be absent. */
export interface SearchTemplatesForAdviceResponse {
  items?: AdviceTemplate[];
  totalMatched?: number;
  /** MATCHED | AMBIGUOUS | NOT_SOLD | NOT_FOUND with a reference; empty or absent without. */
  refStatus?: string;
}

export interface ValidateConfigurationResponse {
  isValid: boolean;
  validationErrors: ValidationError[];
  templateVariantId: string;
  safeEngravingDepthMm: number;
  resizeDelta: number;
  isResizeAllowed: boolean;
}

// -----------------------------------------------------------------------------
// Admin Catalog Interfaces
// -----------------------------------------------------------------------------

export interface CreateTemplateRequest {
  code: string;
  name: string;
  description?: string;
  /** Optional initial key (CAT-GLB01); empty creates the template without a GLB. */
  glbAssetKey?: string;
  stoneLayout?: string;
  designSupportedPersonalizationPackages?: string[];
  gender?: string;
  createdByUserId?: string;
}

export interface UpdateTemplateRequest {
  templateId: string;
  name?: string;
  description?: string;
  /** Removed from editing (CAT-GLB01): any value is rejected with TEMPLATE_GLB_NOT_EDITABLE. */
  glbAssetKey?: string;
  stoneLayout?: string;
  designSupportedPersonalizationPackages?: string[];
  gender?: string;
  /** Optional guard: template updatedAt (ISO) the editor read; mismatch -> 409 TEMPLATE_CHANGED. */
  expectedUpdatedAt?: string;
}

export interface PublishTemplateRequest {
  templateId: string;
  /** Template updatedAt (ISO) as last read; mismatch -> 409 TEMPLATE_CHANGED. */
  expectedUpdatedAt?: string;
}

export interface TemplateGalleryUploadFile {
  contentType: string;
  sizeBytes: number;
}

export interface CreateTemplateGalleryUploadUrlsRequest {
  templateId: string;
  files: TemplateGalleryUploadFile[];
}

export interface TemplateGalleryUploadUrl {
  assetKey: string;
  uploadUrl: string;
  expiresInSeconds: number;
  contentType: string;
}

export interface CreateTemplateGalleryUploadUrlsResponse {
  data: TemplateGalleryUploadUrl[];
}

export interface TemplateGalleryImageInput {
  id?: string;
  assetKey: string;
  sortOrder: number;
  isPrimary: boolean;
}

export interface ReplaceTemplateGalleryRequest {
  templateId: string;
  expectedRevision?: string;
  images: TemplateGalleryImageInput[];
}

export interface ArchiveTemplateRequest {
  templateId: string;
}

/** Pause (ACTIVE -> PAUSED) or resume (PAUSED -> ACTIVE) a template. */
export interface TemplateLifecycleRequest {
  templateId: string;
  /** Template updatedAt (ISO) as last read; mismatch -> 409 TEMPLATE_CHANGED. */
  expectedUpdatedAt?: string;
}

// -----------------------------------------------------------------------------
// Template GLB (CAT-GLB01)
// -----------------------------------------------------------------------------

export interface CreateTemplateGlbUploadUrlRequest {
  actor: VerifiedActor;
  templateId: string;
  /** Exact byte length of the file (1..26214400). */
  sizeBytes: number;
}

export interface TemplateGlbUploadUrl {
  assetKey: string;
  uploadUrl: string;
  expiresInSeconds: number;
  contentType: string;
}

/** One gemstone slot and the GLB node that carries it; nodeName empty when nothing matched. */
export interface TemplateGlbSlotMapping {
  slotId: string;
  slotCode: string;
  gemstoneGroupCode: string;
  slotIndex: number;
  nodeName: string;
}

export interface TemplateGlbMappingInput {
  slotId: string;
  nodeName: string;
}

export interface RegisterTemplateGlbRequest {
  actor: VerifiedActor;
  templateId: string;
  assetKey: string;
  /** Optional mapping instead of the suggestion; must cover every slot. */
  mapping?: TemplateGlbMappingInput[];
  /**
   * Revision of the pending GLB this upload replaces. Required when a pending GLB exists; absent
   * or 'NONE' when none. Mismatch -> 409 GLB_PENDING_CHANGED:<revision|NONE>.
   */
  expectedPendingRevision?: string;
}

/** Result of reading an uploaded GLB, stored as the pending GLB of the template. */
export interface TemplateGlbUpload {
  revision: string;
  assetKey: string;
  glbUrl: string;
  sizeBytes: number;
  isValid: boolean;
  errors: ValidationError[];
  nodeNames: string[];
  suggestedMapping: TemplateGlbSlotMapping[];
  /** memora_engrave_json of the ENGRAVE_SURFACE node; empty when none. */
  engraveSpecJson: string;
  uploadedByUserId: string;
  uploadedAt: string;
}

export interface RegisterTemplateGlbResponse {
  /** True when a DRAFT template applied the valid GLB at once. */
  applied: boolean;
  template: TemplateResponse;
  glb: TemplateGlbUpload;
}

export interface GetPendingTemplateGlbRequest {
  actor: VerifiedActor;
  templateId: string;
}

export interface ApplyPendingTemplateGlbRequest {
  actor: VerifiedActor;
  templateId: string;
  /** Pending revision as read; mismatch -> 409 GLB_PENDING_CHANGED. */
  expectedRevision?: string;
  mapping: TemplateGlbMappingInput[];
}

export interface CreateMaterialRequest {
  code: string;
  name: string;
  materialFamily?: string;
  purityPercent?: number;
  color?: string;
}

export interface UpdateMaterialRequest {
  materialId: string;
  name?: string;
  materialFamily?: string;
  purityPercent?: number;
  color?: string;
  status?: string;
  expectedUpdatedAt?: string;
}

export interface CreateVariantRequest {
  ringTemplateId: string;
  materialId: string;
  standardSize: number;
  maxUpDelta?: number;
  maxDownDelta?: number;
  resizeMethod?: string;
  addedMetalAllowed?: boolean;
  localWallThicknessMm: number;
  minRemainingWallThicknessMm: number;
  maxSafeEngravingDepthMm: number;
  createdByUserId?: string;
  expectedTemplateUpdatedAt?: string;
}

export interface UpdateVariantRequest {
  variantId: string;
  standardSize?: number;
  maxUpDelta?: number;
  maxDownDelta?: number;
  resizeMethod?: string;
  addedMetalAllowed?: boolean;
  localWallThicknessMm?: number;
  minRemainingWallThicknessMm?: number;
  maxSafeEngravingDepthMm?: number;
  status?: string;
  expectedUpdatedAt?: string;
  expectedTemplateUpdatedAt?: string;
  /** Unset: unchanged. Set: replaces the list (empty clears it). */
  collectionCodes?: CollectionCodeList;
}

export interface CollectionCodeList {
  codes: string[];
}

export interface CreateGemstoneOptionRequest {
  code: string;
  name: string;
  stoneType: string;
  shape: string;
  lengthMm: number;
  widthMm: number;
  colorGrade?: string;
  clarityGrade?: string;
  certifiedRequired?: boolean;
}

export interface UpdateCompatibilitiesRequest {
  templateVariantId: string;
  gemstoneGroupId: string;
  gemstoneOptionIds: string[];
  expectedRevision?: string;
}

export interface UpdateCompatibilitiesResponse {
  templateVariantId: string;
  gemstoneGroupId: string;
  allowedOptionIds: string[];
  updatedCount: number;
  revision: string;
}

// ---------------------------------------------------------------------------
// Gemstone layout of a template, admin side (CAT-LAYOUT,
// docs/plans/active/catalog-gemstone-layout.md)
// ---------------------------------------------------------------------------

export interface GemstoneLayoutSlot {
  id: string;
  code: string;
  slotIndex: number;
  glbNodeName: string;
}

export interface GemstoneLayoutGroup {
  id: string;
  code: string;
  name?: string;
  isRequired: boolean;
  selectionMode: string;
  sequenceNo: number;
  slots: GemstoneLayoutSlot[];
}

/** Allowed options of one (variant, group); revision feeds PUT compatibilities expectedRevision. */
export interface GemstoneLayoutCompatibility {
  templateVariantId: string;
  gemstoneGroupId: string;
  gemstoneOptionIds: string[];
  revision: string;
}

export interface AdminGemstoneLayoutResponse {
  templateId: string;
  templateStatus: string;
  /** Send back as expectedRevision on ReplaceGemstoneLayout. */
  revision: string;
  groups: GemstoneLayoutGroup[];
  /** Every variant of the template (any status) x every group. */
  compatibilities: GemstoneLayoutCompatibility[];
}

export interface GetAdminGemstoneLayoutRequest {
  actor: VerifiedActor;
  templateId: string;
}

export interface GemstoneLayoutSlotInput {
  /** Default GEM_SLOT_<GROUP>_<slotIndex>. */
  code?: string;
  /** Default: position in the list, from 1. */
  slotIndex?: number;
  /** Default: the slot code. */
  glbNodeName?: string;
}

export interface GemstoneLayoutGroupInput {
  code: string;
  name?: string;
  isRequired?: boolean;
  /** Default: position in the list, from 1. */
  sequenceNo?: number;
  slots: GemstoneLayoutSlotInput[];
}

/** Replaces the whole layout. ACTIVE templates may only change glbNodeName. */
export interface ReplaceGemstoneLayoutRequest {
  actor: VerifiedActor;
  templateId: string;
  expectedRevision: string;
  groups: GemstoneLayoutGroupInput[];
}

export interface GetResizePoliciesRequest {
  templateVariantId?: string;
  templateId?: string;
}

export interface ResizePolicyItem {
  templateVariantId: string;
  templateId: string;
  templateName: string;
  materialName: string;
  standardSize: number;
  minSize: number;
  maxSize: number;
  maxUpDelta: number;
  maxDownDelta: number;
  resizeMethod: string;
  addedMetalAllowed: boolean;
  localWallThicknessMm: number;
  minRemainingWallThicknessMm: number;
  maxSafeEngravingDepthMm: number;
  /** ACTIVE (sold) or INACTIVE (stopped). */
  status: string;
  updatedAt: string;
}

export interface ResizePoliciesResponse {
  data: ResizePolicyItem[];
}

export interface UpdateResizePoliciesRequest {
  templateVariantId: string;
  maxUpDelta?: number;
  maxDownDelta?: number;
  resizeMethod?: string;
  addedMetalAllowed?: boolean;
  minRemainingWallThicknessMm?: number;
  maxSafeEngravingDepthMm?: number;
  expectedUpdatedAt?: string;
}

// -----------------------------------------------------------------------------
// Service Interfaces
// -----------------------------------------------------------------------------

export interface CatalogServiceClient {
  listAdminTemplates(
    request: ListAdminTemplatesRequest,
    metadata?: Metadata,
  ): Observable<ListTemplatesResponse>;
  getAdminTemplateById(
    request: GetAdminTemplateByIdRequest,
    metadata?: Metadata,
  ): Observable<TemplateResponse>;
  listTemplates(
    request: ListTemplatesRequest,
    metadata?: Metadata,
  ): Observable<ListTemplatesResponse>;
  getTemplateById(
    request: GetTemplateByIdRequest,
    metadata?: Metadata,
  ): Observable<TemplateResponse>;
  getTemplateConfigurationOptions(
    request: GetTemplateConfigurationOptionsRequest,
    metadata?: Metadata,
  ): Observable<TemplateConfigurationOptionsResponse>;
  getTemplate3DAssets(
    request: GetTemplate3DAssetsRequest,
    metadata?: Metadata,
  ): Observable<Template3DAssetsResponse>;
  listMaterials(
    request: ListMaterialsRequest,
    metadata?: Metadata,
  ): Observable<ListMaterialsResponse>;
  listTemplateVariants(
    request: ListTemplateVariantsRequest,
    metadata?: Metadata,
  ): Observable<ListTemplateVariantsResponse>;
  listCollections(
    request: ListCollectionsRequest,
    metadata?: Metadata,
  ): Observable<ListCollectionsResponse>;
  getCollectionByCode(
    request: GetCollectionByCodeRequest,
    metadata?: Metadata,
  ): Observable<CollectionDetailResponse>;
  listGemstoneOptions(
    request: ListGemstoneOptionsRequest,
    metadata?: Metadata,
  ): Observable<ListGemstoneOptionsResponse>;
  listGemstoneSlots(
    request: ListGemstoneSlotsRequest,
    metadata?: Metadata,
  ): Observable<ListGemstoneSlotsResponse>;
  validateConfiguration(
    request: ValidateConfigurationRequest,
    metadata?: Metadata,
  ): Observable<ValidateConfigurationResponse>;
  searchTemplatesForAdvice(
    request: SearchTemplatesForAdviceRequest,
    metadata?: Metadata,
  ): Observable<SearchTemplatesForAdviceResponse>;
  getTemplateEngravingSpec(
    request: GetTemplateEngravingSpecRequest,
    metadata?: Metadata,
  ): Observable<TemplateEngravingSpecResponse>;

  // Admin APIs
  createTemplate(
    request: CreateTemplateRequest,
    metadata?: Metadata,
  ): Observable<TemplateResponse>;
  updateTemplate(
    request: UpdateTemplateRequest,
    metadata?: Metadata,
  ): Observable<TemplateResponse>;
  publishTemplate(
    request: PublishTemplateRequest,
    metadata?: Metadata,
  ): Observable<TemplateResponse>;
  archiveTemplate(
    request: ArchiveTemplateRequest,
    metadata?: Metadata,
  ): Observable<TemplateResponse>;
  pauseTemplate(
    request: TemplateLifecycleRequest,
    metadata?: Metadata,
  ): Observable<TemplateResponse>;
  resumeTemplate(
    request: TemplateLifecycleRequest,
    metadata?: Metadata,
  ): Observable<TemplateResponse>;
  createTemplateGalleryUploadUrls(
    request: CreateTemplateGalleryUploadUrlsRequest,
    metadata?: Metadata,
  ): Observable<CreateTemplateGalleryUploadUrlsResponse>;
  replaceTemplateGallery(
    request: ReplaceTemplateGalleryRequest,
    metadata?: Metadata,
  ): Observable<TemplateResponse>;
  createTemplateGlbUploadUrl(
    request: CreateTemplateGlbUploadUrlRequest,
    metadata?: Metadata,
  ): Observable<TemplateGlbUploadUrl>;
  registerTemplateGlb(
    request: RegisterTemplateGlbRequest,
    metadata?: Metadata,
  ): Observable<RegisterTemplateGlbResponse>;
  getPendingTemplateGlb(
    request: GetPendingTemplateGlbRequest,
    metadata?: Metadata,
  ): Observable<TemplateGlbUpload>;
  applyPendingTemplateGlb(
    request: ApplyPendingTemplateGlbRequest,
    metadata?: Metadata,
  ): Observable<TemplateResponse>;
  createMaterial(
    request: CreateMaterialRequest,
    metadata?: Metadata,
  ): Observable<MaterialResponse>;
  updateMaterial(
    request: UpdateMaterialRequest,
    metadata?: Metadata,
  ): Observable<MaterialResponse>;
  createVariant(
    request: CreateVariantRequest,
    metadata?: Metadata,
  ): Observable<TemplateVariantResponse>;
  updateVariant(
    request: UpdateVariantRequest,
    metadata?: Metadata,
  ): Observable<TemplateVariantResponse>;
  createGemstoneOption(
    request: CreateGemstoneOptionRequest,
    metadata?: Metadata,
  ): Observable<GemstoneOptionResponse>;
  updateCompatibilities(
    request: UpdateCompatibilitiesRequest,
    metadata?: Metadata,
  ): Observable<UpdateCompatibilitiesResponse>;
  getAdminGemstoneLayout(
    request: GetAdminGemstoneLayoutRequest,
    metadata?: Metadata,
  ): Observable<AdminGemstoneLayoutResponse>;
  replaceGemstoneLayout(
    request: ReplaceGemstoneLayoutRequest,
    metadata?: Metadata,
  ): Observable<AdminGemstoneLayoutResponse>;
  getResizePolicies(
    request: GetResizePoliciesRequest,
    metadata?: Metadata,
  ): Observable<ResizePoliciesResponse>;
  updateResizePolicies(
    request: UpdateResizePoliciesRequest,
    metadata?: Metadata,
  ): Observable<ResizePoliciesResponse>;
}

export interface CatalogServiceHandler {
  listAdminTemplates(
    request: ListAdminTemplatesRequest,
  ): Promise<ListTemplatesResponse>;
  getAdminTemplateById(
    request: GetAdminTemplateByIdRequest,
  ): Promise<TemplateResponse>;
  listTemplates(request: ListTemplatesRequest): Promise<ListTemplatesResponse>;
  getTemplateById(request: GetTemplateByIdRequest): Promise<TemplateResponse>;
  getTemplateConfigurationOptions(
    request: GetTemplateConfigurationOptionsRequest,
  ): Promise<TemplateConfigurationOptionsResponse>;
  getTemplate3DAssets(
    request: GetTemplate3DAssetsRequest,
  ): Promise<Template3DAssetsResponse>;
  listMaterials(request: ListMaterialsRequest): Promise<ListMaterialsResponse>;
  listTemplateVariants(
    request: ListTemplateVariantsRequest,
  ): Promise<ListTemplateVariantsResponse>;
  listGemstoneOptions(
    request: ListGemstoneOptionsRequest,
  ): Promise<ListGemstoneOptionsResponse>;
  listGemstoneSlots(
    request: ListGemstoneSlotsRequest,
  ): Promise<ListGemstoneSlotsResponse>;
  validateConfiguration(
    request: ValidateConfigurationRequest,
  ): Promise<ValidateConfigurationResponse>;
  searchTemplatesForAdvice(
    request: SearchTemplatesForAdviceRequest,
  ): Promise<SearchTemplatesForAdviceResponse>;
  getTemplateEngravingSpec(
    request: GetTemplateEngravingSpecRequest,
  ): Promise<TemplateEngravingSpecResponse>;

  // Admin APIs
  createTemplate(request: CreateTemplateRequest): Promise<TemplateResponse>;
  updateTemplate(request: UpdateTemplateRequest): Promise<TemplateResponse>;
  publishTemplate(request: PublishTemplateRequest): Promise<TemplateResponse>;
  archiveTemplate(request: ArchiveTemplateRequest): Promise<TemplateResponse>;
  pauseTemplate(request: TemplateLifecycleRequest): Promise<TemplateResponse>;
  resumeTemplate(request: TemplateLifecycleRequest): Promise<TemplateResponse>;
  createTemplateGalleryUploadUrls(
    request: CreateTemplateGalleryUploadUrlsRequest,
  ): Promise<CreateTemplateGalleryUploadUrlsResponse>;
  replaceTemplateGallery(
    request: ReplaceTemplateGalleryRequest,
  ): Promise<TemplateResponse>;
  createTemplateGlbUploadUrl(
    request: CreateTemplateGlbUploadUrlRequest,
  ): Promise<TemplateGlbUploadUrl>;
  registerTemplateGlb(
    request: RegisterTemplateGlbRequest,
  ): Promise<RegisterTemplateGlbResponse>;
  getPendingTemplateGlb(
    request: GetPendingTemplateGlbRequest,
  ): Promise<TemplateGlbUpload>;
  applyPendingTemplateGlb(
    request: ApplyPendingTemplateGlbRequest,
  ): Promise<TemplateResponse>;
  createMaterial(request: CreateMaterialRequest): Promise<MaterialResponse>;
  updateMaterial(request: UpdateMaterialRequest): Promise<MaterialResponse>;
  createVariant(
    request: CreateVariantRequest,
  ): Promise<TemplateVariantResponse>;
  updateVariant(
    request: UpdateVariantRequest,
  ): Promise<TemplateVariantResponse>;
  createGemstoneOption(
    request: CreateGemstoneOptionRequest,
  ): Promise<GemstoneOptionResponse>;
  updateCompatibilities(
    request: UpdateCompatibilitiesRequest,
  ): Promise<UpdateCompatibilitiesResponse>;
  getAdminGemstoneLayout(
    request: GetAdminGemstoneLayoutRequest,
  ): Promise<AdminGemstoneLayoutResponse>;
  replaceGemstoneLayout(
    request: ReplaceGemstoneLayoutRequest,
  ): Promise<AdminGemstoneLayoutResponse>;
  getResizePolicies(
    request: GetResizePoliciesRequest,
  ): Promise<ResizePoliciesResponse>;
  updateResizePolicies(
    request: UpdateResizePoliciesRequest,
  ): Promise<ResizePoliciesResponse>;
}
