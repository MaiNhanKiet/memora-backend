import type { DesignStatus } from '@app/contracts';
import type {
  CartLine,
  CustomLine,
  LineQuote,
  PresetLine,
} from '../../../shared/cart-rings/cart-line';
import type { PaymentToPay } from '../../shared/application/payment-qrs';
import type { NewOrder } from '../domain/new-order';

export const CHECKOUT_REPOSITORY = Symbol('CHECKOUT_REPOSITORY');

export interface PlacedDeposit extends PaymentToPay {
  readonly orderId: string;
}

export interface CheckoutRepository {
  cart(customerId: string): Promise<CartLine[]>;
  /** `line`: absent for a Custom design, which is bought by its quote. */
  findDesign(
    customerId: string,
    designId: string,
  ): Promise<
    { readonly status: DesignStatus; readonly line?: PresetLine } | undefined
  >;
  /** One ring as it was quoted. */
  findQuoted(
    customerId: string,
    quoteId: string,
  ): Promise<
    | {
        readonly designStatus: DesignStatus;
        readonly line: CustomLine & { readonly quote: LineQuote };
      }
    | undefined
  >;
  /**
   * The order and everything it consists of, and its designs leave the cart. The code of a refusal,
   * with nothing saved, when one of them is not there any more or is not what was checked.
   */
  place(order: NewOrder): Promise<PlacedDeposit | string>;
}
