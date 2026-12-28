import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import {
  commerceInventoryGrpcClientOptions,
  InventoryGrpcClient,
} from './clients/inventory-grpc.client';
import { AdminStockController } from './stock/controllers/admin-stock.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([commerceInventoryGrpcClientOptions()]),
  ],
  controllers: [AdminStockController],
  providers: [InventoryGrpcClient],
})
export class InventoryModule {}
