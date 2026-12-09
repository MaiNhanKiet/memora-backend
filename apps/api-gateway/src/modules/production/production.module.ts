import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { PRODUCTION_PACKAGE } from '@app/contracts';
import { domainGrpcClientOptions } from '../../common/grpc/domain-grpc';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';
import {
  PRODUCTION_GRPC_CLIENT,
  FinalQcGrpcClient,
} from './clients/final-qc-grpc.client';
import { ProductionLockController } from './locks/controllers/production-lock.controller';
import { ProductionLockGrpcClient } from './clients/production-lock-grpc.client';
import {
  ClaimQcController,
  FinalQcController,
} from './final-qc/controllers/final-qc.controller';
import { WorkOrdersGrpcClient } from './clients/work-orders-grpc.client';
import { ProductionSetupGrpcClient } from './clients/production-setup-grpc.client';
import { ProductionPackagesController } from './setup/controllers/production-packages.controller';
import { LaserProfilesController } from './setup/controllers/laser-profiles.controller';
import { ProductionRoutesController } from './setup/controllers/production-routes.controller';
import { ProductionDashboardController } from './setup/controllers/production-dashboard.controller';
import { JewelerSkillsController } from './setup/controllers/jeweler-skills.controller';
import { WorkOrdersController } from './work-orders/controllers/work-orders.controller';
import { WorkOrderAccessService } from './work-orders/services/work-order-access.service';

@Module({
  imports: [
    IamClientsModule,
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
  controllers: [
    ClaimQcController,
    FinalQcController,
    WorkOrdersController,
    ProductionLockController,
    ProductionPackagesController,
    LaserProfilesController,
    ProductionRoutesController,
    ProductionDashboardController,
    JewelerSkillsController,
  ],
  providers: [
    ProductionLockGrpcClient,
    FinalQcGrpcClient,
    WorkOrdersGrpcClient,
    ProductionSetupGrpcClient,
    IamGrpcPermissionResolver,
    WorkOrderAccessService,
  ],
})
export class ProductionModule {}
