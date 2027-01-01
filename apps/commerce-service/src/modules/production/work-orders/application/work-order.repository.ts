import type { WorkshopStaff } from '../../../shared/ring-production/choose-jeweler';
import type { EndedWork } from '../../../shared/ring-production/end-production';
import type { OrderedDesign } from '../../../shared/orders/design-snapshot';
import type { CompletionRules } from '../../../shared/ring-production/preset-completion';
import type {
  ChangedWork,
  RepairedClaim,
} from '../../shared/application/production-notices';
import type {
  Person,
  RingEngraving,
  RingPart,
} from '../../shared/domain/stored-work-order';

export const WORK_ORDER_REPOSITORY = Symbol('WORK_ORDER_REPOSITORY');
export const PRODUCTION_QUERIES = Symbol('PRODUCTION_QUERIES');

interface Change {
  readonly actorUserId: string;
  readonly now: Date;
}

/** Days are `YYYY-MM-DD`. */
export interface WorkOrderTerms {
  readonly dueDate?: string;
  readonly instructions?: string;
  /** Why the ring is finished later than the customer was told. */
  readonly delayReason?: string;
}

/** Each throws a `Refusal` with a code of WORK_ORDER_REASONS. */
export interface WorkOrderRepository {
  assign(
    input: Change &
      WorkOrderTerms & {
        readonly ringItemId: string;
        readonly jewelerUserId: string;
      },
  ): Promise<{ readonly work: ChangedWork; readonly tellDelayTo?: string }>;
  /**
   * For a ring that nobody worked on yet: the Jeweler who reviewed its design, or who has the least to do,
   * until the day the customer was told.
   */
  assignAlone(input: {
    readonly ringItemId: string;
    readonly staff: WorkshopStaff;
    readonly rules: CompletionRules;
    readonly now: Date;
  }): Promise<ChangedWork>;
  /** Only what is given changes. Empty instructions remove them. */
  change(
    input: Change &
      WorkOrderTerms & {
        readonly workOrderId: string;
        readonly jewelerUserId?: string;
      },
  ): Promise<{
    readonly work: ChangedWork;
    /** The work went from this Jeweler to another one. */
    readonly takenFrom?: EndedWork;
    readonly tellDelayTo?: string;
    /** The day of a repair is what its claim promises. */
    readonly movedClaim?: {
      readonly claim: RepairedClaim;
      readonly day: string;
    };
  }>;
  resolveIssue(
    input: Change & { readonly workOrderId: string; readonly note?: string },
  ): Promise<ChangedWork>;
}

export interface WaitingRing {
  readonly id: string;
  readonly itemNo: number;
  readonly orderId: string;
  readonly orderCode: string;
  readonly depositPaidAt: Date;
  readonly design: OrderedDesign;
  readonly quotedDate?: string;
  /** Who looked at the design before its quote. */
  readonly reviewerId?: string;
  /** It was finished once. */
  readonly isRework: boolean;
  /** What the Manager wrote when it came back. */
  readonly reworkNote?: string;
  readonly parts: readonly RingPart[];
  readonly engravings: readonly RingEngraving[];
}

export interface OpenWorkCounts {
  readonly assigned: number;
  readonly inProgress: number;
  readonly pendingQc: number;
}

export interface ReadyRing {
  readonly ringItemId: string;
  readonly orderId: string;
  readonly orderCode: string;
}

export interface ProductionQueries {
  /** Rings that can be given out for the first time, the earliest deposit first. */
  newReadyRings(of?: {
    readonly orderId: string;
    readonly ringItemId?: string;
  }): Promise<ReadyRing[]>;
  /** Rings of PROCESSING orders without a work order, the earliest deposit first. */
  waitingRings(): Promise<WaitingRing[]>;
  /** The names of these people, whether they have work or not. */
  loads(userIds: readonly string[]): Promise<(Person & OpenWorkCounts)[]>;
  /** `today`: `YYYY-MM-DD`. */
  counts(
    today: string,
  ): Promise<
    OpenWorkCounts & { readonly late: number; readonly withIssue: number }
  >;
}
