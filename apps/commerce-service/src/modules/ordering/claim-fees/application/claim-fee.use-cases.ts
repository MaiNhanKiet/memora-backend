import { Inject, Injectable } from '@nestjs/common';
import { CLAIM_REASONS, type DepositPayment } from '@app/contracts';
import type { payments } from '../../../../../generated/prisma/client';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import type {
  ClaimFeeRequest,
  ClaimFees,
} from '../../../shared/orders/claim-fees.port';
import { Refusal } from '../../../shared/refusal';
import { ATTEMPTS } from '../../shared/application/attempts';
import { toOrderPayment } from '../../shared/application/order-view';
import {
  PAYMENT_LINKS,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import { PaymentQrs } from '../../shared/application/payment-qrs';
import { ClaimFeeSettlement } from './claim-fee-settlement';
import {
  CLAIM_FEE_REPOSITORY,
  type ClaimFeeRepository,
} from './claim-fee.repository';

const RENEWED = 'Mã thanh toán đã hết hạn';

@Injectable()
export class ClaimFeeUseCases implements ClaimFees {
  constructor(
    @Inject(CLAIM_FEE_REPOSITORY) private readonly fees: ClaimFeeRepository,
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
    private readonly qrs: PaymentQrs,
    private readonly settlement: ClaimFeeSettlement,
    private readonly settings: PlatformSettings,
  ) {}

  async open({
    returnUrl,
    cancelUrl,
    ...who
  }: ClaimFeeRequest): Promise<DepositPayment> {
    this.links.requireConfigured();
    const minutes = await this.settings.get('deposit_payment_minutes');
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const now = new Date();
      const opened = await this.fees.open({ ...who, minutes, now });
      if ('outdated' in opened) {
        await this.settlement.close(opened.outdated, RENEWED, now);
        continue;
      }
      const { payment } = opened;
      const link = await this.qrs.open(payment, { returnUrl, cancelUrl });
      if ('received' in link) {
        // Paid a moment ago: the next turn says so.
        await this.settlement.receive(link.received, now, true);
        continue;
      }
      return {
        payment: toPayment(await this.fees.find(payment.paymentId)),
        ...link,
      };
    }
    throw new Refusal(CLAIM_REASONS.STATE_CHANGED);
  }
}

function toPayment(row: payments) {
  return toOrderPayment({
    id: row.id,
    type: 'SERVICE_FEE',
    amountVnd: row.amount_vnd,
    status: row.status as 'PENDING',
    requestCode: row.request_code?.toString(),
    expiresAt: row.expires_at ?? undefined,
    paidAt: row.paid_at ?? undefined,
    createdAt: row.created_at,
  });
}
