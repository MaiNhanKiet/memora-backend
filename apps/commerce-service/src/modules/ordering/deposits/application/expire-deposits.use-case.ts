import { Inject, Injectable } from '@nestjs/common';
import {
  PAYMENT_CLAIMS,
  type PaymentClaims,
} from '../../shared/application/payment-claims.port';
import {
  PAYMENT_LINKS,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import { PaymentSweep } from '../../shared/application/payment-sweep';
import { DepositSettlement } from './deposit-settlement';
import {
  DEPOSIT_REPOSITORY,
  type DepositRepository,
  type ExpiredDeposit,
} from './deposit.repository';

const EXPIRED = 'Quá hạn cọc';

@Injectable()
export class ExpireDepositsUseCase extends PaymentSweep<ExpiredDeposit> {
  constructor(
    @Inject(DEPOSIT_REPOSITORY) private readonly deposits: DepositRepository,
    @Inject(PAYMENT_CLAIMS) claims: PaymentClaims,
    @Inject(PAYMENT_LINKS) links: PaymentLinks,
    private readonly settlement: DepositSettlement,
  ) {
    super(claims, links);
  }

  protected listExpired(now: Date, limit: number): Promise<ExpiredDeposit[]> {
    return this.deposits.listExpired(now, limit);
  }

  protected close({ orderId, requestCode }: ExpiredDeposit, now: Date) {
    return this.settlement.close(
      { orderId, requestCode, reason: EXPIRED },
      now,
    );
  }
}
