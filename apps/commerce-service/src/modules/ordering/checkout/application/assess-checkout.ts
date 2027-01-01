import { Inject, Injectable } from '@nestjs/common';
import type { ErrorReason } from '@app/common';
import {
  ORDER_ISSUES,
  ORDER_LIMITS,
  type OrderAmounts,
  type OrderPreviewRequest,
} from '@app/contracts';
import { isDesigned } from '../../../shared/cart-rings/cart-line';
import {
  CART_MARKET,
  type CartCatalog,
  type CartMarketReader,
} from '../../../shared/cart-rings/cart-market.port';
import {
  checkLines,
  type CheckedLine,
} from '../../../shared/cart-rings/check-lines';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import type { Buyer } from '../../../shared/buyer';
import { DeliveryFees } from '../../shared/application/delivery-fees';
import {
  readFulfillment,
  type FulfillmentChoice,
} from '../../shared/application/fulfillment-choice';
import { depositOf, orderAmounts } from '../../shared/domain/order-amounts';
import type { BuyNow } from '../domain/new-order';
import { ChosenLinesReader } from './chosen-lines';

export interface AssessedCheckout {
  readonly choice: FulfillmentChoice;
  /** Absent: the rings are in the cart. */
  readonly buyNow?: BuyNow;
  /** In the order they were asked for. */
  readonly lines: readonly CheckedLine[];
  readonly catalog: CartCatalog;
  /** Everything that keeps this from being an order. */
  readonly issues: readonly ErrorReason[];
  /** Absent while a part of it has no price. */
  readonly amounts?: OrderAmounts;
  readonly distanceKm?: number;
}

/** What an order would be now, by the rules of `GET /cart`. The preview and the order both ask it. */
@Injectable()
export class AssessCheckout {
  constructor(
    private readonly rings: ChosenLinesReader,
    @Inject(CART_MARKET) private readonly market: CartMarketReader,
    private readonly fees: DeliveryFees,
    private readonly settings: PlatformSettings,
  ) {}

  async assess(
    { customerId, isGuest }: Buyer,
    request: Omit<OrderPreviewRequest, 'actor'>,
    now = new Date(),
  ): Promise<AssessedCheckout> {
    const choice = readFulfillment(request);
    const { lines: chosen, buyNow } = await this.rings.read(
      customerId,
      request,
      now,
    );
    const [catalog, delivery, depositPercent] = await Promise.all([
      this.market.read(customerId, chosen),
      this.fees.quote(choice),
      this.settings.get('deposit_percent'),
    ]);
    const lines = checkLines(chosen, catalog).map((item) =>
      isGuest && isDesigned(item.line)
        ? { ...item, issues: [guestPresetOnly(), ...item.issues] }
        : item,
    );
    const issues: ErrorReason[] = lines.flatMap((item, index) => {
      const ring = buyNow ? 'buyNow' : `itemIds[${index}]`;
      return item.issues.map(({ code, message, field }) => ({
        code,
        message,
        field: field ? `${ring}.${field}` : ring,
      }));
    });
    const ringCount = chosen.reduce((sum, { quantity }) => sum + quantity, 0);
    if (ringCount > ORDER_LIMITS.RINGS) issues.push(tooManyRings());
    if ('issue' in delivery) {
      const { issue } = delivery;
      return { choice, buyNow, lines, catalog, issues: [...issues, issue] };
    }
    const ringsVnd = sumOf(lines);
    return {
      choice,
      buyNow,
      lines,
      catalog,
      issues,
      amounts:
        ringsVnd === undefined
          ? undefined
          : orderAmounts({
              ringsVnd,
              deliveryFeeVnd: delivery.feeVnd,
              depositVnd: depositOf(ringsVnd, depositPercent),
            }),
      distanceKm: delivery.distanceKm,
    };
  }
}

function sumOf(lines: readonly CheckedLine[]): bigint | undefined {
  let sum = 0n;
  for (const { line, price } of lines) {
    if (!price) return undefined;
    sum += price.unitVnd * BigInt(line.quantity);
  }
  return sum;
}

function guestPresetOnly(): ErrorReason {
  return {
    code: ORDER_ISSUES.GUEST_PRESET_ONLY,
    message: 'Hãy đăng nhập để đặt nhẫn thiết kế riêng hoặc có khắc',
  };
}

function tooManyRings(): ErrorReason {
  return {
    code: ORDER_ISSUES.TOO_MANY_RINGS,
    message: `Một đơn có tối đa ${ORDER_LIMITS.RINGS} chiếc nhẫn`,
    field: 'itemIds',
  };
}
