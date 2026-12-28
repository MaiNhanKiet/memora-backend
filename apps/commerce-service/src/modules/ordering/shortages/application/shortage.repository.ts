import type {
  GemstoneOrigin,
  ShortageChoice,
  StockLotKind,
} from '@app/contracts';
import type { EndedWork } from '../../../shared/ring-production/end-production';
import type { ShortOrder } from '../../../shared/stock-levels/write-shortages';
import type { ManagerAnswer } from '../../shared/domain/shortage';

export const SHORTAGE_REPOSITORY = Symbol('SHORTAGE_REPOSITORY');
export const SHORTAGE_QUERIES = Symbol('SHORTAGE_QUERIES');

/** One part of one ring, with the order the staff looks for. */
export interface MissingRingPartRow extends ManagerAnswer {
  readonly id: string;
  readonly orderId: string;
  readonly orderCode: string;
  readonly ringItemId: string;
  readonly itemNo: number;
  readonly positionCode?: string;
  readonly missingQuantity: number;
  readonly depositPaidAt: Date;
  readonly choice?: ShortageChoice;
  readonly chosenAt?: Date;
  readonly createdAt: Date;
}

export interface MissingPartRow {
  readonly kind: StockLotKind;
  /** A ring variant or a gemstone. */
  readonly skuId: string;
  readonly sku: string;
  readonly name: string;
  readonly totalMissing: number;
  /** The earliest deposit first. */
  readonly shortages: readonly MissingRingPartRow[];
}

/** A stone that can take the place of the missing one. */
export interface Substitute {
  readonly gemstoneId: string;
  readonly sku: string;
  readonly name: string;
  readonly gemstoneType: string;
  readonly origin: GemstoneOrigin;
  readonly shape: string;
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly color: string;
  readonly glbAssetId?: string;
  /** 0 or less. */
  readonly differenceVnd: bigint;
  readonly ringPriceVnd: bigint;
}

/** What the notices about a shortage say. */
export interface NoticedShortage extends ManagerAnswer {
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  readonly partName: string;
}

/** An order whose customer was answered and did not choose. */
export interface UndecidedOrder {
  readonly orderId: string;
  readonly orderCode: string;
  readonly customerId: string;
  /** The last answer of the Manager. */
  readonly answeredAt: Date;
  /** What is still to be decided. */
  readonly parts: readonly (ManagerAnswer & { readonly name: string })[];
}

export type CustomerChoice =
  | { readonly kind: 'WAIT' }
  | { readonly kind: 'CANCEL' }
  | {
      readonly kind: 'SUBSTITUTE';
      readonly gemstoneId: string;
      readonly expectedPriceVnd: bigint;
    };

export interface ShortageKey {
  readonly orderId: string;
  readonly shortageId: string;
}

/** A code of SHORTAGE_REASONS or ORDER_REASONS; nothing was changed. */
export interface Refused {
  readonly refused: string;
  /** With ORDER_PRICE_CHANGED: what the ring costs with the stone now. */
  readonly priceVnd?: bigint;
}

export interface Chosen {
  readonly orderCode: string;
  readonly shortOrders: readonly ShortOrder[];
  /** With CANCEL: what the Jewelers have to stop. */
  readonly endedWork?: readonly EndedWork[];
  /** What goes back to the customer, and why a Manager has to look at it. */
  readonly refund?: {
    readonly cause: 'OVERPAID' | 'CUSTOMER_CANCELLED';
    readonly amountVnd: bigint;
  };
}

export interface ShortageQueries {
  /** Open ones, one page of parts. */
  list(
    kind: StockLotKind | undefined,
    page: { readonly skip: number; readonly take: number },
  ): Promise<{ items: MissingPartRow[]; total: number }>;
  find(shortageId: string): Promise<MissingRingPartRow | undefined>;
  /** Answered before `answeredBefore`, and not chosen. */
  listUndecided(answeredBefore: Date): Promise<UndecidedOrder[]>;
}

export interface ShortageRepository {
  /** `changed` is absent when it is the answer that is there already. */
  answer(input: {
    readonly shortageId: string;
    readonly answer: ManagerAnswer;
    readonly actorUserId: string;
    readonly now: Date;
  }): Promise<{ readonly changed?: NoticedShortage } | Refused>;
  substitutes(key: ShortageKey, now: Date): Promise<Substitute[] | Refused>;
  choose(
    input: ShortageKey & {
      readonly choice: CustomerChoice;
      readonly actorUserId: string;
      readonly now: Date;
    },
  ): Promise<Chosen | Refused>;
}
