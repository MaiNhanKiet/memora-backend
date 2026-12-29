import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  ASSET_REASONS,
  CLAIM_REASONS,
  CLAIM_STAFF_SERVICE_NAME,
  CLAIMS_PACKAGE,
  ORDER_REASONS,
  SETTING_REASONS,
  type ClaimAnswerRequest,
  type ClaimCallerRequest,
  type ClaimEscalateRequest,
  type ClaimEventListResponse,
  type ClaimHandBackRequest,
  type ClaimIntakeRequest,
  type ClaimListItem,
  type ClaimPaymentRequest,
  type ClaimPickupCodeCheckRequest,
  type ClaimProposeRequest,
  type ClaimRequest,
  type ClaimRingLookup,
  type ClaimRingLookupRequest,
  type ClaimStaffDetail,
  type ClaimStaffListRequest,
  type ClaimStaffServiceClient,
  type ClaimStageCounts,
  type ClaimStopRepairRequest,
  type ClaimTriageRequest,
  type CounterClaimCreateRequest,
  type DepositPayment,
  type PaginatedGrpcResult,
} from '@app/contracts';
import {
  DomainGrpcClient,
  domainGrpcClientOptions,
} from '../../../common/grpc/domain-grpc';

const CLAIMS_STAFF_GRPC_CLIENT = 'CLAIMS_STAFF_GRPC_CLIENT';

/** IAM, the settings and the pictures are asked for, and another step of the same claim is waited for. */
const STEP_TIMEOUT_MS = 15_000;
/** A few calls to PayOS, each 5 s at most. */
const PAYMENT_TIMEOUT_MS = 40_000;

export function claimsStaffGrpcClientOptions() {
  return domainGrpcClientOptions({
    name: CLAIMS_STAFF_GRPC_CLIENT,
    urlConfigKey: 'apiGateway.commerceGrpcUrl',
    protoPackage: CLAIMS_PACKAGE,
    protoFile: 'after-sales/v1/claim.proto',
    optional: true,
  });
}

/** What the staff do with claims. */
@Injectable()
export class ClaimsStaffGrpcClient
  extends DomainGrpcClient
  implements OnModuleInit
{
  private claims!: ClaimStaffServiceClient;

  constructor(
    @Inject(CLAIMS_STAFF_GRPC_CLIENT) private readonly grpcClient: ClientGrpc,
    configService: ConfigService,
  ) {
    super(configService, 'apiGateway.commerceInternalGrpcSecret', {
      optional: true,
      outageReasons: [
        SETTING_REASONS.UNAVAILABLE,
        ASSET_REASONS.STORAGE_UNAVAILABLE,
        CLAIM_REASONS.IDENTITY_UNAVAILABLE,
        CLAIM_REASONS.PICKUP_CODE_UNAVAILABLE,
        ORDER_REASONS.PAYMENT_UNAVAILABLE,
      ],
    });
  }

  onModuleInit(): void {
    this.claims = this.grpcClient.getService(CLAIM_STAFF_SERVICE_NAME);
  }

  lookUpRing(request: ClaimRingLookupRequest): Promise<ClaimRingLookup> {
    return this.unary((metadata) => this.claims.lookUpRing(request, metadata));
  }

  create(request: CounterClaimCreateRequest): Promise<ClaimStaffDetail> {
    return this.unary(
      (metadata) => this.claims.createCounterClaim(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  list(
    request: ClaimStaffListRequest,
  ): Promise<PaginatedGrpcResult<ClaimListItem>> {
    return this.unary((metadata) => this.claims.listClaims(request, metadata));
  }

  counts(request: ClaimCallerRequest): Promise<ClaimStageCounts> {
    return this.unary((metadata) => this.claims.countClaims(request, metadata));
  }

  get(request: ClaimRequest): Promise<ClaimStaffDetail> {
    return this.unary((metadata) => this.claims.getClaim(request, metadata));
  }

  events(request: ClaimRequest): Promise<ClaimEventListResponse> {
    return this.unary((metadata) =>
      this.claims.listClaimEvents(request, metadata),
    );
  }

  triage(request: ClaimTriageRequest): Promise<ClaimStaffDetail> {
    return this.unary(
      (metadata) => this.claims.triageClaim(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  takeRing(request: ClaimIntakeRequest): Promise<ClaimStaffDetail> {
    return this.unary(
      (metadata) => this.claims.takeRing(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  propose(request: ClaimProposeRequest): Promise<ClaimStaffDetail> {
    return this.unary(
      (metadata) => this.claims.proposeResolution(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  recordAnswer(request: ClaimAnswerRequest): Promise<ClaimStaffDetail> {
    return this.unary(
      (metadata) => this.claims.recordAnswer(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  confirmPlan(request: ClaimRequest): Promise<ClaimStaffDetail> {
    return this.unary(
      (metadata) => this.claims.confirmPlan(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  escalate(request: ClaimEscalateRequest): Promise<ClaimStaffDetail> {
    return this.unary(
      (metadata) => this.claims.escalateClaim(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  handBack(request: ClaimHandBackRequest): Promise<ClaimStaffDetail> {
    return this.unary(
      (metadata) => this.claims.handBack(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  stopRepair(request: ClaimStopRepairRequest): Promise<ClaimStaffDetail> {
    return this.unary(
      (metadata) => this.claims.stopRepair(request, metadata),
      STEP_TIMEOUT_MS,
    );
  }

  openPayment(request: ClaimPaymentRequest): Promise<DepositPayment> {
    return this.unary(
      (metadata) => this.claims.openCounterPayment(request, metadata),
      PAYMENT_TIMEOUT_MS,
    );
  }

  checkPickupCode(
    request: ClaimPickupCodeCheckRequest,
  ): Promise<ClaimStaffDetail> {
    return this.unary((metadata) =>
      this.claims.checkPickupCode(request, metadata),
    );
  }
}
