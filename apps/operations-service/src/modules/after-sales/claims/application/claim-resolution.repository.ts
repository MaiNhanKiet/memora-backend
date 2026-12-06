import type {
  AuthorizeClaimRefundResponse,
  CloseClaimResponse,
} from '@app/contracts';

export const CLAIM_RESOLUTION_REPOSITORY = Symbol(
  'CLAIM_RESOLUTION_REPOSITORY',
);

export interface RefundAuthorizationCommand {
  readonly claimId: string;
  readonly requestId: string;
  readonly managerId: string;
  readonly inspectionNote: string;
}

export interface CloseClaimCommand {
  readonly claimId: string;
  readonly requestId: string;
  readonly managerId: string;
  readonly closingNote?: string;
  readonly refundTransactionRef?: string;
}

export interface ClaimResolutionRepository {
  /** AFTER-023: one transaction under the claim advisory lock, replay by requestId. */
  authorizeRefund(
    command: RefundAuthorizationCommand,
  ): Promise<AuthorizeClaimRefundResponse>;
  /** AFTER-012: checks the obligations of the claim type, then closes it. */
  close(command: CloseClaimCommand): Promise<CloseClaimResponse>;
}
