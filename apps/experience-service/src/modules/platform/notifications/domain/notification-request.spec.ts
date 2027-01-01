import {
  NOTIFICATION_TYPES,
  type EnqueueNotificationRequest,
  type NotificationType,
} from '@app/contracts';
import { decodeInboxCursor, encodeInboxCursor } from './inbox-cursor';
import {
  NOTIFICATION_CATALOG,
  parseStoredExtras,
  toStoredExtras,
  type NotificationFacts,
} from './notification-catalog';
import {
  NOTIFICATION_REASONS,
  parseNotificationRequest,
} from './notification-request';
import { sampleDraft } from './notification-samples';

const USER = '11111111-1111-4111-8111-111111111111';

/** The required variables; the first value of the ones with choices. */
function sample(type: NotificationType): Record<string, string> {
  const { required, choices, requiredFor } = NOTIFICATION_CATALOG[type];
  const fill = (keys: readonly string[]) =>
    Object.fromEntries(
      keys.map((key) => [key, choices?.[key]?.[0] ?? `[${key}]`]),
    );
  const variables = { ...fill(required), actionPath: '/orders/1' };
  return { ...variables, ...fill(requiredFor?.(variables) ?? []) };
}

function request(
  change: Partial<EnqueueNotificationRequest> = {},
): EnqueueNotificationRequest {
  return {
    eventKey: 'ORDER_CANCELLED:1',
    notificationType: 'ORDER_CANCELLED',
    userId: USER,
    variables: { orderCode: 'MEM-1', actionPath: '/orders/1' },
    ...change,
  };
}

describe('notification catalog', () => {
  it.each(NOTIFICATION_TYPES)('%s has a complete text', (type) => {
    const { draft } = parseNotificationRequest(
      request({ notificationType: type, variables: sample(type) }),
    );
    expect(`${draft.title} ${draft.body}`).not.toMatch(/undefined|null/);
    expect(draft.title.length).toBeLessThanOrEqual(200);
    expect(draft.actionPath).toBe('/orders/1');
    // Every variable but the path is really used, so a caller never sends one for nothing.
    const shown = `${draft.title} ${draft.body} ${JSON.stringify(draft.facts)}`;
    for (const [key, value] of Object.entries(sample(type))) {
      if (value === `[${key}]`) expect(shown).toContain(value);
    }
  });

  it.each(NOTIFICATION_TYPES)('%s has a sample for its test notice', (type) => {
    const { title, body, actionPath, emailStatus } = sampleDraft(
      type,
      'test:1',
    );
    expect(title).toMatch(/^\[Thử\] ./);
    expect(`${title} ${body}`).not.toMatch(/undefined|null/);
    expect(actionPath).toBe('/');
    // The email job must not send it a second time.
    expect(emailStatus).toBe('NONE');
  });

  it('emails 17 of the 46 types of V3, each with two facts', () => {
    const drafts = NOTIFICATION_TYPES.map(
      (type) =>
        parseNotificationRequest(
          request({
            notificationType: type,
            variables: { ...sample(type), paidAmount: '640.000đ' },
          }),
        ).draft,
    );
    const emailed = drafts.filter((draft) => draft.emailStatus === 'PENDING');
    expect(
      emailed.filter((draft) => draft.facts).map((d) => d.notificationType),
    ).toEqual([
      'QUOTE_RESULT',
      'PAYMENT_SUCCEEDED',
      'REFUND_PAID',
      'ORDER_CANCELLED',
      'ENGRAVING_REQUIRED',
      'MATERIAL_DELAYED',
      'ORDER_READY',
      'DELIVERY_DATE_CONFIRMED',
      'DELIVERY_ETA_ANNOUNCED',
      'DELIVERY_ETA_CHANGED',
      'DELIVERY_REBOOK',
      'DELIVERY_PROPOSAL',
      'PICKUP_REMINDER',
      'CLAIM_ACTION_NEEDED',
      'CLAIM_DECISION_READY',
      'CLAIM_SERVICE_READY',
      'REFUND_NEEDS_REVIEW',
    ]);
    // The other emails are the types of the old flows, which follow the 46.
    for (const draft of emailed.filter((d) => !d.facts)) {
      expect(
        NOTIFICATION_TYPES.indexOf(draft.notificationType),
      ).toBeGreaterThanOrEqual(46);
    }
    for (const { facts } of emailed) {
      for (const { label, value } of facts ?? []) {
        expect(label && value).toBeTruthy();
        expect(value).not.toContain('undefined');
      }
    }
  });

  it('reads stored facts back, and nothing else', () => {
    const facts: NotificationFacts = [
      { label: 'Giá báo', value: '3.850.000đ' },
      { label: 'Giữ giá đến', value: '31/12/2026' },
    ];
    expect(parseStoredExtras(facts)).toEqual({ facts });
    for (const extras of [
      { facts, attachmentAssetId: USER },
      { facts: undefined, attachmentAssetId: USER },
    ]) {
      expect(parseStoredExtras(toStoredExtras(extras))).toEqual(extras);
    }
    for (const stored of [null, {}, [], [facts[0]], [facts[0], { label: 1 }]]) {
      expect(parseStoredExtras(stored)).toEqual({ facts: undefined });
    }
  });

  it('emails a cancelled order only when the customer has paid', () => {
    const status = (paidAmount?: string) =>
      parseNotificationRequest(
        request({
          variables: {
            orderCode: 'MEM-1',
            actionPath: '/orders/1',
            ...(paidAmount && { paidAmount }),
          },
        }),
      ).draft;
    expect(status('640.000đ')).toMatchObject({
      emailStatus: 'PENDING',
      facts: [{ value: 'MEM-1' }, { value: '640.000đ' }],
    });
    expect(status().emailStatus).toBe('NONE');
    expect(status().facts).toBeUndefined();
  });

  // Every value of every variable with choices, with and without the optional ones.
  it.each(NOTIFICATION_TYPES)('%s has a text for every choice', (type) => {
    const { choices = {}, requiredFor } = NOTIFICATION_CATALOG[type];
    for (const [key, values] of Object.entries(choices)) {
      for (const value of values) {
        const base = { ...sample(type), [key]: value };
        for (const key2 of requiredFor?.(base) ?? []) {
          // What has choices itself needs one of them.
          base[key2] ??= choices[key2]?.[0] ?? `[${key2}]`;
        }
        const { draft } = parseNotificationRequest(
          request({ notificationType: type, variables: base }),
        );
        expect(JSON.stringify(draft)).not.toMatch(/undefined|null/);
      }
      expect(() =>
        parseNotificationRequest(
          request({
            notificationType: type,
            variables: { ...sample(type), [key]: 'OTHER' },
          }),
        ),
      ).toThrow(NOTIFICATION_REASONS.INVALID_VARIABLES);
    }
  });

  it('tells the Manager that an order is paid, or that a ring can be made', () => {
    const titleOf = (stage?: string) =>
      parseNotificationRequest(
        request({
          notificationType: 'ORDER_DEPOSITED',
          variables: {
            orderCode: 'MEM-1',
            actionPath: '/admin/orders/1',
            ...(stage && { stage }),
          },
        }),
      ).draft.title;
    expect(titleOf()).toBe('Đơn MEM-1 đã được đặt cọc');
    expect(titleOf('READY_TO_ASSIGN')).toBe(
      'Đơn MEM-1 có nhẫn sẵn sàng giao thợ',
    );
    expect(() => titleOf('OTHER')).toThrow();
  });

  it('says what a customer with rings that are ready does next', () => {
    const text = (
      notificationType: NotificationType,
      more: Record<string, string>,
    ) =>
      parseNotificationRequest(
        request({
          notificationType,
          variables: { ...sample(notificationType), ...more },
        }),
      ).draft.body;
    const paid = (more: Record<string, string>) =>
      text('PAYMENT_SUCCEEDED', { amount: '100.000đ', ...more });
    const rest = { remainingAmount: '520.000đ' };
    expect(paid(rest)).toContain('khi nhẫn hoàn thành');
    expect(paid({ ...rest, nextStep: 'PAY_REST' })).toContain(
      'Phần còn lại là 520.000đ, bạn mở đơn hàng để thanh toán tiếp.',
    );
    expect(paid({ nextStep: 'CHOOSE_DATE' })).toContain('chọn lại ngày giao');
    expect(paid({})).not.toContain('ngày giao');
    expect(text('PICKUP_REMINDER', {})).toContain('đến nhận');
    expect(text('PICKUP_REMINDER', { nextStep: 'CHOOSE_DATE' })).toContain(
      'chọn ngày giao',
    );
    expect(
      text('REFUND_NEEDS_REVIEW', { cause: 'BALANCE_OVERPAID' }),
    ).toContain('nhiều hơn số còn phải trả');
  });

  it('says in the booking notice until when it is held, when that is known', () => {
    const text = (holdDeadline?: string) =>
      parseNotificationRequest(
        request({
          notificationType: 'DELIVERY_DATE_CONFIRMED',
          variables: {
            ...sample('DELIVERY_DATE_CONFIRMED'),
            ...(holdDeadline && { holdDeadline }),
          },
        }),
      ).draft.body;
    expect(text('16:00 30/12/2026')).toContain('16:00 30/12/2026');
    expect(text()).not.toContain('trước');
  });

  it('says what a delivery without a trip, a lost day and half a day of trips are about', () => {
    const draft = (
      notificationType: NotificationType,
      variables: Record<string, string>,
    ) =>
      parseNotificationRequest(
        request({
          notificationType,
          variables: { actionPath: '/', ...variables },
        }),
      ).draft;
    const noTrip = { orderCode: 'MEM1, MEM2', cause: 'NO_TRIP' };
    expect(
      draft('DELIVERY_EXCEPTION', { ...noTrip, deliveryDate: '02/03/2027' }),
    ).toMatchObject({
      title: 'Có đơn giao ngày 02/03/2027 chưa có chuyến',
      body: expect.stringContaining('MEM1, MEM2') as string,
    });
    expect(() => draft('DELIVERY_EXCEPTION', noTrip)).toThrow(
      NOTIFICATION_REASONS.MISSING_VARIABLE,
    );
    expect(draft('DELIVERY_EXCEPTION', { orderCode: 'MEM1' }).title).toBe(
      'Đơn MEM1 gặp vấn đề khi giao',
    );
    const rebook = draft('DELIVERY_REBOOK', {
      orderCode: 'MEM1',
      cancelledDate: '02/03/2027',
    });
    expect(rebook.body).toContain('không phải trả thêm');
    // Not a word of a delivery that failed.
    expect(rebook.body).not.toContain('chưa giao được');
    const trip = { tripDate: '02/03/2027', deliverySession: 'chiều' };
    expect(draft('DELIVERY_TRIP_CHANGED', trip).title).toBe(
      'Chuyến giao buổi chiều ngày 02/03/2027 đã thay đổi',
    );
    expect(draft('DELIVERY_TRIP_ASSIGNED', trip).body).toContain(
      'buổi chiều ngày 02/03/2027',
    );
  });

  it.each<[NotificationType, Record<string, string>, string, string]>([
    ['DELIVERY_DEPARTED', {}, 'MEM1', 'mã nhận hàng'],
    ['DELIVERY_ETA_NEAR', { estimatedArrival: '08:35' }, 'MEM1', '08:35'],
    ['DELIVERY_FAILED', {}, 'MEM1', ''],
    ['DELIVERY_REBOOK', {}, 'chọn lại ngày', 'chọn ngày khác'],
    [
      'DELIVERY_REBOOK',
      { nextStep: 'COLLECT_AT_STORE' },
      'đến cửa hàng nhận',
      'nhận tại cửa hàng',
    ],
    ['DELIVERY_EXCEPTION', { cause: 'PARCEL_ISSUE' }, 'MEM1', 'kiện hàng'],
    ['DELIVERY_EXCEPTION', { cause: 'CODE_LOCKED' }, 'MEM1', 'tạo mã mới'],
  ])(
    '%s %j tells of a delivery on its day',
    (notificationType, more, title, body) => {
      const { draft } = parseNotificationRequest(
        request({
          notificationType,
          variables: {
            orderCode: 'MEM1',
            actionPath: `/orders/${USER}`,
            ...more,
          },
        }),
      );
      expect(draft.title).toContain(title);
      expect(draft.body).toContain(body);
      expect(draft.body).not.toMatch(/mã QR|QR/);
      // Who may not pick a day is not told to pick one.
      if (more.nextStep) {
        expect(draft.title + draft.body).not.toMatch(/chọn (lại|ngày)/);
      }
    },
  );

  it.each<[NotificationType, Record<string, string>, string, string]>([
    [
      'CLAIM_DECISION_READY',
      { decision: 'REFUND_PROPOSED', refundAmount: '900.000đ' },
      'đã có phương án',
      'hoàn cho bạn 900.000đ',
    ],
    [
      'CLAIM_DECISION_READY',
      { decision: 'OWNER_DECIDES' },
      'đã có phương án',
      'người mua là người quyết định',
    ],
    ['CLAIM_SERVICE_READY', { work: 'EXCHANGE' }, 'đã làm lại xong', ''],
    ['CLAIM_SERVICE_READY', {}, 'đã sửa xong', ''],
    ['CLAIM_OVERDUE', { cause: 'PART_MISSING' }, 'chưa bắt đầu', 'nguyên liệu'],
    [
      'CLAIM_OVERDUE',
      { cause: 'WORKSHOP_BLANK_NOT_READY' },
      'chưa bắt đầu',
      'xưởng',
    ],
    [
      'MATERIAL_SHORTAGE',
      { orderCode: 'MEM1', parts: '1 × CZ' },
      'yêu cầu BH1',
      '1 × CZ',
    ],
    [
      'REFUND_NEEDS_REVIEW',
      { orderCode: 'MEM1', amount: '900.000đ', cause: 'RING_RETURNED' },
      '',
      'trả nhẫn theo yêu cầu BH1',
    ],
  ])(
    '%s %j tells of a ring made again or taken back',
    (type, more, title, body) => {
      const { draft } = parseNotificationRequest(
        request({
          notificationType: type,
          variables: { claimNo: 'BH1', actionPath: '/claims/1', ...more },
        }),
      );
      expect(draft.title).toContain(title);
      expect(draft.body).toContain(body);
      expect(`${draft.title} ${draft.body}`).not.toMatch(/undefined/);
      // Nobody of the claim has something to choose about the stock.
      expect(draft.body).not.toContain('để khách chọn');
    },
  );

  it.each<[NotificationType, string | undefined, string]>([
    ['QUOTE_REVIEW_NEEDED', undefined, 'cần bạn xem'],
    ['QUOTE_REVIEW_NEEDED', 'OVERDUE', 'quá hạn'],
    ['QUOTE_PRICING_NEEDED', undefined, 'cần báo giá'],
    ['QUOTE_PRICING_NEEDED', 'REVIEW_OVERDUE', 'thợ chưa xem'],
    ['QUOTE_PRICING_NEEDED', 'PRICE_OVERDUE', 'chờ bạn báo giá'],
  ])('%s %s says who has to act on a design', (type, cause, title) => {
    const { draft } = parseNotificationRequest(
      request({
        notificationType: type,
        variables: {
          designName: 'Nhẫn A',
          versionNo: '2',
          actionPath: '/admin/quote-requests/1',
          ...(cause && { cause }),
        },
      }),
    );
    expect(draft.title).toContain(title);
    expect(draft.body).toContain('Nhẫn A (phiên bản 2)');
  });

  it('names the claim for money and a pickup that belong to none of the orders', () => {
    const draft = (
      notificationType: NotificationType,
      more: Record<string, string> = {},
    ) =>
      parseNotificationRequest(
        request({
          notificationType,
          variables: { claimNo: 'BH1', actionPath: '/claims/1', ...more },
        }),
      ).draft;
    const paid = draft('PAYMENT_SUCCEEDED', {
      paymentLabel: 'phí dịch vụ',
      amount: '350.000đ',
    });
    expect(paid.title).toBe('Đã nhận 350.000đ phí dịch vụ yêu cầu BH1');
    expect(paid.body).toContain('mã QR nhận nhẫn');
    expect(paid.facts).toContainEqual({ label: 'Yêu cầu', value: 'BH1' });
    expect(draft('REFUND_PAID', { amount: '1đ' }).title).toContain('BH1');
    const reminder = draft('PICKUP_REMINDER', { reminderDay: '3' });
    expect(reminder.title).toBe('Nhẫn của yêu cầu BH1 đang chờ bạn');
    expect(reminder.body).not.toContain('thanh toán');
    expect(
      draft('PICKUP_REMINDER', { reminderDay: '3', feeAmount: '350.000đ' })
        .body,
    ).toContain('thanh toán 350.000đ');
    expect(draft('CLAIM_OVERDUE', { cause: 'NOT_COLLECTED' }).body).toContain(
      '30 ngày',
    );
    expect(draft('CLAIM_OVERDUE').title).toBe('Yêu cầu BH1 đã quá hạn');
    // One of the two has to be named.
    for (const type of ['PICKUP_REMINDER', 'REFUND_PAID'] as const) {
      const { claimNo: _no, orderCode: _code, ...rest } = sample(type);
      expect(() =>
        parseNotificationRequest(
          request({ notificationType: type, variables: rest }),
        ),
      ).toThrow(NOTIFICATION_REASONS.MISSING_VARIABLE);
    }
  });

  it('says when the work of a claim is done, and what the customer did', () => {
    const draft = (
      notificationType: NotificationType,
      more: Record<string, string>,
    ) =>
      parseNotificationRequest(
        request({
          notificationType,
          variables: { claimNo: 'BH1', actionPath: '/claims/1', ...more },
        }),
      ).draft;
    const offer = (more: Record<string, string>) =>
      draft('CLAIM_DECISION_READY', {
        decision: 'PROPOSED',
        solution: 'Đánh bóng',
        feeAmount: '350.000đ',
        ...more,
      });
    expect(offer({ expectedDate: '05/01/2027' }).body).toContain(
      'dự kiến xong ngày 05/01/2027',
    );
    expect(offer({ workingDays: '3' })).toMatchObject({
      body: expect.stringContaining(
        '3 ngày làm việc từ khi cửa hàng nhận nhẫn',
      ) as string,
      facts: [{ value: '350.000đ' }, { value: '3 ngày làm việc' }],
    });
    expect(offer({ workingDays: '0' }).body).toContain('trong lúc bạn chờ');
    expect(() => offer({})).toThrow(NOTIFICATION_REASONS.MISSING_VARIABLE);

    const news = (value?: string) =>
      draft('CLAIM_SUBMITTED', value ? { news: value } : {}).title;
    expect(news()).toBe(news('NEW'));
    expect(news('ANSWERED')).toContain('bổ sung');
    expect(news('AGREED')).toContain('đồng ý');
    expect(news('REFUSED')).toContain('từ chối');
  });

  it('offers a day, or says why there is none', () => {
    const draft = (
      notificationType: NotificationType,
      more: Record<string, string>,
    ) =>
      parseNotificationRequest(
        request({
          notificationType,
          variables: {
            orderCode: 'MEM1',
            actionPath: `/orders/${USER}`,
            ...more,
          },
        }),
      ).draft;
    const day = { deliveryDate: '02/03/2027', deliverySession: 'chiều' };
    const offer = draft('DELIVERY_PROPOSAL', { ...day, feeAmount: '90.000đ' });
    expect(offer.body).toContain('buổi chiều 02/03/2027, phí giao 90.000đ');
    const declined = { outcome: 'DECLINED', replyNote: 'Xa quá' };
    expect(draft('DELIVERY_PROPOSAL', declined).body).toContain('Xa quá');
    for (const missing of [day, { outcome: 'DECLINED' }]) {
      expect(() => draft('DELIVERY_PROPOSAL', missing)).toThrow(
        NOTIFICATION_REASONS.MISSING_VARIABLE,
      );
    }
    // The day that was booked before is still booked.
    const notToday = draft('DELIVERY_SAME_DAY_RESULT', { result: 'DECLINED' });
    expect(notToday.body).toContain('vẫn giữ nguyên');
    expect(notToday.body).not.toMatch(/chọn (lại|ngày)/);
  });

  it('tells the Manager why a trip is late', () => {
    const late = (more: object) =>
      parseNotificationRequest(
        request({
          notificationType: 'DELIVERY_TRIP_LATE',
          userId: '',
          roleCode: 'MANAGER',
          variables: {
            tripDate: '02/03/2027',
            actionPath: '/admin/fulfillment/delivery-trips?date=2027-03-02',
            ...more,
          },
        }),
      ).draft.title;
    expect(late({ cause: 'NOT_PUBLISHED' })).toContain('chưa công bố');
    expect(late({})).toContain('đang trễ hoặc chưa đóng');
  });
});

describe('parseNotificationRequest', () => {
  it('reads a request for one user and for a role', () => {
    expect(parseNotificationRequest(request()).recipient).toEqual({
      userId: USER,
    });
    expect(
      parseNotificationRequest(request({ userId: '', roleCode: 'MANAGER' }))
        .recipient,
    ).toEqual({ roleCode: 'MANAGER' });
  });

  it.each<[string, Partial<EnqueueNotificationRequest>]>([
    ['INVALID_EVENT_KEY', { eventKey: '' }],
    ['INVALID_EVENT_KEY', { eventKey: 'a b' }],
    ['INVALID_EVENT_KEY', { eventKey: 'x'.repeat(161) }],
    ['INVALID_TYPE', { notificationType: 'toString' as NotificationType }],
    ['INVALID_RECIPIENT', { userId: undefined }],
    ['INVALID_RECIPIENT', { roleCode: 'MANAGER' }],
    ['INVALID_RECIPIENT', { userId: 'someone@example.test' }],
    ['MISSING_VARIABLE', { variables: { actionPath: '/orders/1' } }],
    ['MISSING_VARIABLE', { variables: { orderCode: ' ', actionPath: '/' } }],
    [
      'MISSING_VARIABLE',
      {
        notificationType: 'QUOTE_RESULT',
        variables: { ...sample('QUOTE_RESULT'), price: '' },
      },
    ],
    [
      'INVALID_VARIABLES',
      { variables: { orderCode: 'a\nb', actionPath: '/' } },
    ],
    [
      'INVALID_VARIABLES',
      { variables: { orderCode: 'x'.repeat(501), actionPath: '/' } },
    ],
    [
      'INVALID_VARIABLES',
      {
        notificationType: 'UNCLAIMED_REMINDER',
        variables: { ...sample('UNCLAIMED_REMINDER'), reminderDay: '5' },
      },
    ],
    ...['https://evil.test', '//evil.test', 'orders/1', '/a b', '/\\evil'].map(
      (actionPath): [string, Partial<EnqueueNotificationRequest>] => [
        'INVALID_ACTION_PATH',
        { variables: { orderCode: 'MEM-1', actionPath } },
      ],
    ),
  ])('answers %s for %j', (reason, change) => {
    expect(() => parseNotificationRequest(request(change))).toThrow(
      NOTIFICATION_REASONS[reason as keyof typeof NOTIFICATION_REASONS],
    );
  });
});

describe('inbox cursor', () => {
  it('comes back as it was', () => {
    const cursor = {
      createdAt: new Date('2026-12-27T08:00:00.123Z'),
      id: USER,
    };
    expect(decodeInboxCursor(encodeInboxCursor(cursor))).toEqual(cursor);
  });

  it.each(['', 'abc', '%', Buffer.from(`x.${USER}`).toString('base64url')])(
    'refuses %j',
    (value) => {
      expect(decodeInboxCursor(value)).toBeUndefined();
    },
  );
});
