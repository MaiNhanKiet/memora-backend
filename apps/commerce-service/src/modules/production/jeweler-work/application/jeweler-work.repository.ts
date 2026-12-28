import type { ChangedWork } from '../../shared/application/production-notices';

export const JEWELER_WORK_REPOSITORY = Symbol('JEWELER_WORK_REPOSITORY');

interface OwnWork {
  readonly workOrderId: string;
  readonly jewelerUserId: string;
  readonly now: Date;
}

/** Each throws a `Refusal` with a code of WORK_ORDER_REASONS. */
export interface JewelerWorkRepository {
  /** Everything held for the ring goes from the stock to the Jeweler. */
  start(input: OwnWork): Promise<{
    readonly work: ChangedWork;
    /** Nothing of the order was made before. */
    readonly isFirstOfOrder: boolean;
  }>;
  /** Undefined when nothing changed. */
  reportIssue(
    input: OwnWork & { readonly note: string },
  ): Promise<ChangedWork | undefined>;
  /** Undefined when it waits for the check already. */
  complete(input: OwnWork): Promise<ChangedWork | undefined>;
}
