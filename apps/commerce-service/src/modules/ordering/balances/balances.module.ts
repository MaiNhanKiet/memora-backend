import { Module } from '@nestjs/common';
import { DeliveryNotices } from '../../shared/deliveries/delivery-notices';
import { OrderDocumentsModule } from '../order-documents/order-documents.module';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { BalanceNotices } from './application/balance-notices';
import { BalanceSettlement } from './application/balance-settlement';
import { BALANCE_REPOSITORY } from './application/balance.repository';
import { BalanceUseCases } from './application/balance.use-cases';
import { ExpireBalancesUseCase } from './application/expire-balances.use-case';
import { BalanceExpiryTimer } from './infrastructure/balance-expiry.timer';
import { PrismaBalanceRepository } from './infrastructure/prisma-balance.repository';
import { BalanceGrpcController } from './presentation/balance.grpc.controller';

/** What is left to pay when the rings are ready, and the delivery day that is held until then. */
@Module({
  imports: [OrderingSharedModule, OrderDocumentsModule],
  controllers: [BalanceGrpcController],
  providers: [
    BalanceUseCases,
    BalanceSettlement,
    BalanceNotices,
    DeliveryNotices,
    ExpireBalancesUseCase,
    BalanceExpiryTimer,
    { provide: BALANCE_REPOSITORY, useClass: PrismaBalanceRepository },
  ],
  exports: [BalanceUseCases, BalanceSettlement],
})
export class BalancesModule {}
