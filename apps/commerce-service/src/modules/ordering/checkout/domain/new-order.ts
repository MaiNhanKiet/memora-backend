import type {
  DesignType,
  FulfillmentMethod,
  PriceEstimateLine,
} from '@app/contracts';
import type { Engraving } from '../../../shared/ring-designs/design-config';
import type { DeliveryPoint } from '../../shared/domain/stored-order';

/** One cart line, which becomes `quantity` rings that are all alike. */
export interface OrderedLine {
  readonly designId: string;
  readonly designType: DesignType;
  /** `updated_at` when it was checked: an older or a newer one is another ring. */
  readonly readAt: Date;
  readonly quantity: number;
  readonly templateName: string;
  readonly materialName: string;
  readonly ringSizeCode: string;
  /** Out of the stock. Absent: a workshop makes the blank. */
  readonly blankVariantId?: string;
  readonly stones: readonly {
    readonly positionCode: string;
    readonly gemstoneId: string;
    readonly sku: string;
    readonly quantity: number;
  }[];
  readonly engravings: readonly {
    readonly engraving: Engraving;
    readonly artworkAssetId?: string;
  }[];
  /** The accepted quote of a Custom ring. */
  readonly quoteId?: string;
  readonly unitVnd: bigint;
  readonly priceLines: readonly PriceEstimateLine[];
}

export interface NewOrder {
  readonly customerId: string;
  readonly method: FulfillmentMethod;
  readonly address?: DeliveryPoint;
  readonly recipient: { readonly name: string; readonly phone?: string };
  readonly lines: readonly OrderedLine[];
  readonly deliveryFeeVnd: bigint;
  readonly depositVnd: bigint;
  readonly depositExpiresAt: Date;
  /** `unclaimed_order_days` the customer agreed to. */
  readonly unclaimedDays: number;
  readonly placedAt: Date;
}
