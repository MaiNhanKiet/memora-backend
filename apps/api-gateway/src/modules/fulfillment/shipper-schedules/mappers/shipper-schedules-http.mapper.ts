import type { ShipperSchedule } from '@app/contracts';
import type { ShipperScheduleDto } from '../dto/shipper-schedules.response.dto';

export function toShipperScheduleDto({
  shipperUserId,
  fullName,
  weekly = [],
  days = [],
}: ShipperSchedule): ShipperScheduleDto {
  return {
    shipperUserId,
    fullName,
    weekly: weekly.map(({ effectiveFrom, days: week = [] }) => ({
      effectiveFrom,
      days: week.map(({ weekday, shift }) => ({ weekday, shift })),
    })),
    days: days.map(({ date, weekday, shift, isSpecial, reason }) => ({
      date,
      weekday,
      shift,
      isSpecial: isSpecial ?? false,
      reason: reason ?? null,
    })),
  };
}
