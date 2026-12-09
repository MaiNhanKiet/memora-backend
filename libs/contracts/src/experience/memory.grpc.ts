// gRPC contract for Experience Memory Cards & Digital Memories, mirrors proto/experience/v1/memory.proto.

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
