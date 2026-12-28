import { SystemConfigurationsModule } from '../../shared/system-configurations/system-configurations.module';
import { Module } from '@nestjs/common';
import { CommerceGrpcModule } from '../../shared/commerce-grpc/commerce-grpc.module';
import { UNCLAIMED_CASES } from './application/unclaimed-case.repository';
import { UnclaimedCaseUseCases } from './application/unclaimed-case.use-cases';
import { UNCLAIMED_ORDER_CANCELLATION } from './application/unclaimed-order-cancellation.port';
import { CommerceUnclaimedOrderCancellationClient } from './infrastructure/commerce-unclaimed-order-cancellation.adapter';
import { PrismaUnclaimedCaseRepository } from './infrastructure/prisma-unclaimed-case.repository';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { PICKUP_NOTIFICATIONS } from './application/pickup-notification.repository';
import { PICKUP_NOTIFICATION_DELIVERY } from './application/pickup-notification-delivery.port';
import { ProcessPickupNotificationUseCase } from './application/process-pickup-notification.use-case';
import { PickupNotificationWorker } from './infrastructure/pickup-notification.worker';
import { PrismaPickupNotificationRepository } from './infrastructure/prisma-pickup-notification.repository';
import { ExperiencePickupNotificationDelivery } from './infrastructure/experience-pickup-notification.adapter';
import { FinalQcModule } from '../../production/final-qc/final-qc.module';
import { OrderMilestonesModule } from '../../shared/order-milestones/order-milestones.module';
import { PICKUP_APPOINTMENTS } from './application/pickup-appointment.repository';
import { PickupAppointmentUseCases } from './application/pickup-appointment.use-cases';
import { PickupCalendar } from './application/pickup-calendar';
import { PrismaPickupAppointmentRepository } from './infrastructure/prisma-pickup-appointment.repository';
import { DELIVERY_APPOINTMENTS } from './application/delivery-appointment.repository';
import { DeliveryAppointmentUseCases } from './application/delivery-appointment.use-cases';
import { DELIVERY_FEASIBILITY } from './application/delivery-feasibility.port';
import { OsrmDeliveryFeasibility } from './infrastructure/osrm-delivery-feasibility.adapter';
import { PrismaDeliveryAppointmentRepository } from './infrastructure/prisma-delivery-appointment.repository';
import {
  DELIVERY_CHANGES,
  DeliveryChangeUseCases,
} from './application/delivery-change.use-cases';
import { PrismaDeliveryChangeRepository } from './infrastructure/prisma-delivery-change.repository';
import { BusinessHolidaysModule } from '../../after-sales/claim-sla/business-holidays.module';
import { BookingClockModule } from '../shared/booking-clock/booking-clock.module';

@Module({
  imports: [
    FinalQcModule,
    OrderMilestonesModule,
    ExperienceGrpcModule,
    // Plan A4: central configurations (hold, cutoff, window, route, Manager email).
    SystemConfigurationsModule,
    CommerceGrpcModule,
    // B4: delivery dates skip the business holidays of the claim SLA calendar.
    BusinessHolidaysModule,
    // B11: bookings, releases and the QC email move the 30-day clock.
    BookingClockModule,
  ],
  providers: [
    PickupAppointmentUseCases,
    PickupCalendar,
    UnclaimedCaseUseCases,
    { provide: UNCLAIMED_CASES, useClass: PrismaUnclaimedCaseRepository },
    {
      provide: UNCLAIMED_ORDER_CANCELLATION,
      useClass: CommerceUnclaimedOrderCancellationClient,
    },
    DeliveryAppointmentUseCases,
    DeliveryChangeUseCases,
    { provide: DELIVERY_CHANGES, useClass: PrismaDeliveryChangeRepository },
    {
      provide: DELIVERY_APPOINTMENTS,
      useClass: PrismaDeliveryAppointmentRepository,
    },
    {
      provide: DELIVERY_FEASIBILITY,
      useClass: OsrmDeliveryFeasibility,
    },
    ProcessPickupNotificationUseCase,
    PickupNotificationWorker,
    {
      provide: PICKUP_NOTIFICATIONS,
      useClass: PrismaPickupNotificationRepository,
    },
    {
      provide: PICKUP_NOTIFICATION_DELIVERY,
      useClass: ExperiencePickupNotificationDelivery,
    },
    {
      provide: PICKUP_APPOINTMENTS,
      useClass: PrismaPickupAppointmentRepository,
    },
  ],
  exports: [
    PickupAppointmentUseCases,
    UnclaimedCaseUseCases,
    PickupCalendar,
    PICKUP_APPOINTMENTS,
    DeliveryAppointmentUseCases,
    DeliveryChangeUseCases,
    DELIVERY_FEASIBILITY,
  ],
})
export class AppointmentsModule {}
