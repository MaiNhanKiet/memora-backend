import { Inject, Injectable } from '@nestjs/common';
import { CLAIM_REASONS, ORDER_REASONS } from '@app/contracts';
import { outage } from '../../../shared/outage';
import { OPEN_PAYMENTS, type OpenPayments } from './open-payments.port';
import { refusal } from './order-errors';
import {
  PAYMENT_LINKS,
  type PaymentLink,
  type PaymentLinks,
} from './payment-links.port';
import { PAYMENT_QR_STORE, type PaymentQrStore } from './payment-qr.store';
import type { ReceivedMoney } from './received-money';

export interface PaymentToPay {
  readonly type: 'DEPOSIT' | 'BALANCE' | 'SERVICE_FEE';
  readonly paymentId: string;
  /** Of the claim for a SERVICE_FEE. The bank statement shows it. */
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

/** On the bank statement, before the code. */
const LABELS = { DEPOSIT: 'COC', BALANCE: 'TT', SERVICE_FEE: 'PHI' } as const;
/** It was closed while its link was made. */
const CLOSED = {
  DEPOSIT: ORDER_REASONS.DEPOSIT_CLOSED,
  BALANCE: ORDER_REASONS.BALANCE_CHANGED,
  SERVICE_FEE: CLAIM_REASONS.FEE_NOT_OPEN,
} as const;

/** The QR of a deposit, of a balance and of a fee: made once, found again, closed. */
@Injectable()
export class PaymentQrs {
  constructor(
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
    @Inject(PAYMENT_QR_STORE) private readonly store: PaymentQrStore,
    @Inject(OPEN_PAYMENTS) private readonly payments: OpenPayments,
  ) {}

  /**
   * The link of an open payment, always the same one. `received`: PayOS has money for it and takes no
   * more. `beforeNewLink` may refuse.
   */
  async open(
    payment: PaymentToPay,
    urls: ReturnUrls,
    beforeNewLink?: () => Promise<void>,
  ): Promise<PaymentLink | { readonly received: ReceivedMoney }> {
    const { paymentId, requestCode, type } = payment;
    const kept = await this.store.get(paymentId);
    if (kept) return kept;
    const state = await this.links.find(requestCode);
    if (state?.status === 'OPEN') return { checkoutUrl: state.checkoutUrl };
    if (state?.status === 'BUSY') {
      throw outage(ORDER_REASONS.PAYMENT_UNAVAILABLE);
    }
    if (state && state.paidVnd > 0n) {
      const { paidVnd: amountVnd, transfer } = state;
      return { received: { requestCode, amountVnd, ...transfer } };
    }
    await beforeNewLink?.();
    if (!state) return this.make(payment, urls);
    // The customer closed it on the page of PayOS, which takes the same code never again.
    const next = await this.payments.renewCode(
      paymentId,
      requestCode,
      new Date(),
    );
    if (!next) throw refusal(CLOSED[type]);
    return this.make({ ...payment, requestCode: next }, urls);
  }

  /**
   * The link of a payment that has none. PayOS takes a code only once, so of two calls at the same
   * time one is refused and finds the link of the other. The same helps when PayOS made the link but
   * answered too late.
   */
  async make(
    payment: PaymentToPay,
    { returnUrl, cancelUrl }: ReturnUrls,
  ): Promise<PaymentLink> {
    const { type, paymentId, requestCode, amountVnd, expiresAt } = payment;
    let link: PaymentLink;
    try {
      link = await this.links.create({
        requestCode,
        amountVnd,
        description: `${LABELS[type]} ${payment.orderCode}`,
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
    if (!(await this.payments.isOpen(paymentId, requestCode))) {
      // The payment was closed while PayOS was working. Nobody has seen this link yet.
      await this.links.cancel(requestCode, 'Đơn đã hủy');
      throw refusal(CLOSED[type]);
    }
    await this.store.put(paymentId, link, expiresAt);
    return link;
  }

  /**
   * Nobody can pay it any more. Gives what PayOS got for it. 503 while PayOS cannot say; nothing has
   * changed then.
   */
  async close(
    requestCode: string,
    reason: string,
  ): Promise<ReceivedMoney | undefined> {
    let state = await this.links.find(requestCode);
    if (state?.status === 'OPEN') {
      state = await this.links.cancel(requestCode, reason);
    }
    if (state?.status === 'OPEN' || state?.status === 'BUSY') {
      throw outage(ORDER_REASONS.PAYMENT_UNAVAILABLE);
    }
    return state && state.paidVnd > 0n
      ? { requestCode, amountVnd: state.paidVnd, ...state.transfer }
      : undefined;
  }

  private async openLink(
    requestCode: string,
  ): Promise<PaymentLink | undefined> {
    const state = await this.links.find(requestCode);
    return state?.status === 'OPEN'
      ? { checkoutUrl: state.checkoutUrl }
      : undefined;
  }
}
