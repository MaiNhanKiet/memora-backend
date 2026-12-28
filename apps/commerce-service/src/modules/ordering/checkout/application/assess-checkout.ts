import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import type { ErrorReason } from '@app/common';
import {
  CART_REASONS,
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
import type { Buyer } from '../../shared/application/buyer';
import { DeliveryFees } from '../../shared/application/delivery-fees';
import {
  readFulfillment,
  type FulfillmentChoice,
} from '../../shared/application/fulfillment-choice';
import { depositOf, orderAmounts } from '../../shared/domain/order-amounts';
import {
  CHECKOUT_REPOSITORY,
  type CheckoutRepository,
} from './checkout.repository';

export interface AssessedCheckout {
  readonly choice: FulfillmentChoice;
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
    @Inject(CHECKOUT_REPOSITORY) private readonly checkout: CheckoutRepository,
    @Inject(CART_MARKET) private readonly market: CartMarketReader,
    private readonly fees: DeliveryFees,
    private readonly settings: PlatformSettings,
  ) {}

  async assess(
    { customerId, isGuest }: Buyer,
    request: Omit<OrderPreviewRequest, 'actor'>,
  ): Promise<AssessedCheckout> {
    const itemIds = readItemIds(request.itemIds);
    const choice = readFulfillment(request);
    const cart = await this.checkout.cart(customerId);
    const chosen = itemIds.map((id) => {
      const line = cart.find((item) => item.id === id);
      if (!line) throw new NotFoundException(CART_REASONS.ITEM_NOT_FOUND);
      return line;
    });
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
    const issues: ErrorReason[] = lines.flatMap((item, index) =>
      item.issues.map(({ code, message, field }) => ({
        code,
        message,
        field: field ? `itemIds[${index}].${field}` : `itemIds[${index}]`,
      })),
    );
    const ringCount = chosen.reduce((sum, { quantity }) => sum + quantity, 0);
    if (ringCount > ORDER_LIMITS.RINGS) issues.push(tooManyRings());
    if ('issue' in delivery) {
      const { issue } = delivery;
      return { choice, lines, catalog, issues: [...issues, issue] };
    }
    const ringsVnd = sumOf(lines);
    return {
      choice,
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

function readItemIds(itemIds: readonly string[] = []): string[] {
  const unique = [...new Set(itemIds.map((id) => id.toLowerCase()))];
  if (
    unique.length === 0 ||
    unique.length > ORDER_LIMITS.ITEMS ||
    !unique.every((id) => isUUID(id))
  ) {
    throw new BadRequestException('Invalid item ids');
  }
  return unique;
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
