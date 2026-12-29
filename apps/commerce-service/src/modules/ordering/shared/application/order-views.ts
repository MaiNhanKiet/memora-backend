import { Inject, Injectable } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { isUUID } from 'class-validator';
import { ORDER_REASONS, type OrderDetail } from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { deliveryProgress } from '../domain/delivery-progress';
import type { StoredOrder } from '../domain/stored-order';
import { failureLimit } from './failure-limit';
import { refusal } from './order-errors';
import { ORDER_READER, type OrderReader } from './order-reader.port';
import { toOrderDetail, type OrderViewer } from './order-view';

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

  async detail(order: StoredOrder, isStaff = false): Promise<OrderDetail> {
    const maxFailures = await failureLimit(this.settings, [
      deliveryProgress(order.deliveries),
    ]);
    const cutoffTime = await this.cutoffTime(order);
    return this.show(
      (viewer) => toOrderDetail(order, { ...viewer, maxFailures, cutoffTime }),
      isStaff,
    );
  }

  /** Only until when the day can change needs it: without the settings the order is still worth showing. */
  private async cutoffTime({
    deliveries,
  }: StoredOrder): Promise<string | undefined> {
    if (!deliveries.some(({ status }) => status === 'BOOKED')) return undefined;
    try {
      return await this.settings.get('delivery_cutoff_time');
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
