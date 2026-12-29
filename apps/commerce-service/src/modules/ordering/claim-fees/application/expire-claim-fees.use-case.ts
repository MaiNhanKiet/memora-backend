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
import { ClaimFeeSettlement } from './claim-fee-settlement';
import {
  CLAIM_FEE_REPOSITORY,
  type ClaimFeeRepository,
  type OpenFee,
} from './claim-fee.repository';

const EXPIRED = 'Quá hạn thanh toán';

@Injectable()
export class ExpireClaimFeesUseCase extends PaymentSweep<OpenFee> {
  constructor(
    @Inject(CLAIM_FEE_REPOSITORY) private readonly fees: ClaimFeeRepository,
    @Inject(PAYMENT_CLAIMS) claims: PaymentClaims,
    @Inject(PAYMENT_LINKS) links: PaymentLinks,
    private readonly settlement: ClaimFeeSettlement,
  ) {
    super(claims, links);
  }

  protected listExpired(now: Date, limit: number): Promise<OpenFee[]> {
    return this.fees.listExpired(now, limit);
  }

  protected close(fee: OpenFee, now: Date): Promise<void> {
    return this.settlement.close(fee, EXPIRED, now);
  }
}
