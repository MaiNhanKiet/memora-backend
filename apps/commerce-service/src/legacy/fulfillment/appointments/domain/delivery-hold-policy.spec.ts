import {
  deliveryBookingCutoff,
  deliveryHoldDeadline,
  deliveryHoldReminderAt,
} from './delivery-hold-policy';
import {
  isDeliveryDateOpen,
  lastBookableDeliveryDate,
} from './delivery-date-policy';

const at = (iso: string) => new Date(iso);

describe('delivery hold policy with configured values (plan A1, D4)', () => {
  it('computes the cutoff from the configured time on the day before', () => {
    expect(deliveryBookingCutoff('2026-12-20', '15:00')).toEqual(
      at('2026-12-19T08:00:00.000Z'),
    );
    expect(deliveryBookingCutoff('2026-12-20', '17:30')).toEqual(
      at('2026-12-19T10:30:00.000Z'),
    );
  });

  it('holds for the configured hours, never past the cutoff', () => {
    const start = at('2026-12-10T01:00:00.000Z');
    const cutoff = at('2026-12-19T08:00:00.000Z');
    expect(deliveryHoldDeadline(start, cutoff, 24)).toEqual(
      at('2026-12-11T01:00:00.000Z'),
    );
    expect(deliveryHoldDeadline(start, cutoff, 12)).toEqual(
      at('2026-12-10T13:00:00.000Z'),
    );
    expect(
      deliveryHoldDeadline(start, at('2026-12-10T05:00:00.000Z'), 24),
    ).toEqual(at('2026-12-10T05:00:00.000Z'));
  });

  it('plans the reminder the configured hours before the deadline; 0 means none', () => {
    const now = at('2026-12-10T01:00:00.000Z');
    const deadline = at('2026-12-11T01:00:00.000Z');
    expect(deliveryHoldReminderAt(deadline, now, 12)).toEqual(
      at('2026-12-10T13:00:00.000Z'),
    );
    expect(deliveryHoldReminderAt(deadline, now, 6)).toEqual(
      at('2026-12-10T19:00:00.000Z'),
    );
    expect(deliveryHoldReminderAt(deadline, now, 0)).toBeUndefined();
    // Less than the reminder lead remains at booking: no reminder.
    expect(deliveryHoldReminderAt(deadline, now, 25)).toBeUndefined();
  });

  it('keeps the deadline and reminder fixed at booking when the setting changes later', () => {
    // A booking made with 24 h / 12 h stores both instants; a later change to 12 h / 6 h only
    // affects bookings computed with the new values.
    const start = at('2026-12-10T01:00:00.000Z');
    const cutoff = at('2026-12-19T08:00:00.000Z');
    const before = deliveryHoldDeadline(start, cutoff, 24);
    const beforeReminder = deliveryHoldReminderAt(before, start, 12);
    const after = deliveryHoldDeadline(start, cutoff, 12);
    expect(before).toEqual(at('2026-12-11T01:00:00.000Z'));
    expect(beforeReminder).toEqual(at('2026-12-10T13:00:00.000Z'));
    expect(after).toEqual(at('2026-12-10T13:00:00.000Z'));
  });
});

describe('delivery booking window with configured days', () => {
  it('bounds the bookable dates by the configured window', () => {
    expect(lastBookableDeliveryDate('2026-12-10', 30)).toBe('2027-01-09');
    expect(lastBookableDeliveryDate('2026-12-10', 14)).toBe('2026-12-24');
    // Day 20 after today: open with 30 days, closed with 14 days.
    expect(isDeliveryDateOpen('2026-12-30', '2026-12-10', new Set(), 30)).toBe(
      true,
    );
    expect(isDeliveryDateOpen('2026-12-30', '2026-12-10', new Set(), 14)).toBe(
      false,
    );
  });
});
