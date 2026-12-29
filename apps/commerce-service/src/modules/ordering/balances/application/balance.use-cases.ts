import { Inject, Injectable } from '@nestjs/common';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  ORDER_REASONS,
  type DepositOpenRequest,
  type DepositPayment,
} from '@app/contracts';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import { ATTEMPTS } from '../../shared/application/attempts';
import { refusal } from '../../shared/application/order-errors';
import { toOrderPayment } from '../../shared/application/order-view';
import { OrderViews } from '../../shared/application/order-views';
import {
  PAYMENT_LINKS,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import {
  PaymentQrs,
  type ReturnUrls,
} from '../../shared/application/payment-qrs';
import { BalanceSettlement } from './balance-settlement';
import {
  BALANCE_REPOSITORY,
  type BalanceRepository,
} from './balance.repository';

const RENEWED = 'Mã thanh toán đã hết hạn';

@Injectable()
export class BalanceUseCases {
  constructor(
    private readonly orders: OrderViews,
    private readonly qrs: PaymentQrs,
    private readonly settlement: BalanceSettlement,
    private readonly settings: PlatformSettings,
    @Inject(BALANCE_REPOSITORY) private readonly balances: BalanceRepository,
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
  ) {}

  /** For a customer in the store. The Gateway has checked `store.handover`. */
  async openForCustomer(request: DepositOpenRequest): Promise<DepositPayment> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    this.links.requireConfigured();
    const { id } = await this.orders.require(request.orderId);
    return this.open(id, request, { userId, isStaff: true });
  }

  /** The QR of what is left to pay, the same one for the customer and the staff. */
  async open(
    orderId: string,
    urls: ReturnUrls,
    actor: { readonly userId: string; readonly isStaff: boolean },
  ): Promise<DepositPayment> {
    const minutes = await this.settings.get('deposit_payment_minutes');
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const now = new Date();
      const opened = await this.balances.open({
        orderId,
        actorUserId: actor.userId,
        isStaff: actor.isStaff,
        minutes,
        now,
      });
      if ('refused' in opened) throw refusal(opened.refused);
      if ('outdated' in opened) {
        await this.settlement.close(opened.outdated, RENEWED, now);
        continue;
      }
      const link = await this.qrs.open(opened.payment, urls);
      if ('received' in link) {
        // Paid a moment ago. What it did not cover is asked for with the next QR.
        await this.settlement.receive(link.received, now, true);
        continue;
      }
      const { payments } = await this.orders.require(orderId);
      const payment = payments.find(
        ({ id }) => id === opened.payment.paymentId,
      );
      if (!payment) throw refusal(ORDER_REASONS.PAYMENT_NOT_FOUND);
      return { payment: toOrderPayment(payment), ...link };
    }
    throw refusal(ORDER_REASONS.BALANCE_CHANGED);
  }
}
