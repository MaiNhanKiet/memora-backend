import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  EXPERIENCE_PACKAGE,
  MEMORY_SERVICE_NAME,
  type ActivateCardRequest,
  type ChangePinRequest,
  type ChangePinResponse,
  type ClaimInvitationRequest,
  type ClaimInvitationResponse,
  type CreateAccessGrantRequest,
  type CreateAccessGrantResponse,
  type CreateMemoryTemplateRequest,
  type DeleteMemoryTemplateRequest,
  type DeleteMemoryTemplateResponse,
  type GetMemoryTemplateRequest,
  type InitiateTemplateMediaUploadRequest,
  type ListActiveTemplatesRequest,
  type ListActiveTemplatesResponse,
  type ListMemoryTemplatesRequest,
  type ListMemoryTemplatesResponse,
  type MemoryTemplateItem,
  type SetCardTemplateRequest,
  type SetCardTemplateResponse,
  type UpdateMemoryTemplateRequest,
  type GetCardByRingItemIdRequest,
  type GetCardDetailRequest,
  type GetMemoryByArScanRequest,
  type GetMemoryBySessionRequest,
  type MemoryUnlockResponse,
  type ScanMemoryArRequest,
  type ScanMemoryArResponse,
  type UnlockMemoryByArScanRequest,
  type GetMemoryBySessionResponse,
  type InitiateMediaUploadRequest,
  type InitiateMediaUploadResponse,
  type ListAccessGrantsRequest,
  type ListAccessGrantsResponse,
  type ListCardContentsRequest,
  type ListCardContentsResponse,
  type ListMyCardsRequest,
  type ListMyCardsResponse,
  type ListSharedCardContentsRequest,
  type MemoryCardDetailResponse,
  type MemoryServiceClient,
  type ProvisionMemoryCardRequest,
  type RedeemInvitationRequest,
  type RedeemInvitationResponse,
  type ResetPinRequest,
  type RequestPinResetChallengeRequest,
  type RequestInvitationChallengeRequest,
  type ResetPinResponse,
  type RevokeAccessGrantRequest,
  type RevokeAccessGrantResponse,
  type SetupPinRequest,
  type SetupPinResponse,
  type UnlockCardContentsRequest,
  type UnlockMemoryBySessionRequest,
  type UnlockSharedCardContentsRequest,
  type UpdateCardContentsRequest,
  type UpdateCardContentsResponse,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

export const EXPERIENCE_MEMORY_GRPC_CLIENT = 'EXPERIENCE_MEMORY_GRPC_CLIENT';

export function experienceMemoryGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: EXPERIENCE_MEMORY_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.experienceGrpcUrl',
    protoPackage: EXPERIENCE_PACKAGE,
    protoFile: 'experience/v1/memory.proto',
    optional: true,
  });
}

/** Worker 10 s + Experience -> Operations 12 s; the camera client waits for one frame. */
const AR_SCAN_RPC_TIMEOUT_MS = 15_000;

@Injectable()
export class MemoryGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private memoryService!: MemoryServiceClient;

  constructor(
    @Inject(EXPERIENCE_MEMORY_GRPC_CLIENT)
    private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.experienceInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.memoryService =
      this.grpcClient.getService<MemoryServiceClient>(MEMORY_SERVICE_NAME);
  }

  // Memory Cards
  listMyCards(request: ListMyCardsRequest): Promise<ListMyCardsResponse> {
    return this.unary((metadata) =>
      this.memoryService.listMyCards(request, metadata),
    );
  }

  getCardDetail(
    request: GetCardDetailRequest,
  ): Promise<MemoryCardDetailResponse> {
    return this.unary((metadata) =>
      this.memoryService.getCardDetail(request, metadata),
    );
  }

  activateCard(
    request: ActivateCardRequest,
  ): Promise<MemoryCardDetailResponse> {
    return this.unary((metadata) =>
      this.memoryService.activateCard(request, metadata),
    );
  }

  provisionMemoryCard(
    request: ProvisionMemoryCardRequest,
  ): Promise<MemoryCardDetailResponse> {
    return this.unary((metadata) =>
      this.memoryService.provisionMemoryCard(request, metadata),
    );
  }

  getCardByRingItemId(
    request: GetCardByRingItemIdRequest,
  ): Promise<MemoryCardDetailResponse> {
    return this.unary((metadata) =>
      this.memoryService.getCardByRingItemId(request, metadata),
    );
  }

  // PIN Protection
  setupPin(request: SetupPinRequest): Promise<SetupPinResponse> {
    return this.unary((metadata) =>
      this.memoryService.setupPin(request, metadata),
    );
  }

  changePin(request: ChangePinRequest): Promise<ChangePinResponse> {
    return this.unary((metadata) =>
      this.memoryService.changePin(request, metadata),
    );
  }

  resetPin(request: ResetPinRequest): Promise<ResetPinResponse> {
    return this.unary((metadata) =>
      this.memoryService.resetPin(request, metadata),
    );
  }

  requestPinResetChallenge(request: RequestPinResetChallengeRequest) {
    return this.unary((metadata) =>
      this.memoryService.requestPinResetChallenge(request, metadata),
    );
  }

  // Memory Contents & Media Upload
  unlockCardContents(request: UnlockCardContentsRequest) {
    return this.unary((metadata) =>
      this.memoryService.unlockCardContents(request, metadata),
    );
  }

  listCardContents(
    request: ListCardContentsRequest,
  ): Promise<ListCardContentsResponse> {
    return this.unary((metadata) =>
      this.memoryService.listCardContents(request, metadata),
    );
  }

  updateCardContents(
    request: UpdateCardContentsRequest,
  ): Promise<UpdateCardContentsResponse> {
    return this.unary((metadata) =>
      this.memoryService.updateCardContents(request, metadata),
    );
  }

  initiateMediaUpload(
    request: InitiateMediaUploadRequest,
  ): Promise<InitiateMediaUploadResponse> {
    return this.unary((metadata) =>
      this.memoryService.initiateMediaUpload(request, metadata),
    );
  }

  // Access Grants & Web Session Access
  createAccessGrant(
    request: CreateAccessGrantRequest,
  ): Promise<CreateAccessGrantResponse> {
    return this.unary((metadata) =>
      this.memoryService.createAccessGrant(request, metadata),
    );
  }

  listAccessGrants(
    request: ListAccessGrantsRequest,
  ): Promise<ListAccessGrantsResponse> {
    return this.unary((metadata) =>
      this.memoryService.listAccessGrants(request, metadata),
    );
  }

  revokeAccessGrant(
    request: RevokeAccessGrantRequest,
  ): Promise<RevokeAccessGrantResponse> {
    return this.unary((metadata) =>
      this.memoryService.revokeAccessGrant(request, metadata),
    );
  }

  redeemInvitation(
    request: RedeemInvitationRequest,
  ): Promise<RedeemInvitationResponse> {
    return this.unary((metadata) =>
      this.memoryService.redeemInvitation(request, metadata),
    );
  }

  requestInvitationChallenge(request: RequestInvitationChallengeRequest) {
    return this.unary((metadata) =>
      this.memoryService.requestInvitationChallenge(request, metadata),
    );
  }

  getMemoryBySession(
    request: GetMemoryBySessionRequest,
  ): Promise<GetMemoryBySessionResponse> {
    return this.unary((metadata) =>
      this.memoryService.getMemoryBySession(request, metadata),
    );
  }

  unlockMemoryBySession(request: UnlockMemoryBySessionRequest) {
    return this.unary((metadata) =>
      this.memoryService.unlockMemoryBySession(request, metadata),
    );
  }

  // AR scan (2026-12-11): public ring scan with a PIN-protected scan session.
  scanMemoryAr(request: ScanMemoryArRequest): Promise<ScanMemoryArResponse> {
    return this.unary(
      (metadata) => this.memoryService.scanMemoryAr(request, metadata),
      AR_SCAN_RPC_TIMEOUT_MS,
    );
  }

  unlockMemoryByArScan(
    request: UnlockMemoryByArScanRequest,
  ): Promise<MemoryUnlockResponse> {
    return this.unary((metadata) =>
      this.memoryService.unlockMemoryByArScan(request, metadata),
    );
  }

  getMemoryByArScan(
    request: GetMemoryByArScanRequest,
  ): Promise<GetMemoryBySessionResponse> {
    return this.unary((metadata) =>
      this.memoryService.getMemoryByArScan(request, metadata),
    );
  }

  // Account claim (app)
  claimInvitation(
    request: ClaimInvitationRequest,
  ): Promise<ClaimInvitationResponse> {
    return this.unary((metadata) =>
      this.memoryService.claimInvitation(request, metadata),
    );
  }

  unlockSharedCardContents(request: UnlockSharedCardContentsRequest) {
    return this.unary((metadata) =>
      this.memoryService.unlockSharedCardContents(request, metadata),
    );
  }

  listSharedCardContents(
    request: ListSharedCardContentsRequest,
  ): Promise<GetMemoryBySessionResponse> {
    return this.unary((metadata) =>
      this.memoryService.listSharedCardContents(request, metadata),
    );
  }

  // Memory templates (admin catalog)
  listMemoryTemplates(
    request: ListMemoryTemplatesRequest,
  ): Promise<ListMemoryTemplatesResponse> {
    return this.unary((metadata) =>
      this.memoryService.listMemoryTemplates(request, metadata),
    );
  }

  getMemoryTemplate(
    request: GetMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem> {
    return this.unary((metadata) =>
      this.memoryService.getMemoryTemplate(request, metadata),
    );
  }

  createMemoryTemplate(
    request: CreateMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem> {
    return this.unary((metadata) =>
      this.memoryService.createMemoryTemplate(request, metadata),
    );
  }

  updateMemoryTemplate(
    request: UpdateMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem> {
    return this.unary((metadata) =>
      this.memoryService.updateMemoryTemplate(request, metadata),
    );
  }

  deleteMemoryTemplate(
    request: DeleteMemoryTemplateRequest,
  ): Promise<DeleteMemoryTemplateResponse> {
    return this.unary((metadata) =>
      this.memoryService.deleteMemoryTemplate(request, metadata),
    );
  }

  initiateTemplateMediaUpload(
    request: InitiateTemplateMediaUploadRequest,
  ): Promise<InitiateMediaUploadResponse> {
    return this.unary((metadata) =>
      this.memoryService.initiateTemplateMediaUpload(request, metadata),
    );
  }

  // Memory templates (customer)
  listActiveTemplates(
    request: ListActiveTemplatesRequest,
  ): Promise<ListActiveTemplatesResponse> {
    return this.unary((metadata) =>
      this.memoryService.listActiveTemplates(request, metadata),
    );
  }

  setCardTemplate(
    request: SetCardTemplateRequest,
  ): Promise<SetCardTemplateResponse> {
    return this.unary((metadata) =>
      this.memoryService.setCardTemplate(request, metadata),
    );
  }
}
