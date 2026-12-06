import type {
  ClaimCustodyTarget,
  ClaimTimeline,
  RecordClaimCustodyEventResponse,
  RecordClaimIntakeResponse,
} from '@app/contracts';
import type { StoredEvidencePhoto } from './claim-intake.repository';

export const CLAIM_CUSTODY_REPOSITORY = Symbol('CLAIM_CUSTODY_REPOSITORY');

export interface ClaimIntakeCommand {
  readonly claimId: string;
  readonly requestId: string;
  readonly staffUserId: string;
  readonly conditionNote: string;
  readonly identityCheckNote: string;
  readonly stoneCertificateRef?: string;
  /** HEAD-verified photos, in request order. The first one is the custody evidence asset. */
  readonly photos: readonly StoredEvidencePhoto[];
}

export interface ClaimCustodyCommand {
  readonly claimId: string;
  readonly requestId: string;
  readonly staffUserId: string;
  readonly toHolderType: ClaimCustodyTarget;
  readonly toHolderUserId?: string;
  readonly workOrderId?: string;
  readonly conditionNote?: string;
  readonly location?: string;
}

/** Timeline as stored: photo object keys stay inside the service until the use case signs them. */
export interface StoredClaimTimeline extends Omit<ClaimTimeline, 'events'> {
  readonly events: readonly (Omit<
    NonNullable<ClaimTimeline['events']>[number],
    'photos'
  > & { readonly photos: readonly StoredEvidencePhoto[] })[];
}

export interface ClaimCustodyRepository {
  /** Status of any claim, for staff routes. 404 when it does not exist. */
  getStatus(claimId: string): Promise<string>;
  /** One transaction under the claim advisory lock. Replays by requestId. */
  recordIntake(command: ClaimIntakeCommand): Promise<RecordClaimIntakeResponse>;
  recordCustody(
    command: ClaimCustodyCommand,
  ): Promise<RecordClaimCustodyEventResponse>;
  readTimeline(claimId: string): Promise<StoredClaimTimeline>;
}
