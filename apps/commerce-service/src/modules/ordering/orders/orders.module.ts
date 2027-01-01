import { Module } from '@nestjs/common';
import { BalancesModule } from '../balances/balances.module';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { BuyerOrdersUseCases } from './application/buyer-orders.use-cases';
import { ChangeFulfillmentUseCase } from './application/change-fulfillment.use-case';
import { DropEngravingUseCase } from './application/drop-engraving.use-case';
import { EnableRingMemoryUseCase } from './application/enable-ring-memory.use-case';
import { ENGRAVING_DROP_REPOSITORY } from './application/engraving-drop.repository';
import { FULFILLMENT_REPOSITORY } from './application/fulfillment.repository';
import { ORDER_QUERIES } from './application/order-queries.port';
import { RING_MEMORY_REPOSITORY } from './application/ring-memory.repository';
import { StaffOrdersUseCases } from './application/staff-orders.use-cases';
import { PrismaEngravingDropRepository } from './infrastructure/prisma-engraving-drop.repository';
import { PrismaFulfillmentRepository } from './infrastructure/prisma-fulfillment.repository';
import { PrismaOrderQueries } from './infrastructure/prisma-order-queries';
import { PrismaRingMemoryRepository } from './infrastructure/prisma-ring-memory.repository';
import { OrderGrpcController } from './presentation/order.grpc.controller';

/** Orders as their buyer and the staff see them. */
@Module({
  imports: [OrderingSharedModule, BalancesModule],
  controllers: [OrderGrpcController],
  providers: [
    BuyerOrdersUseCases,
    StaffOrdersUseCases,
    ChangeFulfillmentUseCase,
    DropEngravingUseCase,
    EnableRingMemoryUseCase,
    { provide: ORDER_QUERIES, useClass: PrismaOrderQueries },
    { provide: FULFILLMENT_REPOSITORY, useClass: PrismaFulfillmentRepository },
    { provide: RING_MEMORY_REPOSITORY, useClass: PrismaRingMemoryRepository },
    {
      provide: ENGRAVING_DROP_REPOSITORY,
      useClass: PrismaEngravingDropRepository,
    },
  ],
})
export class OrdersModule {}
