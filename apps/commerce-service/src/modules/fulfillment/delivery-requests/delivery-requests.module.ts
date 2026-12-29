import { Module } from '@nestjs/common';
import { AddressesModule } from '../../shared/addresses/addresses.module';
import { DeliveryNotices } from '../../shared/deliveries/delivery-notices';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { RoadsModule } from '../../shared/roads/roads.module';
import { CUSTOMER_REQUEST_REPOSITORY } from './application/customer-request.repository';
import { CustomerRequestsUseCases } from './application/customer-requests.use-cases';
import { ExpireRequestsUseCase } from './application/expire-requests.use-case';
import { FarAddresses } from './application/far-addresses';
import { OVERDUE_REQUESTS } from './application/overdue-requests.port';
import { RequestNotices } from './application/request-notices';
import { RequestViews } from './application/request-views';
import { STAFF_REQUEST_REPOSITORY } from './application/staff-request.repository';
import { StaffRequestsUseCases } from './application/staff-requests.use-cases';
import { ExpireRequestsTimer } from './infrastructure/expire-requests.timer';
import { PrismaCustomerRequestRepository } from './infrastructure/prisma-customer-request.repository';
import { PrismaOverdueRequests } from './infrastructure/prisma-overdue-requests';
import { PrismaStaffRequestRepository } from './infrastructure/prisma-staff-request.repository';
import { DeliveryRequestGrpcController } from './presentation/delivery-request.grpc.controller';

/** What a customer asks the store for about a delivery, and the answers. */
@Module({
  imports: [ExperienceGrpcModule, IamGrpcModule, AddressesModule, RoadsModule],
  controllers: [DeliveryRequestGrpcController],
  providers: [
    CustomerRequestsUseCases,
    StaffRequestsUseCases,
    ExpireRequestsUseCase,
    ExpireRequestsTimer,
    FarAddresses,
    RequestViews,
    RequestNotices,
    DeliveryNotices,
    {
      provide: CUSTOMER_REQUEST_REPOSITORY,
      useClass: PrismaCustomerRequestRepository,
    },
    {
      provide: STAFF_REQUEST_REPOSITORY,
      useClass: PrismaStaffRequestRepository,
    },
    { provide: OVERDUE_REQUESTS, useClass: PrismaOverdueRequests },
  ],
  exports: [RequestViews, RequestNotices],
})
export class DeliveryRequestsModule {}
