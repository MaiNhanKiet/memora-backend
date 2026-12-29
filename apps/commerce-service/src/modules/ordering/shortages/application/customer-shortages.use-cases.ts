import { Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  SHORTAGE_REASONS,
  type OrderDetail,
  type ShortageChoiceRequest,
  type ShortageRequest,
  type SubstituteListResponse,
} from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { AssetLinks } from '../../../shared/experience-grpc/asset-links';
import { RingMemories } from '../../../shared/experience-grpc/ring-memories';
import { WithdrawnWorkNotices } from '../../../shared/ring-production/withdrawn-work-notices';
import { ShortageNotices } from '../../../shared/stock-levels/shortage-notices';
import { requireBuyer } from '../../../shared/buyer';
import { OrderViews } from '../../shared/application/order-views';
import { ChoiceNotices } from './choice-notices';
import { shortageRefusal } from './shortage-errors';
import { readChoice } from './shortage-input';
import {
  SHORTAGE_REPOSITORY,
  type ShortageKey,
  type ShortageRepository,
} from './shortage.repository';

/** What a buyer decides about a part that is missing. */
@Injectable()
export class CustomerShortagesUseCases {
  constructor(
    private readonly orders: OrderViews,
    @Inject(SHORTAGE_REPOSITORY)
    private readonly shortages: ShortageRepository,
    private readonly files: AssetFiles,
    private readonly notices: ChoiceNotices,
    private readonly shortageNotices: ShortageNotices,
    private readonly workNotices: WithdrawnWorkNotices,
    private readonly memories: RingMemories,
  ) {}

  async substitutes(request: ShortageRequest): Promise<SubstituteListResponse> {
    const { key } = await this.own(request);
    const found = await this.shortages.substitutes(key, new Date());
    if ('refused' in found) throw shortageRefusal(found);
    const links = new AssetLinks();
    const items = found.map(
      ({ glbAssetId, differenceVnd, ringPriceVnd, ...stone }) => ({
        ...stone,
        model: glbAssetId ? links.to(glbAssetId) : undefined,
        priceDifferenceVnd: String(differenceVnd),
        ringPriceVnd: String(ringPriceVnd),
      }),
    );
    await this.files.attachUrls(links.all);
    return { items };
  }

  async choose(request: ShortageChoiceRequest): Promise<OrderDetail> {
    const choice = readChoice(request);
    const { key, customerId } = await this.own(request);
    const chosen = await this.shortages.choose({
      ...key,
      choice,
      actorUserId: customerId,
      now: new Date(),
    });
    if ('refused' in chosen) throw shortageRefusal(chosen);
    this.shortageNotices.opened(chosen.shortOrders);
    this.notices.refundNeeded(key, chosen);
    this.workNotices.orderCancelled(chosen.endedWork ?? []);
    // The choice can be to cancel the order.
    void this.memories.follow(key.orderId);
    return this.orders.detail(
      await this.orders.require(key.orderId, customerId),
    );
  }

  /** 404 for an order of somebody else. */
  private async own({
    actor,
    orderId,
    shortageId,
  }: ShortageRequest): Promise<{ key: ShortageKey; customerId: string }> {
    const { customerId } = requireBuyer(actor);
    const order = await this.orders.require(orderId, customerId);
    if (!isUUID(shortageId)) {
      throw shortageRefusal({ refused: SHORTAGE_REASONS.NOT_FOUND });
    }
    return { key: { orderId: order.id, shortageId }, customerId };
  }
}
