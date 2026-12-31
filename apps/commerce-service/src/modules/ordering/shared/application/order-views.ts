import { Inject, Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { isUUID } from 'class-validator';
import { ORDER_REASONS, type OrderDetail } from '@app/contracts';
import {
  isBookedLater,
  sameDayDecision,
  sameDayRefusal,
} from '../../../shared/deliveries/same-day';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { completionRules } from '../../../shared/ring-production/preset-completion';
import { vietnamDate } from '../../../shared/vietnam-day';
import { isPreset, withCompletionDays } from '../domain/completion-day';
import { deliveryProgress } from '../domain/delivery-progress';
import { depositOfOrder, type StoredOrder } from '../domain/stored-order';
import { failureLimit } from './failure-limit';
import { refusal } from './order-errors';
import { ORDER_READER, type OrderReader } from './order-reader.port';
import {
  isCollectable,
  isPaidInFull,
  toOrderDetail,
  type OrderViewer,
} from './order-view';

/** Finds an order and shows it, the same way after every action. */
@Injectable()
export class OrderViews {
  constructor(
    @Inject(ORDER_READER) private readonly orders: OrderReader,
    private readonly files: AssetFiles,
    private readonly settings: PlatformSettings,
  ) {}

  /** 404 for an order of somebody else. `customerId` is absent for staff. */
  async require(orderId: string, customerId?: string): Promise<StoredOrder> {
    const order = isUUID(orderId)
      ? await this.orders.find(orderId.toLowerCase(), customerId)
      : undefined;
    if (!order) throw refusal(ORDER_REASONS.NOT_FOUND);
    return order;
  }

  /** Whether its rings wait for whoever has its pickup code. */
  async isCollectable(order: StoredOrder, now: Date): Promise<boolean> {
    return isCollectable(order, await this.maxFailures(order), now);
  }

  private maxFailures({ deliveries }: StoredOrder): Promise<number> {
    return failureLimit(this.settings, [deliveryProgress(deliveries)]);
  }

  async detail(order: StoredOrder, isStaff = false): Promise<OrderDetail> {
    const maxFailures = await this.maxFailures(order);
    const cutoffTime = await this.cutoffTime(order);
    const sameDayUntil = await this.sameDayUntil(order, new Date());
    const reworkNotes = isStaff ? await this.orders.reworkNotes(order.id) : [];
    const depositKeepableFrom = isStaff
      ? await this.orders.depositKeepableFrom(order.id)
      : undefined;
    const dated = await this.withDays(order);
    return this.show(
      (viewer) =>
        toOrderDetail(dated, {
          ...viewer,
          maxFailures,
          cutoffTime,
          sameDayUntil,
          reworkNotes,
          depositKeepableFrom,
        }),
      isStaff,
    );
  }

  /** With the day each ring should be finished. */
  async withDays(order: StoredOrder): Promise<StoredOrder> {
    if (!depositOfOrder(order)?.paidAt || !order.rings.some(isPreset)) {
      return order;
    }
    const rules = await this.orNothing(() => completionRules(this.settings));
    return rules ? withCompletionDays(order, rules) : order;
  }

  /** Whether anybody drives this afternoon is said when the customer asks. */
  private async sameDayUntil(
    order: StoredOrder,
    now: Date,
  ): Promise<Date | undefined> {
    const { deliveries, deliveryRequest: asked } = order;
    const booked = deliveries.find(({ status }) => status === 'BOOKED');
    const wish = {
      isPaid: isPaidInFull(order),
      booking: booked && {
        date: booked.deliveryDate,
        isPublished: booked.announcedAt !== undefined,
      },
    };
    const isOpen = asked?.status === 'PENDING' || asked?.status === 'PROPOSED';
    if (isOpen || !isBookedLater(wish, vietnamDate(now))) return undefined;
    return this.orNothing(async () => {
      const [sameDayCutoffTime, holidays] = await Promise.all([
        this.settings.get('delivery_same_day_cutoff_time'),
        this.settings.get('store_holidays'),
      ]);
      const rules = { sameDayCutoffTime, holidays };
      return sameDayRefusal(wish, rules, now)
        ? undefined
        : sameDayDecision(vietnamDate(now), sameDayCutoffTime).from;
    });
  }

  /** Only until when the day can change needs it. */
  private async cutoffTime({
    deliveries,
  }: StoredOrder): Promise<string | undefined> {
    if (!deliveries.some(({ status }) => status === 'BOOKED')) return undefined;
    return this.orNothing(() => this.settings.get('delivery_cutoff_time'));
  }

  /** Without the settings the order is still worth showing. */
  private async orNothing<T>(read: () => Promise<T>): Promise<T | undefined> {
    try {
      return await read();
    } catch (error: unknown) {
      if (!(error instanceof RpcException)) throw error;
      return undefined;
    }
  }

  /** With the links of the models and artworks it shows. */
  async show<T>(view: (viewer: OrderViewer) => T, isStaff = false): Promise<T> {
    const links = new AssetLinks();
    const shown = view({ links, now: new Date(), isStaff });
    await this.files.attachPrivateUrls(links.all);
    return shown;
  }
}
