import type { ClaimState, ClaimWait, ClaimWish } from '@app/contracts';
import type { IssuedPart } from '../../../shared/stock-levels/issued-parts';
import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';
import type { ClaimChange } from '../domain/claim-change';
import type { Handover } from '../domain/claim-steps';
import type { RefundMoney } from '../domain/money-back';
import type { RepairOffers } from '../domain/repair-offers';
import type {
  ClaimHistoryEntry,
  StoredClaim,
  StoredRing,
} from '../domain/stored-claim';

export const CLAIM_STORE = Symbol('CLAIM_STORE');

/**
 * `claimantId`: a claim of somebody else is not found. The buyer of the ring finds it too once money back was
 * proposed for it (`isShownToOwner`).
 */
export interface ClaimTarget {
  readonly claimId: string;
  readonly claimantId?: string;
}

export interface ClaimStepInput extends ClaimTarget {
  readonly actorUserId: string;
  /** Name of the step and what was sent with it: the same one right after itself changes nothing. */
  readonly request: readonly unknown[];
  readonly clock: () => Date;
}

export interface StepTools {
  readonly now: Date;
  readonly offers: (serviceWarrantyDays: number) => Promise<RepairOffers>;
  readonly refundMoney: () => Promise<RefundMoney>;
}

export interface NewClaim {
  readonly ring: RingToClaim;
  readonly requesterId: string;
  readonly requestedType: ClaimWish;
  readonly description: string;
  readonly relation?: string;
  readonly pictureIds: readonly string[];
  readonly received?: { readonly condition: string };
  readonly dueAt: Date;
  readonly actorUserId: string;
  readonly now: Date;
}

export interface RingToClaim {
  readonly ring: StoredRing;
  /** Newest first. */
  readonly claims: readonly ListedClaim[];
}

export interface ListedClaim extends Handover {
  readonly id: string;
  readonly ringItemId: string;
  readonly code: string;
  readonly requestedType: ClaimWish;
  readonly serialNo: string;
  readonly newSerialNo?: string;
  readonly ringName: string;
  readonly isRingInStore: boolean;
  readonly requester: {
    readonly userId: string;
    readonly fullName: string;
    readonly phone?: string;
    readonly email?: string;
  };
  /** The buyer of the ring. */
  readonly ownerId: string;
  readonly isShownToOwner: boolean;
  readonly isEscalated: boolean;
  readonly feePaidAt?: Date;
  readonly dueAt?: Date;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly closedAt?: Date;
}

export interface ClaimFilter {
  /** See `ClaimTarget`. */
  readonly claimantId?: string;
  readonly isOpen?: boolean;
  readonly status?: ClaimState;
  readonly search?: string;
  readonly waiting?: ClaimWait;
  readonly now: Date;
}

export interface ClaimCounts {
  readonly byStatus: ReadonlyMap<ClaimState, number>;
  readonly overdue: number;
  readonly needsManager: number;
}

export interface ClaimStore {
  find(target: ClaimTarget): Promise<StoredClaim | undefined>;
  /** `decide` sees the claim under its lock. Everything it changes is saved in one transaction. */
  change(
    input: ClaimStepInput,
    decide: (
      claim: StoredClaim,
      tools: StepTools,
    ) => ClaimChange | Promise<ClaimChange>,
  ): Promise<{
    readonly claim: StoredClaim;
    readonly isNew: boolean;
    /** Orders that miss something now: an exchange took or gave back parts. */
    readonly shortOrders: readonly ShortOrder[];
  }>;
  /** Refused when the ring got another claim or another number meanwhile. */
  create(claim: NewClaim): Promise<StoredClaim>;
  offers(
    ring: StoredRing,
    at: { readonly now: Date; readonly serviceWarrantyDays: number },
  ): Promise<RepairOffers>;
  refundMoney(ring: StoredRing): Promise<RefundMoney>;
  /** What the Jeweler has for the open work of this claim now. */
  issuedParts(claim: StoredClaim): Promise<IssuedPart[]>;
  /** Who uploaded each picture, by asset id. */
  uploaders(assetIds: readonly string[]): Promise<Map<string, string>>;
  list(
    filter: ClaimFilter,
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ items: ListedClaim[]; total: number }>;
  counts(now: Date): Promise<ClaimCounts>;
  history(claimId: string): Promise<ClaimHistoryEntry[] | undefined>;
}

export const CLAIM_RINGS = Symbol('CLAIM_RINGS');

export interface ClaimRings {
  /** Of the completed orders of this buyer, the newest order first. */
  ofBuyer(buyerId: string): Promise<RingToClaim[]>;
  /** Also with a number the ring had before it was made again. */
  bySerial(serialNo: string): Promise<RingToClaim | undefined>;
  ownedBy(
    ringItemId: string,
    buyerId: string,
  ): Promise<RingToClaim | undefined>;
}
