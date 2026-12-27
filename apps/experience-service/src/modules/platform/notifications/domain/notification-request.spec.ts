import {
  NOTIFICATION_TYPES,
  type EnqueueNotificationRequest,
  type NotificationType,
} from '@app/contracts';
import { decodeInboxCursor, encodeInboxCursor } from './inbox-cursor';
import { NOTIFICATION_CATALOG } from './notification-catalog';
import {
  NOTIFICATION_REASONS,
  parseNotificationRequest,
} from './notification-request';
import { sampleDraft } from './notification-samples';

const USER = '11111111-1111-4111-8111-111111111111';

function sample(type: NotificationType): Record<string, string> {
  const variables = Object.fromEntries(
    NOTIFICATION_CATALOG[type].required.map((key) => [key, `[${key}]`]),
  );
  return {
    ...variables,
    actionPath: '/orders/1',
    ...('reminderDay' in variables && { reminderDay: '7' }),
  };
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
    for (const key of NOTIFICATION_CATALOG[type].required) {
      if (key === 'actionPath') continue;
      expect(`${draft.title} ${draft.body}`).toContain(
        key === 'reminderDay' ? '7' : `[${key}]`,
      );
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

  it('emails what a customer has to know or do, not the work lists of staff', () => {
    const appOnly = NOTIFICATION_TYPES.filter(
      (type) => !NOTIFICATION_CATALOG[type].email,
    );
    expect([...appOnly].sort()).toEqual([
      'DELIVERY_ASSIGNMENT_REVOKED',
      'DELIVERY_RESCHEDULED',
      'DELIVERY_TRIP_ASSIGNED',
      'DELIVERY_TRIP_REASSIGNED',
      'DESIGN_APPROVED',
      'ORDER_IN_PRODUCTION',
      'ORDER_PAYMENT_EXPIRED',
      'PRODUCTION_INCIDENT_RESOLVED',
      'QC_REWORK_REQUIRED',
      'WORK_ORDER_ASSIGNED',
    ]);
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
