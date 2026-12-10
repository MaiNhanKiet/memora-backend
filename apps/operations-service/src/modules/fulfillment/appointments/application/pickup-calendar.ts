import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BUSINESS_HOLIDAYS,
  type BusinessHolidays,
} from '../../../after-sales/claim-sla/application/business-holidays.port';

const DAY = 86_400_000;
const HCMC_OFFSET = 7 * 60 * 60_000;

/** B7 (BA decision 2026-12-10): a Store pickup date cannot be a business holiday (400). */
export const PICKUP_DATE_NOT_AVAILABLE = 'PICKUP_DATE_NOT_AVAILABLE';

@Injectable()
export class PickupCalendar {
  constructor(
    private readonly config: ConfigService,
    @Inject(BUSINESS_HOLIDAYS) private readonly holidays: BusinessHolidays,
  ) {}

  localDay(now = new Date()): string {
    return new Date(now.getTime() + HCMC_OFFSET).toISOString().slice(0, 10);
  }

  closeOf(day: string): Date {
    const close =
      this.config.get<string>('operations.pickupStoreCloseTime') ?? '18:00';
    return new Date(day + 'T' + close + ':00+07:00');
  }

  storeHasClosed(now = new Date()): boolean {
    return now >= this.closeOf(this.localDay(now));
  }

  /** True when `date` (`YYYY-MM-DD`) is on the business holiday calendar the home delivery also uses. */
  async isHoliday(date: string): Promise<boolean> {
    return (await this.holidays.listBetween(date, date)).length > 0;
  }

  /** Open Store pickup days: Store weekdays within 30 days, without business holidays. */
  async pickupDates(now = new Date()): Promise<string[]> {
    const days =
      this.config.get<string>('operations.pickupStoreDays') ?? '1,2,3,4,5,6';
    const allowed = new Set(days.split(',').map(Number));
    const localMidnight = Date.parse(this.localDay(now));
    const dates: string[] = [];
    for (
      let offset = this.storeHasClosed(now) ? 1 : 0;
      offset <= 30;
      offset++
    ) {
      const day = new Date(localMidnight + offset * DAY);
      if (allowed.has(day.getUTCDay()))
        dates.push(day.toISOString().slice(0, 10));
    }
    if (!dates.length) return dates;
    const holidays = new Set(
      await this.holidays.listBetween(dates[0], dates[dates.length - 1]),
    );
    return dates.filter((date) => !holidays.has(date));
  }
}
