import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ReasonedException } from '@app/common';
import {
  ORDER_CURRENT_TOTAL,
  ORDER_LIMITS,
  ORDER_REASONS,
  type OrderPlaceRequest,
  type OrderPreview,
  type OrderPreviewRequest,
  type PlacedOrder,
} from '@app/contracts';
import type { CartLine } from '../../../shared/cart-rings/cart-line';
import type { CheckedLine } from '../../../shared/cart-rings/check-lines';
import {
  CART_MARKET,
  type CartCatalog,
  type CartMarketReader,
} from '../../../shared/cart-rings/cart-market.port';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { requireBuyer } from '../../../shared/buyer';
import { completionRules } from '../../../shared/ring-production/preset-completion';
import { readRecipient } from '../../shared/application/fulfillment-choice';
import { refusal } from '../../shared/application/order-errors';
import { toOrderPayment } from '../../shared/application/order-view';
import { OrderViews } from '../../shared/application/order-views';
import {
  PAYMENT_LINKS,
  type PaymentLink,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import { PaymentQrs } from '../../shared/application/payment-qrs';
import {
  engravingToken,
  isTakenInStore,
  type DrawnEngraving,
  type DrawnLine,
} from '../domain/drawn-engraving';
import { expectedCompletionDay } from '../domain/expected-completion';
import type { NewOrder, OrderedLine } from '../domain/new-order';
import { ARTWORK_FILES, type ArtworkFiles } from './artwork-files.port';
import { AssessCheckout } from './assess-checkout';
import { namesOf, toPreviewItem } from './checkout-view';
import {
  CHECKOUT_REPOSITORY,
  type CheckoutRepository,
  type PlacedDeposit,
} from './checkout.repository';
import { EngravingDrawings } from './engraving-drawings';

const MINUTE_MS = 60_000;

@Injectable()
export class CheckoutUseCases {
  private readonly logger = new Logger(CheckoutUseCases.name);

  constructor(
    private readonly checkout: AssessCheckout,
    private readonly drawings: EngravingDrawings,
    private readonly settings: PlatformSettings,
    private readonly qrs: PaymentQrs,
    private readonly orders: OrderViews,
    @Inject(CHECKOUT_REPOSITORY)
    private readonly repository: CheckoutRepository,
    @Inject(CART_MARKET) private readonly market: CartMarketReader,
    @Inject(ARTWORK_FILES) private readonly artworks: ArtworkFiles,
    @Inject(PAYMENT_LINKS) private readonly payments: PaymentLinks,
  ) {}

  /** Writes nothing. */
  async preview({
    actor,
    ...request
  }: OrderPreviewRequest): Promise<OrderPreview> {
    const buyer = requireBuyer(actor);
    const { lines, catalog, issues, amounts, distanceKm } =
      await this.checkout.assess(buyer, request);
    const fine = lines.filter((item) => item.issues.length === 0);
    const drawn = await this.drawings.draw(
      buyer.customerId,
      fine.map(({ line }) => line),
    );
    const links = new AssetLinks();
    const items = lines.map((item) =>
      toPreviewItem(
        item,
        catalog,
        links,
        drawn.find(({ line }) => line === item.line)?.engravings,
      ),
    );
    const [rules, unclaimedOrderDays] = await Promise.all([
      completionRules(this.settings),
      this.settings.get('unclaimed_order_days'),
      this.market.attachUrls(links.all),
    ]);
    return {
      items,
      amounts,
      distanceKm,
      issues: [...issues],
      canOrder: issues.length === 0,
      engravingToken: issues.length === 0 ? engravingToken(drawn) : undefined,
      needsStoreVisit: lines.some(({ line }) =>
        line.engravings?.some((engraving) => isTakenInStore({ engraving })),
      ),
      pricedAt: catalog.at.toISOString(),
      expectedCompletionDate: expectedCompletionDay(
        lines.map(({ line }) => line),
        catalog.at,
        rules,
      ),
      unclaimedOrderDays,
    };
  }

  /**
   * Checks everything again, because only what is true now becomes an order. PayOS is asked after
   * the commit: without its answer the order stays, and the deposit gets its link later.
   */
  async place(
    { actor, ...request }: OrderPlaceRequest,
    now = new Date(),
  ): Promise<PlacedOrder> {
    const buyer = requireBuyer(actor);
    const { customerId } = buyer;
    const recipient = readRecipient(request);
    const urls = readUrls(request);
    this.payments.requireConfigured();

    const { lines, buyNow, catalog, choice, issues, amounts } =
      await this.checkout.assess(buyer, request, now);
    if (issues.length > 0 || !amounts) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        ORDER_REASONS.ITEMS_NOT_AVAILABLE,
        issues,
      );
    }
    if (request.expectedTotalVnd !== amounts.totalVnd) {
      throw new ReasonedException(
        HttpStatus.CONFLICT,
        ORDER_REASONS.PRICE_CHANGED,
        [
          {
            code: ORDER_CURRENT_TOTAL,
            message: amounts.totalVnd,
            field: 'expectedTotalVnd',
          },
        ],
      );
    }
    const drawn = await this.agreedEngravings(customerId, lines, request);
    const unclaimedDays = await this.settings.get('unclaimed_order_days');
    if (request.acceptedUnclaimedDays !== unclaimedDays) {
      throw refusal(ORDER_REASONS.TERMS_NOT_ACCEPTED);
    }
    const minutes = await this.settings.get('deposit_payment_minutes');
    const placed = await this.save(customerId, drawn, (assetIds) => ({
      customerId,
      method: choice.method,
      address: choice.address,
      recipient,
      lines: lines.map((item, index) =>
        toOrderedLine(item, catalog, drawn[index].engravings, assetIds),
      ),
      buyNow,
      deliveryFeeVnd: BigInt(amounts.deliveryFeeVnd),
      depositVnd: BigInt(amounts.depositVnd),
      placedAt: now,
      unclaimedDays,
      depositExpiresAt: new Date(now.getTime() + minutes * MINUTE_MS),
    }));

    const link = await this.linkOf(placed, urls);
    const order = await this.orders.require(placed.orderId, customerId);
    const deposit = order.payments.find(({ id }) => id === placed.paymentId);
    if (!deposit) throw refusal(ORDER_REASONS.PAYMENT_NOT_FOUND);
    return {
      order: await this.orders.detail(order),
      deposit: { payment: toOrderPayment(deposit), ...link },
    };
  }

  /** What the customer saw and agreed to is what is engraved. */
  private async agreedEngravings(
    customerId: string,
    lines: readonly CheckedLine[],
    request: Pick<
      OrderPlaceRequest,
      'engravingToken' | 'engravingConfirmed' | 'storeVisitAccepted'
    >,
  ): Promise<DrawnLine[]> {
    const engravings = lines.flatMap(({ line }) => line.engravings ?? []);
    if (engravings.length > 0 && !request.engravingConfirmed) {
      throw refusal(ORDER_REASONS.ENGRAVING_NOT_CONFIRMED);
    }
    if (
      engravings.some((engraving) => isTakenInStore({ engraving })) &&
      !request.storeVisitAccepted
    ) {
      throw refusal(ORDER_REASONS.STORE_VISIT_NOT_ACCEPTED);
    }
    const drawn = await this.drawings.draw(
      customerId,
      lines.map(({ line }) => line),
    );
    const token = engravingToken(drawn);
    if (token !== undefined && token !== request.engravingToken) {
      throw refusal(ORDER_REASONS.ENGRAVING_CHANGED);
    }
    return drawn;
  }

  /** The files first: no order may point at a drawing that is not stored. */
  private async save(
    customerId: string,
    drawn: readonly DrawnLine[],
    toOrder: (assetIds: ReadonlyMap<DrawnEngraving, string>) => NewOrder,
  ): Promise<PlacedDeposit> {
    const withArtwork = drawn
      .flatMap(({ engravings }) => engravings)
      .filter(({ svg }) => svg !== undefined);
    const stored = await this.artworks.store(
      customerId,
      withArtwork.flatMap(({ svg }) => svg ?? []),
    );
    const assetIds = new Map(
      withArtwork.map((item, index) => [item, stored[index]]),
    );
    try {
      const placed = await this.repository.place(toOrder(assetIds));
      if (typeof placed === 'string') throw refusal(placed);
      return placed;
    } catch (error: unknown) {
      await this.artworks.discard(stored);
      throw error;
    }
  }

  private async linkOf(
    deposit: PlacedDeposit,
    urls: { returnUrl: string; cancelUrl: string },
  ): Promise<PaymentLink | undefined> {
    try {
      return await this.qrs.make(deposit, urls);
    } catch (error: unknown) {
      this.logger.warn(
        `Order ${deposit.orderCode} has no payment link yet (${codeOf(error)})`,
      );
      return undefined;
    }
  }
}

function toOrderedLine(
  checked: CheckedLine,
  catalog: CartCatalog,
  drawn: readonly DrawnEngraving[],
  assetIds: ReadonlyMap<DrawnEngraving, string>,
): OrderedLine {
  const { line, price } = checked;
  if (!price) throw new Error('A line without a price cannot be ordered');
  const custom = line.designType === 'CUSTOM' ? line : undefined;
  return {
    ...namesOf(checked, catalog),
    designId: line.id,
    designType: line.designType ?? 'PRESET',
    readAt: line.updatedAt,
    quantity: line.quantity,
    blankVariantId: custom
      ? custom.quote?.approvedVariantId
      : line.ringVariantId,
    stones: stonesOf(line, catalog),
    engravings: drawn.map((item) => ({
      engraving: item.engraving,
      artworkAssetId: assetIds.get(item),
    })),
    quoteId: custom?.quote?.id,
    unitVnd: price.unitVnd,
    priceLines: price.lines,
  };
}

/** One entry per group and gemstone. */
function stonesOf(
  { stones }: CartLine,
  { gemstones }: CartCatalog,
): OrderedLine['stones'] {
  const merged = new Map<string, OrderedLine['stones'][number]>();
  for (const { positionCode, gemstoneId, quantity } of stones) {
    const key = `${positionCode} ${gemstoneId}`;
    merged.set(key, {
      positionCode,
      gemstoneId,
      quantity: quantity + (merged.get(key)?.quantity ?? 0),
      sku: gemstones.get(gemstoneId)?.sku ?? '',
    });
  }
  return [...merged.values()];
}

function readUrls({
  returnUrl,
  cancelUrl,
}: Pick<OrderPlaceRequest, 'returnUrl' | 'cancelUrl'>) {
  if (
    ![returnUrl, cancelUrl].every(
      (url) => url && url.length <= ORDER_LIMITS.URL_LENGTH,
    )
  ) {
    throw new BadRequestException('Invalid return addresses');
  }
  return { returnUrl, cancelUrl };
}
