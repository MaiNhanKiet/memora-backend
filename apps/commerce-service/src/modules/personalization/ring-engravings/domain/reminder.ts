import type { NoticedOrder } from '../../shared/domain/open-print';

// Section 4 of the Personalization document. Orders that are ready are reminded on the same days.
export {
  DAY_MS,
  dueReminder,
  FIRST_REMINDER_DAYS,
  STALE_DAYS,
} from '../../../shared/reminder-days';

/** A PROCESSING order with an engraving that is not confirmed. */
export interface WaitingOrder extends NoticedOrder {
  /** Otherwise only the choice or the confirmation is missing. */
  readonly isPrintMissing: boolean;
  /** Since the deposit, or since the last thing that happened to its engravings. */
  readonly since: Date;
}
