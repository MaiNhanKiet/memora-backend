import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { AdminAllocationsController } from './allocations/controllers/admin-allocations.controller';
import {
  commerceInventoryGrpcClientOptions,
  InventoryGrpcClient,
} from './clients/inventory-grpc.client';
import {
  WorkshopBlanksGrpcClient,
  workshopBlanksGrpcClientOptions,
} from './clients/workshop-blanks-grpc.client';
import { AdminStockController } from './stock/controllers/admin-stock.controller';
import { AdminWorkshopBlanksController } from './workshop-blanks/controllers/admin-workshop-blanks.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([
      commerceInventoryGrpcClientOptions(),
      workshopBlanksGrpcClientOptions(),
    ]),
  ],
  controllers: [
    AdminStockController,
    AdminWorkshopBlanksController,
    AdminAllocationsController,
  ],
  providers: [InventoryGrpcClient, WorkshopBlanksGrpcClient],
})
export class InventoryModule {}
