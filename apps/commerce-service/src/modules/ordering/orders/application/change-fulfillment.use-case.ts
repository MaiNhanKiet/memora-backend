import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ReasonedException } from '@app/common';
import {
  ORDER_REASONS,
  type OrderDetail,
  type OrderFulfillmentRequest,
} from '@app/contracts';
import { BalanceSettlement } from '../../balances/application/balance-settlement';
import { ATTEMPTS } from '../../shared/application/attempts';
import { requireBuyer } from '../../shared/application/buyer';
import { DeliveryFees } from '../../shared/application/delivery-fees';
import {
  readFulfillment,
  readRecipient,
  type FulfillmentChoice,
} from '../../shared/application/fulfillment-choice';
import { refusal } from '../../shared/application/order-errors';
import { OrderViews } from '../../shared/application/order-views';
import { openBalanceOf } from '../../shared/domain/stored-order';
import { isFulfillmentOpen, isSameWay } from '../domain/fulfillment-lock';
import {
  FULFILLMENT_REPOSITORY,
  type FulfillmentRepository,
} from './fulfillment.repository';

const OTHER_WAY = 'Khách đổi cách nhận';

/** The whole choice at once, until the balance is paid (ORD-16) or a delivery is booked. */
@Injectable()
export class ChangeFulfillmentUseCase {
  constructor(
    private readonly orders: OrderViews,
    private readonly fees: DeliveryFees,
    private readonly balances: BalanceSettlement,
    @Inject(FULFILLMENT_REPOSITORY)
    private readonly fulfillment: FulfillmentRepository,
  ) {}

  async run(
    request: OrderFulfillmentRequest,
    now = new Date(),
  ): Promise<OrderDetail> {
    const { customerId } = requireBuyer(request.actor);
    const choice = readFulfillment(request);
    const recipient = readRecipient(request);
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const order = await this.orders.require(request.orderId, customerId);
      if (!isFulfillmentOpen(order)) {
        throw refusal(ORDER_REASONS.FULFILLMENT_LOCKED);
      }
      const isSame = isSameWay(
        { method: order.fulfillmentMethod, address: order.address },
        choice,
      );
      const feeVnd = isSame ? undefined : await this.feeOf(choice);
      const balance = openBalanceOf(order);
      if (!isSame && balance) {
        // Its amount is wrong with the new way, so nobody may pay it any more (ORD-17).
        const end = await this.balances.close(balance, OTHER_WAY, now);
        if (end === 'PAID') throw refusal(ORDER_REASONS.ALREADY_PAID);
      }
      const refused = await this.fulfillment.change({
        orderId: order.id,
        choice,
        recipient,
        feeVnd,
        actorUserId: customerId,
        now,
      });
      if (!refused) {
        return this.orders.detail(
          await this.orders.require(order.id, customerId),
        );
      }
      if (refused !== ORDER_REASONS.BALANCE_CHANGED) throw refusal(refused);
    }
    throw refusal(ORDER_REASONS.BALANCE_CHANGED);
  }

  private async feeOf(choice: FulfillmentChoice): Promise<bigint> {
    const delivery = await this.fees.quote(choice);
    if ('issue' in delivery) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        ORDER_REASONS.DELIVERY_NOT_POSSIBLE,
        [delivery.issue],
      );
    }
    return delivery.feeVnd;
  }
}
