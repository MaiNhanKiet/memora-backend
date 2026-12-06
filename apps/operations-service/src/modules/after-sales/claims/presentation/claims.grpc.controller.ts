import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  parseVerifiedActor,
  requireCustomerIdentity,
  requireUserActor,
  type VerifiedActorWire,
} from '@app/common';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type AddOwnClaimEvidenceRequest,
  type CancelOwnClaimRequest,
  type ClaimActorRequest,
  type AuthorizeClaimRefundRequest,
  type CloseClaimRequest,
  type CreateClaimHandbackSessionRequest,
  type RecordClaimCustodyEventRequest,
  type RecordClaimQcRequest,
  type RecordClaimIntakeRequest,
  type StartClaimRepairRequest,
  type DecideClaimRequest,
  type GetClaimEligibilityRequest,
  type InitiateClaimEvidenceUploadRequest,
  type ListClaimTriageQueueRequest,
  type ListOwnClaimsRequest,
  type SubmitClaimOnBehalfRequest,
  type SubmitOwnClaimRequest,
  type TriageClaimRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import type { ClaimRequester } from '../application/claim-intake.repository';
import { ClaimCustodyUseCases } from '../application/claim-custody.use-cases';
import { ClaimQcUseCase } from '../application/claim-qc.use-case';
import { ClaimResolutionUseCases } from '../application/claim-resolution.use-cases';
import { ClaimHandbackUseCases } from '../../../fulfillment/handover/application/claim-handback.use-cases';
import { ClaimRepairUseCase } from '../application/claim-repair.use-case';
import { ClaimDecisionUseCase } from '../application/claim-decision.use-case';
import { ClaimEligibilityUseCase } from '../application/claim-eligibility.use-case';
import { ClaimIntakeUseCases } from '../application/claim-intake.use-cases';

/**
 * The owner of a claim: a signed-in customer or a verified guest (both carry a customer
 * identity). `userId` is absent for a guest.
 */
function requesterOf(actor: VerifiedActorWire): ClaimRequester {
  const parsed = parseVerifiedActor(actor);
  const customerIdentityId = requireCustomerIdentity(parsed);
  return parsed.kind === 'USER'
    ? { customerIdentityId, userId: parsed.userId }
    : { customerIdentityId };
}

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class ClaimsGrpcController {
  constructor(
    private readonly claims: ClaimIntakeUseCases,
    private readonly decisions: ClaimDecisionUseCase,
    private readonly eligibility: ClaimEligibilityUseCase,
    private readonly custody: ClaimCustodyUseCases,
    private readonly repairs: ClaimRepairUseCase,
    private readonly qc: ClaimQcUseCase,
    private readonly resolution: ClaimResolutionUseCases,
    private readonly handback: ClaimHandbackUseCases,
  ) {}

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'SubmitOwnClaim')
  submit(request: SubmitOwnClaimRequest) {
    return this.claims.submitOwn(request, requesterOf(request.actor));
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'SubmitClaimOnBehalf')
  submitOnBehalf(request: SubmitClaimOnBehalfRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    return this.claims.submitOnBehalf(request, staff.userId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'ListOwnClaims')
  listOwn(request: ListOwnClaimsRequest) {
    return this.claims.listOwn(
      request,
      requesterOf(request.actor).customerIdentityId,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'GetOwnClaim')
  getOwn(request: ClaimActorRequest) {
    return this.claims.getOwn(
      request.claimId,
      requesterOf(request.actor).customerIdentityId,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'AddOwnClaimEvidence')
  addEvidence(request: AddOwnClaimEvidenceRequest) {
    return this.claims.addEvidence(request, requesterOf(request.actor));
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'InitiateClaimEvidenceUpload')
  initiateEvidenceUpload(request: InitiateClaimEvidenceUploadRequest) {
    return this.claims.initiateEvidenceUpload(
      request,
      requesterOf(request.actor),
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'CancelOwnClaim')
  cancelOwn(request: CancelOwnClaimRequest) {
    return this.claims.cancelOwn(request, requesterOf(request.actor));
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'ListClaimTriageQueue')
  listQueue(request: ListClaimTriageQueueRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.claims.listQueue(request);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'DecideClaim')
  decide(request: DecideClaimRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.decisions.execute(request, actor.userId);
  }

  /** `adminScope` is set by the Gateway only on the CLAIM_DECIDE route; otherwise the caller must own the claim. */
  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'GetClaimEligibility')
  getEligibility(request: GetClaimEligibilityRequest) {
    const parsed = parseVerifiedActor(request.actor);
    if (request.adminScope === true) {
      requireUserActor(parsed);
      return this.eligibility.execute(request.claimId, undefined);
    }
    return this.eligibility.execute(
      request.claimId,
      requireCustomerIdentity(parsed),
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'TriageClaim')
  triage(request: TriageClaimRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.claims.triage(request, actor.userId);
  }

  /** Staff variant of AFTER-021 (CLAIM_INTAKE at the Gateway). */
  @GrpcMethod(
    AFTER_SALES_CLAIMS_SERVICE_NAME,
    'InitiateStaffClaimEvidenceUpload',
  )
  initiateStaffEvidenceUpload(request: InitiateClaimEvidenceUploadRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.custody.initiateEvidenceUpload(request);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'RecordClaimIntake')
  recordIntake(request: RecordClaimIntakeRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    return this.custody.recordIntake(request, staff.userId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'RecordClaimCustodyEvent')
  async recordCustodyEvent(request: RecordClaimCustodyEventRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    if (!request.action)
      return this.custody.recordCustodyEvent(request, staff.userId);
    const movement = await this.resolution.move(
      {
        claimId: request.claimId,
        requestId: request.requestId,
        expectedCustodyEventId: request.expectedCustodyEventId ?? '',
        action: request.action,
        location: request.location ?? '',
        conditionNote: request.conditionNote ?? '',
        holderId: request.holderId,
      },
      staff.userId,
    );
    return {
      ...movement,
      from: request.action === 'TO_STORE' ? 'JEWELER' : 'STORE',
      to: movement.holder,
      handoffAt: movement.occurredAt,
    };
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'StartClaimRepair')
  startRepair(request: StartClaimRepairRequest) {
    const manager = requireUserActor(parseVerifiedActor(request.actor));
    return this.repairs.execute(request, manager.userId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'GetClaimTimeline')
  getTimeline(request: ClaimActorRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.custody.timeline(request.claimId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'AuthorizeClaimRefund')
  authorizeRefund(request: AuthorizeClaimRefundRequest) {
    const manager = requireUserActor(parseVerifiedActor(request.actor));
    return this.resolution.authorizeRefund(request, manager.userId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'RecordClaimQc')
  recordQc(request: RecordClaimQcRequest) {
    const reviewer = requireUserActor(parseVerifiedActor(request.actor));
    return this.qc.execute(request, reviewer.userId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'CreateClaimHandbackSession')
  createHandbackSession(request: CreateClaimHandbackSessionRequest) {
    const staff = requireUserActor(parseVerifiedActor(request.actor));
    return this.handback.create(request, staff.userId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'GetOwnClaimHandbackSession')
  getOwnHandbackSession(request: ClaimActorRequest) {
    return this.handback.getOwnActive(
      request.claimId,
      requesterOf(request.actor).customerIdentityId,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'CloseClaim')
  close(request: CloseClaimRequest) {
    const manager = requireUserActor(parseVerifiedActor(request.actor));
    return this.resolution.close(request, manager.userId);
  }
}
