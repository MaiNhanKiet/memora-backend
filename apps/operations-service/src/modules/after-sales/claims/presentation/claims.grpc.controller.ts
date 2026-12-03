import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  parseVerifiedActor,
  requireCustomerActor,
  requireUserActor,
} from '@app/common';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type AddOwnClaimEvidenceRequest,
  type ClaimActorRequest,
  type ListClaimTriageQueueRequest,
  type ListOwnClaimsRequest,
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
    return this.claims.submit(
      request,
      requireCustomerActor(parseVerifiedActor(request.actor)),
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'ListOwnClaims')
  listOwn(request: ListOwnClaimsRequest) {
    const actor = requireCustomerActor(parseVerifiedActor(request.actor));
    return this.claims.listOwn(request, actor.customerIdentityId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'GetOwnClaim')
  getOwn(request: ClaimActorRequest) {
    const actor = requireCustomerActor(parseVerifiedActor(request.actor));
    return this.claims.getOwn(request.claimId, actor.customerIdentityId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'AddOwnClaimEvidence')
  addEvidence(request: AddOwnClaimEvidenceRequest) {
    return this.claims.addEvidence(
      request,
      requireCustomerActor(parseVerifiedActor(request.actor)),
    );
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
