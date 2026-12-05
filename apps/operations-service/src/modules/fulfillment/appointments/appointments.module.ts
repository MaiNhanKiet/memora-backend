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

@Module({
  imports: [FinalQcModule, OrderMilestonesModule, ExperienceGrpcModule],
  providers: [
    PickupAppointmentUseCases,
    PickupCalendar,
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
  exports: [PickupAppointmentUseCases, PickupCalendar, PICKUP_APPOINTMENTS],
})
export class AppointmentsModule {}
