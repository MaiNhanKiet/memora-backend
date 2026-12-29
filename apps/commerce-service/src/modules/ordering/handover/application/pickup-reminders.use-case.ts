import { Inject, Injectable } from '@nestjs/common';
import { PlatformSettings } from '../../../shared/experience-grpc/platform-settings';
import {
  DAY_MS,
  dueReminder,
  FIRST_REMINDER_DAYS,
  STALE_DAYS,
} from '../../../shared/reminder-days';
import { HandoverNotices } from './handover-notices';
import {
  HANDOVER_REPOSITORY,
  type HandoverRepository,
} from './handover.repository';

const PAGE = 100;

/** Rings nobody fetches: the customer is asked again, then the Manager is told. Nothing is cancelled. */
@Injectable()
export class PickupRemindersUseCase {
  constructor(
    @Inject(HANDOVER_REPOSITORY) private readonly orders: HandoverRepository,
    private readonly settings: PlatformSettings,
    private readonly notices: HandoverNotices,
  ) {}

  async run(now: Date): Promise<void> {
    const inStoreBy = new Date(now.getTime() - FIRST_REMINDER_DAYS * DAY_MS);
    const maxFailures = await this.settings.get(
      'delivery_max_customer_failures',
    );
    let afterId: string | undefined;
    do {
      const page = await this.orders.listWaiting({
        inStoreBy,
        maxFailures,
        limit: PAGE,
        afterId,
      });
      for (const order of page) {
        const step = dueReminder(order, now);
        if (step === undefined) continue;
        if (step === STALE_DAYS) this.notices.stale(order, step);
        else this.notices.remind(order, step);
      }
      afterId = page.length === PAGE ? page.at(-1)?.orderId : undefined;
    } while (afterId !== undefined);
  }
}
