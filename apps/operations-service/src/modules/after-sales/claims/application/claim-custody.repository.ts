import type { ClaimTimeline } from '@app/contracts';
import type { StoredEvidencePhoto } from './claim-intake.repository';

export const CLAIM_CUSTODY_REPOSITORY = Symbol('CLAIM_CUSTODY_REPOSITORY');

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
  readTimeline(claimId: string): Promise<StoredClaimTimeline>;
}
