import type { NotificationType } from '@app/contracts';

type Variables = Readonly<Record<string, string>>;

/** One figure that the email shows large, for example "Giá báo" and "3.850.000đ". */
export interface NotificationFact {
  readonly label: string;
  readonly value: string;
}
/** The email has exactly two places for them. */
export type NotificationFacts = readonly [NotificationFact, NotificationFact];

/** What only the email has. */
export interface EmailExtras {
  readonly facts?: NotificationFacts;
  /** `assets.id` of the file that goes with it. */
  readonly attachmentAssetId?: string;
}

/** For `notifications.email_facts`: the two facts alone, or an object when a file goes with them. */
export function toStoredExtras({ facts, attachmentAssetId }: EmailExtras) {
  const plain = facts?.map(({ label, value }) => ({ label, value }));
  return attachmentAssetId
    ? { ...(plain && { facts: plain }), attachmentAssetId }
    : plain;
}

export function parseStoredExtras(stored: unknown): EmailExtras {
  if (Array.isArray(stored)) return { facts: parseNotificationFacts(stored) };
  const { facts, attachmentAssetId } = (stored ?? {}) as Record<
    string,
    unknown
  >;
  return {
    facts: parseNotificationFacts(facts),
    ...(typeof attachmentAssetId === 'string' && { attachmentAssetId }),
  };
}

/** Anything else than two facts is no facts: the email still goes out. */
export function parseNotificationFacts(
  stored: unknown,
): NotificationFacts | undefined {
  return Array.isArray(stored) && stored.length === 2 && stored.every(isFact)
    ? [stored[0], stored[1]]
    : undefined;
}

function isFact(value: unknown): value is NotificationFact {
  const fact = value as Partial<NotificationFact> | null;
  return typeof fact?.label === 'string' && typeof fact.value === 'string';
}

export interface NotificationDefinition {
  /** Variables that must be there and not empty. `actionPath` becomes `link_url`. */
  readonly required: readonly string[];
  /** Variables that accept only these values. */
  readonly choices?: Readonly<Record<string, readonly string[]>>;
  /** Variables that are also required for these values of the others. */
  readonly requiredFor?: (v: Variables) => readonly string[];
  /** Also sent by email. False: only in the app. */
  readonly email: boolean | ((v: Variables) => boolean);
  readonly title: (v: Variables) => string;
  readonly body: (v: Variables) => readonly string[];
  /** Email only. Without them the email shows the default values of the Resend template. */
  readonly facts?: (v: Variables) => NotificationFacts;
}

const REMINDER_DAYS = { reminderDay: ['3', '7', '14'] } as const;
const DOCUMENTS = ['RECEIPT', 'INVOICE'];

const SESSIONS = {
  deliverySession: ['sáng', 'chiều', 'sáng hoặc chiều'],
} as const;

function facts(
  mainLabel: string,
  mainValue: string,
  sideLabel: string,
  sideValue: string,
): NotificationFacts {
  return [
    { label: mainLabel, value: mainValue },
    { label: sideLabel, value: sideValue },
  ];
}

function capitalized(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/** Money and a pickup belong to an order, or to a claim: then no order is named. */
function subject(v: Variables): string {
  return v.orderCode ? `đơn ${v.orderCode}` : `yêu cầu ${v.claimNo}`;
}

/** The email brings it. */
function documentLine({ document }: Variables): string {
  if (!document) return '';
  return `${document === 'INVOICE' ? 'Hóa đơn' : 'Biên nhận'} đã được gửi kèm email.`;
}

function subjectFact(v: Variables): readonly [string, string] {
  return v.orderCode ? ['Đơn hàng', v.orderCode] : ['Yêu cầu', v.claimNo];
}

function orderUnlessClaim(v: Variables): readonly string[] {
  return v.claimNo ? [] : ['orderCode'];
}

/** A shipper can have a trip in each half of a day. */
function tripDay(v: Variables): string {
  const session = v.deliverySession ? `buổi ${v.deliverySession} ` : '';
  return `${session}ngày ${v.tripDate}`;
}

function refundCause(v: Variables): string {
  switch (v.cause) {
    case 'LATE_MONEY':
      return `Đơn ${v.orderCode} nhận được ${v.amount} sau khi đã hết hạn cọc, đã hủy hoặc đã hoàn tất.`;
    case 'WRONG_AMOUNT':
      return `Đơn ${v.orderCode} nhận được ${v.amount}, không đúng số tiền cần cọc.`;
    case 'BALANCE_OVERPAID':
      return `Khách chuyển nhiều hơn số còn phải trả nên đơn ${v.orderCode} đã trả dư ${v.amount}.`;
    case 'FEE_PAID_TWICE':
      return `Phí dịch vụ hậu mãi trên đơn ${v.orderCode} đã được trả rồi mà nhận thêm ${v.amount}.`;
    case 'FEE_WRONG_AMOUNT':
      return `Đơn ${v.orderCode} nhận được ${v.amount} không khớp với phí dịch vụ hậu mãi.`;
    case 'OVERPAID':
      return `Khách đổi sang viên đá rẻ hơn nên đơn ${v.orderCode} đã trả dư ${v.amount}.`;
    case 'RING_RETURNED':
      return `Khách trả nhẫn theo yêu cầu ${v.claimNo} của đơn ${v.orderCode} và được hoàn ${v.amount}.`;
    case 'DELIVERY_FEE_BACK':
      return `Khách tự đến nhận đơn ${v.orderCode} sau lần giao không được do cửa hàng và được hoàn phí giao ${v.amount}.`;
    default:
      return `Khách hủy đơn ${v.orderCode} vì thiếu nguyên liệu và được hoàn ${v.amount}.`;
  }
}

function pricingNotice(v: Variables): { title: string; body: string[] } {
  const design = `${v.designName} (phiên bản ${v.versionNo})`;
  switch (v.cause) {
    case 'RENEWED':
      return {
        title: 'Hệ thống đã báo giá lại cho khách',
        body: [
          `Báo giá của ${design} đã hết hạn và khách xin báo giá lại.`,
          `Thiết kế không đổi nên hệ thống đã gửi giá mới ${v.price}. Bạn không cần làm gì thêm.`,
        ],
      };
    case 'RENEWAL_ASKED':
      return {
        title: 'Khách xin báo giá lại',
        body: [
          `Báo giá của ${design} đã hết hạn và khách xin báo giá lại.`,
          'Mở thiết kế để kiểm tra lại và gửi giá mới cho khách.',
        ],
      };
    case 'REVIEW_OVERDUE':
      return {
        title: 'Yêu cầu báo giá đã quá hạn, thợ chưa xem',
        body: [
          `${design} đã quá hạn trả lời khách mà thợ chưa xem xong.`,
          'Hãy nhắc thợ xem thiết kế để bạn báo giá cho khách.',
        ],
      };
    case 'PRICE_OVERDUE':
      return {
        title: 'Yêu cầu báo giá đã quá hạn, chờ bạn báo giá',
        body: [
          `${design} đã quá hạn trả lời khách mà chưa có giá.`,
          'Mở thiết kế để báo giá cho khách.',
        ],
      };
    default:
      return {
        title: 'Có thiết kế cần báo giá',
        body: [
          `Thợ đã xem xong ${design}.`,
          'Mở thiết kế để báo giá cho khách.',
        ],
      };
  }
}

function claimHoldUp(v: Variables): string {
  switch (v.cause) {
    case 'NO_JEWELER':
      return 'Khách đã đồng ý nhưng chưa có thợ nào nhận được việc.';
    case 'STONE_MISSING':
      return 'Khách đã đồng ý nhưng kho không đủ đá để thay. Nhẫn được sửa ngay khi có hàng.';
    case 'PART_MISSING':
      return 'Khách đã đồng ý làm lại nhẫn nhưng kho không đủ nguyên liệu. Nhẫn được làm ngay khi có hàng.';
    case 'WORKSHOP_BLANK_NOT_READY':
      return 'Khách đã đồng ý làm lại nhẫn. Cần đặt phôi ở xưởng, phôi về và đạt kiểm tra thì thợ mới bắt đầu.';
    case 'NOT_COLLECTED':
      return 'Nhẫn đã sẵn sàng 30 ngày mà khách chưa đến nhận.';
    default:
      return 'Yêu cầu quá hạn xử lý hoặc khách chưa đến nhận nhẫn.';
  }
}

function claimDuration(v: Variables): string {
  if (v.expectedDate) return `dự kiến xong ngày ${v.expectedDate}`;
  return v.workingDays === '0'
    ? 'làm ngay tại cửa hàng trong lúc bạn chờ'
    : `dự kiến làm trong ${v.workingDays} ngày làm việc từ khi cửa hàng nhận nhẫn`;
}

/**
 * Every notice: its text, its link and whether it is also an email. Texts are for the app and the
 * email alike, so they never mention "the link below".
 */
export const NOTIFICATION_CATALOG: Readonly<
  Record<NotificationType, NotificationDefinition>
> = {
  // --- Customer, in the app and by email ---
  // Every answer to a request for a price.
  QUOTE_RESULT: {
    required: ['designName', 'versionNo', 'result', 'actionPath'],
    choices: { result: ['QUOTED', 'CHANGES_REQUESTED', 'REJECTED'] },
    requiredFor: (v) => (v.result === 'QUOTED' ? ['price', 'validUntil'] : []),
    email: true,
    title: (v) =>
      v.result === 'QUOTED'
        ? 'Thiết kế của bạn đã có báo giá'
        : v.result === 'CHANGES_REQUESTED'
          ? 'Thiết kế của bạn cần chỉnh sửa'
          : 'Cửa hàng chưa thể làm thiết kế của bạn',
    body: (v) =>
      v.result === 'QUOTED'
        ? [
            `${v.designName} (phiên bản ${v.versionNo}) có giá ${v.price}, giữ đến hết ngày ${v.validUntil}.`,
            'Mở thiết kế để xem chi tiết, thêm vào giỏ hàng hoặc mua ngay.',
          ]
        : v.result === 'CHANGES_REQUESTED'
          ? [
              `Cửa hàng đã xem ${v.designName} (phiên bản ${v.versionNo}) và cần bạn sửa một số chỗ trước khi báo giá.`,
              'Mở thiết kế để xem góp ý.',
            ]
          : [
              `Cửa hàng đã xem ${v.designName} (phiên bản ${v.versionNo}) và chưa thể chế tác mẫu này.`,
              'Mở thiết kế để xem lý do.',
            ],
    facts: (v) =>
      v.result === 'QUOTED'
        ? facts('Giá báo', v.price, 'Giữ giá đến', v.validUntil)
        : facts('Thiết kế', v.designName, 'Phiên bản', v.versionNo),
  },
  // `amount` and `remainingAmount`: the old Ordering code does not send them.
  // `nextStep`: what a customer with rings that are ready does now.
  PAYMENT_SUCCEEDED: {
    required: ['paymentLabel', 'actionPath'],
    requiredFor: orderUnlessClaim,
    choices: { nextStep: ['PAY_REST', 'CHOOSE_DATE'], document: DOCUMENTS },
    email: true,
    title: (v) =>
      v.amount
        ? `Đã nhận ${v.amount} ${v.paymentLabel} ${subject(v)}`
        : `Đã nhận thanh toán ${v.paymentLabel} của ${subject(v)}`,
    body: (v) => [
      v.amount
        ? `MEMORA đã nhận ${v.amount} ${v.paymentLabel} của ${subject(v)}.`
        : `Khoản thanh toán ${v.paymentLabel} của ${subject(v)} đã được ghi nhận.`,
      v.orderCode ? '' : 'Mở yêu cầu để lấy mã QR nhận nhẫn.',
      v.remainingAmount
        ? `Phần còn lại là ${v.remainingAmount}, ${v.nextStep === 'PAY_REST' ? 'bạn mở đơn hàng để thanh toán tiếp' : 'bạn thanh toán khi nhẫn hoàn thành'}.`
        : '',
      v.nextStep === 'CHOOSE_DATE'
        ? 'Thời gian giữ ngày giao đã hết, bạn mở đơn hàng để chọn lại ngày giao nhé.'
        : '',
      documentLine(v),
    ],
    facts: (v) =>
      v.amount && v.remainingAmount
        ? facts('Đã nhận', v.amount, 'Còn lại', v.remainingAmount)
        : facts(
            'Đã nhận',
            v.amount || capitalized(v.paymentLabel),
            ...subjectFact(v),
          ),
  },
  REFUND_PAID: {
    required: ['actionPath'],
    requiredFor: orderUnlessClaim,
    email: true,
    title: (v) =>
      v.amount
        ? `Đã hoàn ${v.amount} cho ${subject(v)}`
        : `Đã chuyển khoản hoàn tiền của ${subject(v)}`,
    body: (v) => [
      v.amount
        ? `MEMORA đã chuyển ${v.amount} về tài khoản bạn đã chọn.`
        : `Khoản hoàn tiền của ${subject(v)} đã được chuyển.`,
      'Thời gian tiền về tùy ngân hàng nhận.',
    ],
    facts: (v) =>
      v.amount
        ? facts('Số tiền hoàn', v.amount, ...subjectFact(v))
        : facts(...subjectFact(v), 'Hoàn tiền', 'Đã chuyển'),
  },
  // An email only when the customer has paid: `paidAmount` is absent for an unpaid order.
  // `keptAmount`: nobody came for the rings, and the store keeps this much of the deposit.
  ORDER_CANCELLED: {
    required: ['orderCode', 'actionPath'],
    email: (v) => Boolean(v.paidAmount),
    title: (v) => `Đơn ${v.orderCode} đã bị hủy`,
    body: (v) => {
      if (v.keptAmount) {
        return [
          `Nhẫn của đơn ${v.orderCode} đã xong nhưng không được nhận trong thời hạn bạn đồng ý lúc đặt hàng, nên cửa hàng hủy đơn và giữ ${v.keptAmount} tiền cọc.`,
          'Mở đơn hàng để xem lý do. Nếu bạn đã trả nhiều hơn, phần còn lại sẽ được hoàn.',
        ];
      }
      return v.paidAmount
        ? [
            `Cửa hàng rất tiếc phải hủy đơn ${v.orderCode}.`,
            'Mở đơn hàng để xem lý do và khoản tiền bạn được hoàn.',
          ]
        : [`Đơn ${v.orderCode} đã bị hủy.`, 'Mở đơn hàng để xem lý do.'];
    },
    facts: (v) =>
      facts('Đơn hàng', v.orderCode, 'Bạn đã thanh toán', v.paidAmount),
  },
  ENGRAVING_REQUIRED: {
    required: ['orderCode', 'task', 'actionPath'],
    choices: { task: ['CONFIRM', 'FINGERPRINT'] },
    email: true,
    title: (v) =>
      v.task === 'FINGERPRINT'
        ? `Mời bạn đến cửa hàng lấy vân tay cho đơn ${v.orderCode}`
        : `Đơn ${v.orderCode} cần bạn xác nhận nội dung khắc`,
    body: (v) =>
      v.task === 'FINGERPRINT'
        ? [
            'Nhẫn chỉ được chế tác sau khi có vân tay của bạn.',
            'Bạn đến cửa hàng trong giờ mở cửa, không cần đặt lịch.',
          ]
        : [
            'Nhẫn chỉ được chế tác sau khi bạn xác nhận nội dung khắc.',
            'Mở đơn hàng để giữ hoặc thay nội dung, rồi bấm xác nhận.',
          ],
    facts: (v) =>
      facts(
        'Đơn hàng',
        v.orderCode,
        'Cần làm',
        v.task === 'FINGERPRINT' ? 'Lấy vân tay' : 'Xác nhận khắc',
      ),
  },
  // A part of a paid order ran out. `reminder`: the customer did not choose for that many days.
  MATERIAL_DELAYED: {
    required: ['orderCode', 'situation', 'partName', 'actionPath'],
    choices: {
      situation: ['NO_ANSWER', 'DATE_KNOWN', 'UNAVAILABLE'],
      reminder: ['3', '7'],
    },
    requiredFor: (v) => (v.situation === 'DATE_KNOWN' ? ['expectedDate'] : []),
    email: true,
    title: (v) =>
      v.reminder
        ? `Đơn ${v.orderCode} vẫn đang chờ bạn chọn cách xử lý`
        : v.situation === 'NO_ANSWER'
          ? `Đơn ${v.orderCode} cần chờ thêm nguyên liệu`
          : v.situation === 'DATE_KNOWN'
            ? `Đơn ${v.orderCode} đã có ngày dự kiến có nguyên liệu`
            : `Đơn ${v.orderCode} cần bạn chọn cách xử lý`,
    body: (v) => [
      v.situation === 'NO_ANSWER'
        ? `Rất tiếc, ${v.partName} cho nhẫn của bạn vừa hết. Cửa hàng đang tìm nguồn và sẽ báo bạn ngay khi biết ngày có hàng.`
        : v.situation === 'DATE_KNOWN'
          ? `${v.partName} cho nhẫn của bạn dự kiến có vào ngày ${v.expectedDate}.`
          : `Rất tiếc, cửa hàng không mua được ${v.partName} cho nhẫn của bạn.`,
      v.situation === 'NO_ANSWER'
        ? 'Bạn chưa cần làm gì. Nếu không muốn chờ, bạn có thể hủy đơn và được hoàn đủ số tiền đã trả.'
        : 'Mở đơn hàng để xem các lựa chọn của bạn. Nếu bạn hủy đơn, cửa hàng hoàn đủ số tiền đã trả.',
    ],
    facts: (v) =>
      v.situation === 'DATE_KNOWN'
        ? facts('Dự kiến có hàng', v.expectedDate, 'Đơn hàng', v.orderCode)
        : facts(
            'Đơn hàng',
            v.orderCode,
            v.situation === 'NO_ANSWER' ? 'Đang chờ' : 'Không mua được',
            v.partName,
          ),
  },
  // `remainingAmount` is absent when the order is already paid in full.
  ORDER_READY: {
    required: ['orderCode', 'actionPath'],
    email: true,
    title: (v) => `Nhẫn của đơn ${v.orderCode} đã hoàn thành`,
    body: (v) => [
      'Nhẫn đã qua kiểm tra chất lượng.',
      v.remainingAmount
        ? 'Mở đơn hàng để thanh toán phần còn lại và chọn ngày nhận.'
        : 'Mở đơn hàng để chọn ngày nhận.',
    ],
    facts: (v) =>
      v.remainingAmount
        ? facts('Còn phải trả', v.remainingAmount, 'Đơn hàng', v.orderCode)
        : facts('Đơn hàng', v.orderCode, 'Cần làm', 'Chọn ngày nhận'),
  },
  // V3 sends `deliverySession`, and `paidAmount` when the last payment and the booking are one step.
  // The old flow books before the payment and may send `holdDeadline`.
  DELIVERY_DATE_CONFIRMED: {
    required: ['orderCode', 'deliveryDate', 'actionPath'],
    choices: { ...SESSIONS, document: DOCUMENTS },
    email: true,
    title: (v) =>
      v.deliverySession
        ? `Đơn ${v.orderCode} sẽ được giao ngày ${v.deliveryDate}`
        : `Đã giữ lịch giao nhẫn đơn ${v.orderCode}`,
    body: (v) =>
      v.deliverySession
        ? [
            `MEMORA đã nhận ${v.paidAmount ? `${v.paidAmount}, đủ tiền của đơn,` : 'đủ tiền'} và chốt lịch giao vào buổi ${v.deliverySession} ${v.deliveryDate}.`,
            'Chúng tôi sẽ báo giờ dự kiến sau khi xếp chuyến.',
            documentLine(v),
          ]
        : [
            `Đơn ${v.orderCode} đã được giữ lịch giao vào ngày ${v.deliveryDate}.`,
            v.holdDeadline
              ? `Nếu đơn chưa được thanh toán đủ, vui lòng thanh toán trước ${v.holdDeadline}. Quá hạn này, lịch giao sẽ được nhả và bạn cần chọn lại ngày.`
              : '',
            'Bạn có thể mở đơn hàng để xem người nhận, địa chỉ và hạn thanh toán.',
          ],
    facts: (v) =>
      v.deliverySession
        ? facts(
            'Ngày giao',
            v.deliveryDate,
            'Buổi giao',
            capitalized(v.deliverySession),
          )
        : facts('Ngày giao', v.deliveryDate, 'Đơn hàng', v.orderCode),
  },
  DELIVERY_ETA_ANNOUNCED: {
    required: ['orderCode', 'deliveryDate', 'timeWindow', 'actionPath'],
    email: true,
    title: (v) =>
      `Đơn ${v.orderCode} giao khoảng ${v.timeWindow} ngày ${v.deliveryDate}`,
    body: (v) => [
      `Shipper dự kiến đến trong khoảng ${v.timeWindow}.`,
      'Mở đơn hàng để lấy mã nhận hàng và chỉ đưa mã khi bạn đã nhận nhẫn.',
    ],
    facts: (v) => facts('Giờ giao', v.timeWindow, 'Ngày giao', v.deliveryDate),
  },
  DELIVERY_ETA_CHANGED: {
    required: ['orderCode', 'estimatedArrival', 'actionPath'],
    email: true,
    title: (v) => `Đơn ${v.orderCode} đổi giờ giao`,
    body: (v) => [
      `Giờ giao mới là khoảng ${v.estimatedArrival}${v.deliveryDate ? ` ngày ${v.deliveryDate}` : ''}.`,
      'Mở đơn hàng để theo dõi giờ giao mới nhất.',
    ],
    facts: (v) =>
      v.deliveryDate
        ? facts('Giờ giao mới', v.estimatedArrival, 'Ngày giao', v.deliveryDate)
        : facts('Giờ giao mới', v.estimatedArrival, 'Đơn hàng', v.orderCode),
  },
  // `cancelledDate`: the store cannot keep that day. Without it the rings came back from a delivery, and
  // COLLECT_AT_STORE is for a customer who cannot pick another day.
  DELIVERY_REBOOK: {
    required: ['orderCode', 'actionPath'],
    choices: { nextStep: ['COLLECT_AT_STORE'] },
    email: true,
    title: (v) =>
      v.nextStep === 'COLLECT_AT_STORE'
        ? `Mời bạn đến cửa hàng nhận đơn ${v.orderCode}`
        : `Mời bạn chọn lại ngày nhận đơn ${v.orderCode}`,
    body: (v) =>
      v.cancelledDate
        ? [
            `Rất tiếc, cửa hàng không giao được đơn ${v.orderCode} vào ngày ${v.cancelledDate} như đã hẹn.`,
            'Mở đơn hàng để chọn ngày khác hoặc đến nhận tại cửa hàng, bạn không phải trả thêm khoản nào.',
          ]
        : [
            `Đơn ${v.orderCode} chưa giao được và nhẫn đang ở cửa hàng.`,
            v.nextStep === 'COLLECT_AT_STORE'
              ? 'Mời bạn đến nhận tại cửa hàng trong giờ mở cửa.'
              : 'Mở đơn hàng để chọn ngày khác hoặc đến nhận tại cửa hàng.',
          ],
    facts: (v) => facts('Đơn hàng', v.orderCode, 'Nhẫn đang ở', 'Cửa hàng'),
  },
  // Every answer to a customer who needs help with a delivery. DECLINED: nothing is offered.
  DELIVERY_PROPOSAL: {
    required: ['orderCode', 'actionPath'],
    choices: { ...SESSIONS, outcome: ['DECLINED'] },
    requiredFor: (v) =>
      v.outcome === 'DECLINED'
        ? ['replyNote']
        : ['deliveryDate', 'deliverySession', 'feeAmount'],
    email: true,
    title: (v) =>
      v.outcome === 'DECLINED'
        ? `Yêu cầu hỗ trợ giao đơn ${v.orderCode} đã đóng`
        : `Cửa hàng đề xuất lịch giao cho đơn ${v.orderCode}`,
    body: (v) =>
      v.outcome === 'DECLINED'
        ? [
            `Lý do: ${v.replyNote}`,
            'Đơn hàng vẫn giữ nguyên như trước khi bạn gửi yêu cầu.',
          ]
        : [
            `Cửa hàng có thể giao vào buổi ${v.deliverySession} ${v.deliveryDate}, phí giao ${v.feeAmount}.`,
            'Mở đơn hàng để đồng ý hoặc chọn cách nhận khác.',
          ],
    facts: (v) =>
      v.outcome === 'DECLINED'
        ? facts('Đơn hàng', v.orderCode, 'Kết quả', 'Chưa hỗ trợ được')
        : facts(
            'Lịch đề xuất',
            `${capitalized(v.deliverySession)} ${v.deliveryDate}`,
            'Phí giao',
            v.feeAmount,
          ),
  },
  // `nextStep`: the order is delivered, and no day is chosen yet.
  // `feeAmount`: only of a claim, when its fee is not paid yet. `remainingAmount`: of an order.
  PICKUP_REMINDER: {
    required: ['reminderDay', 'actionPath'],
    requiredFor: orderUnlessClaim,
    choices: { ...REMINDER_DAYS, nextStep: ['CHOOSE_DATE'] },
    email: true,
    title: (v) => `Nhẫn của ${subject(v)} đang chờ bạn`,
    body: (v) => [
      `Nhẫn đã sẵn sàng tại cửa hàng được ${v.reminderDay} ngày.`,
      v.nextStep === 'CHOOSE_DATE'
        ? v.remainingAmount
          ? `Bạn mở đơn hàng để chọn ngày giao và trả nốt ${v.remainingAmount} nhé.`
          : 'Bạn mở đơn hàng để chọn ngày giao nhé.'
        : v.remainingAmount
          ? `Bạn còn phải trả ${v.remainingAmount}: trả trong đơn hàng hoặc tại cửa hàng, rồi nhận nhẫn trong giờ mở cửa nhé.`
          : !v.orderCode && v.feeAmount
            ? `Bạn mở yêu cầu để thanh toán ${v.feeAmount}, rồi đến nhận trong giờ mở cửa nhé.`
            : 'Bạn đến nhận trong giờ mở cửa nhé.',
    ],
    facts: (v) =>
      v.remainingAmount
        ? facts('Còn phải trả', v.remainingAmount, ...subjectFact(v))
        : facts(...subjectFact(v), 'Đã chờ', `${v.reminderDay} ngày`),
  },
  CLAIM_ACTION_NEEDED: {
    required: ['claimNo', 'task', 'actionPath'],
    choices: { task: ['ADD_INFO', 'BRING_RING'] },
    email: true,
    title: (v) =>
      v.task === 'BRING_RING'
        ? `Mời bạn mang nhẫn đến cửa hàng cho yêu cầu ${v.claimNo}`
        : `Yêu cầu ${v.claimNo} cần bạn bổ sung thông tin`,
    body: (v) =>
      v.task === 'BRING_RING'
        ? [
            'Cửa hàng cần kiểm tra trực tiếp chiếc nhẫn.',
            'Bạn mang nhẫn đến trong giờ mở cửa, không cần đặt lịch.',
          ]
        : [
            'Cửa hàng cần thêm thông tin để đánh giá yêu cầu của bạn.',
            'Mở yêu cầu để xem cần bổ sung gì.',
          ],
    facts: (v) =>
      facts(
        'Yêu cầu',
        v.claimNo,
        'Cần làm',
        v.task === 'BRING_RING' ? 'Mang nhẫn đến' : 'Bổ sung thông tin',
      ),
  },
  // `workingDays` instead of `expectedDate`: the store does not have the ring yet.
  CLAIM_DECISION_READY: {
    required: ['claimNo', 'decision', 'actionPath'],
    // REFUND_PROPOSED is for the buyer; OWNER_DECIDES tells whoever else sent the claim, without the amount.
    choices: {
      decision: ['PROPOSED', 'REFUND_PROPOSED', 'OWNER_DECIDES', 'REJECTED'],
    },
    requiredFor: (v) => {
      switch (v.decision) {
        case 'PROPOSED':
          return [
            'solution',
            'feeAmount',
            v.workingDays ? 'workingDays' : 'expectedDate',
          ];
        case 'REFUND_PROPOSED':
          return ['refundAmount'];
        default:
          return [];
      }
    },
    email: true,
    title: (v) =>
      v.decision === 'REJECTED'
        ? `Yêu cầu ${v.claimNo} chưa được chấp nhận`
        : `Yêu cầu ${v.claimNo} đã có phương án xử lý`,
    body: (v) => {
      switch (v.decision) {
        case 'PROPOSED':
          return [
            `Cửa hàng đề xuất ${v.solution}, phí ${v.feeAmount}, ${claimDuration(v)}.`,
            'Mở yêu cầu để đồng ý hoặc từ chối.',
          ];
        case 'REFUND_PROPOSED':
          return [
            `Cửa hàng đề xuất hoàn cho bạn ${v.refundAmount}.`,
            'Mở yêu cầu để xem phương án, rồi đồng ý hoặc từ chối.',
          ];
        case 'OWNER_DECIDES':
          return [
            'Cửa hàng đã gửi phương án cho người mua nhẫn, và người mua là người quyết định.',
            'Bạn không cần làm gì lúc này.',
          ];
        default:
          return [
            'Cửa hàng đã xem xét và chưa thể nhận xử lý yêu cầu này.',
            'Mở yêu cầu để xem lý do.',
          ];
      }
    },
    facts: (v) => {
      switch (v.decision) {
        case 'PROPOSED':
          return facts(
            'Phí xử lý',
            v.feeAmount,
            'Dự kiến xong',
            v.expectedDate ||
              (v.workingDays === '0'
                ? 'Trong lúc bạn chờ'
                : `${v.workingDays} ngày làm việc`),
          );
        case 'REFUND_PROPOSED':
          return facts('Số tiền hoàn', v.refundAmount, 'Yêu cầu', v.claimNo);
        case 'OWNER_DECIDES':
          return facts('Yêu cầu', v.claimNo, 'Kết quả', 'Chờ người mua');
        default:
          return facts('Yêu cầu', v.claimNo, 'Kết quả', 'Chưa chấp nhận');
      }
    },
  },
  // V3 sends `claimNo`, and `feeAmount` when there is something to pay. The old flow sends neither.
  // `work` EXCHANGE: a new ring instead of the old one.
  CLAIM_SERVICE_READY: {
    required: ['actionPath'],
    choices: { work: ['EXCHANGE'] },
    requiredFor: orderUnlessClaim,
    email: true,
    title: (v) =>
      v.claimNo
        ? `Nhẫn của yêu cầu ${v.claimNo} đã ${v.work ? 'làm lại' : 'sửa'} xong`
        : 'Nhẫn hậu mãi đã sẵn sàng nhận',
    body: (v) =>
      v.claimNo
        ? [
            v.orderCode
              ? `Nhẫn của đơn ${v.orderCode} đã qua kiểm tra chất lượng.`
              : 'Nhẫn của bạn đã qua kiểm tra chất lượng.',
            v.feeAmount
              ? `Mở yêu cầu để thanh toán ${v.feeAmount}, sau đó bạn sẽ nhận mã QR để lấy nhẫn.`
              : 'Mở yêu cầu để lấy mã QR nhận nhẫn.',
          ]
        : [
            `Nhẫn hậu mãi của đơn ${v.orderCode} đã qua kiểm tra và có thể nhận tại cửa hàng.`,
          ],
    facts: (v) =>
      v.feeAmount && v.claimNo
        ? facts('Cần thanh toán', v.feeAmount, 'Yêu cầu', v.claimNo)
        : facts(...subjectFact(v), 'Tình trạng', 'Sẵn sàng nhận'),
  },
  // --- Customer, only in the app ---
  ORDER_PAYMENT_EXPIRED: {
    required: ['orderCode', 'actionPath'],
    email: false,
    title: (v) => `Đơn ${v.orderCode} đã hết hạn thanh toán đặt cọc`,
    body: (v) => [
      `Đơn ${v.orderCode} chưa được thanh toán đặt cọc trong thời hạn nên đã hết hiệu lực.`,
    ],
  },
  // `cause`: the rings are made a second time.
  ORDER_IN_PRODUCTION: {
    required: ['orderCode', 'actionPath'],
    choices: { cause: ['PARCEL_LOST'] },
    email: false,
    title: (v) =>
      v.cause === 'PARCEL_LOST'
        ? `Nhẫn của đơn ${v.orderCode} được làm lại`
        : `Đơn ${v.orderCode} đã bắt đầu chế tác`,
    body: (v) =>
      v.cause === 'PARCEL_LOST'
        ? [
            `Kiện hàng của đơn ${v.orderCode} bị thất lạc khi giao. Cửa hàng đang làm lại nhẫn cho bạn và bạn không phải trả thêm.`,
            'Chúng tôi sẽ báo bạn khi nhẫn xong.',
          ]
        : [
            `Nhẫn của đơn ${v.orderCode} đã được chuyển sang chế tác.`,
            'Bạn có thể theo dõi tiến độ trong đơn hàng.',
          ],
  },
  PRODUCTION_DELAYED: {
    required: ['orderCode', 'expectedDate', 'actionPath'],
    email: false,
    title: (v) => `Đơn ${v.orderCode} sẽ xong muộn hơn dự kiến`,
    body: (v) => [
      `Nhẫn dự kiến hoàn thành vào ngày ${v.expectedDate}.`,
      'Chúng tôi sẽ báo bạn khi nhẫn xong.',
    ],
  },
  DELIVERY_SAME_DAY_RESULT: {
    required: ['orderCode', 'result', 'actionPath'],
    choices: { result: ['APPROVED', 'DECLINED'] },
    email: false,
    title: (v) =>
      v.result === 'APPROVED'
        ? `Đơn ${v.orderCode} được giao trong ngày`
        : `Đơn ${v.orderCode} chưa giao được trong ngày`,
    body: (v) => [
      v.result === 'APPROVED'
        ? 'Cửa hàng đã nhận giao nhẫn trong hôm nay. Chúng tôi sẽ báo giờ dự kiến sau khi xếp chuyến.'
        : 'Hôm nay cửa hàng không còn chuyến phù hợp. Lịch giao bạn đã đặt vẫn giữ nguyên.',
    ],
  },
  DELIVERY_DEPARTED: {
    required: ['orderCode', 'actionPath'],
    email: false,
    title: (v) => `Shipper đã xuất phát giao đơn ${v.orderCode}`,
    body: (v) => [
      `Nhẫn của đơn ${v.orderCode} đã rời cửa hàng để giao.`,
      'Vui lòng chuẩn bị mã nhận hàng và theo dõi lịch giao trong đơn hàng.',
    ],
  },
  DELIVERY_ETA_NEAR: {
    required: ['orderCode', 'estimatedArrival', 'actionPath'],
    email: false,
    title: (v) => `Nhẫn của đơn ${v.orderCode} sắp đến`,
    body: (v) => [
      `Shipper dự kiến đến khoảng ${v.estimatedArrival}.`,
      'Vui lòng chuẩn bị mã nhận hàng để nhận nhẫn.',
    ],
  },
  DELIVERY_FAILED: {
    required: ['orderCode', 'actionPath'],
    email: false,
    title: (v) => `Giao nhẫn đơn ${v.orderCode} chưa thành công`,
    body: (v) => [
      `Lần giao nhẫn của đơn ${v.orderCode} chưa thành công.`,
      'Vui lòng mở đơn hàng để xem hướng dẫn nhận lại nhẫn.',
    ],
  },
  ORDER_COMPLETED: {
    required: ['orderCode', 'warrantyUntil', 'actionPath'],
    email: false,
    title: (v) => `Đơn ${v.orderCode} đã hoàn tất`,
    body: (v) => [
      'Cảm ơn bạn đã nhận nhẫn.',
      `Nhẫn được bảo hành đến hết ngày ${v.warrantyUntil}.`,
    ],
  },
  CLAIM_RECEIVED: {
    required: ['claimNo', 'actionPath'],
    email: false,
    title: (v) => `MEMORA đã nhận yêu cầu ${v.claimNo}`,
    body: () => [
      'Cửa hàng sẽ xem và trả lời bạn sớm.',
      'Mở yêu cầu để theo dõi.',
    ],
  },
  CLAIM_ETA_CHANGED: {
    required: ['claimNo', 'expectedDate', 'actionPath'],
    email: false,
    title: (v) => `Yêu cầu ${v.claimNo} đổi ngày sửa xong`,
    body: (v) => [`Nhẫn dự kiến sửa xong vào ngày ${v.expectedDate}.`],
  },
  CLAIM_CLOSED: {
    required: ['claimNo', 'actionPath'],
    email: false,
    title: (v) => `Yêu cầu ${v.claimNo} đã hoàn tất`,
    body: () => ['Cảm ơn bạn. Mở yêu cầu để xem lại kết quả xử lý.'],
  },
  STORE_QUESTION_ANSWERED: {
    required: ['actionPath'],
    email: false,
    title: () => 'Cửa hàng đã trả lời câu hỏi của bạn',
    body: () => ['Mở khung chat để đọc câu trả lời.'],
  },
  // --- Staff ---
  // `cause` OVERDUE: the day the store meant to answer is over.
  QUOTE_REVIEW_NEEDED: {
    required: ['designName', 'versionNo', 'actionPath'],
    choices: { cause: ['OVERDUE'] },
    email: false,
    title: (v) =>
      v.cause ? 'Thiết kế đã quá hạn trả lời khách' : 'Có thiết kế cần bạn xem',
    body: (v) => [
      `${v.designName} (phiên bản ${v.versionNo}) đang chờ bạn xem có chế tác được không.`,
      ...(v.cause
        ? ['Khách đã chờ quá hạn cửa hàng hẹn trả lời. Hãy xem sớm.']
        : []),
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
  // Another Jeweler has it now, or its order was cancelled.
  WORK_ORDER_WITHDRAWN: {
    required: ['workOrderNo', 'cause', 'actionPath'],
    choices: { cause: ['REASSIGNED', 'ORDER_CANCELLED', 'REPAIR_STOPPED'] },
    email: false,
    title: (v) => `Lệnh ${v.workOrderNo} không còn là việc của bạn`,
    body: (v) =>
      v.cause === 'REASSIGNED'
        ? [
            `Quản lý đã giao lệnh sản xuất ${v.workOrderNo} cho thợ khác.`,
            'Vui lòng bàn giao vật tư và nhẫn đang làm, nếu có.',
          ]
        : [
            v.cause === 'REPAIR_STOPPED'
              ? `Quản lý đã dừng việc sửa nhẫn của lệnh ${v.workOrderNo}.`
              : `Đơn hàng của lệnh sản xuất ${v.workOrderNo} đã bị hủy.`,
            'Vui lòng dừng làm và trả vật tư đã nhận cho Quản lý.',
          ],
  },
  QC_REWORK_REQUIRED: {
    required: ['workOrderNo', 'actionPath'],
    email: false,
    title: (v) => `Lệnh ${v.workOrderNo} không đạt kiểm định, cần làm lại`,
    body: (v) => [
      `Nhẫn của lệnh sản xuất ${v.workOrderNo} không đạt kiểm định chất lượng.`,
      'Mở lệnh để xem lý do, sửa lại rồi gửi kiểm tra lần nữa.',
    ],
  },
  PRODUCTION_INCIDENT_RESOLVED: {
    required: ['workOrderNo', 'actionPath'],
    email: false,
    title: (v) => `Sự cố của lệnh ${v.workOrderNo} đã được xử lý`,
    body: (v) => [
      `Quản lý đã xử lý sự cố bạn báo trên lệnh sản xuất ${v.workOrderNo}.`,
      ...(v.note ? [`Lời nhắn: ${v.note}`] : []),
      'Mở lệnh để nhận vật tư mới, nếu có, và làm tiếp.',
    ],
  },
  // `cause`: the quote expired and the customer asked for a new one. RENEWED: the system already sent it.
  // The two OVERDUE: the day the store meant to answer is over, and who has to act.
  QUOTE_PRICING_NEEDED: {
    required: ['designName', 'versionNo', 'actionPath'],
    choices: {
      cause: ['RENEWAL_ASKED', 'RENEWED', 'REVIEW_OVERDUE', 'PRICE_OVERDUE'],
    },
    requiredFor: (v) => (v.cause === 'RENEWED' ? ['price'] : []),
    email: false,
    title: (v) => pricingNotice(v).title,
    body: (v) => pricingNotice(v).body,
  },
  // `stage` READY_TO_ASSIGN: later, when a Manager has to give a ring of the order to a Jeweler.
  ORDER_DEPOSITED: {
    required: ['orderCode', 'actionPath'],
    choices: { stage: ['READY_TO_ASSIGN'] },
    email: false,
    title: (v) =>
      v.stage
        ? `Đơn ${v.orderCode} có nhẫn sẵn sàng giao thợ`
        : `Đơn ${v.orderCode} đã được đặt cọc`,
    body: (v) => [
      v.stage
        ? 'Nhẫn đã đủ vật tư, hình khắc nếu có đã được xác nhận. Mở đơn hàng để giao việc cho thợ.'
        : 'Mở đơn hàng để chuẩn bị sản xuất.',
    ],
  },
  // `claimNo`: a ring of the order is made again for this claim, and its customer has nothing to choose.
  MATERIAL_SHORTAGE: {
    required: ['orderCode', 'parts', 'actionPath'],
    email: false,
    title: (v) =>
      v.claimNo
        ? `Nhẫn làm lại của yêu cầu ${v.claimNo} thiếu nguyên liệu`
        : `Đơn ${v.orderCode} thiếu nguyên liệu`,
    body: (v) =>
      v.claimNo
        ? [
            `Kho không đủ để làm lại nhẫn của yêu cầu ${v.claimNo}: ${v.parts}.`,
            'Nhập thêm hàng để thợ làm tiếp.',
          ]
        : [
            `Kho không đủ cho đơn ${v.orderCode}: ${v.parts}.`,
            'Nhập ngày dự kiến có hàng, hoặc báo không mua được, để khách chọn.',
          ],
  },
  PRODUCTION_ISSUE_REPORTED: {
    required: ['workOrderNo', 'actionPath'],
    email: false,
    title: (v) => `Phiếu ${v.workOrderNo} có vấn đề cần xử lý`,
    body: () => [
      'Thợ vừa báo lỗi hoặc thiếu vật tư.',
      'Mở phiếu để xem và xử lý.',
    ],
  },
  QC_PENDING: {
    required: ['workOrderNo', 'actionPath'],
    email: false,
    title: (v) => `Phiếu ${v.workOrderNo} đang chờ kiểm định`,
    body: () => ['Thợ đã làm xong. Mở phiếu để kiểm tra chất lượng.'],
  },
  DELIVERY_REQUEST_RECEIVED: {
    required: ['orderCode', 'actionPath'],
    email: false,
    title: (v) => `Đơn ${v.orderCode} có yêu cầu giao hàng`,
    body: () => [
      'Khách xin giao trong ngày hoặc cần cửa hàng hỗ trợ lịch giao.',
      'Mở đơn hàng để trả lời khách.',
    ],
  },
  DELIVERY_TRIP_LATE: {
    required: ['tripDate', 'actionPath'],
    choices: { cause: ['NOT_PUBLISHED'] },
    email: false,
    title: (v) =>
      v.cause === 'NOT_PUBLISHED'
        ? `Chuyến giao ngày ${v.tripDate} chưa công bố`
        : `Chuyến giao ngày ${v.tripDate} đang trễ hoặc chưa đóng`,
    body: (v) =>
      v.cause === 'NOT_PUBLISHED'
        ? [
            'Sắp đến giờ xuất phát, khách và người giao chưa được báo.',
            'Mở chuyến giao để kiểm tra và công bố.',
          ]
        : ['Mở chuyến giao để kiểm tra với shipper.'],
  },
  // `NO_TRIP`: `orderCode` can name several orders of that day. Without a cause the delivery failed.
  DELIVERY_EXCEPTION: {
    required: ['orderCode', 'actionPath'],
    choices: { cause: ['NO_TRIP', 'PARCEL_ISSUE', 'CODE_LOCKED'] },
    requiredFor: (v) => (v.cause === 'NO_TRIP' ? ['deliveryDate'] : []),
    email: false,
    title: (v) =>
      v.cause === 'NO_TRIP'
        ? `Có đơn giao ngày ${v.deliveryDate} chưa có chuyến`
        : `Đơn ${v.orderCode} gặp vấn đề khi giao`,
    body: (v) => {
      switch (v.cause) {
        case 'NO_TRIP':
          return [
            `Chưa xếp được chuyến cho: ${v.orderCode}.`,
            'Mở lịch chuyến giao để xếp chuyến, đổi người giao hoặc hẹn khách ngày khác.',
          ];
        case 'PARCEL_ISSUE':
          return [
            'Người giao báo kiện hàng có vấn đề trước khi xuất phát.',
            'Mở chuyến giao để xem và xử lý, chuyến chưa thể xuất phát.',
          ];
        case 'CODE_LOCKED':
          return [
            'Mã nhận hàng bị nhập sai quá số lần cho phép nên đã bị khóa.',
            'Liên hệ người giao và khách, rồi tạo mã mới trong đơn hàng.',
          ];
        default:
          return [
            'Giao chưa thành công hoặc kiện hàng có vấn đề.',
            'Mở đơn hàng để xử lý.',
          ];
      }
    },
  },
  CLAIM_ESCALATED: {
    required: ['claimNo', 'actionPath'],
    email: false,
    title: (v) => `Yêu cầu ${v.claimNo} cần quản lý quyết định`,
    body: () => ['Mở yêu cầu để xem và quyết định.'],
  },
  ORDER_STALE: {
    required: ['orderCode', 'waitingDays', 'actionPath'],
    email: false,
    title: (v) => `Đơn ${v.orderCode} đứng yên ${v.waitingDays} ngày`,
    body: (v) => [
      `Đơn không có thay đổi nào trong ${v.waitingDays} ngày. Mở đơn hàng để kiểm tra.`,
    ],
  },
  // Without `cause`: its due time is over.
  CLAIM_OVERDUE: {
    required: ['claimNo', 'actionPath'],
    choices: {
      cause: [
        'NO_JEWELER',
        'STONE_MISSING',
        'PART_MISSING',
        'WORKSHOP_BLANK_NOT_READY',
        'NOT_COLLECTED',
      ],
    },
    email: false,
    title: (v) =>
      v.cause === 'NOT_COLLECTED'
        ? `Khách chưa nhận nhẫn của yêu cầu ${v.claimNo}`
        : v.cause
          ? `Yêu cầu ${v.claimNo} chưa bắt đầu làm được`
          : `Yêu cầu ${v.claimNo} đã quá hạn`,
    body: (v) => [claimHoldUp(v), 'Mở yêu cầu để xem.'],
  },
  // Without `cause`: a refund that failed, or whose result is not known.
  REFUND_NEEDS_REVIEW: {
    required: ['orderCode', 'amount', 'actionPath'],
    choices: {
      cause: [
        'LATE_MONEY',
        'WRONG_AMOUNT',
        'BALANCE_OVERPAID',
        'OVERPAID',
        'FEE_PAID_TWICE',
        'FEE_WRONG_AMOUNT',
        'CUSTOMER_CANCELLED',
        'RING_RETURNED',
        'DELIVERY_FEE_BACK',
      ],
    },
    requiredFor: (v) => (v.cause === 'RING_RETURNED' ? ['claimNo'] : []),
    email: true,
    title: (v) =>
      v.cause
        ? `Đơn ${v.orderCode} có tiền cần hoàn lại khách`
        : `Hoàn tiền đơn ${v.orderCode} cần kiểm tra`,
    body: (v) =>
      v.cause
        ? [refundCause(v), 'Mở đơn để kiểm tra và hoàn lại cho khách.']
        : [
            `Lệnh hoàn ${v.amount} của đơn ${v.orderCode} bị lỗi hoặc chưa rõ kết quả.`,
            'Kiểm tra trước khi chuyển lại để tránh hoàn hai lần.',
          ],
    facts: (v) => facts('Số tiền hoàn', v.amount, 'Đơn hàng', v.orderCode),
  },
  // `news`: what the customer did. The old flow does not send it.
  STORE_QUESTION_RECEIVED: {
    required: ['actionPath'],
    email: false,
    title: () => 'Có câu hỏi mới từ khách',
    body: () => [
      'Khách gửi câu hỏi cho cửa hàng trong khung chat và đang chờ trả lời.',
    ],
  },
  CLAIM_SUBMITTED: {
    required: ['claimNo', 'actionPath'],
    choices: { news: ['NEW', 'ANSWERED', 'AGREED', 'REFUSED'] },
    email: false,
    title: (v) => {
      switch (v.news) {
        case 'ANSWERED':
          return `Khách đã bổ sung thông tin cho yêu cầu ${v.claimNo}`;
        case 'AGREED':
          return `Khách đồng ý phương án của yêu cầu ${v.claimNo}`;
        case 'REFUSED':
          return `Khách từ chối phương án của yêu cầu ${v.claimNo}`;
        default:
          return `Có yêu cầu hậu mãi mới ${v.claimNo}`;
      }
    },
    body: (v) => {
      switch (v.news) {
        case 'ANSWERED':
          return ['Mở yêu cầu để xem thông tin và xử lý tiếp.'];
        case 'AGREED':
          return ['Mở yêu cầu để làm bước tiếp theo.'];
        case 'REFUSED':
          return ['Mở yêu cầu để xem lý do và đề xuất lại.'];
        default:
          return ['Mở yêu cầu để xem và trả lời khách.'];
      }
    },
  },
  DELIVERY_TRIP_ASSIGNED: {
    required: ['tripDate', 'actionPath'],
    choices: SESSIONS,
    email: false,
    title: () => 'Chuyến giao đã được công bố',
    body: (v) => [
      `Chuyến giao ${tripDay(v)} đã được công bố.`,
      'Bạn có thể xem kiện hàng và lịch giao trong ứng dụng.',
    ],
  },
  DELIVERY_TRIP_CHANGED: {
    required: ['tripDate', 'actionPath'],
    choices: SESSIONS,
    email: false,
    title: (v) => `Chuyến giao ${tripDay(v)} đã thay đổi`,
    body: () => [
      'Chuyến đã được đổi hoặc hủy. Mở chuyến giao để xem lịch mới.',
    ],
  },
  // --- Old flows, see NOTIFICATION_TYPES ---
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
    choices: REMINDER_DAYS,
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
  DELIVERY_DATE_RELEASED: {
    required: ['orderCode', 'deliveryDate', 'actionPath'],
    email: true,
    title: (v) => `Đơn ${v.orderCode} cần chọn lại ngày giao`,
    body: (v) => [
      `Lịch giao dự kiến ngày ${v.deliveryDate} hết hạn giữ chỗ vì chưa đủ thanh toán vào giờ chốt.`,
      'Mời bạn mở đơn hàng để chọn ngày mới. Khoản thanh toán hợp lệ vẫn được ghi nhận cho đơn.',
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
  CLAIM_PICKUP_REMINDER: {
    required: ['orderCode', 'reminderDay', 'actionPath'],
    choices: REMINDER_DAYS,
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
