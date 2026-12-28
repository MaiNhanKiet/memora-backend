import { Module } from '@nestjs/common';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { DEPOSIT_CLAIMS } from './application/deposit-claims.port';
import { DepositNotices } from './application/deposit-notices';
import { DepositSettlement } from './application/deposit-settlement';
import { DEPOSIT_REPOSITORY } from './application/deposit.repository';
import { DepositUseCases } from './application/deposit.use-cases';
import { ExpireDepositsUseCase } from './application/expire-deposits.use-case';
import { DepositExpiryTimer } from './infrastructure/deposit-expiry.timer';
import { PrismaDepositRepository } from './infrastructure/prisma-deposit.repository';
import { RedisDepositClaims } from './infrastructure/redis-deposit-claims';
import { DepositGrpcController } from './presentation/deposit.grpc.controller';

/** The deposit: paid, expired or cancelled, and what each of them does to the order. */
@Module({
  imports: [OrderingSharedModule],
  controllers: [DepositGrpcController],
  providers: [
    DepositUseCases,
    DepositSettlement,
    DepositNotices,
    ExpireDepositsUseCase,
    DepositExpiryTimer,
    { provide: DEPOSIT_REPOSITORY, useClass: PrismaDepositRepository },
    { provide: DEPOSIT_CLAIMS, useClass: RedisDepositClaims },
  ],
  exports: [DepositSettlement],
})
export class DepositsModule {}
