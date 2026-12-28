import { Module } from '@nestjs/common';
import { SCHEDULED_DELIVERIES } from './application/scheduled-deliveries.port';
import { PrismaScheduledDeliveries } from './infrastructure/prisma-scheduled-deliveries.repository';

/**
 * Exports the delivery bookings port (B4/B5) on its own, without AppointmentsModule, so the
 * after-sales holiday calendar can report affected deliveries while AppointmentsModule reads the
 * holidays: no circular module import.
 */
@Module({
  providers: [
    { provide: SCHEDULED_DELIVERIES, useClass: PrismaScheduledDeliveries },
  ],
  exports: [SCHEDULED_DELIVERIES],
})
export class ScheduledDeliveriesModule {}
