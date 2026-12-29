import { Inject, Injectable } from '@nestjs/common';
import {
  PAYMENT_CLAIMS,
  type PaymentClaims,
} from '../../shared/application/payment-claims.port';
import {
  PAYMENT_LINKS,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import { BATCH, PaymentSweep } from '../../shared/application/payment-sweep';
import type { OpenBalance } from '../../../shared/orders/open-balances.port';
import { BalanceSettlement } from './balance-settlement';
import {
  BALANCE_REPOSITORY,
  type BalanceRepository,
} from './balance.repository';

const EXPIRED = 'Quá hạn thanh toán';

/** A held day that is not paid in time goes back to the others. */
@Injectable()
export class ExpireBalancesUseCase extends PaymentSweep<OpenBalance> {
  constructor(
    @Inject(BALANCE_REPOSITORY) private readonly balances: BalanceRepository,
    @Inject(PAYMENT_CLAIMS) claims: PaymentClaims,
    @Inject(PAYMENT_LINKS) links: PaymentLinks,
    private readonly settlement: BalanceSettlement,
  ) {
    super(claims, links);
  }

  async run(now: Date): Promise<void> {
    // Without a QR there is nothing to ask PayOS about.
    for (const orderId of await this.balances.listUnpaidHolds(now, BATCH)) {
      await this.balances.endUnpaidHold(orderId, now);
    }
    await super.run(now);
  }

  protected listExpired(now: Date, limit: number): Promise<OpenBalance[]> {
    return this.balances.listExpired(now, limit);
  }

  protected close(balance: OpenBalance, now: Date) {
    return this.settlement.close(balance, EXPIRED, now);
  }
}
