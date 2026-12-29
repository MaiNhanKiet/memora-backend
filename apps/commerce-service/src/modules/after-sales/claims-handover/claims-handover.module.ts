import { Module } from '@nestjs/common';
import { RedisModule } from '../../../persistence/redis/redis.module';
import { ClaimsSharedModule } from '../claims-shared/claims-shared.module';
import { ClaimPaymentsUseCases } from './application/claim-payments.use-cases';
import { PickupCodeUseCases } from './application/pickup-code.use-cases';
import { PICKUP_CODES } from './application/pickup-codes.port';
import { RemindUncollectedUseCase } from './application/remind-uncollected.use-case';
import { UNCOLLECTED_CLAIMS } from './application/uncollected-claims.port';
import { PrismaUncollectedClaims } from './infrastructure/prisma-uncollected-claims';
import { RedisPickupCodes } from './infrastructure/redis-pickup-codes';
import { RemindUncollectedTimer } from './infrastructure/remind-uncollected.timer';

/** From the ready ring until its owner has it: the fee, the code of the pickup and the reminders. */
@Module({
  imports: [ClaimsSharedModule, RedisModule],
  providers: [
    ClaimPaymentsUseCases,
    PickupCodeUseCases,
    RemindUncollectedUseCase,
    RemindUncollectedTimer,
    { provide: PICKUP_CODES, useClass: RedisPickupCodes },
    { provide: UNCOLLECTED_CLAIMS, useClass: PrismaUncollectedClaims },
  ],
  exports: [ClaimPaymentsUseCases, PickupCodeUseCases],
})
export class ClaimsHandoverModule {}
