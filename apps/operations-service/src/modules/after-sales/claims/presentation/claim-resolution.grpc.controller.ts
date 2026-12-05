import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  AFTER_SALES_CLAIMS_SERVICE_NAME,
  type CloseClaimRequest,
  type GetClaimExecutionContextRequest,
  type ListClaimTimelineRequest,
  type ReceiveClaimRingRequest,
  type RecordClaimCustodyEventRequest,
  type GetRefundEvidenceDownloadRequest,
  type StoreRefundEvidenceRequest,
  type RecordClaimDecisionRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { ClaimResolutionUseCases } from '../application/claim-resolution.use-cases';

import { ClaimEvidenceUseCase } from '../application/claim-evidence.use-case';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class ClaimResolutionGrpcController {
  constructor(
    private readonly claims: ClaimResolutionUseCases,
    private readonly evidence: ClaimEvidenceUseCase,
  ) {}

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'RecordClaimDecision')
  decide(request: RecordClaimDecisionRequest) {
    return this.claims.decide(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'ReceiveClaimRing')
  receive(request: ReceiveClaimRingRequest) {
    return this.claims.receive(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'RecordClaimCustodyEvent')
  move(request: RecordClaimCustodyEventRequest) {
    return this.claims.move(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'GetClaimExecutionContext')
  getContext(request: GetClaimExecutionContextRequest) {
    return this.claims.getContext(request.claimId);
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'GetRefundEvidenceDownload')
  downloadRefundEvidence(request: GetRefundEvidenceDownloadRequest) {
    return this.evidence.downloadSettlement(
      request.refundTransactionId,
      request.requestId,
      request.key,
      request.contentType,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'StoreRefundEvidence')
  storeRefundEvidence(request: StoreRefundEvidenceRequest) {
    return this.evidence.storePrivateDocument(
      'settlement',
      request.refundTransactionId,
      request.requestId,
      request.evidence,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'CloseClaim')
  close(request: CloseClaimRequest) {
    return this.claims.close(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }

  @GrpcMethod(AFTER_SALES_CLAIMS_SERVICE_NAME, 'ListClaimTimeline')
  timeline(request: ListClaimTimelineRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.claims.timeline(request);
  }
}
