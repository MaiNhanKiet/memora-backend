import type { PriceTarget, PriceType } from '@app/contracts';
import type { PriceSpan } from '../domain/price-change';
import type { PriceTargetKey } from '../domain/price-target';

export const PRICE_LIST_REPOSITORY = Symbol('PRICE_LIST_REPOSITORY');

export interface StoredPriceItem {
  readonly id: string;
  readonly priceType: PriceType;
  readonly target: PriceTarget;
  readonly isActive: boolean;
  /** The versions that have not ended, by start. */
  readonly openVersions: readonly PriceSpan[];
}

export interface StoredPriceVersion extends PriceSpan {
  readonly priceItemId: string;
  readonly createdBy: { readonly userId: string; readonly fullName: string };
  readonly createdAt: Date;
}

export interface NewPrice {
  readonly amountVnd: bigint;
  /** Absent: now. */
  readonly startsAt: Date | undefined;
}

export interface Page {
  readonly skip: number;
  readonly take: number;
}

export class PriceTargetNotFoundError extends Error {}
export class PriceItemExistsError extends Error {}
export class PriceItemNotFoundError extends Error {}
export class PriceChangedConcurrentlyError extends Error {}

export interface PriceListRepository {
  listItems(
    query: Page & {
      readonly priceType: PriceType | undefined;
      readonly templateId: string | undefined;
      readonly search: string | undefined;
      readonly now: Date;
    },
  ): Promise<{
    readonly items: readonly StoredPriceItem[];
    readonly total: number;
  }>;
  /** The item and its first price, when there is one, in one transaction. */
  createItem(input: {
    readonly priceType: PriceType;
    readonly target: PriceTargetKey;
    readonly price: NewPrice | undefined;
    readonly actorUserId: string;
  }): Promise<StoredPriceItem>;
  listVersions(
    priceItemId: string,
    page: Page,
  ): Promise<{
    readonly items: readonly StoredPriceVersion[];
    readonly total: number;
  }>;
  /** One change of an item at a time: the versions, the new price and its audit event together. */
  changePrice(input: {
    readonly priceItemId: string;
    readonly price: NewPrice;
    readonly actorUserId: string;
  }): Promise<StoredPriceVersion>;
}
