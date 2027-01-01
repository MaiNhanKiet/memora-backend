import type { QcChecklist, QcResult } from '@app/contracts';
import type {
  ChangedWork,
  RepairedClaim,
} from '../../shared/application/production-notices';

export const QUALITY_CHECK_REPOSITORY = Symbol('QUALITY_CHECK_REPOSITORY');

export interface QualityCheckRepository {
  /** Throws a `Refusal` with a code of WORK_ORDER_REASONS. */
  record(input: {
    readonly workOrderId: string;
    readonly result: QcResult;
    readonly checklist: QcChecklist;
    readonly note?: string;
    readonly checkedByUserId: string;
    readonly now: Date;
  }): Promise<{
    readonly work: ChangedWork;
    readonly checkId: string;
    /** Every ring of the order is made now, and this is still to be paid. */
    readonly orderReady?: { readonly remainingVnd: bigint };
    /** The claim whose repair is done now. */
    readonly repaired?: RepairedClaim;
  }>;
}
