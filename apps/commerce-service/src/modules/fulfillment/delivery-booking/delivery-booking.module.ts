import { Module } from '@nestjs/common';
import { DeliveryNotices } from '../../shared/deliveries/delivery-notices';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { RoadsModule } from '../../shared/roads/roads.module';
import { DELIVERY_BOOKING_REPOSITORY } from './application/delivery-booking.repository';
import { DeliveryBookingUseCases } from './application/delivery-booking.use-cases';
import { PrismaDeliveryBookingRepository } from './infrastructure/prisma-delivery-booking.repository';
import { DeliveryBookingGrpcController } from './presentation/delivery-booking.grpc.controller';

/** A customer picks the day and the shift of a delivery. */
@Module({
  imports: [ExperienceGrpcModule, IamGrpcModule, RoadsModule],
  controllers: [DeliveryBookingGrpcController],
  providers: [
    DeliveryBookingUseCases,
    DeliveryNotices,
    {
      provide: DELIVERY_BOOKING_REPOSITORY,
      useClass: PrismaDeliveryBookingRepository,
    },
  ],
})
export class DeliveryBookingModule {}
