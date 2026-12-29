import type {
  WorkshopBlankCheck,
  WorkshopBlankFilter,
  WorkshopPerson,
} from '@app/contracts';
import type { OrderedDesign } from '../../../shared/orders/design-snapshot';

export const WORKSHOP_BLANK_REPOSITORY = Symbol('WORKSHOP_BLANK_REPOSITORY');

/** What a Manager agreed with the workshop. */
export interface WorkshopTerms {
  readonly supplierName: string;
  readonly unitCostVnd: bigint;
  readonly cadReference?: string;
  /** `YYYY-MM-DD` */
  readonly expectedAt?: string;
}

/** A row of `inventory.custom_blank_orders`. */
export interface OrderedBlank extends WorkshopTerms {
  readonly id: string;
  readonly checkedAt?: Date;
  readonly checkedBy?: WorkshopPerson;
  readonly reason?: string;
  readonly orderedBy: WorkshopPerson;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface StoredWorkshopBlank {
  readonly status: WorkshopBlankFilter;
  /** A Jeweler is making the ring now: only then an issued blank can be reported as broken. */
  readonly isRingInWork: boolean;
  /** The ring is made again for it now. */
  readonly exchange?: { readonly claimId: string; readonly claimCode: string };
  readonly componentId: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly ringItemId: string;
  readonly itemNo: number;
  readonly design: OrderedDesign;
  /** Of the quote the customer accepted. */
  readonly quoted: {
    readonly supplierName?: string;
    readonly unitCostVnd?: bigint;
    readonly leadTimeDays?: number;
    readonly weightG?: number;
    readonly bandWidthMm?: number;
    readonly bandThicknessMm?: number;
    readonly faceWidthMm?: number;
    readonly promisedDate?: string;
  };
  /** Absent with TO_ORDER. */
  readonly ordered?: OrderedBlank;
}

interface Change {
  readonly blankId: string;
  readonly actorUserId: string;
  readonly now: Date;
}

/** The changes throw a `Refusal` with a code of WORKSHOP_BLANK_REASONS. */
export interface WorkshopBlankRepository {
  list(
    status: WorkshopBlankFilter | undefined,
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ items: StoredWorkshopBlank[]; total: number }>;
  order(input: {
    readonly componentId: string;
    readonly terms: WorkshopTerms;
    readonly actorUserId: string;
    readonly now: Date;
  }): Promise<StoredWorkshopBlank>;
  change(
    input: Change & {
      /** An empty `cadReference` removes it. */
      readonly terms: Partial<WorkshopTerms>;
    },
  ): Promise<StoredWorkshopBlank>;
  check(
    input: Change & {
      readonly result: WorkshopBlankCheck;
      readonly reason?: string;
    },
  ): Promise<StoredWorkshopBlank>;
  /** SCRAPPED when a Jeweler has it: only while they work on the ring. */
  cancel(
    input: Change & { readonly reason: string },
  ): Promise<StoredWorkshopBlank>;
}
