import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  parseVerifiedActor,
  requireCustomerIdentity,
  requireUserActor,
} from '@app/common';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type CreateClaimEvidenceUploadsRequest,
  type AddOwnClaimEvidenceRequest,
  type ClaimActorRequest,
  type ListClaimTriageQueueRequest,
  type ListOwnClaimsRequest,
  type SubmitClaimOnBehalfRequest,
  type SubmitOwnClaimRequest,
  type TriageClaimRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { ClaimIntakeUseCases } from '../application/claim-intake.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class ClaimsGrpcController {
  constructor(private readonly claims: ClaimIntakeUseCases) {}

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'SubmitOwnClaim')
  submit(request: SubmitOwnClaimRequest) {
    const actor = parseVerifiedActor(request.actor);
    return this.claims.submit(request, {
      customerIdentityId: requireCustomerIdentity(actor),
      userId: actor.kind === 'USER' ? actor.userId : undefined,
    });
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'SubmitClaimOnBehalf')
  submitOnBehalf(request: SubmitClaimOnBehalfRequest) {
    return this.claims.submitOnBehalf(
      request,
      requireUserActor(parseVerifiedActor(request.claim?.actor)).userId,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'ListOwnClaims')
  listOwn(request: ListOwnClaimsRequest) {
    const actor = requireCustomerIdentity(parseVerifiedActor(request.actor));
    return this.claims.listOwn(request, actor);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'GetOwnClaim')
  getOwn(request: ClaimActorRequest) {
    const actor = requireCustomerIdentity(parseVerifiedActor(request.actor));
    return this.claims.getOwn(request.claimId, actor);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'CreateClaimEvidenceUploads')
  prepareEvidence(request: CreateClaimEvidenceUploadsRequest) {
    return this.claims.prepareEvidence(
      request,
      requireCustomerIdentity(parseVerifiedActor(request.actor)),
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'AddOwnClaimEvidence')
  addEvidence(request: AddOwnClaimEvidenceRequest) {
    const actor = parseVerifiedActor(request.actor);
    return this.claims.addEvidence(request, {
      customerIdentityId: requireCustomerIdentity(actor),
      userId: actor.kind === 'USER' ? actor.userId : undefined,
    });
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'ListClaimTriageQueue')
  listQueue(request: ListClaimTriageQueueRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.claims.listQueue(request);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'TriageClaim')
  triage(request: TriageClaimRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.claims.triage(request, actor.userId);
  }
}
