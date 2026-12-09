import { Module } from '@nestjs/common';
import { BUSINESS_HOLIDAYS } from './application/business-holidays.port';
import { PrismaBusinessHolidays } from './infrastructure/prisma-business-holidays.repository';

/**
 * Exports the business holiday calendar port (B4) on its own, without the claim SLA module,
 * so fulfillment can read holidays while ClaimSlaModule reads fulfillment's delivery bookings
 * without a circular module import.
 */
@Module({
  providers: [{ provide: BUSINESS_HOLIDAYS, useClass: PrismaBusinessHolidays }],
  exports: [BUSINESS_HOLIDAYS],
})
export class BusinessHolidaysModule {}
