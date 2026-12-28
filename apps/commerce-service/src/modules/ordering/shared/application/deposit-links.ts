import { Inject, Injectable } from '@nestjs/common';
import { ORDER_REASONS } from '@app/contracts';
import {
  DEPOSIT_LINK_STORE,
  type DepositLinkStore,
} from './deposit-link.store';
import { refusal } from './order-errors';
import { ORDER_READER, type OrderReader } from './order-reader.port';
import {
  PAYMENT_LINKS,
  type PaymentLink,
  type PaymentLinks,
} from './payment-links.port';

export interface DepositToPay {
  readonly paymentId: string;
  readonly orderCode: string;
  readonly requestCode: string;
  readonly amountVnd: bigint;
  readonly expiresAt: Date;
}

/** Where PayOS sends the customer afterwards. The Gateway has checked them. */
export interface ReturnUrls {
  readonly returnUrl: string;
  readonly cancelUrl: string;
}

@Injectable()
export class DepositLinks {
  constructor(
    @Inject(PAYMENT_LINKS) private readonly payments: PaymentLinks,
    @Inject(DEPOSIT_LINK_STORE) private readonly store: DepositLinkStore,
    @Inject(ORDER_READER) private readonly orders: OrderReader,
  ) {}

  kept(paymentId: string): Promise<PaymentLink | undefined> {
    return this.store.get(paymentId);
  }

  /**
   * The link of a deposit that has none. PayOS takes a code only once, so of two calls at the same
   * time one is refused and finds the link of the other. The same helps when PayOS made the link but
   * answered too late.
   */
  async make(
    deposit: DepositToPay,
    { returnUrl, cancelUrl }: ReturnUrls,
  ): Promise<PaymentLink> {
    const { paymentId, requestCode, amountVnd, expiresAt } = deposit;
    let link: PaymentLink;
    try {
      link = await this.payments.create({
        requestCode,
        amountVnd,
        description: `COC ${deposit.orderCode}`,
        expiresAt,
        returnUrl,
        cancelUrl,
      });
    } catch (error: unknown) {
      const made =
        (await this.store.get(paymentId)) ?? (await this.openLink(requestCode));
      if (!made) throw error;
      return made;
    }
    if (!(await this.orders.isDepositOpen(paymentId, requestCode))) {
      // The order was cancelled while PayOS was working. Nobody has seen this link yet.
      await this.payments.cancel(requestCode, 'Đơn đã hủy');
      throw refusal(ORDER_REASONS.DEPOSIT_CLOSED);
    }
    await this.store.put(paymentId, link, expiresAt);
    return link;
  }

  private async openLink(
    requestCode: string,
  ): Promise<PaymentLink | undefined> {
    const state = await this.payments.find(requestCode);
    return state?.status === 'OPEN'
      ? { checkoutUrl: state.checkoutUrl }
      : undefined;
  }
}
