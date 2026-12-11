// gRPC contract for Experience Memory Cards & Digital Memories, mirrors proto/experience/v1/memory.proto.

import type { RingDisplay } from '../personalization/ar-target.grpc';
import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { VerifiedActor } from '../common/actor';

export const EXPERIENCE_PACKAGE = 'memora.experience.v1';
export const MEMORY_SERVICE_NAME = 'MemoryService';

export const MEMORY_CARD_STATUSES = [
  'PENDING',
  'ACTIVE',
  'DISABLED',
  'DELETED',
  // DATA-01 (WP-C3): contents erased on the owner's request; never refilled, AR shows nothing.
  'ERASED',
] as const;
export type MemoryCardStatus = (typeof MEMORY_CARD_STATUSES)[number];

export const MEMORY_CONTENT_TYPES = [
  'TEXT',
  'IMAGE',
  'AUDIO',
  'VIDEO',
] as const;
export type MemoryContentType = (typeof MEMORY_CONTENT_TYPES)[number];

export const MEMORY_CONTENT_INPUT_STATUSES = ['ACTIVE', 'HIDDEN'] as const;
export type MemoryContentInputStatus =
  (typeof MEMORY_CONTENT_INPUT_STATUSES)[number];

export const ACCESS_GRANT_STATUSES = [
  'PENDING',
  'ACTIVE',
  'REVOKED',
  'EXPIRED',
] as const;
export type AccessGrantStatus = (typeof ACCESS_GRANT_STATUSES)[number];

// ---------------------------------------------------------------------------
// Memory Templates (docs/plans/archive/memory-templates.md)
// ---------------------------------------------------------------------------

export const MEMORY_TEMPLATE_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type MemoryTemplateStatus = (typeof MEMORY_TEMPLATE_STATUSES)[number];

export const MEMORY_TEMPLATE_FRAME_STYLES = [
  'NONE',
  'ROUNDED',
  'POLAROID',
  'ORNATE',
] as const;
export type MemoryTemplateFrameStyle =
  (typeof MEMORY_TEMPLATE_FRAME_STYLES)[number];

export const MEMORY_TEMPLATE_DELETE_RESULTS = [
  'DELETED',
  'DEACTIVATED',
] as const;
export type MemoryTemplateDeleteResult =
  (typeof MEMORY_TEMPLATE_DELETE_RESULTS)[number];

/** Colors are #RRGGBB. frameStyle defaults to NONE. */
export interface MemoryTemplateTheme {
  primaryColor: string;
  backgroundColor: string;
  textColor: string;
  fontFamily?: string;
  frameStyle?: MemoryTemplateFrameStyle;
}

/** A section the app pre-fills into an empty card. Never carries an asset. */
export interface MemoryTemplateSampleSection {
  contentType: MemoryContentType;
  title?: string;
  placeholderText?: string;
  layoutJson?: string;
}

/** Presence wrapper: an update without it keeps the stored sections. */
export interface MemoryTemplateSampleSectionList {
  items?: MemoryTemplateSampleSection[];
}

/** Admin view of one template. */
export interface MemoryTemplateItem {
  id: string;
  code: string;
  name: string;
  description?: string;
  status: MemoryTemplateStatus;
  sortOrder: number;
  theme: MemoryTemplateTheme;
  sampleSections: MemoryTemplateSampleSection[];
  previewAssetKey?: string;
  backgroundAssetKey?: string;
  previewUrl?: string;
  backgroundUrl?: string;
  /** Template id in the MEMORA Digital Memory Kit registry (e.g. `sweet-ribbon`); absent for non-kit templates. */
  kitTemplateId?: string;
  /** Current version of the template (>= 1). */
  templateVersion: number;
  /** Cards that reference the template. */
  usageCount: number;
  createdAt: string;
  updatedAt: string;
}

/** Customer view of an ACTIVE template (MT-07). */
export interface MemoryTemplateOption {
  id: string;
  code: string;
  name: string;
  description?: string;
  theme: MemoryTemplateTheme;
  sampleSections: MemoryTemplateSampleSection[];
  previewUrl?: string;
  backgroundUrl?: string;
  /** Template id in the MEMORA Digital Memory Kit registry (e.g. `sweet-ribbon`); absent for non-kit templates. */
  kitTemplateId?: string;
  /** Current version: send it back on SetCardTemplate to pin it. */
  templateVersion: number;
}

/** Template of a card on the read paths. Still returned when the template is INACTIVE. */
export interface MemoryCardTemplate {
  id: string;
  code: string;
  name: string;
  theme: MemoryTemplateTheme;
  backgroundUrl?: string;
  /** Template id in the MEMORA Digital Memory Kit registry (e.g. `sweet-ribbon`); absent for non-kit templates. */
  kitTemplateId?: string;
  /** Version pinned on the card when the owner chose the template (MK-03), not the latest one. */
  templateVersion: number;
  /** Card setting: show the processed FP/SW signature on the memory artwork (MK-03). */
  signatureVisible: boolean;
  /**
   * MK-SIG: the processed engraving artwork (SVG) for the signature slot. Single-card reads only;
   * absent when the ring has no production-locked FP/SW design or it cannot be signed now.
   */
  signatureArtwork?: MemorySignatureArtwork;
}

export interface MemorySignatureArtwork {
  /** Signed read URL of the engraving SVG, about 15 minutes. */
  svgUrl: string;
  kind: 'FINGERPRINT' | 'SOUNDWAVE';
  expiresAt: string;
}

export interface ListMemoryTemplatesRequest {
  actor: VerifiedActor;
  status?: MemoryTemplateStatus;
}

export interface ListMemoryTemplatesResponse {
  items: MemoryTemplateItem[];
}

export interface GetMemoryTemplateRequest {
  actor: VerifiedActor;
  templateId: string;
}

export interface CreateMemoryTemplateRequest {
  actor: VerifiedActor;
  code: string;
  name: string;
  description?: string;
  sortOrder: number;
  theme: MemoryTemplateTheme;
  sampleSections: MemoryTemplateSampleSection[];
  previewAssetKey?: string;
  backgroundAssetKey?: string;
  kitTemplateId?: string;
  /** Default 1. */
  templateVersion?: number;
}

/**
 * Absent fields stay unchanged. An empty string clears description, previewAssetKey or
 * backgroundAssetKey. expectedUpdatedAt is the updatedAt of the last read.
 */
export interface UpdateMemoryTemplateRequest {
  actor: VerifiedActor;
  templateId: string;
  expectedUpdatedAt: string;
  name?: string;
  description?: string;
  sortOrder?: number;
  theme?: MemoryTemplateTheme;
  sampleSections?: MemoryTemplateSampleSectionList;
  previewAssetKey?: string;
  backgroundAssetKey?: string;
  status?: MemoryTemplateStatus;
  /** An empty string clears it. */
  kitTemplateId?: string;
  /** Can only go up. */
  templateVersion?: number;
}

export interface DeleteMemoryTemplateRequest {
  actor: VerifiedActor;
  templateId: string;
}

export interface DeleteMemoryTemplateResponse {
  result: MemoryTemplateDeleteResult;
  /** Set when result is DEACTIVATED. */
  usageCount?: number;
}

export interface InitiateTemplateMediaUploadRequest {
  actor: VerifiedActor;
  fileName: string;
  contentType: string;
  fileSize: number;
}

export interface ListActiveTemplatesRequest {
  actor: VerifiedActor;
}

export interface ListActiveTemplatesResponse {
  items: MemoryTemplateOption[];
}

/**
 * templateId absent: the card goes back to the default look. templateVersion, when sent, must equal
 * the template's current version (else 409 MEMORY_TEMPLATE_VERSION_CHANGED). signatureVisible
 * absent keeps the stored flag.
 */
export interface SetCardTemplateRequest {
  actor: VerifiedActor;
  cardId: string;
  templateId?: string;
  templateVersion?: number;
  signatureVisible?: boolean;
}

export interface SetCardTemplateResponse {
  cardId: string;
  template?: MemoryCardTemplate;
  signatureVisible: boolean;
}

// ---------------------------------------------------------------------------
// Memory Cards Models & Requests
// ---------------------------------------------------------------------------

export interface MemoryCardSummary {
  id: string;
  ringItemId: string;
  ownerCustomerIdentityId: string;
  ownerEmail: string;
  status: MemoryCardStatus;
  hasPin: boolean;
  isLocked: boolean;
  lockedUntil?: string;
  activatedAt?: string;
  createdAt: string;
  updatedAt: string;
  /** OWNER: the caller's own card. SHARED: linked to the caller's account through an ACTIVE grant. */
  accessRole?: MemoryCardAccessRole;
  /** Absent when the card uses the default look. */
  template?: MemoryCardTemplate;
}

export const MEMORY_CARD_ACCESS_ROLES = ['OWNER', 'SHARED'] as const;
export type MemoryCardAccessRole = (typeof MEMORY_CARD_ACCESS_ROLES)[number];

export interface ListMyCardsRequest {
  actor: VerifiedActor;
  page?: number;
  limit?: number;
  /** Default false: owned cards only. True also lists cards shared with the caller's account. */
  includeShared?: boolean;
}

export interface ListMyCardsResponse {
  items: MemoryCardSummary[];
  total: number;
  page: number;
  limit: number;
}

export interface GetCardDetailRequest {
  actor: VerifiedActor;
  cardId: string;
}

export interface MemoryCardDetailResponse {
  id: string;
  ringItemId: string;
  ownerCustomerIdentityId: string;
  ownerEmail: string;
  status: MemoryCardStatus;
  hasPin: boolean;
  isLocked: boolean;
  pinFailedAttempts: number;
  pinLockedUntil?: string;
  activatedAt?: string;
  arTargetAssetKey?: string;
  createdAt: string;
  updatedAt: string;
  isOwner: boolean;
  /** G12.1b. Derived from the card status and the sale handover. */
  activationState?: MemoryActivationState;
  /** Signed URLs of the ring's AR target; absent when none is recorded or signing failed. */
  arTarget?: ArTargetUrls;
  /** Absent when the card uses the default look. */
  template?: MemoryCardTemplate;
}

/** AR scanner reference of one ring item, signed by Operations. */
export interface ArTargetUrls {
  /** target.png: grayscale reference, dark ink on white. */
  imageUrl: string;
  /** target.json: MEMORA_AR_TARGET_v1 manifest. */
  manifestUrl: string;
  expiresAt: string;
}

/** Internal (Operations): records the ring item's AR target key on its memory card. */
export interface SetCardArTargetRequest {
  ringItemId: string;
  arTargetAssetKey: string;
}

export interface SetCardArTargetResponse {
  /** false when the ring item has no memory card. */
  updated: boolean;
}

export type MemoryActivationState =
  'WAITING_HANDOVER' | 'ACTIVATING' | 'ACTIVE' | 'FAILED';

export interface ActivateCardRequest {
  actor: VerifiedActor;
  cardId: string;
  initialPin?: string;
}

export interface ProvisionMemoryCardRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  ownerCustomerIdentityId: string;
  ownerEmail: string;
}

export interface GetCardByRingItemIdRequest {
  actor: VerifiedActor;
  ringItemId: string;
}

// ---------------------------------------------------------------------------
// PIN Protection
// ---------------------------------------------------------------------------

export interface SetupPinRequest {
  actor: VerifiedActor;
  cardId: string;
  pin: string;
}

export interface SetupPinResponse {
  success: boolean;
  message: string;
  updatedAt: string;
}

export interface ChangePinRequest {
  actor: VerifiedActor;
  cardId: string;
  currentPin: string;
  newPin: string;
}

export interface ChangePinResponse {
  success: boolean;
  message: string;
  updatedAt: string;
}

export interface ResetPinRequest {
  actor: VerifiedActor;
  cardId: string;
  newPin: string;
  challengeId: string;
  otp: string;
}

export interface RequestPinResetChallengeRequest {
  actor: VerifiedActor;
  cardId: string;
}

export interface PinResetChallenge {
  challengeId: string;
  expiresInSeconds: number;
  retryAfterSeconds: number;
  maskedEmail: string;
}

export interface ResetPinResponse {
  success: boolean;
  message: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Memory Contents & Media Upload
// ---------------------------------------------------------------------------

export interface MemoryContentItem {
  id: string;
  memoryCardId: string;
  contentType: MemoryContentType;
  title?: string;
  textContent?: string;
  assetKey?: string;
  assetUrl?: string;
  sortOrder: number;
  status: string;
  layoutJson?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ListCardContentsRequest {
  actor: VerifiedActor;
  cardId: string;
  unlockToken?: string;
}

export interface UnlockCardContentsRequest {
  actor: VerifiedActor;
  cardId: string;
  pin: string;
}

export interface MemoryUnlockResponse {
  unlockToken: string;
  expiresInSeconds: number;
}

export interface ListCardContentsResponse {
  cardId: string;
  items: MemoryContentItem[];
  revision: string;
  template?: MemoryCardTemplate;
}

export interface ContentItemInput {
  id?: string;
  contentType: MemoryContentType;
  title?: string;
  textContent?: string;
  assetKey?: string;
  sortOrder: number;
  layoutJson?: string;
  status?: MemoryContentInputStatus;
}

export interface UpdateCardContentsRequest {
  actor: VerifiedActor;
  cardId: string;
  items: ContentItemInput[];
  expectedRevision: string;
}

export interface UpdateCardContentsResponse {
  success: boolean;
  items: MemoryContentItem[];
  revision: string;
}

export interface InitiateMediaUploadRequest {
  actor: VerifiedActor;
  cardId: string;
  fileName: string;
  contentType: string;
  fileSize: number;
}

export interface InitiateMediaUploadResponse {
  uploadUrl: string;
  assetKey: string;
  expiresAt: string;
}

// ---------------------------------------------------------------------------
// Access Grants & Web Session Access
// ---------------------------------------------------------------------------

export interface AccessGrantItem {
  id: string;
  memoryCardId: string;
  granteeEmail: string;
  status: AccessGrantStatus;
  inviteExpiresAt?: string;
  acceptedAt?: string;
  lastAccessedAt?: string;
  createdAt: string;
}

export interface CreateAccessGrantRequest {
  actor: VerifiedActor;
  cardId: string;
  granteeEmail: string;
  ttlDays?: number;
}

export interface CreateAccessGrantResponse {
  grantId: string;
  memoryCardId: string;
  granteeEmail: string;
  invitationToken: string;
  inviteUrl: string;
  expiresAt: string;
}

export interface ListAccessGrantsRequest {
  actor: VerifiedActor;
  cardId: string;
}

export interface ListAccessGrantsResponse {
  items: AccessGrantItem[];
}

export interface RevokeAccessGrantRequest {
  actor: VerifiedActor;
  cardId: string;
  grantId: string;
}

export interface RevokeAccessGrantResponse {
  success: boolean;
  message: string;
}

export interface RedeemInvitationRequest {
  invitationToken: string;
  actor?: VerifiedActor;
  challengeId: string;
  otp: string;
}

export interface RequestInvitationChallengeRequest {
  invitationToken: string;
}

export interface RedeemInvitationResponse {
  accessSessionId: string;
  memoryCardId: string;
  requiresPin: boolean;
}

export interface GetMemoryBySessionRequest {
  accessSessionId: string;
  unlockToken?: string;
}

export interface UnlockMemoryBySessionRequest {
  accessSessionId: string;
  pin: string;
}

export interface GetMemoryBySessionResponse {
  cardId: string;
  status: string;
  items: MemoryContentItem[];
  arTarget?: ArTargetUrls;
  template?: MemoryCardTemplate;
}

/** AR scan (2026-12-11): public, PIN-protected cards only; the frame is never stored. */
export interface ScanMemoryArRequest {
  frame: Uint8Array;
}

export interface ScanMemoryArResponse {
  matched: boolean;
  scanToken?: string;
  expiresAt?: string;
  confidence?: number;
  /** x0, y0, ..., x3, y3 in frame pixels; empty when not matched. */
  quad: number[];
  frameWidth: number;
  frameHeight: number;
  /** AR scan 3D: the recognised ring's locked design (no memory content), before the PIN. */
  ring?: RingDisplay;
}

export interface UnlockMemoryByArScanRequest {
  scanToken: string;
  pin: string;
}

export interface GetMemoryByArScanRequest {
  scanToken: string;
  unlockToken?: string;
}

export interface ClaimInvitationRequest {
  actor: VerifiedActor;
  invitationToken: string;
}

export interface ClaimInvitationResponse {
  grantId: string;
  card: MemoryCardSummary;
}

export interface UnlockSharedCardContentsRequest {
  actor: VerifiedActor;
  cardId: string;
  pin: string;
}

export interface ListSharedCardContentsRequest {
  actor: VerifiedActor;
  cardId: string;
  unlockToken?: string;
}

// ---------------------------------------------------------------------------
// Service Handlers (Server-side) & Clients (Client-side)
// ---------------------------------------------------------------------------

export interface MemoryServiceHandler {
  requestInvitationChallenge(
    request: RequestInvitationChallengeRequest,
  ): Promise<PinResetChallenge>;
  activateMemoryAfterHandover(
    request: ActivateMemoryAfterHandoverRequest,
  ): Promise<ActivateMemoryAfterHandoverResponse>;
  setCardArTarget(
    request: SetCardArTargetRequest,
  ): Promise<SetCardArTargetResponse>;
  requestPinResetChallenge(
    request: RequestPinResetChallengeRequest,
  ): Promise<PinResetChallenge>;
  unlockCardContents(
    request: UnlockCardContentsRequest,
  ): Promise<MemoryUnlockResponse>;
  unlockMemoryBySession(
    request: UnlockMemoryBySessionRequest,
  ): Promise<MemoryUnlockResponse>;
  listMyCards(request: ListMyCardsRequest): Promise<ListMyCardsResponse>;
  getCardDetail(
    request: GetCardDetailRequest,
  ): Promise<MemoryCardDetailResponse>;
  activateCard(request: ActivateCardRequest): Promise<MemoryCardDetailResponse>;
  provisionMemoryCard(
    request: ProvisionMemoryCardRequest,
  ): Promise<MemoryCardDetailResponse>;
  getCardByRingItemId(
    request: GetCardByRingItemIdRequest,
  ): Promise<MemoryCardDetailResponse>;
  setupPin(request: SetupPinRequest): Promise<SetupPinResponse>;
  changePin(request: ChangePinRequest): Promise<ChangePinResponse>;
  resetPin(request: ResetPinRequest): Promise<ResetPinResponse>;
  listCardContents(
    request: ListCardContentsRequest,
  ): Promise<ListCardContentsResponse>;
  updateCardContents(
    request: UpdateCardContentsRequest,
  ): Promise<UpdateCardContentsResponse>;
  initiateMediaUpload(
    request: InitiateMediaUploadRequest,
  ): Promise<InitiateMediaUploadResponse>;
  createAccessGrant(
    request: CreateAccessGrantRequest,
  ): Promise<CreateAccessGrantResponse>;
  listAccessGrants(
    request: ListAccessGrantsRequest,
  ): Promise<ListAccessGrantsResponse>;
  revokeAccessGrant(
    request: RevokeAccessGrantRequest,
  ): Promise<RevokeAccessGrantResponse>;
  redeemInvitation(
    request: RedeemInvitationRequest,
  ): Promise<RedeemInvitationResponse>;
  getMemoryBySession(
    request: GetMemoryBySessionRequest,
  ): Promise<GetMemoryBySessionResponse>;
  claimInvitation(
    request: ClaimInvitationRequest,
  ): Promise<ClaimInvitationResponse>;
  unlockSharedCardContents(
    request: UnlockSharedCardContentsRequest,
  ): Promise<MemoryUnlockResponse>;
  listSharedCardContents(
    request: ListSharedCardContentsRequest,
  ): Promise<GetMemoryBySessionResponse>;
  listMemoryTemplates(
    request: ListMemoryTemplatesRequest,
  ): Promise<ListMemoryTemplatesResponse>;
  getMemoryTemplate(
    request: GetMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem>;
  createMemoryTemplate(
    request: CreateMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem>;
  updateMemoryTemplate(
    request: UpdateMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem>;
  deleteMemoryTemplate(
    request: DeleteMemoryTemplateRequest,
  ): Promise<DeleteMemoryTemplateResponse>;
  initiateTemplateMediaUpload(
    request: InitiateTemplateMediaUploadRequest,
  ): Promise<InitiateMediaUploadResponse>;
  listActiveTemplates(
    request: ListActiveTemplatesRequest,
  ): Promise<ListActiveTemplatesResponse>;
  setCardTemplate(
    request: SetCardTemplateRequest,
  ): Promise<SetCardTemplateResponse>;
  scanMemoryAr(request: ScanMemoryArRequest): Promise<ScanMemoryArResponse>;
  unlockMemoryByArScan(
    request: UnlockMemoryByArScanRequest,
  ): Promise<MemoryUnlockResponse>;
  getMemoryByArScan(
    request: GetMemoryByArScanRequest,
  ): Promise<GetMemoryBySessionResponse>;
}

export interface MemoryServiceClient {
  requestInvitationChallenge(
    request: RequestInvitationChallengeRequest,
    metadata?: Metadata,
  ): Observable<PinResetChallenge>;
  activateMemoryAfterHandover(
    request: ActivateMemoryAfterHandoverRequest,
    metadata?: Metadata,
  ): Observable<ActivateMemoryAfterHandoverResponse>;
  setCardArTarget(
    request: SetCardArTargetRequest,
    metadata?: Metadata,
  ): Observable<SetCardArTargetResponse>;
  requestPinResetChallenge(
    request: RequestPinResetChallengeRequest,
    metadata?: Metadata,
  ): Observable<PinResetChallenge>;
  unlockCardContents(
    request: UnlockCardContentsRequest,
    metadata?: Metadata,
  ): Observable<MemoryUnlockResponse>;
  unlockMemoryBySession(
    request: UnlockMemoryBySessionRequest,
    metadata?: Metadata,
  ): Observable<MemoryUnlockResponse>;
  listMyCards(
    request: ListMyCardsRequest,
    metadata?: Metadata,
  ): Observable<ListMyCardsResponse>;
  getCardDetail(
    request: GetCardDetailRequest,
    metadata?: Metadata,
  ): Observable<MemoryCardDetailResponse>;
  activateCard(
    request: ActivateCardRequest,
    metadata?: Metadata,
  ): Observable<MemoryCardDetailResponse>;
  provisionMemoryCard(
    request: ProvisionMemoryCardRequest,
    metadata?: Metadata,
  ): Observable<MemoryCardDetailResponse>;
  getCardByRingItemId(
    request: GetCardByRingItemIdRequest,
    metadata?: Metadata,
  ): Observable<MemoryCardDetailResponse>;
  setupPin(
    request: SetupPinRequest,
    metadata?: Metadata,
  ): Observable<SetupPinResponse>;
  changePin(
    request: ChangePinRequest,
    metadata?: Metadata,
  ): Observable<ChangePinResponse>;
  resetPin(
    request: ResetPinRequest,
    metadata?: Metadata,
  ): Observable<ResetPinResponse>;
  listCardContents(
    request: ListCardContentsRequest,
    metadata?: Metadata,
  ): Observable<ListCardContentsResponse>;
  updateCardContents(
    request: UpdateCardContentsRequest,
    metadata?: Metadata,
  ): Observable<UpdateCardContentsResponse>;
  initiateMediaUpload(
    request: InitiateMediaUploadRequest,
    metadata?: Metadata,
  ): Observable<InitiateMediaUploadResponse>;
  createAccessGrant(
    request: CreateAccessGrantRequest,
    metadata?: Metadata,
  ): Observable<CreateAccessGrantResponse>;
  listAccessGrants(
    request: ListAccessGrantsRequest,
    metadata?: Metadata,
  ): Observable<ListAccessGrantsResponse>;
  revokeAccessGrant(
    request: RevokeAccessGrantRequest,
    metadata?: Metadata,
  ): Observable<RevokeAccessGrantResponse>;
  redeemInvitation(
    request: RedeemInvitationRequest,
    metadata?: Metadata,
  ): Observable<RedeemInvitationResponse>;
  getMemoryBySession(
    request: GetMemoryBySessionRequest,
    metadata?: Metadata,
  ): Observable<GetMemoryBySessionResponse>;
  claimInvitation(
    request: ClaimInvitationRequest,
    metadata?: Metadata,
  ): Observable<ClaimInvitationResponse>;
  unlockSharedCardContents(
    request: UnlockSharedCardContentsRequest,
    metadata?: Metadata,
  ): Observable<MemoryUnlockResponse>;
  listSharedCardContents(
    request: ListSharedCardContentsRequest,
    metadata?: Metadata,
  ): Observable<GetMemoryBySessionResponse>;
  listMemoryTemplates(
    request: ListMemoryTemplatesRequest,
    metadata?: Metadata,
  ): Observable<ListMemoryTemplatesResponse>;
  getMemoryTemplate(
    request: GetMemoryTemplateRequest,
    metadata?: Metadata,
  ): Observable<MemoryTemplateItem>;
  createMemoryTemplate(
    request: CreateMemoryTemplateRequest,
    metadata?: Metadata,
  ): Observable<MemoryTemplateItem>;
  updateMemoryTemplate(
    request: UpdateMemoryTemplateRequest,
    metadata?: Metadata,
  ): Observable<MemoryTemplateItem>;
  deleteMemoryTemplate(
    request: DeleteMemoryTemplateRequest,
    metadata?: Metadata,
  ): Observable<DeleteMemoryTemplateResponse>;
  initiateTemplateMediaUpload(
    request: InitiateTemplateMediaUploadRequest,
    metadata?: Metadata,
  ): Observable<InitiateMediaUploadResponse>;
  listActiveTemplates(
    request: ListActiveTemplatesRequest,
    metadata?: Metadata,
  ): Observable<ListActiveTemplatesResponse>;
  setCardTemplate(
    request: SetCardTemplateRequest,
    metadata?: Metadata,
  ): Observable<SetCardTemplateResponse>;
  scanMemoryAr(
    request: ScanMemoryArRequest,
    metadata?: Metadata,
  ): Observable<ScanMemoryArResponse>;
  unlockMemoryByArScan(
    request: UnlockMemoryByArScanRequest,
    metadata?: Metadata,
  ): Observable<MemoryUnlockResponse>;
  getMemoryByArScan(
    request: GetMemoryByArScanRequest,
    metadata?: Metadata,
  ): Observable<GetMemoryBySessionResponse>;
}

export interface ActivateMemoryAfterHandoverRequest {
  orderId: string;
  ringItemId: string;
  handoverId: string;
}

export interface ActivateMemoryAfterHandoverResponse {
  activated: boolean;
  reason?: 'MEMORY_NOT_ENABLED' | 'CARD_NOT_PENDING';
}
