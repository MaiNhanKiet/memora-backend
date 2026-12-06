import { Inject, Injectable } from '@nestjs/common';
import type {
  AuthorizeClaimRefundRequest,
  CloseClaimRequest,
} from '@app/contracts';
import {
  CLAIM_RESOLUTION_REPOSITORY,
  type ClaimResolutionRepository,
} from './claim-resolution.repository';
import { normalizedId, requiredText } from './claim-intake.use-cases';

/** Manager steps that end a claim: AFTER-023 refund authorization and AFTER-012 close. */
@Injectable()
export class ClaimResolutionUseCases {
  constructor(
    @Inject(CLAIM_RESOLUTION_REPOSITORY)
    private readonly resolution: ClaimResolutionRepository,
  ) {}

  authorizeRefund(request: AuthorizeClaimRefundRequest, managerId: string) {
    return this.resolution.authorizeRefund({
      claimId: normalizedId(request.claimId),
      requestId: normalizedId(request.requestId, '4'),
      managerId,
      inspectionNote: requiredText(request.inspectionNote, 2000),
    });
  }

  close(request: CloseClaimRequest, managerId: string) {
    return this.resolution.close({
      claimId: normalizedId(request.claimId),
      requestId: normalizedId(request.requestId, '4'),
      managerId,
      closingNote: request.closingNote
        ? requiredText(request.closingNote, 2000)
        : undefined,
      refundTransactionRef: request.refundTransactionRef
        ? requiredText(request.refundTransactionRef, 120)
        : undefined,
    });
  }
}
