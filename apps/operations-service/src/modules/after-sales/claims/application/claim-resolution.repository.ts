import type {
  ClaimCustodyResponse,
  ClaimDecisionResponse,
  ClaimExecutionContext,
  ClaimPage,
  ClaimPageResult,
  ClaimTimelineEvent,
  CloseClaimResponse,
  ReceiveClaimRingRequest,
  RecordClaimCustodyEventRequest,
  RecordClaimDecisionRequest,
} from '@app/contracts';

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
  'actor' | 'evidence'
> {
  readonly userId: string;
  readonly evidence?: {
    readonly key: string;
    readonly checksum: string;
    readonly contentType: string;
    readonly sizeBytes: number;
  };
}
export interface CustodyCommand extends Omit<
  RecordClaimCustodyEventRequest,
  'actor'
> {
  readonly userId: string;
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
  readonly evidence: NonNullable<IntakeCommand['evidence']>;
}

export interface ClaimResolutionRepository {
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
