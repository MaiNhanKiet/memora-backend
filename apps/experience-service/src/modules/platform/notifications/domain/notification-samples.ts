import type { NotificationType } from '@app/contracts';
import {
  noticeText,
  sendsEmail,
  truncate,
  type NotificationDraft,
} from './notification-request';

/** One value for every variable of the catalog. The link opens the home page: no order exists. */
const SAMPLE_VARIABLES: Readonly<Record<string, string>> = {
  actionPath: '/',
  amount: '640.000đ',
  claimNo: 'CLM-000123',
  decision: 'PROPOSED',
  deliveryDate: '31/12/2026',
  deliverySession: 'sáng',
  designName: 'Nhẫn Trái tim',
  dueAt: '17:00 31/12/2026',
  escalationNote: 'Bước này đã quá hạn hai ngày làm việc.',
  estimatedArrival: '15:30',
  expectedDate: '08/01/2027',
  extendedUntil: '15/01/2027',
  feeAmount: '344.000đ',
  holdDeadline: '16:00 30/12/2026',
  invoiceNumber: 'HD-000123',
  milestoneLabel: 'Kiểm tra nhẫn',
  note: 'Đã đổi viên đá khác.',
  orderCode: 'MEM-000123',
  orderCount: '2',
  paidAmount: '640.000đ',
  partName: 'CZ tròn 5 mm',
  parts: '2 × CZ tròn 5 mm',
  paymentLabel: 'tiền cọc',
  price: '3.850.000đ',
  remainingAmount: '640.000đ',
  reminderDay: '3',
  result: 'QUOTED',
  ringLabel: 'Solitaire A',
  situation: 'DATE_KNOWN',
  solution: 'chỉnh size nhẫn',
  task: 'CONFIRM',
  timeWindow: '14:00 - 16:00',
  tripDate: '31/12/2026',
  validUntil: '31/12/2026',
  versionNo: '2',
  waitingDays: '30',
  warrantyUntil: '31/12/2027',
  workOrderNo: 'WO-000123',
};

/** Samples that differ for one type. */
const SAMPLE_OVERRIDES: Partial<
  Record<NotificationType, Readonly<Record<string, string>>>
> = {
  DELIVERY_SAME_DAY_RESULT: { result: 'APPROVED' },
  WORK_ORDER_WITHDRAWN: { cause: 'REASSIGNED' },
};

function sampleVariables(
  type: NotificationType,
): Readonly<Record<string, string>> {
  return { ...SAMPLE_VARIABLES, ...SAMPLE_OVERRIDES[type] };
}

export function sampleSendsEmail(type: NotificationType): boolean {
  return sendsEmail(type, sampleVariables(type));
}

/** A notice that nobody can take for a real one. No email yet. */
export function sampleDraft(
  type: NotificationType,
  eventKey: string,
): NotificationDraft {
  const { title, body, facts } = noticeText(type, sampleVariables(type));
  return {
    eventKey,
    notificationType: type,
    title: truncate(`[Thử] ${title}`),
    body,
    ...(facts && { facts }),
    actionPath: SAMPLE_VARIABLES.actionPath,
    emailStatus: 'NONE',
  };
}
