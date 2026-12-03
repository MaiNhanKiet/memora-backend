import { Module } from '@nestjs/common';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import {
  DELIVERY_REPOSITORY,
  DELIVERY_STAFF_AUTHORIZATION,
} from './application/delivery.repository';
import { DeliveryUseCases } from './application/delivery.use-cases';
import { GrpcIamDeliveryStaffAuthorization } from './infrastructure/iam-delivery-staff-authorization.adapter';
import { PrismaDeliveryRepository } from './infrastructure/prisma-delivery.repository';
import { DeliveryGrpcController } from './presentation/delivery.grpc.controller';

@Module({
  imports: [OrderMilestonesModule, IamGrpcModule],
  controllers: [DeliveryGrpcController],
  providers: [
    DeliveryUseCases,
    { provide: DELIVERY_REPOSITORY, useClass: PrismaDeliveryRepository },
    {
      provide: DELIVERY_STAFF_AUTHORIZATION,
      useClass: GrpcIamDeliveryStaffAuthorization,
    },
  ],
})
export class DeliveryModule {}
