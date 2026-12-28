import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { ClaimQcController } from './claim-qc/controllers/claim-qc.controller';
import {
  ClaimQcGrpcClient,
  claimQcGrpcClientOptions,
} from './clients/claim-qc-grpc.client';
import {
  WorkOrdersGrpcClient,
  workOrdersGrpcClientOptions,
} from './clients/work-orders-grpc.client';
import { AdminWorkOrdersController } from './work-orders/controllers/admin-work-orders.controller';
import { JewelerWorkController } from './work-orders/controllers/jeweler-work.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([
      workOrdersGrpcClientOptions(),
      claimQcGrpcClientOptions(),
    ]),
  ],
  controllers: [
    AdminWorkOrdersController,
    JewelerWorkController,
    ClaimQcController,
  ],
  providers: [WorkOrdersGrpcClient, ClaimQcGrpcClient],
})
export class ProductionModule {}
