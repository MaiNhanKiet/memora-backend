import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  ORDER_REASONS,
  type OrderDetail,
  type OrderPickupCode,
  type OrderPickupCodeCheckRequest,
  type OrderRequest,
} from '@app/contracts';
import { requireBuyer } from '../../../shared/buyer';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import {
  readPickupCode,
  showPickupCode,
} from '../../../shared/pickup-codes/pickup-code';
import type {
  CodeAnswer,
  PickupCodes,
} from '../../../shared/pickup-codes/pickup-codes.port';
import { refusal } from '../../shared/application/order-errors';
import { OrderViews } from '../../shared/application/order-views';
import type { StoredOrder } from '../../shared/domain/stored-order';

export const ORDER_PICKUP_CODES = Symbol('ORDER_PICKUP_CODES');

/** Whoever shows the code of an order that waits in the store gets its rings. Only the buyer ever sees it. */
@Injectable()
export class OrderPickupCodeUseCases {
  constructor(
    private readonly orders: OrderViews,
    @Inject(ORDER_PICKUP_CODES) private readonly codes: PickupCodes,
    private readonly settings: PlatformSettings,
  ) {}

  show(request: OrderRequest, now = new Date()): Promise<OrderPickupCode> {
    return this.give(request, now, 'show');
  }

  renew(request: OrderRequest, now = new Date()): Promise<OrderPickupCode> {
    return this.give(request, now, 'renew');
  }

  /** Changes nothing. The Gateway has checked `store.handover`. */
  async check({
    actor,
    code,
  }: OrderPickupCodeCheckRequest): Promise<OrderDetail> {
    const { userId } = requireUserActor(parseVerifiedActor(actor));
    const orderId = requireFound(
      await this.codes.check(readPickupCode(code), userId),
    );
    return this.orders.detail(await this.orders.require(orderId), true);
  }

  /**
   * Uses the code up, before the order is locked: when the hand-over is not saved afterwards, the page of the
   * customer makes a new one. False for an order that does not wait in the store: the hand-over says why.
   */
  async take(
    order: StoredOrder,
    code: string,
    staffUserId: string,
    now: Date,
  ): Promise<boolean> {
    if (!(await this.orders.isCollectable(order, now))) return false;
    requireFound(
      await this.codes.take(order.id, readPickupCode(code), staffUserId),
    );
    return true;
  }

  private async give(
    { actor, orderId }: OrderRequest,
    now: Date,
    how: 'show' | 'renew',
  ): Promise<OrderPickupCode> {
    const { customerId } = requireBuyer(actor);
    const order = await this.orders.require(orderId, customerId);
    if (!(await this.orders.isCollectable(order, now))) {
      throw refusal(ORDER_REASONS.NO_PICKUP_CODE);
    }
    const days = await this.settings.get('claim_pickup_qr_days');
    const { code, expiresAt } = await this.codes[how](order.id, days, now);
    return { code: showPickupCode(code), expiresAt: expiresAt.toISOString() };
  }
}

function requireFound(answer: CodeAnswer): string {
  switch (answer.kind) {
    case 'FOUND':
      return answer.id;
    case 'WRONG':
      throw refusal(ORDER_REASONS.PICKUP_CODE_INVALID);
    case 'LOCKED':
      throw new HttpException(
        ORDER_REASONS.PICKUP_CODE_LOCKED,
        HttpStatus.TOO_MANY_REQUESTS,
      );
  }
}
