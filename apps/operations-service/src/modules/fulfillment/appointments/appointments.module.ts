import { Module } from '@nestjs/common';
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

@Module({
  imports: [FinalQcModule, OrderMilestonesModule, ExperienceGrpcModule],
  providers: [
    PickupAppointmentUseCases,
    PickupCalendar,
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
    PickupCalendar,
    PICKUP_APPOINTMENTS,
    DeliveryAppointmentUseCases,
    DeliveryChangeUseCases,
    DELIVERY_FEASIBILITY,
  ],
})
export class AppointmentsModule {}
