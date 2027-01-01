import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ORDER_REASONS,
  SHIPPER_TRIP_REASONS,
  type HandoverCode,
  type HandoverCodeRequest,
} from '@app/contracts';
import { requireBuyer } from '../../../shared/buyer';
import {
  answerRefusals,
  Refusal,
  type RefusalTexts,
} from '../../../shared/refusal';
import { requireId } from '../../shared/application/fulfillment-input';
import { DELIVERY_CODES, type DeliveryCodes } from './delivery-codes.port';
import {
  PARCELS_ON_THE_WAY,
  type ParcelsOnTheWay,
} from './parcels-on-the-way.port';

const TEXTS: RefusalTexts = {
  [ORDER_REASONS.NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Không tìm thấy đơn hàng này.',
  },
  [SHIPPER_TRIP_REASONS.NOT_ON_THE_WAY]: {
    status: HttpStatus.CONFLICT,
    message: 'Mã nhận hàng chỉ có khi nhẫn đang trên đường giao.',
  },
};

/** The page of the order shows the code while the rings are on their way. */
@Injectable()
export class HandoverCodeUseCase {
  constructor(
    @Inject(PARCELS_ON_THE_WAY) private readonly parcels: ParcelsOnTheWay,
    @Inject(DELIVERY_CODES) private readonly codes: DeliveryCodes,
  ) {}

  /** A code that was lost is made again here. */
  async run(
    { actor, orderId }: HandoverCodeRequest,
    now = new Date(),
  ): Promise<HandoverCode> {
    const { customerId } = requireBuyer(actor);
    return answerRefusals(TEXTS, async () => {
      const { NOT_FOUND } = ORDER_REASONS;
      const parcel = await this.parcels.find(
        requireId(orderId, NOT_FOUND),
        customerId,
      );
      if (!parcel) throw new Refusal(NOT_FOUND);
      if (!parcel.deliveryId) {
        throw new Refusal(SHIPPER_TRIP_REASONS.NOT_ON_THE_WAY);
      }
      const code = await this.codes.show(parcel.deliveryId, now);
      return code ? { code } : { isLocked: true };
    });
  }
}
