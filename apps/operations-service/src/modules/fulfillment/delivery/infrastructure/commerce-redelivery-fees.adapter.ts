import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { status, type ServiceError } from '@grpc/grpc-js';
import { firstValueFrom, timeout } from 'rxjs';
import type { OutboundGrpcConnection } from '@app/common';
import {
  PRICING_RULE_MISSING,
  type PricingServiceClient,
  type RedeliveryReason,
} from '@app/contracts';
import { COMMERCE_GRPC } from '../../../shared/commerce-grpc/commerce-grpc.module';
import type {
  RedeliveryFee,
  RedeliveryFees,
} from '../application/redelivery-fees.port';

const FEE_TIMEOUT_MS = 1500;

/** gRPC adapter of REDELIVERY_FEES: Commerce PricingService.GetActiveFee. */
@Injectable()
export class CommerceRedeliveryFeesClient implements RedeliveryFees {
  constructor(
    @Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection,
  ) {}

  async feeFor(reason: RedeliveryReason): Promise<RedeliveryFee> {
    try {
      const service =
        this.commerce.service<PricingServiceClient>('PricingService');
      const fee = await firstValueFrom(
        service
          .getActiveFee(
            { ruleType: 'REDELIVERY_FEE', scope: reason },
            this.commerce.metadata(),
          )
          .pipe(timeout(FEE_TIMEOUT_MS)),
      );
      return { reason, amount: fee.amount, pricingRuleId: fee.pricingRuleId };
    } catch (cause: unknown) {
      const code = (cause as Partial<ServiceError> | undefined)?.code;
      if (code === status.ALREADY_EXISTS || code === status.FAILED_PRECONDITION)
        throw new ConflictException(
          `${PRICING_RULE_MISSING}:REDELIVERY_FEE:${reason}`,
        );
      throw new ServiceUnavailableException('Commerce pricing is unavailable', {
        cause,
      });
    }
  }
}
