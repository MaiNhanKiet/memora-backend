import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ClientGrpc } from '@nestjs/microservices';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type AddOwnClaimEvidenceRequest,
  type AfterSalesClaimsServiceClient,
  type CancelOwnClaimRequest,
  type CreateBusinessHolidayRequest,
  type DeleteBusinessHolidayRequest,
  type ListBusinessHolidaysRequest,
  type PauseClaimSlaRequest,
  type ResumeClaimSlaRequest,
  type UpdateClaimTargetCompletionRequest,
  type ClaimActorRequest,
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

  listWorkOrderOptions(request: ClaimActorRequest) {
    return this.unary((metadata) =>
      this.service.listClaimWorkOrderOptions(request, metadata),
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

  createHandbackSession(request: CreateClaimHandbackSessionRequest) {
    return this.unary((metadata) =>
      this.service.createClaimHandbackSession(request, metadata),
    );
  }

  close(request: CloseClaimRequest) {
    return this.unary((metadata) => this.service.closeClaim(request, metadata));
  }

  getHandbackSession(request: ClaimActorRequest) {
    return this.unary((metadata) =>
      this.service.getClaimHandbackSession(request, metadata),
    );
  }

  getOwnHandbackSession(request: ClaimActorRequest) {
    return this.unary((metadata) =>
      this.service.getOwnClaimHandbackSession(request, metadata),
    );
  }

  pauseSla(request: PauseClaimSlaRequest) {
    return this.unary((metadata) =>
      this.service.pauseClaimSla(request, metadata),
    );
  }

  updateTargetCompletion(request: UpdateClaimTargetCompletionRequest) {
    return this.unary((metadata) =>
      this.service.updateClaimTargetCompletion(request, metadata),
    );
  }

  resumeSla(request: ResumeClaimSlaRequest) {
    return this.unary((metadata) =>
      this.service.resumeClaimSla(request, metadata),
    );
  }

  listHolidays(request: ListBusinessHolidaysRequest) {
    return this.unary((metadata) =>
      this.service.listBusinessHolidays(request, metadata),
    );
  }

  createHoliday(request: CreateBusinessHolidayRequest) {
    return this.unary((metadata) =>
      this.service.createBusinessHoliday(request, metadata),
    );
  }

  deleteHoliday(request: DeleteBusinessHolidayRequest) {
    return this.unary((metadata) =>
      this.service.deleteBusinessHoliday(request, metadata),
    );
  }
}
