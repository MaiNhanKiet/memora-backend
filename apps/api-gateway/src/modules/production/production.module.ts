import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { PRODUCTION_PACKAGE } from '@app/contracts';
import { domainGrpcClientOptions } from '../../common/grpc/domain-grpc';
import {
  PRODUCTION_GRPC_CLIENT,
  FinalQcGrpcClient,
} from './final-qc/clients/final-qc-grpc.client';
import { FinalQcController } from './final-qc/controllers/final-qc.controller';
import { WorkOrdersGrpcClient } from './work-orders/clients/work-orders-grpc.client';
import { WorkOrdersController } from './work-orders/controllers/work-orders.controller';

@Module({
  imports: [
    ClientsModule.registerAsync([
      domainGrpcClientOptions({
        name: PRODUCTION_GRPC_CLIENT,
        urlConfigKey: 'apiGateway.operationsGrpcUrl',
        protoPackage: PRODUCTION_PACKAGE,
        protoFile: 'operations/v1/production.proto',
        optional: true,
      }),
    ]),
  ],
  controllers: [FinalQcController, WorkOrdersController],
  providers: [FinalQcGrpcClient, WorkOrdersGrpcClient],
})
export class ProductionModule {}
