import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { AFTER_SALES_PACKAGE } from '@app/contracts';
import { domainGrpcClientOptions } from '../../common/grpc/domain-grpc';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import {
  AFTER_SALES_GRPC_CLIENT,
  ClaimsGrpcClient,
} from './clients/claims-grpc.client';
import { ClaimsController } from './claims/controllers/claims.controller';
import { ClaimSlaController } from './claims/controllers/claim-sla.controller';
import { MaintenanceController } from './maintenance/controllers/maintenance.controller';
import { ClaimOwnerAccessService } from './claims/services/claim-owner-access.service';
import { ClaimQueueAccessService } from './claims/services/claim-queue-access.service';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      domainGrpcClientOptions({
        name: AFTER_SALES_GRPC_CLIENT,
        urlConfigKey: 'apiGateway.operationsGrpcUrl',
        protoPackage: AFTER_SALES_PACKAGE,
        protoFile: 'operations/v1/after-sales.proto',
        optional: true,
      }),
    ]),
  ],
  controllers: [ClaimsController, ClaimSlaController, MaintenanceController],
  providers: [
    ClaimsGrpcClient,
    ClaimQueueAccessService,
    ClaimOwnerAccessService,
    IamGrpcPermissionResolver,
  ],
})
export class AfterSalesModule {}
