import type {
  OrderComponentType,
  PricedEngravingType,
  QcChecklist,
  QcResult,
  ReworkReason,
  RingEngravingStatus,
  RingItemStatus,
  RingWorkType,
  TechnicalSpec,
  WorkOrderState,
} from '@app/contracts';
import type { OrderedDesign } from '../../../shared/orders/design-snapshot';

export interface Person {
  readonly userId: string;
  readonly fullName: string;
}

export interface TakenPicture {
  readonly assetId: string;
  readonly uploadedBy: string;
}

export interface RingPart {
  readonly componentId: string;
  readonly componentType: OrderComponentType;
  /** Absent for CUSTOM_BLANK. */
  readonly item?: { readonly sku: string; readonly name: string };
  readonly positionCode?: string;
  readonly quantity: number;
  /** Reserved or issued. */
  readonly allocations: readonly {
    readonly allocationId: string;
    readonly lotId: string;
    readonly lotCode: string;
    readonly isLotBlocked: boolean;
    readonly quantity: number;
    readonly status: 'RESERVED' | 'ISSUED';
  }[];
  /** The open one of a CUSTOM_BLANK. */
  readonly workshopBlank?: {
    readonly id: string;
    readonly status: 'ORDERED' | 'QC_PASSED' | 'ISSUED';
    readonly cadReference?: string;
    readonly supplierName: string;
  };
}

/** Without its source: a Jeweler only gets the artwork (PER-09). */
export interface RingEngraving {
  readonly id: string;
  readonly engravingType: PricedEngravingType;
  readonly zoneCode: string;
  readonly status: RingEngravingStatus;
  readonly confirmedAt?: Date;
  readonly text?: string;
  readonly font?: string;
  readonly heightMm?: number;
  readonly style?: string;
  readonly artworkAssetId?: string;
}

/** Days are `YYYY-MM-DD`. */
export interface ListedWorkOrder {
  readonly id: string;
  readonly code: string;
  readonly workType: RingWorkType;
  readonly status: WorkOrderState;
  readonly orderId: string;
  readonly orderCode: string;
  readonly ringItemId: string;
  readonly itemNo: number;
  readonly design: OrderedDesign;
  readonly jeweler: Person;
  readonly dueDate?: string;
  /** Of the quote the customer accepted. */
  readonly quotedDate?: string;
  readonly issueNote?: string;
  readonly failedChecks: number;
  /** WARRANTY: the claim it is for. */
  readonly claim?: { readonly id: string; readonly code: string };
  /** WARRANTY: the ring is made again, not repaired. */
  readonly isExchange: boolean;
  /** The open one of the ring. */
  readonly workshopBlankId?: string;
  /** REWORK after a delivery that failed. */
  readonly reworkReason?: ReworkReason;
  readonly createdAt: Date;
  readonly startedAt?: Date;
  readonly completedAt?: Date;
  readonly updatedAt: Date;
}

export interface StoredWorkOrder extends ListedWorkOrder {
  readonly instructions?: string;
  /** REWORK: what the Manager wrote when the ring came back. */
  readonly reworkNote?: string;
  readonly ringStatus: RingItemStatus;
  readonly serialNo?: string;
  /** Only of a ring with a quote. */
  readonly spec?: TechnicalSpec;
  readonly parts: readonly RingPart[];
  readonly engravings: readonly RingEngraving[];
  /** Oldest first. */
  readonly checks: readonly {
    readonly id: string;
    readonly result: QcResult;
    readonly checklist: QcChecklist;
    readonly note?: string;
    readonly checkedBy: Person;
    readonly checkedAt: Date;
  }[];
  readonly assignedBy?: Person;
  /** WARRANTY: what the staff photographed when they took the ring. */
  readonly pictures: readonly TakenPicture[];
}
