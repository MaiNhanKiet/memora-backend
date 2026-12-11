// gRPC contract for Design Placement and customer approval (PERSO-015..019),
// mirrors proto/personalization/v1/personalization.proto (DesignPlacementService).

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { VerifiedActor } from '../common/actor';
import type { ArFrameMatch } from './ar-target.grpc';

export const PERSONALIZATION_DESIGN_PLACEMENT_SERVICE_NAME =
  'DesignPlacementService';

export const PLACEMENT_SURFACE_TYPES = [
  'PLANE',
  'CYLINDER',
  'UNROLLED_ARC',
] as const;
export type PlacementSurfaceType = (typeof PLACEMENT_SURFACE_TYPES)[number];

export interface GetPlacementRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
}

/**
 * FINGERPRINT: surfaceId?, centerUMm? (PLANE), centerAngleDeg? (CYLINDER), centerVMm, sizeMm, rotationDeg.
 * SOUNDWAVE: only segmentStartMs and waveStyle, both optional (the source's segment and style are
 * the defaults); any other field is 400 SOUNDWAVE_TRANSFORM_NOT_ALLOWED.
 */
export interface PlacementInput {
  surfaceId?: string;
  centerUMm?: number;
  centerAngleDeg?: number;
  centerVMm?: number;
  sizeMm?: number;
  rotationDeg?: number;
  segmentStartMs?: number;
  /** SOUNDWAVE: CLASSIC | HAIRLINE | OSCILLOSCOPE. */
  waveStyle?: string;
}

export interface ValidatePlacementRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  placement?: PlacementInput;
}

export interface SavePlacementRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  placement?: PlacementInput;
  /** Version the client edits; a different current version is 409 VERSION_NOT_CURRENT. */
  expectedVersionId?: string;
}

export interface PlacementViolation {
  code: string;
  message: string;
}

export interface ValidatePlacementResponse {
  valid: boolean;
  violations: PlacementViolation[];
  /** Only when valid. */
  placementHash?: string;
}

export interface PlacementSurface {
  surfaceId: string;
  surfaceType: string;
}

export interface PlacementDefault {
  centerUMm?: number;
  centerVMm: number;
  sizeMm: number;
  rotationDeg: number;
}

export interface PlacementConstraints {
  surfaces: PlacementSurface[];
  sizeMinMm?: number;
  sizeMaxMm?: number;
  rotationMinDeg?: number;
  rotationMaxDeg?: number;
  defaultPlacement?: PlacementDefault;
  mappingVersion: string;
  constraintsHash: string;
}

export interface StoredPlacement {
  surfaceId: string;
  surfaceType: string;
  centerUMm?: number;
  centerAngleDeg?: number;
  centerVMm: number;
  sizeMm: number;
  rotationDeg: number;
  segmentStartMs?: number;
  segmentEndMs?: number;
  /** SOUNDWAVE only. */
  waveStyle?: string;
  placementHash: string;
  /** ISO-8601 UTC. */
  updatedAt: string;
  /** AR scannability result (A5). Absent when the placement was never checked. */
  arCheck?: ArCheck;
  /** Only for YEU / KHONG_QUET_DUOC. Warning only, never blocks. */
  arWarning?: ArWarning;
}

export const AR_CHECK_VERDICTS = [
  'TOT',
  'DAT',
  'YEU',
  'KHONG_QUET_DUOC',
  'PENDING',
] as const;
export type ArCheckVerdict = (typeof AR_CHECK_VERDICTS)[number];

export const AR_WARNING_SUGGESTIONS = [
  'CHANGE_STYLE',
  'CHOOSE_ANOTHER_SEGMENT',
  'ENLARGE',
  'CHOOSE_ANOTHER_VERSION',
] as const;
export type ArWarningSuggestion = (typeof AR_WARNING_SUGGESTIONS)[number];

export interface ArCheck {
  verdict: string;
  /** Set only when the worker answered in this very call (a save). */
  label?: string;
  passed?: number;
  total?: number;
  /** ISO-8601 UTC. Absent for PENDING. */
  checkedAt?: string;
}

export interface ArWarning {
  /** YEU | KHONG_QUET_DUOC */
  verdict: string;
  suggestion: string;
}

export interface PlacementView {
  ringItemId: string;
  ringItemVersionId: string;
  /** FINGERPRINT | SOUNDWAVE */
  personalizationPackage: string;
  versionStatus: string;
  sourceId: string;
  editable: boolean;
  constraints: PlacementConstraints;
  placement?: StoredPlacement;
  /** Customer reads only: signed SVG of the stored placement of this exact version. */
  preview?: PlacementPreview;
  /** Set instead of `preview` when it cannot be signed: CONSENT_REVOKED | PREVIEW_NOT_READY. */
  previewUnavailableReason?: string;
}

export const PLACEMENT_PREVIEW_UNAVAILABLE_REASONS = [
  'CONSENT_REVOKED',
  'PREVIEW_NOT_READY',
] as const;
export type PlacementPreviewUnavailableReason =
  (typeof PLACEMENT_PREVIEW_UNAVAILABLE_REASONS)[number];

export interface PlacementPreview {
  /** Presigned GET URL. Never log it. */
  svgUrl: string;
  expiresInSeconds: number;
  ringItemVersionId: string;
  placementHash: string;
}

export interface ApproveDesignRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
  placementHash: string;
}

export interface SubmitDesignForReviewRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
  expectedPlacementHash?: string;
}

export interface DesignTransitionResponse {
  ringItemId: string;
  ringItemVersionId: string;
  status: string;
}

export interface DesignPlacementServiceHandler {
  getPlacement(request: GetPlacementRequest): Promise<PlacementView>;
  validatePlacement(
    request: ValidatePlacementRequest,
  ): Promise<ValidatePlacementResponse>;
  savePlacement(request: SavePlacementRequest): Promise<PlacementView>;
  approveDesign(
    request: ApproveDesignRequest,
  ): Promise<DesignTransitionResponse>;
  submitDesignForReview(
    request: SubmitDesignForReviewRequest,
  ): Promise<DesignTransitionResponse>;
}

export interface PersonalizationDesignPlacementServiceClient {
  getPlacement(
    request: GetPlacementRequest,
    metadata?: Metadata,
  ): Observable<PlacementView>;
  validatePlacement(
    request: ValidatePlacementRequest,
    metadata?: Metadata,
  ): Observable<ValidatePlacementResponse>;
  savePlacement(
    request: SavePlacementRequest,
    metadata?: Metadata,
  ): Observable<PlacementView>;
  approveDesign(
    request: ApproveDesignRequest,
    metadata?: Metadata,
  ): Observable<DesignTransitionResponse>;
  submitDesignForReview(
    request: SubmitDesignForReviewRequest,
    metadata?: Metadata,
  ): Observable<DesignTransitionResponse>;
}

// PERSO-020..022: Manager design review (DesignReviewService in the same proto file).

export const PERSONALIZATION_DESIGN_REVIEW_SERVICE_NAME = 'DesignReviewService';

export const DESIGN_REVIEW_DECISIONS = ['APPROVE', 'REQUEST_CHANGES'] as const;
export type DesignReviewDecision = (typeof DESIGN_REVIEW_DECISIONS)[number];

export interface ListDesignReviewsRequest {
  actor: VerifiedActor;
  page: number;
  limit: number;
  orderId?: string;
}

export interface DesignReviewSummary {
  reviewId: string;
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
  personalizationPackage: string;
  /** ISO-8601 UTC. */
  submittedAt: string;
  /** SUBMITTED | IN_REVIEW */
  versionStatus?: string;
  versionNo?: number;
  /** INITIAL | CUSTOMER_EDIT | MANAGER_REQUESTED */
  revisionKind?: string;
  arCheck?: ArCheck;
  arWarning?: ArWarning;
}

export interface ListDesignReviewsResponse {
  items: DesignReviewSummary[];
  total: number;
  page: number;
  limit: number;
}

export interface GetDesignReviewRequest {
  actor: VerifiedActor;
  reviewId: string;
}

/** AR scan test of the placement under review; the frame is never stored. */
export interface ScanDesignReviewArRequest {
  actor: VerifiedActor;
  reviewId: string;
  /** JPEG or PNG camera frame, at most AR_FRAME_MAX_BYTES. */
  frame: Uint8Array;
}

export interface DesignReviewApproval {
  approvedAt: string;
  placementHash: string;
}

export interface DesignReviewSource {
  sourceId: string;
  sourceType: string;
  status: string;
}

export interface DesignReviewDetail {
  reviewId: string;
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
  personalizationPackage: string;
  versionStatus: string;
  submittedAt: string;
  placement?: StoredPlacement;
  placementHash: string;
  customerApproval: DesignReviewApproval;
  sources: DesignReviewSource[];
  preview?: DesignReviewPreview;
  versionNo?: number;
  revisionKind?: string;
  arCheck?: ArCheck;
  arWarning?: ArWarning;
  /** design-review-3d: the template of the reviewed version, to load its published GLB. */
  template?: DesignReviewTemplate;
}

export interface DesignReviewTemplate {
  ringTemplateId: string;
  templateVariantId: string;
  /** e.g. SIGNET_001_FP; the GLB embeds the same engraving JSON (convention v1). */
  templateCode: string;
}

export interface DesignReviewPreview {
  svgUrl: string;
  expiresInSeconds: number;
  matchesCustomerApproval: boolean;
}

export interface DecideDesignReviewRequest {
  actor: VerifiedActor;
  reviewId: string;
  /** APPROVE | REQUEST_CHANGES */
  decision: string;
  notes?: string;
  expectedRingItemVersionId: string;
}

export interface StartDesignReviewRequest {
  actor: VerifiedActor;
  reviewId: string;
  expectedRingItemVersionId: string;
}

export interface DesignReviewServiceHandler {
  listDesignReviews(
    request: ListDesignReviewsRequest,
  ): Promise<ListDesignReviewsResponse>;
  getDesignReview(request: GetDesignReviewRequest): Promise<DesignReviewDetail>;
  decideDesignReview(
    request: DecideDesignReviewRequest,
  ): Promise<DesignTransitionResponse>;
  startDesignReview(
    request: StartDesignReviewRequest,
  ): Promise<DesignTransitionResponse>;
  checkDesignReviewAr(
    request: GetDesignReviewRequest,
  ): Promise<DesignReviewDetail>;
  scanDesignReviewAr(request: ScanDesignReviewArRequest): Promise<ArFrameMatch>;
}

export interface PersonalizationDesignReviewServiceClient {
  listDesignReviews(
    request: ListDesignReviewsRequest,
    metadata?: Metadata,
  ): Observable<ListDesignReviewsResponse>;
  getDesignReview(
    request: GetDesignReviewRequest,
    metadata?: Metadata,
  ): Observable<DesignReviewDetail>;
  decideDesignReview(
    request: DecideDesignReviewRequest,
    metadata?: Metadata,
  ): Observable<DesignTransitionResponse>;
  startDesignReview(
    request: StartDesignReviewRequest,
    metadata?: Metadata,
  ): Observable<DesignTransitionResponse>;
  checkDesignReviewAr(
    request: GetDesignReviewRequest,
    metadata?: Metadata,
  ): Observable<DesignReviewDetail>;
  scanDesignReviewAr(
    request: ScanDesignReviewArRequest,
    metadata?: Metadata,
  ): Observable<ArFrameMatch>;
}
