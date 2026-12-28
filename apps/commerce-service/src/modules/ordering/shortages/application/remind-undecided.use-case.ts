import { Inject, Injectable } from '@nestjs/common';
import { firstReminderBefore, reminderDue } from '../domain/reminder';
import { ChoiceNotices } from './choice-notices';
import { REMINDER_CLAIMS, type ReminderClaims } from './reminder-claims.port';
import { SHORTAGE_QUERIES, type ShortageQueries } from './shortage.repository';

/** The customer does not choose: they are reminded, then a Manager calls them. Nothing is cancelled. */
@Injectable()
export class RemindUndecidedUseCase {
  constructor(
    @Inject(SHORTAGE_QUERIES) private readonly queries: ShortageQueries,
    @Inject(REMINDER_CLAIMS) private readonly claims: ReminderClaims,
    private readonly notices: ChoiceNotices,
  ) {}

  async run(now: Date): Promise<void> {
    const orders = await this.queries.listUndecided(firstReminderBefore(now));
    for (const order of orders) {
      const reminder = reminderDue(order.answeredAt, now);
      if (!reminder) continue;
      // Another answer of the Manager starts the days again, with other keys.
      const eventKey = `order:${order.orderId}:shortage-reminder:${order.answeredAt.getTime()}:${reminder.days}`;
      if (await this.claims.take(eventKey)) {
        this.notices.remind(order, reminder, eventKey);
      }
    }
  }
}
