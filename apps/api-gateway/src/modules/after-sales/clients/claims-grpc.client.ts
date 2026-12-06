import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type AddOwnClaimEvidenceRequest,
  type AfterSalesClaimsServiceClient,
  type CancelOwnClaimRequest,
  type ClaimActorRequest,
  type DecideClaimRequest,
  type GetClaimMaintenanceEligibilityRequest,
  type ListPurchasedMaintenancePlansRequest,
  type EnsurePurchasedMaintenancePlanRequest,
  type RecordClaimDecisionRequest,
  type ReceiveClaimRingRequest,
  type RecordClaimCustodyEventRequest,
  type CloseClaimRequest,
  type GetClaimEligibilityRequest,
  type InitiateClaimEvidenceUploadRequest,
  type ListClaimTriageQueueRequest,
  type ListOwnClaimsRequest,
  type AuthorizeClaimRefundRequest,
  type CreateClaimHandbackSessionRequest,
  type RecordClaimQcRequest,
  type RecordClaimIntakeRequest,
  type StartClaimRepairRequest,
  type SubmitClaimOnBehalfRequest,
  type SubmitOwnClaimRequest,
  type TriageClaimRequest,
} from '@app/contracts';
import { DomainGrpcClient } from '../../../common/grpc/domain-grpc';

export const AFTER_SALES_GRPC_CLIENT = 'AFTER_SALES_GRPC_CLIENT';

@Injectable()
export class ClaimsGrpcClient extends DomainGrpcClient implements OnModuleInit {
  private service!: AfterSalesClaimsServiceClient;

  constructor(
    config: ConfigService,
    @Inject(AFTER_SALES_GRPC_CLIENT) private readonly client: ClientGrpc,
  ) {
    super(config, 'apiGateway.operationsInternalGrpcSecret', {
      optional: true,
    });
  }

  onModuleInit(): void {
    this.service = this.client.getService<AfterSalesClaimsServiceClient>(
      AFTER_SALES_CLAIMS_SERVICE_NAME,
    );
  }

  submit(request: SubmitOwnClaimRequest) {
    return this.unary((metadata) =>
      this.service.submitOwnClaim(request, metadata),
    );
  }

  submitOnBehalf(request: SubmitClaimOnBehalfRequest) {
    return this.unary((metadata) =>
      this.service.submitClaimOnBehalf(request, metadata),
    );
  }

  cancel(request: CancelOwnClaimRequest) {
    return this.unary((metadata) =>
      this.service.cancelOwnClaim(request, metadata),
    );
  }

  initiateEvidenceUpload(request: InitiateClaimEvidenceUploadRequest) {
    return this.unary((metadata) =>
      this.service.initiateClaimEvidenceUpload(request, metadata),
    );
  }

  decide(request: DecideClaimRequest) {
    return this.unary((metadata) =>
      this.service.decideClaim(request, metadata),
    );
  }

  getEligibility(request: GetClaimEligibilityRequest) {
    return this.unary((metadata) =>
      this.service.getClaimEligibility(request, metadata),
    );
  }

  listOwn(request: ListOwnClaimsRequest) {
    return this.unary((metadata) =>
      this.service.listOwnClaims(request, metadata),
    );
  }

  getOwn(request: ClaimActorRequest) {
    return this.unary((metadata) =>
      this.service.getOwnClaim(request, metadata),
    );
  }

  addEvidence(request: AddOwnClaimEvidenceRequest) {
    return this.unary((metadata) =>
      this.service.addOwnClaimEvidence(request, metadata),
    );
  }

  listQueue(request: ListClaimTriageQueueRequest) {
    return this.unary((metadata) =>
      this.service.listClaimTriageQueue(request, metadata),
    );
  }

  maintenanceEligibility(request: GetClaimMaintenanceEligibilityRequest) {
    return this.unary((metadata) =>
      this.service.getClaimMaintenanceEligibility(request, metadata),
    );
  }

  listMaintenancePlans(request: ListPurchasedMaintenancePlansRequest) {
    return this.unary((metadata) =>
      this.service.listPurchasedMaintenancePlans(request, metadata),
    );
  }

  ensureMaintenancePlan(request: EnsurePurchasedMaintenancePlanRequest) {
    return this.unary((metadata) =>
      this.service.ensurePurchasedMaintenancePlan(request, metadata),
    );
  }

  recordClaimDecision(request: RecordClaimDecisionRequest) {
    return this.unary((metadata) =>
      this.service.recordClaimDecision(request, metadata),
    );
  }

  triage(request: TriageClaimRequest) {
    return this.unary((metadata) =>
      this.service.triageClaim(request, metadata),
    );
  }

  initiateStaffEvidenceUpload(request: InitiateClaimEvidenceUploadRequest) {
    return this.unary((metadata) =>
      this.service.initiateStaffClaimEvidenceUpload(request, metadata),
    );
  }

  receiveClaimRing(request: ReceiveClaimRingRequest) {
    return this.unary((metadata) =>
      this.service.receiveClaimRing(request, metadata),
    );
  }
  recordIntake(request: RecordClaimIntakeRequest) {
    return this.unary((metadata) =>
      this.service.recordClaimIntake(request, metadata),
    );
  }

  recordCustodyEvent(request: RecordClaimCustodyEventRequest) {
    return this.unary((metadata) =>
      this.service.recordClaimCustodyEvent(request, metadata),
    );
  }

  startRepair(request: StartClaimRepairRequest) {
    return this.unary((metadata) =>
      this.service.startClaimRepair(request, metadata),
    );
  }

  getTimeline(request: ClaimActorRequest) {
    return this.unary((metadata) =>
      this.service.getClaimTimeline(request, metadata),
    );
  }

  authorizeRefund(request: AuthorizeClaimRefundRequest) {
    return this.unary((metadata) =>
      this.service.authorizeClaimRefund(request, metadata),
    );
  }

  recordQc(request: RecordClaimQcRequest) {
    return this.unary((metadata) =>
      this.service.recordClaimQc(request, metadata),
    );
  }

  createHandbackSession(request: CreateClaimHandbackSessionRequest) {
    return this.unary((metadata) =>
      this.service.createClaimHandbackSession(request, metadata),
    );
  }

  close(request: CloseClaimRequest) {
    return this.unary((metadata) => this.service.closeClaim(request, metadata));
  }

  getOwnHandbackSession(request: ClaimActorRequest) {
    return this.unary((metadata) =>
      this.service.getOwnClaimHandbackSession(request, metadata),
    );
  }
}
