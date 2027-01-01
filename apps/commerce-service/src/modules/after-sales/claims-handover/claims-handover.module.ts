import { Module } from '@nestjs/common';
import { CLAIM_REASONS } from '@app/contracts';
import { RedisModule } from '../../../persistence/redis/redis.module';
import { RedisService } from '../../../persistence/redis/redis.service';
import { RedisPickupCodes } from '../../shared/pickup-codes/redis-pickup-codes';
import { ClaimsSharedModule } from '../claims-shared/claims-shared.module';
import { ClaimPaymentsUseCases } from './application/claim-payments.use-cases';
import {
  CLAIM_PICKUP_CODES,
  PickupCodeUseCases,
} from './application/pickup-code.use-cases';
import { RemindUncollectedUseCase } from './application/remind-uncollected.use-case';
import { UNCOLLECTED_CLAIMS } from './application/uncollected-claims.port';
import { PrismaUncollectedClaims } from './infrastructure/prisma-uncollected-claims';
import { RemindUncollectedTimer } from './infrastructure/remind-uncollected.timer';

/** From the ready ring until its owner has it: the fee, the code of the pickup and the reminders. */
@Module({
  imports: [ClaimsSharedModule, RedisModule],
  providers: [
    ClaimPaymentsUseCases,
    PickupCodeUseCases,
    RemindUncollectedUseCase,
    RemindUncollectedTimer,
    {
      provide: CLAIM_PICKUP_CODES,
      inject: [RedisService],
      useFactory: (redis: RedisService) =>
        new RedisPickupCodes(redis, {
          name: 'claim',
          unavailable: CLAIM_REASONS.PICKUP_CODE_UNAVAILABLE,
        }),
    },
    { provide: UNCOLLECTED_CLAIMS, useClass: PrismaUncollectedClaims },
  ],
  exports: [ClaimPaymentsUseCases, PickupCodeUseCases],
})
export class ClaimsHandoverModule {}
