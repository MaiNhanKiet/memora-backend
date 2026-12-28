import { Inject, Injectable, Logger } from '@nestjs/common';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import {
  PAYMENT_LINKS,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import { DEPOSIT_CLAIMS, type DepositClaims } from './deposit-claims.port';
import { DepositSettlement } from './deposit-settlement';
import {
  DEPOSIT_REPOSITORY,
  type DepositRepository,
} from './deposit.repository';

const EXPIRED = 'Quá hạn cọc';
/** More than one store gets in half a minute; the rest is next. */
const BATCH = 100;

@Injectable()
export class ExpireDepositsUseCase {
  private readonly logger = new Logger(ExpireDepositsUseCase.name);

  constructor(
    @Inject(DEPOSIT_REPOSITORY) private readonly deposits: DepositRepository,
    @Inject(DEPOSIT_CLAIMS) private readonly claims: DepositClaims,
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
    private readonly settlement: DepositSettlement,
  ) {}

  /** One deposit that cannot be settled now is left for later and stops no other. */
  async run(now: Date): Promise<void> {
    const expired = await this.deposits.listExpired(now, BATCH);
    if (expired.length === 0) return;
    this.links.requireConfigured();
    for (const { paymentId, orderId, requestCode } of expired) {
      if (!(await this.claims.take(paymentId))) continue;
      try {
        await this.settlement.close(
          { orderId, requestCode, reason: EXPIRED },
          now,
        );
      } catch (error: unknown) {
        this.logger.warn(
          `Deposit ${paymentId} is tried again later (${codeOf(error)})`,
        );
      }
    }
  }
}
