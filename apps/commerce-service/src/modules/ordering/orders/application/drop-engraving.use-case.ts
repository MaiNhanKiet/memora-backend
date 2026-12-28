import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  ORDER_LIMITS,
  ORDER_REASONS,
  type OrderDetail,
  type OrderEngravingDropRequest,
} from '@app/contracts';
import { AssetFiles } from '../../../shared/experience-grpc/asset-files';
import { refusal } from '../../shared/application/order-errors';
import { OrderViews } from '../../shared/application/order-views';
import {
  ENGRAVING_DROP_REPOSITORY,
  type EngravingDropRepository,
} from './engraving-drop.repository';

/** A finger that gives no usable print: the ring is made without it. The Gateway has checked `order.manage`. */
@Injectable()
export class DropEngravingUseCase {
  constructor(
    private readonly orders: OrderViews,
    @Inject(ENGRAVING_DROP_REPOSITORY)
    private readonly engravings: EngravingDropRepository,
    private readonly files: AssetFiles,
  ) {}

  async drop({
    actor,
    orderId,
    ringItemId,
    zoneCode,
    reason,
    customerAgreed,
  }: OrderEngravingDropRequest): Promise<OrderDetail> {
    const { userId: actorUserId } = requireUserActor(parseVerifiedActor(actor));
    const text = reason.trim();
    if (!text || text.length > ORDER_LIMITS.REASON_LENGTH) {
      throw new BadRequestException('Invalid reason');
    }
    if (!customerAgreed) throw refusal(ORDER_REASONS.DROP_NOT_AGREED);
    const { id } = await this.orders.require(orderId);
    if (!isUUID(ringItemId)) throw refusal(ORDER_REASONS.RING_NOT_FOUND);
    const dropped = await this.engravings.drop({
      orderId: id,
      ringItemId: ringItemId.toLowerCase(),
      zoneCode,
      reason: text,
      actorUserId,
      now: new Date(),
    });
    if ('refused' in dropped) throw refusal(dropped.refused);
    const { artworkAssetId } = dropped;
    if (artworkAssetId) void this.files.discard([artworkAssetId]);
    return this.orders.detail(await this.orders.require(id), true);
  }
}
