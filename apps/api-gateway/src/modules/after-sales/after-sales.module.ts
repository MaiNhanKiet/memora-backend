import { Module } from '@nestjs/common';
import { ClientsModule } from '@nestjs/microservices';
import { IamGrpcPermissionResolver } from '../iam/authorization/iam-grpc-permission.resolver';
import { IamClientsModule } from '../iam/clients/iam-clients.module';
import { ClaimsStaffController } from './claims-staff/controllers/claims-staff.controller';
import { RingLookupController } from './claims-staff/controllers/ring-lookup.controller';
import { ClaimsController } from './claims/controllers/claims.controller';
import {
  ClaimsGrpcClient,
  claimsGrpcClientOptions,
} from './clients/claims-grpc.client';
import {
  ClaimsStaffGrpcClient,
  claimsStaffGrpcClientOptions,
} from './clients/claims-staff-grpc.client';
import {
  ServicePricesGrpcClient,
  servicePricesGrpcClientOptions,
} from './clients/service-prices-grpc.client';
import { ManageServicesController } from './services/controllers/manage-services.controller';
import { ServicesController } from './services/controllers/services.controller';

@Module({
  imports: [
    IamClientsModule,
    ClientsModule.registerAsync([
      claimsGrpcClientOptions(),
      claimsStaffGrpcClientOptions(),
      servicePricesGrpcClientOptions(),
    ]),
  ],
  controllers: [
    ClaimsController,
    ClaimsStaffController,
    ManageServicesController,
    RingLookupController,
    ServicesController,
  ],
  providers: [
    ClaimsGrpcClient,
    ClaimsStaffGrpcClient,
    ServicePricesGrpcClient,
    IamGrpcPermissionResolver,
  ],
})
export class AfterSalesModule {}
