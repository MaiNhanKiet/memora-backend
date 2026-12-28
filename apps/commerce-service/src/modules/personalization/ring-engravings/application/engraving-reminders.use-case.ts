import { Inject, Injectable } from '@nestjs/common';
import { EngravingNotices } from '../../shared/application/engraving-notices';
import {
  DAY_MS,
  dueReminder,
  FIRST_REMINDER_DAYS,
  STALE_DAYS,
} from '../domain/reminder';
import {
  RING_ENGRAVINGS,
  type RingEngravingRepository,
} from './ring-engravings.port';

const PAGE = 100;

/**
 * Asks again for a print or a confirmation; nothing is ever confirmed or cancelled here. Each step
 * has its own key, and Experience sends one key once: a restart or a second instance adds nothing.
 */
@Injectable()
export class EngravingRemindersUseCase {
  constructor(
    @Inject(RING_ENGRAVINGS)
    private readonly engravings: RingEngravingRepository,
    private readonly notices: EngravingNotices,
  ) {}

  async run(now: Date): Promise<void> {
    const before = new Date(now.getTime() - FIRST_REMINDER_DAYS * DAY_MS);
    let afterId: string | undefined;
    do {
      const page = await this.engravings.listWaiting(before, PAGE, afterId);
      for (const order of page) {
        const step = dueReminder(order, now);
        if (step === undefined) continue;
        const key = `waiting:${order.since.getTime()}:${step}`;
        if (step === STALE_DAYS) this.notices.stale(order, step, key);
        else {
          const task = order.isPrintMissing ? 'FINGERPRINT' : 'CONFIRM';
          this.notices.ask(order, task, key);
        }
      }
      afterId = page.length === PAGE ? page.at(-1)?.orderId : undefined;
    } while (afterId !== undefined);
  }
}
