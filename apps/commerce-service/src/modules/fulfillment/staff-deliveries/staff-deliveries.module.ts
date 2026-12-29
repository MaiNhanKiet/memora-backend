import { Module } from '@nestjs/common';
import { DeliveryNotices } from '../../shared/deliveries/delivery-notices';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { HandoverCodesModule } from '../handover-codes/handover-codes.module';
import { StaffDeliveriesUseCases } from './application/staff-deliveries.use-cases';
import { STAFF_DELIVERY_REPOSITORY } from './application/staff-delivery.repository';
import { PrismaStaffDeliveryRepository } from './infrastructure/prisma-staff-delivery.repository';
import { StaffDeliveryGrpcController } from './presentation/staff-delivery.grpc.controller';

/** Every delivery of the shop: the days it cannot keep, new codes, rings that come back. */
@Module({
  imports: [ExperienceGrpcModule, HandoverCodesModule],
  controllers: [StaffDeliveryGrpcController],
  providers: [
    StaffDeliveriesUseCases,
    DeliveryNotices,
    {
      provide: STAFF_DELIVERY_REPOSITORY,
      useClass: PrismaStaffDeliveryRepository,
    },
  ],
})
export class StaffDeliveriesModule {}
