import type { NotificationType } from '@app/contracts';
import {
  NotificationDomainError,
  NotificationReason,
} from './notification-domain.error';

export const NOTIFICATION_SUBJECT_MAX_LENGTH = 200;
export const NOTIFICATION_ACTION_PATH_MAX_LENGTH = 500;
export const REMINDER_DAYS = ['3', '7', '14'] as const;

/** Relative path only: starts with one `/`, no scheme, no backslash, no whitespace. */
const ACTION_PATH_PATTERN = /^\/(?!\/)[A-Za-z0-9\-._~%/?#=&:@+,;]*$/;

export interface RenderedNotification {
  /** Stored in `title` (at most 200 chars). */
  readonly subject: string;
  /** Plain text, stored in `body`. */
  readonly body: string;
}

interface TemplateDefinition {
  /** Variables that must be present and non-empty. `actionPath` makes the template link. */
  readonly required: readonly string[];
  readonly subject: (v: Record<string, string>) => string;
  /** Lines of the body between the greeting and the link/footer. */
  readonly lines: (v: Record<string, string>) => readonly string[];
}

const TEMPLATES: Readonly<Record<NotificationType, TemplateDefinition>> = {
  QC_PASSED_READY_TO_SCHEDULE: {
    required: ['orderCode', 'ringLabel', 'actionPath'],
    subject: (v) =>
      `MEMORA - Đơn ${v.orderCode} đã đạt kiểm định, sẵn sàng hẹn giao`,
    lines: (v) => [
      `Nhẫn ${v.ringLabel} của đơn ${v.orderCode} đã đạt kiểm định chất lượng.`,
      'Bạn có thể chọn lịch nhận nhẫn tại liên kết bên dưới.',
    ],
  },
  FINAL_INVOICE_ISSUED: {
    required: ['orderCode', 'invoiceNumber', 'actionPath'],
    subject: (v) =>
      `MEMORA - Hóa đơn cuối ${v.invoiceNumber} của đơn ${v.orderCode}`,
    lines: (v) => [
      `Hóa đơn cuối ${v.invoiceNumber} của đơn ${v.orderCode} đã được phát hành.`,
      'Bạn có thể xem và thanh toán tại liên kết bên dưới.',
    ],
  },
  UNCLAIMED_REMINDER: {
    required: ['orderCode', 'ringLabel', 'reminderDay', 'actionPath'],
    subject: (v) =>
      `MEMORA - Nhắc nhận nhẫn đơn ${v.orderCode} (ngày ${v.reminderDay})`,
    lines: (v) => [
      `Nhẫn ${v.ringLabel} của đơn ${v.orderCode} vẫn đang chờ bạn đến nhận (nhắc lần ngày ${v.reminderDay}).`,
      'Vui lòng chọn lịch nhận nhẫn tại liên kết bên dưới.',
    ],
  },
  UNCLAIMED_MANAGER_REVIEW: {
    required: ['orderCode', 'ringLabel', 'actionPath'],
    subject: (v) =>
      `MEMORA - Đơn ${v.orderCode} quá hạn nhận, cần quản lý xem xét`,
    lines: (v) => [
      `Nhẫn ${v.ringLabel} của đơn ${v.orderCode} chưa được nhận sau các lần nhắc.`,
      'Vui lòng xem xét xử lý tại liên kết bên dưới.',
    ],
  },
  DELIVERY_REMINDER_D3: {
    required: ['orderCode', 'deliveryDate', 'timeWindow'],
    subject: (v) =>
      `MEMORA - Nhắc lịch nhận nhẫn đơn ${v.orderCode} (còn 3 ngày)`,
    lines: (v) => [
      `Lịch nhận nhẫn của đơn ${v.orderCode} là ${v.deliveryDate}, khung giờ ${v.timeWindow}.`,
      'Còn 3 ngày nữa đến lịch hẹn.',
    ],
  },
  DELIVERY_REMINDER_D1: {
    required: ['orderCode', 'deliveryDate', 'timeWindow'],
    subject: (v) =>
      `MEMORA - Nhắc lịch nhận nhẫn đơn ${v.orderCode} (ngày mai)`,
    lines: (v) => [
      `Lịch nhận nhẫn của đơn ${v.orderCode} là ${v.deliveryDate}, khung giờ ${v.timeWindow}.`,
      'Lịch hẹn diễn ra vào ngày mai.',
    ],
  },
  DELIVERY_FAILED: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Giao nhẫn đơn ${v.orderCode} chưa thành công`,
    lines: (v) => [
      `Lần giao nhẫn của đơn ${v.orderCode} chưa thành công.`,
      'Vui lòng chọn lại lịch tại liên kết bên dưới.',
    ],
  },
  CLAIM_SERVICE_READY: {
    required: ['orderCode', 'actionPath'],
    subject: () => 'MEMORA - Nhẫn hậu mãi đã sẵn sàng nhận',
    lines: (v) => [
      'Nhẫn hậu mãi của đơn ' +
        v.orderCode +
        ' đã qua kiểm tra và có thể nhận tại cửa hàng.',
    ],
  },
  CLAIM_PICKUP_REMINDER: {
    required: ['orderCode', 'reminderDay', 'actionPath'],
    subject: (v) =>
      'MEMORA - Nhắc nhận nhẫn sau hậu mãi (ngày ' + v.reminderDay + ')',
    lines: (v) => [
      'Nhẫn hậu mãi của đơn ' + v.orderCode + ' vẫn đang chờ bạn tại cửa hàng.',
    ],
  },
  CLAIM_PICKUP_MANAGER_REVIEW: {
    required: ['orderCode', 'actionPath'],
    subject: () => 'MEMORA - Cần xem xét nhẫn hậu mãi chưa nhận',
    lines: (v) => [
      'Nhẫn hậu mãi của đơn ' + v.orderCode + ' chưa được nhận sau 30 ngày.',
    ],
  },
  MEMORY_INVITATION: {
    required: ['inviterName', 'ringLabel', 'actionPath'],
    subject: (v) =>
      `MEMORA - ${v.inviterName} mời bạn xem kỷ niệm ${v.ringLabel}`,
    lines: (v) => [
      `${v.inviterName} mời bạn xem kỷ niệm của nhẫn ${v.ringLabel}.`,
      'Mở liên kết bên dưới để xem.',
    ],
  },
};

export function templateRequiredVariables(
  type: NotificationType,
): readonly string[] {
  return TEMPLATES[type].required;
}

export function isRelativeActionPath(value: string): boolean {
  return (
    value.length <= NOTIFICATION_ACTION_PATH_MAX_LENGTH &&
    ACTION_PATH_PATTERN.test(value)
  );
}

/**
 * Renders subject and plain-text body. Throws NotificationDomainError for a missing or invalid
 * variable (INVALID) or for a link template without a configured web base URL (PRECONDITION).
 */
export function renderNotification(
  type: NotificationType,
  variables: Readonly<Record<string, string>>,
  webBaseUrl: string | undefined,
): RenderedNotification {
  const template = TEMPLATES[type];
  for (const key of template.required) {
    const value = variables[key];
    if (value === undefined || value.trim() === '') {
      throw new NotificationDomainError(
        'INVALID',
        NotificationReason.MISSING_VARIABLE,
      );
    }
  }
  const reminderDay = variables.reminderDay;
  if (
    template.required.includes('reminderDay') &&
    !(REMINDER_DAYS as readonly string[]).includes(reminderDay ?? '')
  ) {
    throw new NotificationDomainError(
      'INVALID',
      NotificationReason.INVALID_VARIABLE,
    );
  }

  const lines = [...template.lines(variables)];
  if (template.required.includes('actionPath')) {
    const path = variables.actionPath ?? '';
    if (!isRelativeActionPath(path)) {
      throw new NotificationDomainError(
        'INVALID',
        NotificationReason.INVALID_ACTION_PATH,
      );
    }
    if (webBaseUrl === undefined) {
      throw new NotificationDomainError(
        'PRECONDITION',
        NotificationReason.LINK_NOT_CONFIGURED,
      );
    }
    lines.push('', `${webBaseUrl.replace(/\/+$/, '')}${path}`);
  }

  const body = ['Xin chào,', '', ...lines, '', 'Trân trọng,', 'MEMORA'].join(
    '\n',
  );
  return { subject: truncateSubject(template.subject(variables)), body };
}

function truncateSubject(subject: string): string {
  return subject.length <= NOTIFICATION_SUBJECT_MAX_LENGTH
    ? subject
    : `${subject.slice(0, NOTIFICATION_SUBJECT_MAX_LENGTH - 1)}…`;
}
