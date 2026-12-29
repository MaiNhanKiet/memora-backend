import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  WorkOrdersGrpcClient,
  workOrdersGrpcClientOptions,
} from './clients/work-orders-grpc.client';
import { AdminWorkOrdersController } from './work-orders/controllers/admin-work-orders.controller';
import { JewelerWorkController } from './work-orders/controllers/jeweler-work.controller';

@Module({
  imports: [ClientsModule.registerAsync([workOrdersGrpcClientOptions()])],
  controllers: [AdminWorkOrdersController, JewelerWorkController],
  providers: [WorkOrdersGrpcClient],
})
export class ProductionModule {}
