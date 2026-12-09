import {
  SYSTEM_CONFIGURATION_DEFAULTS,
  SYSTEM_CONFIGURATION_KEYS,
  isDeliveryHoldPairValid,
  isSystemConfigurationKey,
  normalizeSystemConfigurationValue,
} from './system-configuration.registry';

describe('system configuration registry (plan A1)', () => {
  it('holds the 13 approved keys with their defaults', () => {
    expect(SYSTEM_CONFIGURATION_DEFAULTS).toEqual({
      DELIVERY_BOOKABLE_CAPACITY_RATIO: 0.85,
      REDELIVERY_FEE_VND: 30000,
      DELIVERY_BOOKING_CUTOFF_TIME: '15:00',
      DELIVERY_HOLD_HOURS: 24,
      DELIVERY_HOLD_REMINDER_HOURS: 12,
      DELIVERY_BOOKING_WINDOW_DAYS: 30,
      ROUTE_DEPARTURE_TIME: '08:00',
      ROUTE_FIRST_STOP_MAX_MINUTES: 60,
      ROUTE_SERVICE_MINUTES_PER_STOP: 10,
      ROUTE_MAX_DURATION_HOURS: 8.5,
      MANAGER_ALERT_EMAIL: '',
      NOTIFICATION_RETENTION_DAYS: 180,
      AUDIT_LOG_RETENTION_DAYS: 365,
    });
    expect(SYSTEM_CONFIGURATION_KEYS).toHaveLength(13);
  });

  it('accepts every default', () => {
    for (const key of SYSTEM_CONFIGURATION_KEYS)
      expect(
        normalizeSystemConfigurationValue(
          key,
          SYSTEM_CONFIGURATION_DEFAULTS[key],
        ),
      ).toEqual(SYSTEM_CONFIGURATION_DEFAULTS[key]);
  });

  it('knows only registry keys', () => {
    expect(isSystemConfigurationKey('DELIVERY_HOLD_HOURS')).toBe(true);
    expect(isSystemConfigurationKey('toString')).toBe(false);
    expect(isSystemConfigurationKey('UNKNOWN')).toBe(false);
    expect(isSystemConfigurationKey(1)).toBe(false);
  });

  it.each([
    ['DELIVERY_BOOKABLE_CAPACITY_RATIO', 0.5, 0.5],
    ['DELIVERY_BOOKABLE_CAPACITY_RATIO', 1, 1],
    ['DELIVERY_BOOKABLE_CAPACITY_RATIO', 0.85, 0.85],
    ['DELIVERY_BOOKABLE_CAPACITY_RATIO', 0.49, undefined],
    ['DELIVERY_BOOKABLE_CAPACITY_RATIO', 1.01, undefined],
    ['DELIVERY_BOOKABLE_CAPACITY_RATIO', 0.855, undefined],
    ['REDELIVERY_FEE_VND', 0, 0],
    ['REDELIVERY_FEE_VND', 500000, 500000],
    ['REDELIVERY_FEE_VND', 500001, undefined],
    ['REDELIVERY_FEE_VND', 1.5, undefined],
    ['REDELIVERY_FEE_VND', '30000', undefined],
    ['DELIVERY_HOLD_HOURS', 1, 1],
    ['DELIVERY_HOLD_HOURS', 48, 48],
    ['DELIVERY_HOLD_HOURS', 0, undefined],
    ['DELIVERY_HOLD_HOURS', 49, undefined],
    ['DELIVERY_HOLD_REMINDER_HOURS', 0, 0],
    ['DELIVERY_HOLD_REMINDER_HOURS', 47, 47],
    ['DELIVERY_HOLD_REMINDER_HOURS', 48, undefined],
    ['DELIVERY_BOOKING_WINDOW_DAYS', 7, 7],
    ['DELIVERY_BOOKING_WINDOW_DAYS', 90, 90],
    ['DELIVERY_BOOKING_WINDOW_DAYS', 6, undefined],
    ['DELIVERY_BOOKING_WINDOW_DAYS', 91, undefined],
    ['ROUTE_FIRST_STOP_MAX_MINUTES', 15, 15],
    ['ROUTE_FIRST_STOP_MAX_MINUTES', 181, undefined],
    ['ROUTE_SERVICE_MINUTES_PER_STOP', 5, 5],
    ['ROUTE_SERVICE_MINUTES_PER_STOP', 61, undefined],
    ['ROUTE_MAX_DURATION_HOURS', 4, 4],
    ['ROUTE_MAX_DURATION_HOURS', 12, 12],
    ['ROUTE_MAX_DURATION_HOURS', 9.5, 9.5],
    ['ROUTE_MAX_DURATION_HOURS', 8.25, undefined],
    ['ROUTE_MAX_DURATION_HOURS', 12.5, undefined],
    ['NOTIFICATION_RETENTION_DAYS', 30, 30],
    ['NOTIFICATION_RETENTION_DAYS', 730, 730],
    ['NOTIFICATION_RETENTION_DAYS', 29, undefined],
    ['NOTIFICATION_RETENTION_DAYS', 180.5, undefined],
    ['AUDIT_LOG_RETENTION_DAYS', 90, 90],
    ['AUDIT_LOG_RETENTION_DAYS', 1825, 1825],
    ['AUDIT_LOG_RETENTION_DAYS', 89, undefined],
    ['AUDIT_LOG_RETENTION_DAYS', Number.NaN, undefined],
  ] as const)('NUMBER %s = %p -> %p', (key, value, expected) => {
    expect(normalizeSystemConfigurationValue(key, value)).toBe(expected);
  });

  it.each([
    ['DELIVERY_BOOKING_CUTOFF_TIME', '08:00', '08:00'],
    ['DELIVERY_BOOKING_CUTOFF_TIME', '20:00', '20:00'],
    ['DELIVERY_BOOKING_CUTOFF_TIME', '16:45', '16:45'],
    ['DELIVERY_BOOKING_CUTOFF_TIME', '07:45', undefined],
    ['DELIVERY_BOOKING_CUTOFF_TIME', '20:15', undefined],
    ['DELIVERY_BOOKING_CUTOFF_TIME', '15:10', undefined],
    ['DELIVERY_BOOKING_CUTOFF_TIME', '9:00', undefined],
    ['DELIVERY_BOOKING_CUTOFF_TIME', 1500, undefined],
    ['ROUTE_DEPARTURE_TIME', '05:00', '05:00'],
    ['ROUTE_DEPARTURE_TIME', '12:00', '12:00'],
    ['ROUTE_DEPARTURE_TIME', '04:45', undefined],
    ['ROUTE_DEPARTURE_TIME', '12:15', undefined],
  ] as const)('TIME %s = %p -> %p', (key, value, expected) => {
    expect(normalizeSystemConfigurationValue(key, value)).toBe(expected);
  });

  it.each([
    ['', ''],
    ['  manager@memora.vn ', 'manager@memora.vn'],
    ['not-an-email', undefined],
    ['a@b', undefined],
    [`${'a'.repeat(250)}@b.vn`, undefined],
    [42, undefined],
  ] as const)('EMAIL %p -> %p', (value, expected) => {
    expect(
      normalizeSystemConfigurationValue('MANAGER_ALERT_EMAIL', value),
    ).toBe(expected);
  });

  it('requires the hold reminder to come before the end of the hold', () => {
    expect(isDeliveryHoldPairValid(24, 12)).toBe(true);
    expect(isDeliveryHoldPairValid(1, 0)).toBe(true);
    expect(isDeliveryHoldPairValid(12, 12)).toBe(false);
    expect(isDeliveryHoldPairValid(10, 12)).toBe(false);
  });
});
