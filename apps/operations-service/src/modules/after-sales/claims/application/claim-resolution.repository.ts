import type {
  AuthorizeClaimRefundResponse,
  ClaimCustodyResponse,
  ClaimDecisionResponse,
  ClaimExecutionContext,
  ClaimPage,
  ClaimPageResult,
  ClaimTimelineEvent,
  CloseClaimResponse,
  ReceiveClaimRingRequest,
  RecordClaimDecisionRequest,
} from '@app/contracts';

import type { StoredEvidencePhoto } from './claim-intake.repository';

export const CLAIM_RESOLUTION_REPOSITORY = Symbol(
  'CLAIM_RESOLUTION_REPOSITORY',
);

export interface DecisionCommand extends Omit<
  RecordClaimDecisionRequest,
  'actor'
> {
  readonly userId: string;
  readonly maintenancePlanId?: string;
}
export interface IntakeCommand extends Omit<
  ReceiveClaimRingRequest,
  'actor' | 'uploadIds'
> {
  readonly userId: string;
  /** HEAD-verified uploads in request order. The first one is the custody evidence asset. */
  readonly photos: readonly StoredEvidencePhoto[];
}
export interface CustodyCommand {
  readonly claimId: string;
  readonly requestId: string;
  readonly userId: string;
  readonly expectedCustodyEventId: string;
  readonly action: 'TO_JEWELER' | 'TO_STORE' | 'RETAIN_RETURN';
  readonly location: string;
  readonly conditionNote: string;
  readonly holderId?: string;
  /** Optional guard: the claim work order the caller saw; a different pick is 409 WORK_ORDER_CHANGED. */
  readonly expectedWorkOrderId?: string;
}
export interface CloseCommand {
  readonly claimId: string;
  readonly userId: string;
  readonly requestId: string;
  readonly resolutionNote: string;
  readonly expectedDecisionVersion: number;
  readonly refundSettled: boolean;
}
export interface ClaimScrapTarget {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly finalConfirmationId: string;
  readonly attemptId: string;
  readonly qcResultId: string;
  readonly reason: string;
  readonly materials: readonly {
    readonly allocationId: string;
    readonly quantity: number;
  }[];
}

export interface StoneConsentCommand {
  readonly claimId: string;
  readonly ringItemId: string;
  readonly userId: string;
  readonly requestId: string;
  readonly inspectionEventId: string;
  readonly replacementGemstoneId: string;
  readonly replacementCertificateNumber: string;
  readonly note: string;
  /** The signed consent: the first verified upload. */
  readonly evidence: StoredEvidencePhoto;
}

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
  authorizeRefund(
    command: RefundAuthorizationCommand,
  ): Promise<AuthorizeClaimRefundResponse>;
  closeStandardClaim(command: CloseClaimCommand): Promise<CloseClaimResponse>;
  recordStoneConsent(
    command: StoneConsentCommand,
  ): Promise<ClaimCustodyResponse>;
  hasRepairWarranty(
    claimId: string,
    serviceCode: string | undefined,
  ): Promise<boolean>;
  getContext(claimId: string): Promise<ClaimExecutionContext>;
  findHandedBackCertificateNumbers(
    orderId: string,
    ringItemId: string,
  ): Promise<string[] | undefined>;
  getScrapTarget(claimId: string): Promise<ClaimScrapTarget | undefined>;
  recordScrap(
    claimId: string,
    attemptId: string,
    userId: string,
    movementIds: readonly string[],
  ): Promise<void>;
  getDecisionReplay(
    command: DecisionCommand,
  ): Promise<ClaimDecisionResponse | undefined>;
  decide(command: DecisionCommand): Promise<ClaimDecisionResponse>;
  receive(command: IntakeCommand): Promise<ClaimCustodyResponse>;
  move(command: CustodyCommand): Promise<ClaimCustodyResponse>;
  close(command: CloseCommand): Promise<CloseClaimResponse>;
  timeline(
    claimId: string,
    page: ClaimPage,
  ): Promise<
    ClaimPageResult<
      ClaimTimelineEvent & {
        consentDocument?: { key: string; contentType: string };
      }
    >
  >;
}
