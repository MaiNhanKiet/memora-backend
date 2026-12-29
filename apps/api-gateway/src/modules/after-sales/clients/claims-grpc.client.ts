import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ASSET_REASONS,
  CLAIM_SERVICE_NAME,
  CLAIMS_PACKAGE,
  SETTING_REASONS,
  type ClaimableRingListResponse,
  type ClaimAnswerRequest,
  type ClaimCallerRequest,
  type ClaimCancelRequest,
  type ClaimCreateRequest,
  type ClaimDetail,
  type ClaimEvidenceRequest,
  type ClaimListItem,
  type ClaimRequest,
  type ClaimServiceClient,
  type OwnClaimListRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const CLAIMS_GRPC_CLIENT = 'CLAIMS_GRPC_CLIENT';

/** The settings and the pictures are asked for, and another step of the same claim is waited for. */
const STEP_TIMEOUT_MS = 15_000;

export function claimsGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: CLAIMS_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: CLAIMS_PACKAGE,
    protoFile: 'after-sales/v1/claim.proto',
    optional: true,
  });
}

/** What people do with their own claims. */
@Injectable()
export class ClaimsGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private claims!: ClaimServiceClient;

  constructor(
    @Inject(CLAIMS_GRPC_CLIENT) private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        SETTING_REASONS.UNAVAILABLE,
        ASSET_REASONS.STORAGE_UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.claims = this.grpcClient.getService(CLAIM_SERVICE_NAME);
  }

  listRings(request: ClaimCallerRequest): Promise<ClaimableRingListResponse> {
    return this.unary((metadata) =>
      this.claims.listClaimableRings(request, metadata),
    );
  }

  create(request: ClaimCreateRequest): Promise<ClaimDetail> {
    return this.unary(
      (metadata) => this.claims.createClaim(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  list(
    request: OwnClaimListRequest,
  ): Promise<PaginatedGrpcResult<ClaimListItem>> {
    return this.unary((metadata) =>
      this.claims.listOwnClaims(request, metadata),
    );
  }

  get(request: ClaimRequest): Promise<ClaimDetail> {
    return this.unary((metadata) => this.claims.getOwnClaim(request, metadata));
  }

  sendInfo(request: ClaimEvidenceRequest): Promise<ClaimDetail> {
    return this.unary(
      (metadata) => this.claims.addClaimEvidence(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  answer(request: ClaimAnswerRequest): Promise<ClaimDetail> {
    return this.unary(
      (metadata) => this.claims.answerClaimProposal(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  cancel(request: ClaimCancelRequest): Promise<ClaimDetail> {
    return this.unary(
      (metadata) => this.claims.cancelClaim(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }
}
