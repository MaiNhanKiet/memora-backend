import { Module } from '@nestjs/common';
import { DeliveryNotices } from '../../shared/deliveries/delivery-notices';
import { BalancesModule } from '../balances/balances.module';
import { DepositsModule } from '../deposits/deposits.module';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { CancelOrderUseCase } from './application/cancel-order.use-case';
import { PAID_ORDERS } from './application/paid-orders.port';
import { PrismaPaidOrders } from './infrastructure/prisma-paid-orders';
import { CancellationGrpcController } from './presentation/cancellation.grpc.controller';

/** The shop cancels an order, before or after the deposit. */
@Module({
  imports: [OrderingSharedModule, DepositsModule, BalancesModule],
  controllers: [CancellationGrpcController],
  providers: [
    CancelOrderUseCase,
    DeliveryNotices,
    { provide: PAID_ORDERS, useClass: PrismaPaidOrders },
  ],
})
export class CancellationModule {}
