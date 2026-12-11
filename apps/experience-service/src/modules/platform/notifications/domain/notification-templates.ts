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
  UNCLAIMED_EXTENSION_REMINDER: {
    required: ['orderCode', 'ringLabel', 'extendedUntil', 'actionPath'],
    subject: (v) =>
      `MEMORA - Nhắc nhận nhẫn đơn ${v.orderCode} trước ngày ${v.extendedUntil}`,
    lines: (v) => [
      `Nhẫn ${v.ringLabel} của đơn ${v.orderCode} đã được gia hạn thời gian chờ nhận đến hết ngày ${v.extendedUntil}.`,
      'Vui lòng chọn lịch và đến nhận nhẫn trước hạn mới tại liên kết bên dưới.',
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
  DELIVERY_DATE_CONFIRMED: {
    required: ['orderCode', 'deliveryDate', 'actionPath'],
    subject: (v) => `MEMORA - Đã giữ lịch giao nhẫn đơn ${v.orderCode}`,
    lines: (v) => [
      `Đơn ${v.orderCode} đã được giữ lịch giao vào ngày ${v.deliveryDate}.`,
      // B2: optional, the hold deadline of the booking.
      ...(v.holdDeadline
        ? [
            `Nếu đơn chưa được thanh toán đủ, vui lòng thanh toán trước ${v.holdDeadline}. Quá hạn này, lịch giao sẽ được nhả và bạn cần chọn lại ngày.`,
          ]
        : []),
      'Bạn có thể xem thông tin người nhận, địa chỉ và hạn thanh toán tại liên kết bên dưới.',
    ],
  },
  DELIVERY_HOLD_REMINDER: {
    required: ['orderCode', 'deliveryDate', 'holdDeadline', 'actionPath'],
    subject: (v) =>
      `MEMORA - Nhắc thanh toán để giữ lịch giao đơn ${v.orderCode}`,
    lines: (v) => [
      `Lịch giao ngày ${v.deliveryDate} của đơn ${v.orderCode} chỉ được giữ đến ${v.holdDeadline}.`,
      'Vui lòng thanh toán đủ trước thời điểm này. Quá hạn, lịch giao sẽ được nhả và bạn cần chọn lại ngày.',
    ],
  },
  DELIVERY_STORE_UNSCHEDULED: {
    required: ['orderCode', 'deliveryDate', 'actionPath'],
    subject: (v) => `MEMORA - Mời chọn lại ngày giao đơn ${v.orderCode}`,
    lines: (v) => [
      `Cửa hàng không thể giao nhẫn của đơn ${v.orderCode} vào ngày ${v.deliveryDate} như đã hẹn.`,
      'Mời bạn mở đơn hàng để chọn ngày giao mới, không mất phí. Khoản bạn đã thanh toán vẫn được giữ cho đơn.',
    ],
  },
  DELIVERY_UNBOOKED_MANAGER_REVIEW: {
    required: ['orderCode', 'waitingDays', 'actionPath'],
    subject: (v) =>
      `MEMORA - Đơn ${v.orderCode} chưa có lịch giao sau ${v.waitingDays} ngày`,
    lines: (v) => [
      `Đơn giao tận nơi ${v.orderCode} đã ${v.waitingDays} ngày không có lịch giao hợp lệ.`,
      'Hệ thống không tự huỷ hay xử lý đơn. Vui lòng xem xét tại liên kết bên dưới.',
    ],
  },
  DELIVERY_UNBOOKED_MANAGER_SUMMARY: {
    required: ['orderCount', 'actionPath'],
    subject: (v) =>
      `MEMORA - ${v.orderCount} đơn giao tận nơi chưa có lịch quá 30 ngày`,
    lines: (v) => [
      `Có ${v.orderCount} đơn giao tận nơi đã quá 30 ngày không có lịch giao hợp lệ khi bắt đầu theo dõi.`,
      'Hệ thống không tự huỷ hay xử lý đơn. Danh sách đơn ở liên kết bên dưới.',
    ],
  },
  DELIVERY_DATE_RELEASED: {
    required: ['orderCode', 'deliveryDate', 'actionPath'],
    subject: (v) => `MEMORA - Đơn ${v.orderCode} cần chọn lại ngày giao`,
    lines: (v) => [
      `Lịch giao dự kiến ngày ${v.deliveryDate} hết hạn giữ chỗ vì chưa đủ thanh toán vào giờ chốt.`,
      'Mời bạn mở đơn hàng để chọn ngày mới. Khoản thanh toán hợp lệ vẫn được ghi nhận cho đơn.',
    ],
  },
  DELIVERY_REBOOK: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Mời chọn ngày giao lại đơn ${v.orderCode}`,
    lines: () => [
      'Cửa hàng đã chuẩn bị giao lại kiện. Bạn có thể mở chi tiết đơn để chọn ngày mới.',
      'Nếu lần giao lại có phí, ứng dụng sẽ hiển thị khoản cần thanh toán.',
    ],
  },
  DELIVERY_DEPARTED: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Shipper đã xuất phát giao đơn ${v.orderCode}`,
    lines: (v) => [
      `Nhẫn của đơn ${v.orderCode} đã rời cửa hàng để giao.`,
      'Vui lòng chuẩn bị mã QR và theo dõi lịch giao trong đơn hàng.',
    ],
  },
  DELIVERY_ETA_CHANGED: {
    required: ['orderCode', 'estimatedArrival', 'actionPath'],
    subject: (v) => `MEMORA - Cập nhật giờ giao đơn ${v.orderCode}`,
    lines: (v) => [
      `Shipper dự kiến đến khoảng ${v.estimatedArrival}.`,
      'Bạn có thể theo dõi giờ giao mới nhất trong chi tiết đơn hàng.',
    ],
  },
  DELIVERY_ETA_NEAR: {
    required: ['orderCode', 'estimatedArrival', 'actionPath'],
    subject: (v) => `MEMORA - Nhẫn của đơn ${v.orderCode} sắp đến`,
    lines: (v) => [
      `Shipper dự kiến đến khoảng ${v.estimatedArrival}.`,
      'Vui lòng chuẩn bị mã QR để nhận nhẫn.',
    ],
  },
  DELIVERY_PICKUP_READY: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Mời nhận nhẫn đơn ${v.orderCode} tại cửa hàng`,
    lines: () => [
      'Hai lần giao chưa thành công và kiện hàng đã được kiểm nhận lại tại cửa hàng.',
      'Bạn có thể mở chi tiết đơn để chọn ngày nhận tại cửa hàng.',
    ],
  },
  DELIVERY_REMINDER_D3: {
    required: ['orderCode', 'deliveryDate'],
    subject: (v) =>
      `MEMORA - Nhắc lịch nhận nhẫn đơn ${v.orderCode} (còn 3 ngày)`,
    lines: (v) => [
      `Lịch nhận nhẫn của đơn ${v.orderCode} là ngày ${v.deliveryDate}.`,
      'Vui lòng kiểm tra bạn hoặc người nhận thay có thể nhận hàng trong ngày đã chọn.',
    ],
  },
  // 04 (decision 10/12/2026): the link opens the window confirmation screen of this notice
  // (`/orders/<orderId>/delivery?notice=<noticeId>`), from the email, the inbox and push alike.
  DELIVERY_REMINDER_D1: {
    required: ['orderCode', 'deliveryDate', 'timeWindow', 'actionPath'],
    subject: (v) => `MEMORA - Nhắc lịch nhận nhẫn đơn ${v.orderCode}`,
    lines: (v) => [
      `Lịch nhận nhẫn của đơn ${v.orderCode} là ${v.deliveryDate}, khung giờ ${v.timeWindow}.`,
      'Vui lòng xác nhận khung giờ hoặc báo không nhận được trước 20:00 hôm nay tại liên kết bên dưới.',
    ],
  },
  // 04b: the customer answered NOT_AVAILABLE; the booking was removed without a fee.
  DELIVERY_DECLINED_REBOOK: {
    required: ['orderCode', 'deliveryDate', 'actionPath'],
    subject: (v) => `MEMORA - Mời chọn ngày giao mới cho đơn ${v.orderCode}`,
    lines: (v) => [
      `Bạn đã báo không nhận được nhẫn của đơn ${v.orderCode} vào ngày ${v.deliveryDate}, nên lịch giao này đã được huỷ.`,
      'Mời bạn mở đơn hàng để chọn ngày giao mới, không mất phí.',
    ],
  },
  // 04b: the last allowed decline closed home delivery; the ring waits at the Store.
  DELIVERY_DECLINE_PICKUP_READY: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Mời nhận nhẫn đơn ${v.orderCode} tại cửa hàng`,
    lines: () => [
      'Bạn đã báo không nhận được hàng đến số lần tối đa cho phép, nên đơn chuyển sang nhận tại cửa hàng.',
      'Bạn có thể mở chi tiết đơn để chọn ngày nhận tại cửa hàng.',
    ],
  },
  DELIVERY_FAILED: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Giao nhẫn đơn ${v.orderCode} chưa thành công`,
    lines: (v) => [
      `Lần giao nhẫn của đơn ${v.orderCode} chưa thành công.`,
      'Vui lòng theo dõi hướng dẫn nhận lại nhẫn tại liên kết bên dưới.',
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
  CLAIM_SLA_OVERDUE: {
    required: [
      'claimNo',
      'milestoneLabel',
      'dueAt',
      'escalationNote',
      'actionPath',
    ],
    subject: (v) =>
      `MEMORA - Claim ${v.claimNo} quá hạn bước ${v.milestoneLabel}`,
    lines: (v) => [
      `Claim ${v.claimNo} đã quá hạn xử lý bước "${v.milestoneLabel}" (hạn ${v.dueAt}).`,
      v.escalationNote ?? '',
      'Vui lòng xem và xử lý tại liên kết bên dưới.',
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
  // DATA-01 (WP-C3): `downloadUrl` is the absolute signed link of the archive (not an actionPath).
  DATA_EXPORT_READY: {
    required: ['requestNo', 'expiresOn', 'downloadUrl'],
    subject: (v) => `MEMORA - Dữ liệu của bạn đã sẵn sàng (${v.requestNo})`,
    lines: (v) => [
      `Yêu cầu xuất dữ liệu ${v.requestNo} đã hoàn tất.`,
      `Tải tệp ZIP tại liên kết bên dưới. Liên kết và tệp sẽ bị xoá sau ngày ${v.expiresOn}.`,
      'Không chia sẻ liên kết này cho người khác.',
    ],
  },
  // Phase 5 (decision N4): inbox-only types, no EMAIL delivery (isEmailDelivered).
  PAYMENT_SUCCEEDED: {
    required: ['orderCode', 'paymentLabel', 'actionPath'],
    subject: (v) =>
      `MEMORA - Đã nhận thanh toán ${v.paymentLabel} của đơn ${v.orderCode}`,
    lines: (v) => [
      `Khoản thanh toán ${v.paymentLabel} của đơn ${v.orderCode} đã được ghi nhận.`,
      'Bạn có thể xem chi tiết tại liên kết bên dưới.',
    ],
  },
  ORDER_PAYMENT_EXPIRED: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Đơn ${v.orderCode} đã hết hạn thanh toán đặt cọc`,
    lines: (v) => [
      `Đơn ${v.orderCode} chưa được thanh toán đặt cọc trong thời hạn nên đã hết hiệu lực.`,
      'Bạn có thể xem chi tiết đơn tại liên kết bên dưới.',
    ],
  },
  ORDER_CANCELLED: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Đơn ${v.orderCode} đã được huỷ`,
    lines: (v) => [
      `Đơn ${v.orderCode} đã được huỷ.`,
      'Bạn có thể xem chi tiết đơn tại liên kết bên dưới.',
    ],
  },
  ORDER_CANCELLATION_APPROVED: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Yêu cầu huỷ đơn ${v.orderCode} đã được duyệt`,
    lines: (v) => [
      `Yêu cầu huỷ đơn ${v.orderCode} đã được cửa hàng duyệt.`,
      'Thông tin hoàn tiền (nếu có) được cập nhật trong chi tiết đơn hàng.',
    ],
  },
  ORDER_CANCELLATION_REJECTED: {
    required: ['orderCode', 'actionPath'],
    subject: (v) =>
      `MEMORA - Yêu cầu huỷ đơn ${v.orderCode} chưa được chấp nhận`,
    lines: (v) => [
      `Cửa hàng đã từ chối yêu cầu huỷ đơn ${v.orderCode}. Đơn hàng tiếp tục được xử lý.`,
      'Bạn có thể xem lý do tại liên kết bên dưới.',
    ],
  },
  REFUND_PAID: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Đã chuyển khoản hoàn tiền của đơn ${v.orderCode}`,
    lines: (v) => [
      `Khoản hoàn tiền của đơn ${v.orderCode} đã được chuyển.`,
      'Thời gian tiền về tài khoản tuỳ theo ngân hàng nhận.',
    ],
  },
  DESIGN_APPROVED: {
    required: ['orderCode', 'actionPath'],
    subject: (v) =>
      `MEMORA - Thiết kế nhẫn của đơn ${v.orderCode} đã được duyệt`,
    lines: (v) => [
      `Cửa hàng đã duyệt thiết kế nhẫn của đơn ${v.orderCode}.`,
      'Bạn có thể theo dõi các bước tiếp theo tại liên kết bên dưới.',
    ],
  },
  DESIGN_CHANGES_REQUESTED: {
    required: ['orderCode', 'actionPath'],
    subject: (v) =>
      `MEMORA - Thiết kế nhẫn của đơn ${v.orderCode} cần chỉnh sửa`,
    lines: (v) => [
      `Cửa hàng đã xem thiết kế nhẫn của đơn ${v.orderCode} và đề nghị chỉnh sửa.`,
      'Vui lòng xem góp ý và cập nhật thiết kế tại liên kết bên dưới.',
    ],
  },
  FINAL_QUOTE_READY: {
    required: ['orderCode', 'actionPath'],
    // final-quote-pay-to-confirm: an FP/SW order pays P2 next (paying confirms the quote); an
    // All-NONE order confirms it. The order page shows the right next step.
    subject: (v) => `MEMORA - Báo giá cuối của đơn ${v.orderCode} đã sẵn sàng`,
    lines: (v) => [
      `Báo giá cuối của đơn ${v.orderCode} đã sẵn sàng.`,
      'Vui lòng xem báo giá và thực hiện bước tiếp theo (thanh toán hoặc xác nhận) tại liên kết bên dưới.',
    ],
  },
  ORDER_IN_PRODUCTION: {
    required: ['orderCode', 'actionPath'],
    subject: (v) => `MEMORA - Đơn ${v.orderCode} đã bắt đầu chế tác`,
    lines: (v) => [
      `Nhẫn của đơn ${v.orderCode} đã được chuyển sang chế tác.`,
      'Bạn có thể theo dõi tiến độ đơn tại liên kết bên dưới.',
    ],
  },
  // Staff notices: no actionPath (no agreed staff route); the client navigates by reference.
  WORK_ORDER_ASSIGNED: {
    required: ['workOrderNo'],
    subject: (v) => `MEMORA - Bạn được giao lệnh sản xuất ${v.workOrderNo}`,
    lines: (v) => [
      `Lệnh sản xuất ${v.workOrderNo} vừa được giao cho bạn.`,
      'Vui lòng xem chi tiết trong danh sách việc của bạn.',
    ],
  },
  QC_REWORK_REQUIRED: {
    required: ['workOrderNo'],
    subject: (v) =>
      `MEMORA - Lệnh ${v.workOrderNo} không đạt kiểm định, cần làm lại`,
    lines: (v) => [
      `Sản phẩm của lệnh sản xuất ${v.workOrderNo} không đạt kiểm định chất lượng và Quản lý đã quyết định làm lại.`,
      'Lệnh làm lại sẽ xuất hiện trong danh sách việc khi được giao.',
    ],
  },
  // J-BE-07: a resolution is not a permission to continue; the app reads canContinue again.
  PRODUCTION_INCIDENT_RESOLVED: {
    required: ['workOrderNo'],
    subject: (v) => `MEMORA - Sự cố của lệnh ${v.workOrderNo} đã được xử lý`,
    lines: (v) => [
      `Quản lý đã xử lý sự cố bạn báo trên lệnh sản xuất ${v.workOrderNo}.`,
      'Mở lệnh để xem kết quả xử lý và kiểm tra công đoạn đã có thể tiếp tục hay chưa.',
    ],
  },
};

/** Absolute http(s) URL without whitespace or control characters. */
const ABSOLUTE_URL_PATTERN = /^https?:\/\/[^\s<>"]+$/;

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
  if (template.required.includes('downloadUrl')) {
    const url = variables.downloadUrl ?? '';
    if (!ABSOLUTE_URL_PATTERN.test(url)) {
      throw new NotificationDomainError(
        'INVALID',
        NotificationReason.INVALID_VARIABLE,
      );
    }
    lines.push('', url);
  }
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
