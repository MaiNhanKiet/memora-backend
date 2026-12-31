import { Module } from '@nestjs/common';
import { BalancesModule } from '../balances/balances.module';
import { ClaimFeesModule } from '../claim-fees/claim-fees.module';
import { OrderDocumentsModule } from '../order-documents/order-documents.module';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { DepositNotices } from './application/deposit-notices';
import { DepositSettlement } from './application/deposit-settlement';
import { DEPOSIT_REPOSITORY } from './application/deposit.repository';
import { DepositUseCases } from './application/deposit.use-cases';
import { ExpireDepositsUseCase } from './application/expire-deposits.use-case';
import { DepositExpiryTimer } from './infrastructure/deposit-expiry.timer';
import { PrismaDepositRepository } from './infrastructure/prisma-deposit.repository';
import { DepositGrpcController } from './presentation/deposit.grpc.controller';

/** The deposit: paid, expired or cancelled, and what each of them does to the order. */
@Module({
  imports: [
    OrderingSharedModule,
    OrderDocumentsModule,
    BalancesModule,
    ClaimFeesModule,
  ],
  controllers: [DepositGrpcController],
  providers: [
    DepositUseCases,
    DepositSettlement,
    DepositNotices,
    ExpireDepositsUseCase,
    DepositExpiryTimer,
    { provide: DEPOSIT_REPOSITORY, useClass: PrismaDepositRepository },
  ],
  exports: [DepositSettlement],
})
export class DepositsModule {}
