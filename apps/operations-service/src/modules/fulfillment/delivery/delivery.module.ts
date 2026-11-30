import { Module } from '@nestjs/common';
import { CommerceOrderMilestonesModule } from '../../../grpc/commerce-order-milestones.module';
import {
  DELIVERY_REPOSITORY,
  DELIVERY_STAFF_AUTHORIZATION,
} from './application/delivery.repository';
import { DeliveryUseCases } from './application/delivery.use-cases';
import { GrpcIamDeliveryStaffAuthorization } from './infrastructure/grpc-iam-delivery-staff-authorization';
import { PrismaDeliveryRepository } from './infrastructure/prisma-delivery.repository';
import { DeliveryGrpcController } from './presentation/delivery.grpc.controller';

@Module({
  imports: [CommerceOrderMilestonesModule],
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
