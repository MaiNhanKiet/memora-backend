import { SystemConfigurationsModule } from '../../shared/system-configurations/system-configurations.module';
import { Module } from '@nestjs/common';
import { ObjectStorageModule } from '../../shared/object-storage/object-storage.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import { AppointmentsModule } from '../appointments/appointments.module';
import {
  DELIVERY_REPOSITORY,
  DELIVERY_STAFF_AUTHORIZATION,
} from './application/delivery.repository';
import { DeliveryUseCases } from './application/delivery.use-cases';
import { DELIVERY_TRIP_REPOSITORY } from './application/delivery-trip.repository';
import { DeliveryTripUseCases } from './application/delivery-trip.use-cases';
import { DeliveryQrSigner } from './application/delivery-qr-signer';
import { FinalQcModule } from '../../production/final-qc/final-qc.module';
import { DELIVERY_HANDOVER } from './application/delivery-handover.repository';
import { DeliveryHandoverUseCases } from './application/delivery-handover.use-cases';
import { PrismaDeliveryHandoverRepository } from './infrastructure/prisma-delivery-handover.repository';
import { IamDeliveryQrOtpAdapter } from './infrastructure/iam-delivery-qr-otp.adapter';
import { DELIVERY_QR_OTP } from './application/delivery-qr-otp.port';
import { GrpcIamDeliveryStaffAuthorization } from './infrastructure/iam-delivery-staff-authorization.adapter';
import { PrismaDeliveryRepository } from './infrastructure/prisma-delivery.repository';
import { PrismaDeliveryTripRepository } from './infrastructure/prisma-delivery-trip.repository';
import { DeliveryGrpcController } from './presentation/delivery.grpc.controller';
import { DeliveryTripGrpcController } from './presentation/delivery-trip.grpc.controller';
import { BookingClockModule } from '../shared/booking-clock/booking-clock.module';
import { DELIVERY_UNSCHEDULE } from './application/delivery-unschedule.repository';
import { UnscheduleDeliveryUseCase } from './application/unschedule-delivery.use-case';
import { PrismaDeliveryUnscheduleRepository } from './infrastructure/prisma-delivery-unschedule.repository';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import { REDELIVERY_FEES } from './application/redelivery-fees.port';
import { CommerceRedeliveryFeesClient } from './infrastructure/commerce-redelivery-fees.adapter';

@Module({
  imports: [
    AppointmentsModule,
    ObjectStorageModule,
    OrderMilestonesModule,
    IamGrpcModule,
    // Plan A4: capacity ratio, redelivery fee, route departure.
    SystemConfigurationsModule,
    FinalQcModule,
    // B11: handover, the switch to Store pickup and a Store unschedule move the 30-day clock.
    BookingClockModule,
    // Pricing rules: REDELIVERY_FEE from Commerce GetActiveFee.
    CommerceGrpcModule,
  ],
  controllers: [DeliveryGrpcController, DeliveryTripGrpcController],
  providers: [
    DeliveryUseCases,
    DeliveryTripUseCases,
    DeliveryQrSigner,
    DeliveryHandoverUseCases,
    { provide: DELIVERY_HANDOVER, useClass: PrismaDeliveryHandoverRepository },
    { provide: DELIVERY_QR_OTP, useClass: IamDeliveryQrOtpAdapter },
    { provide: REDELIVERY_FEES, useClass: CommerceRedeliveryFeesClient },
    {
      provide: DELIVERY_TRIP_REPOSITORY,
      useClass: PrismaDeliveryTripRepository,
    },
    { provide: DELIVERY_REPOSITORY, useClass: PrismaDeliveryRepository },
    {
      provide: DELIVERY_STAFF_AUTHORIZATION,
      useClass: GrpcIamDeliveryStaffAuthorization,
    },
    // B5: Manager unschedules a booking whose trip is not released.
    UnscheduleDeliveryUseCase,
    {
      provide: DELIVERY_UNSCHEDULE,
      useClass: PrismaDeliveryUnscheduleRepository,
    },
  ],
  exports: [DeliveryHandoverUseCases, DELIVERY_QR_OTP],
})
export class DeliveryModule {}
