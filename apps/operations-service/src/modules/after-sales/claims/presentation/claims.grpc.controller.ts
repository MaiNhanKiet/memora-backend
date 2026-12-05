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
}
