import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  CLAIM_SERVICE_NAME,
  type ClaimableRingListResponse,
  type ClaimAnswerRequest,
  type ClaimCallerRequest,
  type ClaimCancelRequest,
  type ClaimCreateRequest,
  type ClaimDetail,
  type ClaimEvidenceRequest,
  type ClaimListItem,
  type ClaimPaymentRequest,
  type ClaimPickupCode,
  type ClaimRequest,
  type ClaimServiceHandler,
  type DepositPayment,
  type OwnClaimListRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { ClaimPaymentsUseCases } from '../../claims-handover/application/claim-payments.use-cases';
import { PickupCodeUseCases } from '../../claims-handover/application/pickup-code.use-cases';
import { OwnClaimsQueries } from '../application/own-claims.queries';
import { OwnClaimsUseCases } from '../application/own-claims.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class ClaimGrpcController implements ClaimServiceHandler {
  constructor(
    private readonly queries: OwnClaimsQueries,
    private readonly claims: OwnClaimsUseCases,
    private readonly payments: ClaimPaymentsUseCases,
    private readonly codes: PickupCodeUseCases,
  ) {}

  @GrpcMethod(CLAIM_SERVICE_NAME, 'ListClaimableRings')
  listClaimableRings(
    request: ClaimCallerRequest,
  ): Promise<ClaimableRingListResponse> {
    return this.queries.claimableRings(request);
  }

  @GrpcMethod(CLAIM_SERVICE_NAME, 'CreateClaim')
  createClaim(request: ClaimCreateRequest): Promise<ClaimDetail> {
    return this.claims.create(request);
  }

  @GrpcMethod(CLAIM_SERVICE_NAME, 'ListOwnClaims')
  listOwnClaims(
    request: OwnClaimListRequest,
  ): Promise<PaginatedGrpcResult<ClaimListItem>> {
    return this.queries.list(request);
  }

  @GrpcMethod(CLAIM_SERVICE_NAME, 'GetOwnClaim')
  getOwnClaim(request: ClaimRequest): Promise<ClaimDetail> {
    return this.queries.get(request);
  }

  @GrpcMethod(CLAIM_SERVICE_NAME, 'AddClaimEvidence')
  addClaimEvidence(request: ClaimEvidenceRequest): Promise<ClaimDetail> {
    return this.claims.sendInfo(request);
  }

  @GrpcMethod(CLAIM_SERVICE_NAME, 'AnswerClaimProposal')
  answerClaimProposal(request: ClaimAnswerRequest): Promise<ClaimDetail> {
    return this.claims.answer(request);
  }

  @GrpcMethod(CLAIM_SERVICE_NAME, 'CancelClaim')
  cancelClaim(request: ClaimCancelRequest): Promise<ClaimDetail> {
    return this.claims.cancel(request);
  }

  @GrpcMethod(CLAIM_SERVICE_NAME, 'OpenClaimPayment')
  openClaimPayment(request: ClaimPaymentRequest): Promise<DepositPayment> {
    return this.payments.openOwn(request);
  }

  @GrpcMethod(CLAIM_SERVICE_NAME, 'GetPickupCode')
  getPickupCode(request: ClaimRequest): Promise<ClaimPickupCode> {
    return this.codes.show(request);
  }

  @GrpcMethod(CLAIM_SERVICE_NAME, 'RenewPickupCode')
  renewPickupCode(request: ClaimRequest): Promise<ClaimPickupCode> {
    return this.codes.renew(request);
  }
}
