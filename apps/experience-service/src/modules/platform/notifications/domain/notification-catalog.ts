import type { NotificationType } from '@app/contracts';

type Variables = Readonly<Record<string, string>>;

export interface NotificationDefinition {
  /** Variables that must be there and not empty. `actionPath` becomes `link_url`. */
  readonly required: readonly string[];
  /** Also sent by email. False: only in the app. */
  readonly email: boolean;
  readonly title: (v: Variables) => string;
  readonly body: (v: Variables) => readonly string[];
}

export const REMINDER_DAYS: readonly string[] = ['3', '7', '14'];

/**
 * Every notice: its text, its link and whether it is also an email. Texts are for the app and the
 * email alike, so they never mention "the link below".
 */
export const NOTIFICATION_CATALOG: Readonly<
  Record<NotificationType, NotificationDefinition>
> = {
  QC_PASSED_READY_TO_SCHEDULE: {
    required: ['orderCode', 'ringLabel', 'actionPath'],
    email: true,
    title: (v) => `Đơn ${v.orderCode} đã đạt kiểm định, sẵn sàng hẹn giao`,
    body: (v) => [
      `Nhẫn ${v.ringLabel} của đơn ${v.orderCode} đã đạt kiểm định chất lượng.`,
      'Bạn có thể mở đơn hàng để chọn lịch nhận nhẫn.',
    ],
  },
  FINAL_INVOICE_ISSUED: {
    required: ['orderCode', 'invoiceNumber', 'actionPath'],
    email: true,
    title: (v) => `Hóa đơn cuối ${v.invoiceNumber} của đơn ${v.orderCode}`,
    body: (v) => [
      `Hóa đơn cuối ${v.invoiceNumber} của đơn ${v.orderCode} đã được phát hành.`,
      'Bạn có thể mở đơn hàng để xem và thanh toán.',
    ],
  },
  UNCLAIMED_REMINDER: {
    required: ['orderCode', 'ringLabel', 'reminderDay', 'actionPath'],
    email: true,
    title: (v) => `Nhắc nhận nhẫn đơn ${v.orderCode} (ngày ${v.reminderDay})`,
    body: (v) => [
      `Nhẫn ${v.ringLabel} của đơn ${v.orderCode} vẫn đang chờ bạn đến nhận (nhắc lần ngày ${v.reminderDay}).`,
      'Vui lòng mở đơn hàng để chọn lịch nhận nhẫn.',
    ],
  },
  UNCLAIMED_EXTENSION_REMINDER: {
    required: ['orderCode', 'ringLabel', 'extendedUntil', 'actionPath'],
    email: true,
    title: (v) =>
      `Nhắc nhận nhẫn đơn ${v.orderCode} trước ngày ${v.extendedUntil}`,
    body: (v) => [
      `Nhẫn ${v.ringLabel} của đơn ${v.orderCode} đã được gia hạn thời gian chờ nhận đến hết ngày ${v.extendedUntil}.`,
      'Vui lòng mở đơn hàng để chọn lịch và đến nhận nhẫn trước hạn mới.',
    ],
  },
  UNCLAIMED_MANAGER_REVIEW: {
    required: ['orderCode', 'ringLabel', 'actionPath'],
    email: true,
    title: (v) => `Đơn ${v.orderCode} quá hạn nhận, cần quản lý xem xét`,
    body: (v) => [
      `Nhẫn ${v.ringLabel} của đơn ${v.orderCode} chưa được nhận sau các lần nhắc.`,
      'Vui lòng mở đơn hàng để xem xét xử lý.',
    ],
  },
  DELIVERY_DATE_CONFIRMED: {
    required: ['orderCode', 'deliveryDate', 'actionPath'],
    email: true,
    title: (v) => `Đã giữ lịch giao nhẫn đơn ${v.orderCode}`,
    body: (v) => [
      `Đơn ${v.orderCode} đã được giữ lịch giao vào ngày ${v.deliveryDate}.`,
      ...(v.holdDeadline
        ? [
            `Nếu đơn chưa được thanh toán đủ, vui lòng thanh toán trước ${v.holdDeadline}. Quá hạn này, lịch giao sẽ được nhả và bạn cần chọn lại ngày.`,
          ]
        : []),
      'Bạn có thể mở đơn hàng để xem người nhận, địa chỉ và hạn thanh toán.',
    ],
  },
  DELIVERY_HOLD_REMINDER: {
    required: ['orderCode', 'deliveryDate', 'holdDeadline', 'actionPath'],
    email: true,
    title: (v) => `Nhắc thanh toán để giữ lịch giao đơn ${v.orderCode}`,
    body: (v) => [
      `Lịch giao ngày ${v.deliveryDate} của đơn ${v.orderCode} chỉ được giữ đến ${v.holdDeadline}.`,
      'Vui lòng thanh toán đủ trước thời điểm này. Quá hạn, lịch giao sẽ được nhả và bạn cần chọn lại ngày.',
    ],
  },
  DELIVERY_STORE_UNSCHEDULED: {
    required: ['orderCode', 'deliveryDate', 'actionPath'],
    email: true,
    title: (v) => `Mời chọn lại ngày giao đơn ${v.orderCode}`,
    body: (v) => [
      `Cửa hàng không thể giao nhẫn của đơn ${v.orderCode} vào ngày ${v.deliveryDate} như đã hẹn.`,
      'Mời bạn mở đơn hàng để chọn ngày giao mới, không mất phí. Khoản bạn đã thanh toán vẫn được giữ cho đơn.',
    ],
  },
  DELIVERY_UNBOOKED_MANAGER_REVIEW: {
    required: ['orderCode', 'waitingDays', 'actionPath'],
    email: true,
    title: (v) =>
      `Đơn ${v.orderCode} chưa có lịch giao sau ${v.waitingDays} ngày`,
    body: (v) => [
      `Đơn giao tận nơi ${v.orderCode} đã ${v.waitingDays} ngày không có lịch giao hợp lệ.`,
      'Hệ thống không tự huỷ hay xử lý đơn. Vui lòng mở đơn hàng để xem xét.',
    ],
  },
  DELIVERY_UNBOOKED_MANAGER_SUMMARY: {
    required: ['orderCount', 'actionPath'],
    email: true,
    title: (v) => `${v.orderCount} đơn giao tận nơi chưa có lịch quá 30 ngày`,
    body: (v) => [
      `Có ${v.orderCount} đơn giao tận nơi đã quá 30 ngày không có lịch giao hợp lệ khi bắt đầu theo dõi.`,
      'Hệ thống không tự huỷ hay xử lý đơn. Vui lòng mở danh sách để xem xét.',
    ],
  },
  DELIVERY_DATE_RELEASED: {
    required: ['orderCode', 'deliveryDate', 'actionPath'],
    email: true,
    title: (v) => `Đơn ${v.orderCode} cần chọn lại ngày giao`,
    body: (v) => [
      `Lịch giao dự kiến ngày ${v.deliveryDate} hết hạn giữ chỗ vì chưa đủ thanh toán vào giờ chốt.`,
      'Mời bạn mở đơn hàng để chọn ngày mới. Khoản thanh toán hợp lệ vẫn được ghi nhận cho đơn.',
    ],
  },
  DELIVERY_REBOOK: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Mời chọn ngày giao lại đơn ${v.orderCode}`,
    body: () => [
      'Cửa hàng đã chuẩn bị giao lại kiện. Bạn có thể mở đơn hàng để chọn ngày mới.',
      'Nếu lần giao lại có phí, ứng dụng sẽ hiển thị khoản cần thanh toán.',
    ],
  },
  DELIVERY_DEPARTED: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Shipper đã xuất phát giao đơn ${v.orderCode}`,
    body: (v) => [
      `Nhẫn của đơn ${v.orderCode} đã rời cửa hàng để giao.`,
      'Vui lòng chuẩn bị mã QR và theo dõi lịch giao trong đơn hàng.',
    ],
  },
  DELIVERY_ETA_CHANGED: {
    required: ['orderCode', 'estimatedArrival', 'actionPath'],
    email: true,
    title: (v) => `Cập nhật giờ giao đơn ${v.orderCode}`,
    body: (v) => [
      `Shipper dự kiến đến khoảng ${v.estimatedArrival}.`,
      'Bạn có thể theo dõi giờ giao mới nhất trong đơn hàng.',
    ],
  },
  DELIVERY_ETA_NEAR: {
    required: ['orderCode', 'estimatedArrival', 'actionPath'],
    email: true,
    title: (v) => `Nhẫn của đơn ${v.orderCode} sắp đến`,
    body: (v) => [
      `Shipper dự kiến đến khoảng ${v.estimatedArrival}.`,
      'Vui lòng chuẩn bị mã QR để nhận nhẫn.',
    ],
  },
  DELIVERY_PICKUP_READY: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Mời nhận nhẫn đơn ${v.orderCode} tại cửa hàng`,
    body: () => [
      'Hai lần giao chưa thành công và kiện hàng đã được kiểm nhận lại tại cửa hàng.',
      'Bạn có thể mở đơn hàng để chọn ngày nhận tại cửa hàng.',
    ],
  },
  DELIVERY_REMINDER_D3: {
    required: ['orderCode', 'deliveryDate'],
    email: true,
    title: (v) => `Nhắc lịch nhận nhẫn đơn ${v.orderCode} (còn 3 ngày)`,
    body: (v) => [
      `Lịch nhận nhẫn của đơn ${v.orderCode} là ngày ${v.deliveryDate}.`,
      'Vui lòng kiểm tra bạn hoặc người nhận thay có thể nhận hàng trong ngày đã chọn.',
    ],
  },
  // The path opens the window confirmation screen of this very notice.
  DELIVERY_REMINDER_D1: {
    required: ['orderCode', 'deliveryDate', 'timeWindow', 'actionPath'],
    email: true,
    title: (v) => `Nhắc lịch nhận nhẫn đơn ${v.orderCode}`,
    body: (v) => [
      `Lịch nhận nhẫn của đơn ${v.orderCode} là ${v.deliveryDate}, khung giờ ${v.timeWindow}.`,
      'Vui lòng mở thông báo để xác nhận khung giờ hoặc báo không nhận được trước 20:00 hôm nay.',
    ],
  },
  DELIVERY_DECLINED_REBOOK: {
    required: ['orderCode', 'deliveryDate', 'actionPath'],
    email: true,
    title: (v) => `Mời chọn ngày giao mới cho đơn ${v.orderCode}`,
    body: (v) => [
      `Bạn đã báo không nhận được nhẫn của đơn ${v.orderCode} vào ngày ${v.deliveryDate}, nên lịch giao này đã được huỷ.`,
      'Mời bạn mở đơn hàng để chọn ngày giao mới, không mất phí.',
    ],
  },
  DELIVERY_DECLINE_PICKUP_READY: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Mời nhận nhẫn đơn ${v.orderCode} tại cửa hàng`,
    body: () => [
      'Bạn đã báo không nhận được hàng đến số lần tối đa cho phép, nên đơn chuyển sang nhận tại cửa hàng.',
      'Bạn có thể mở đơn hàng để chọn ngày nhận tại cửa hàng.',
    ],
  },
  DELIVERY_FAILED: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Giao nhẫn đơn ${v.orderCode} chưa thành công`,
    body: (v) => [
      `Lần giao nhẫn của đơn ${v.orderCode} chưa thành công.`,
      'Vui lòng mở đơn hàng để xem hướng dẫn nhận lại nhẫn.',
    ],
  },
  CLAIM_SERVICE_READY: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: () => 'Nhẫn hậu mãi đã sẵn sàng nhận',
    body: (v) => [
      `Nhẫn hậu mãi của đơn ${v.orderCode} đã qua kiểm tra và có thể nhận tại cửa hàng.`,
    ],
  },
  CLAIM_PICKUP_REMINDER: {
    required: ['orderCode', 'reminderDay', 'actionPath'],
    email: true,
    title: (v) => `Nhắc nhận nhẫn sau hậu mãi (ngày ${v.reminderDay})`,
    body: (v) => [
      `Nhẫn hậu mãi của đơn ${v.orderCode} vẫn đang chờ bạn tại cửa hàng.`,
    ],
  },
  CLAIM_PICKUP_MANAGER_REVIEW: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: () => 'Cần xem xét nhẫn hậu mãi chưa nhận',
    body: (v) => [
      `Nhẫn hậu mãi của đơn ${v.orderCode} chưa được nhận sau 30 ngày.`,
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
    email: true,
    title: (v) => `Claim ${v.claimNo} quá hạn bước ${v.milestoneLabel}`,
    body: (v) => [
      `Claim ${v.claimNo} đã quá hạn xử lý bước "${v.milestoneLabel}" (hạn ${v.dueAt}).`,
      v.escalationNote ?? '',
      'Vui lòng mở claim để xem và xử lý.',
    ],
  },
  PAYMENT_SUCCEEDED: {
    required: ['orderCode', 'paymentLabel', 'actionPath'],
    email: true,
    title: (v) => `Đã nhận thanh toán ${v.paymentLabel} của đơn ${v.orderCode}`,
    body: (v) => [
      `Khoản thanh toán ${v.paymentLabel} của đơn ${v.orderCode} đã được ghi nhận.`,
    ],
  },
  ORDER_PAYMENT_EXPIRED: {
    required: ['orderCode', 'actionPath'],
    email: false,
    title: (v) => `Đơn ${v.orderCode} đã hết hạn thanh toán đặt cọc`,
    body: (v) => [
      `Đơn ${v.orderCode} chưa được thanh toán đặt cọc trong thời hạn nên đã hết hiệu lực.`,
    ],
  },
  ORDER_CANCELLED: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Đơn ${v.orderCode} đã được huỷ`,
    body: (v) => [`Đơn ${v.orderCode} đã được huỷ.`],
  },
  ORDER_CANCELLATION_APPROVED: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Yêu cầu huỷ đơn ${v.orderCode} đã được duyệt`,
    body: (v) => [
      `Yêu cầu huỷ đơn ${v.orderCode} đã được cửa hàng duyệt.`,
      'Thông tin hoàn tiền (nếu có) được cập nhật trong đơn hàng.',
    ],
  },
  ORDER_CANCELLATION_REJECTED: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Yêu cầu huỷ đơn ${v.orderCode} chưa được chấp nhận`,
    body: (v) => [
      `Cửa hàng đã từ chối yêu cầu huỷ đơn ${v.orderCode}. Đơn hàng tiếp tục được xử lý.`,
      'Bạn có thể mở đơn hàng để xem lý do.',
    ],
  },
  REFUND_PAID: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Đã chuyển khoản hoàn tiền của đơn ${v.orderCode}`,
    body: (v) => [
      `Khoản hoàn tiền của đơn ${v.orderCode} đã được chuyển.`,
      'Thời gian tiền về tài khoản tuỳ theo ngân hàng nhận.',
    ],
  },
  DESIGN_APPROVED: {
    required: ['orderCode', 'actionPath'],
    email: false,
    title: (v) => `Thiết kế nhẫn của đơn ${v.orderCode} đã được duyệt`,
    body: (v) => [
      `Cửa hàng đã duyệt thiết kế nhẫn của đơn ${v.orderCode}.`,
      'Bạn có thể theo dõi các bước tiếp theo trong đơn hàng.',
    ],
  },
  DESIGN_CHANGES_REQUESTED: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Thiết kế nhẫn của đơn ${v.orderCode} cần chỉnh sửa`,
    body: (v) => [
      `Cửa hàng đã xem thiết kế nhẫn của đơn ${v.orderCode} và đề nghị chỉnh sửa.`,
      'Vui lòng mở đơn hàng để xem góp ý và cập nhật thiết kế.',
    ],
  },
  FINAL_QUOTE_READY: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Báo giá cuối của đơn ${v.orderCode} đã sẵn sàng`,
    body: (v) => [
      `Báo giá cuối của đơn ${v.orderCode} đã sẵn sàng.`,
      'Vui lòng mở đơn hàng để xem báo giá và thực hiện bước tiếp theo (thanh toán hoặc xác nhận).',
    ],
  },
  ORDER_IN_PRODUCTION: {
    required: ['orderCode', 'actionPath'],
    email: false,
    title: (v) => `Đơn ${v.orderCode} đã bắt đầu chế tác`,
    body: (v) => [
      `Nhẫn của đơn ${v.orderCode} đã được chuyển sang chế tác.`,
      'Bạn có thể theo dõi tiến độ trong đơn hàng.',
    ],
  },
  WORK_ORDER_ASSIGNED: {
    required: ['workOrderNo', 'actionPath'],
    email: false,
    title: (v) => `Bạn được giao lệnh sản xuất ${v.workOrderNo}`,
    body: (v) => [
      `Lệnh sản xuất ${v.workOrderNo} vừa được giao cho bạn.`,
      'Vui lòng xem chi tiết trong danh sách việc của bạn.',
    ],
  },
  QC_REWORK_REQUIRED: {
    required: ['workOrderNo', 'actionPath'],
    email: false,
    title: (v) => `Lệnh ${v.workOrderNo} không đạt kiểm định, cần làm lại`,
    body: (v) => [
      `Sản phẩm của lệnh sản xuất ${v.workOrderNo} không đạt kiểm định chất lượng và Quản lý đã quyết định làm lại.`,
      'Lệnh làm lại sẽ xuất hiện trong danh sách việc khi được giao.',
    ],
  },
  // A resolution is not a permission to continue: the app reads canContinue again.
  PRODUCTION_INCIDENT_RESOLVED: {
    required: ['workOrderNo', 'actionPath'],
    email: false,
    title: (v) => `Sự cố của lệnh ${v.workOrderNo} đã được xử lý`,
    body: (v) => [
      `Quản lý đã xử lý sự cố bạn báo trên lệnh sản xuất ${v.workOrderNo}.`,
      'Mở lệnh để xem kết quả xử lý và kiểm tra công đoạn đã có thể tiếp tục hay chưa.',
    ],
  },
  DELIVERY_TRIP_ASSIGNED: {
    required: ['tripDate', 'actionPath'],
    email: false,
    title: () => 'Chuyến giao đã được phát hành',
    body: (v) => [
      `Chuyến giao ngày ${v.tripDate} đã được phát hành.`,
      'Bạn có thể xem kiện hàng và lịch giao trong ứng dụng.',
    ],
  },
  DELIVERY_RESCHEDULED: {
    required: ['tripDate', 'actionPath'],
    email: false,
    title: () => 'Lịch giao đã thay đổi',
    body: (v) => [
      `Chuyến giao ngày ${v.tripDate} đã bị huỷ.`,
      'Các điểm giao trong chuyến sẽ được xếp lại lịch, bạn có thể xem lịch giao mới trong ứng dụng.',
    ],
  },
  DELIVERY_TRIP_REASSIGNED: {
    required: ['tripDate', 'actionPath'],
    email: false,
    title: () => 'Chuyến giao đã được chuyển cho người khác',
    body: (v) => [
      `Chuyến giao ngày ${v.tripDate} đã được chuyển cho nhân viên giao hàng khác và không còn được phân công cho bạn.`,
    ],
  },
  DELIVERY_ASSIGNMENT_REVOKED: {
    required: ['tripDate', 'actionPath'],
    email: false,
    title: () => 'Phân công giao hàng đã được thu hồi',
    body: (v) => [
      `Một điểm giao trong chuyến ngày ${v.tripDate} đã được rút khỏi chuyến và không còn được phân công cho bạn.`,
    ],
  },
};
