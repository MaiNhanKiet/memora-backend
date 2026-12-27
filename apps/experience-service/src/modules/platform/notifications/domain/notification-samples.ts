import type { NotificationType } from '@app/contracts';
import {
  noticeText,
  truncate,
  type NotificationDraft,
} from './notification-request';

/** One value for every variable of the catalog. The link opens the home page: no order exists. */
const SAMPLE_VARIABLES: Readonly<Record<string, string>> = {
  actionPath: '/',
  claimNo: 'CLM-000123',
  deliveryDate: '31/12/2026',
  dueAt: '17:00 31/12/2026',
  escalationNote: 'Bước này đã quá hạn hai ngày làm việc.',
  estimatedArrival: '15:30',
  extendedUntil: '15/01/2027',
  holdDeadline: '16:00 30/12/2026',
  invoiceNumber: 'HD-000123',
  milestoneLabel: 'Kiểm tra nhẫn',
  orderCode: 'MEM-000123',
  orderCount: '2',
  paymentLabel: 'đặt cọc',
  reminderDay: '3',
  ringLabel: 'Solitaire A',
  timeWindow: '14:00 - 16:00',
  tripDate: '31/12/2026',
  waitingDays: '30',
  workOrderNo: 'WO-000123',
};

/** A notice that nobody can take for a real one. No email yet. */
export function sampleDraft(
  type: NotificationType,
  eventKey: string,
): NotificationDraft {
  const { title, body } = noticeText(type, SAMPLE_VARIABLES);
  return {
    eventKey,
    notificationType: type,
    title: truncate(`[Thử] ${title}`),
    body,
    actionPath: SAMPLE_VARIABLES.actionPath,
    emailStatus: 'NONE',
  };
}
