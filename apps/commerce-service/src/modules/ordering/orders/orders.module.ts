import { Module } from '@nestjs/common';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { BuyerOrdersUseCases } from './application/buyer-orders.use-cases';
import { FULFILLMENT_REPOSITORY } from './application/fulfillment.repository';
import { ORDER_QUERIES } from './application/order-queries.port';
import { StaffOrdersUseCases } from './application/staff-orders.use-cases';
import { PrismaFulfillmentRepository } from './infrastructure/prisma-fulfillment.repository';
import { PrismaOrderQueries } from './infrastructure/prisma-order-queries';
import { OrderGrpcController } from './presentation/order.grpc.controller';

/** Orders as their buyer and the staff see them. */
@Module({
  imports: [OrderingSharedModule],
  controllers: [OrderGrpcController],
  providers: [
    BuyerOrdersUseCases,
    StaffOrdersUseCases,
    { provide: ORDER_QUERIES, useClass: PrismaOrderQueries },
    { provide: FULFILLMENT_REPOSITORY, useClass: PrismaFulfillmentRepository },
  ],
})
export class OrdersModule {}
