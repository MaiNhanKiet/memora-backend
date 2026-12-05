import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const DAY = 86_400_000;
const HCMC_OFFSET = 7 * 60 * 60_000;

@Injectable()
export class PickupCalendar {
  constructor(private readonly config: ConfigService) {}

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

  pickupDates(now = new Date()): string[] {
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
    return dates;
  }
}
