// Central system configuration keys (docs/plans/archive/platform-audit-and-configurations.md A1).
// Experience owns the values (platform.system_configurations) and validates every change with
// these rules; services that read a value fall back to the default of the same registry.
// Never put a secret here: the values are returned to Admin and Manager screens.

export const SYSTEM_CONFIGURATION_GROUPS = [
  'DELIVERY',
  'ROUTE',
  'NOTIFICATION',
  'AUDIT',
] as const;
export type SystemConfigurationGroup =
  (typeof SYSTEM_CONFIGURATION_GROUPS)[number];

export const SYSTEM_CONFIGURATION_VALUE_TYPES = [
  'NUMBER',
  'TIME',
  'EMAIL',
] as const;
export type SystemConfigurationValueType =
  (typeof SYSTEM_CONFIGURATION_VALUE_TYPES)[number];

interface DefinitionBase {
  readonly group: SystemConfigurationGroup;
  readonly description: string;
}

/** A number from min to max (inclusive) that is a whole multiple of step. */
export interface NumberConfigurationDefinition extends DefinitionBase {
  readonly valueType: 'NUMBER';
  readonly defaultValue: number;
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** `HH:mm` Vietnam time from min to max (inclusive); the minutes are a multiple of 15. */
export interface TimeConfigurationDefinition extends DefinitionBase {
  readonly valueType: 'TIME';
  readonly defaultValue: string;
  readonly min: string;
  readonly max: string;
}

/** A valid email address of at most 254 characters, or empty. */
export interface EmailConfigurationDefinition extends DefinitionBase {
  readonly valueType: 'EMAIL';
  readonly defaultValue: '';
}

export type SystemConfigurationDefinition =
  | NumberConfigurationDefinition
  | TimeConfigurationDefinition
  | EmailConfigurationDefinition;

export const TIME_CONFIGURATION_STEP_MINUTES = 15;
export const EMAIL_CONFIGURATION_MAX_LENGTH = 254;

export const SYSTEM_CONFIGURATIONS = {
  DELIVERY_BOOKABLE_CAPACITY_RATIO: {
    group: 'DELIVERY',
    valueType: 'NUMBER',
    defaultValue: 0.85,
    min: 0.5,
    max: 1,
    step: 0.01,
    description:
      'Share of the DRAFT trip capacity of a day that customers may book (0.5 to 1.0, at most 2 decimals). Applies to bookings made after the change; confirmed bookings are never removed.',
  },
  REDELIVERY_FEE_VND: {
    group: 'DELIVERY',
    valueType: 'NUMBER',
    defaultValue: 30_000,
    min: 0,
    max: 500_000,
    step: 1,
    description:
      'Fee of a customer-fault redelivery in VND (integer). An open redelivery keeps the fee fixed when it was opened.',
  },
  DELIVERY_BOOKING_CUTOFF_TIME: {
    group: 'DELIVERY',
    valueType: 'TIME',
    defaultValue: '15:00',
    min: '08:00',
    max: '20:00',
    description:
      'Time on the day before the delivery date (Vietnam time) until which the date can be booked or changed and a booking must be paid.',
  },
  DELIVERY_HOLD_HOURS: {
    group: 'DELIVERY',
    valueType: 'NUMBER',
    defaultValue: 24,
    min: 1,
    max: 48,
    step: 1,
    description:
      'Hours an unpaid home-delivery booking is held (never past the booking cutoff). Must stay greater than DELIVERY_HOLD_REMINDER_HOURS. Existing holds keep their deadline.',
  },
  DELIVERY_HOLD_REMINDER_HOURS: {
    group: 'DELIVERY',
    valueType: 'NUMBER',
    defaultValue: 12,
    min: 0,
    max: 47,
    step: 1,
    description:
      'Hours before the hold deadline when the payment reminder is sent; 0 sends no reminder. Must be lower than DELIVERY_HOLD_HOURS. Reminders already planned keep their time.',
  },
  DELIVERY_BOOKING_WINDOW_DAYS: {
    group: 'DELIVERY',
    valueType: 'NUMBER',
    defaultValue: 30,
    min: 7,
    max: 90,
    step: 1,
    description:
      'Latest delivery date a customer may book, in calendar days after today. Bookings already made further out are kept.',
  },
  ROUTE_DEPARTURE_TIME: {
    group: 'ROUTE',
    valueType: 'TIME',
    defaultValue: '08:00',
    min: '05:00',
    max: '12:00',
    description:
      'Time a delivery trip leaves the Store (Vietnam time), used by route feasibility and the planned arrival times.',
  },
  ROUTE_FIRST_STOP_MAX_MINUTES: {
    group: 'ROUTE',
    valueType: 'NUMBER',
    defaultValue: 60,
    min: 15,
    max: 180,
    step: 1,
    description:
      'Minutes after departure before which the first customer is not served (start-up time of a trip).',
  },
  ROUTE_SERVICE_MINUTES_PER_STOP: {
    group: 'ROUTE',
    valueType: 'NUMBER',
    defaultValue: 10,
    min: 5,
    max: 60,
    step: 1,
    description: 'Minutes spent at each customer stop.',
  },
  ROUTE_MAX_DURATION_HOURS: {
    group: 'ROUTE',
    valueType: 'NUMBER',
    defaultValue: 8.5,
    min: 4,
    max: 12,
    step: 0.5,
    description:
      'Longest trip from departure to the return to the Store, in hours (steps of 0.5).',
  },
  MANAGER_ALERT_EMAIL: {
    group: 'NOTIFICATION',
    valueType: 'EMAIL',
    defaultValue: '',
    description:
      'Mailbox of the Manager alerts (pickup reviews, unbooked deliveries, claim SLA escalations). Empty uses the server setting OPERATIONS_PICKUP_MANAGER_EMAIL.',
  },
  NOTIFICATION_RETENTION_DAYS: {
    group: 'NOTIFICATION',
    valueType: 'NUMBER',
    defaultValue: 180,
    min: 30,
    max: 730,
    step: 1,
    description:
      'Days a notification is kept in the inbox before it is deleted.',
  },
  AUDIT_LOG_RETENTION_DAYS: {
    group: 'AUDIT',
    valueType: 'NUMBER',
    defaultValue: 365,
    min: 90,
    max: 1825,
    step: 1,
    description: 'Days a user audit log row is kept before it is deleted.',
  },
} as const satisfies Record<string, SystemConfigurationDefinition>;

export type SystemConfigurationKey = keyof typeof SYSTEM_CONFIGURATIONS;

/** Registry order: the order of the Admin list. */
export const SYSTEM_CONFIGURATION_KEYS = Object.keys(
  SYSTEM_CONFIGURATIONS,
) as SystemConfigurationKey[];

/** number for a NUMBER key, string for a TIME or EMAIL key. */
export type SystemConfigurationValue<K extends SystemConfigurationKey> =
  (typeof SYSTEM_CONFIGURATIONS)[K]['valueType'] extends 'NUMBER'
    ? number
    : string;

export type SystemConfigurationValues = {
  readonly [K in SystemConfigurationKey]: SystemConfigurationValue<K>;
};

export const SYSTEM_CONFIGURATION_DEFAULTS = Object.fromEntries(
  SYSTEM_CONFIGURATION_KEYS.map((key) => [
    key,
    SYSTEM_CONFIGURATIONS[key].defaultValue,
  ]),
) as unknown as SystemConfigurationValues;

export function isSystemConfigurationKey(
  key: unknown,
): key is SystemConfigurationKey {
  return (
    typeof key === 'string' &&
    (SYSTEM_CONFIGURATION_KEYS as readonly string[]).includes(key)
  );
}

export function systemConfigurationDefinition(
  key: SystemConfigurationKey,
): SystemConfigurationDefinition {
  return SYSTEM_CONFIGURATIONS[key];
}

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const EMAIL_PATTERN =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

/** Minutes after midnight of `HH:mm`, or undefined for another string. */
export function timeOfDayMinutes(value: string): number | undefined {
  const match = TIME_PATTERN.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : undefined;
}

function normalizeNumber(
  definition: NumberConfigurationDefinition,
  value: unknown,
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  const units = Math.round(value / definition.step);
  if (Math.abs(value / definition.step - units) > 1e-9) return undefined;
  // Back to the step grid without float noise (0.85, not 0.8500000000000001).
  const normalized = Number((units * definition.step).toFixed(2));
  return normalized >= definition.min && normalized <= definition.max
    ? normalized
    : undefined;
}

function normalizeTime(
  definition: TimeConfigurationDefinition,
  value: unknown,
): string | undefined {
  if (typeof value !== 'string') return undefined;
  const minutes = timeOfDayMinutes(value);
  return minutes !== undefined &&
    minutes % TIME_CONFIGURATION_STEP_MINUTES === 0 &&
    minutes >= timeOfDayMinutes(definition.min)! &&
    minutes <= timeOfDayMinutes(definition.max)!
    ? value
    : undefined;
}

function normalizeEmail(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const email = value.trim();
  if (email === '') return '';
  return email.length <= EMAIL_CONFIGURATION_MAX_LENGTH &&
    EMAIL_PATTERN.test(email)
    ? email
    : undefined;
}

/**
 * The value to store or use for `key`, or undefined when it is not allowed (wrong type, outside
 * the range, off the step). Numbers come back on their step grid, emails trimmed.
 */
export function normalizeSystemConfigurationValue<
  K extends SystemConfigurationKey,
>(key: K, value: unknown): SystemConfigurationValue<K> | undefined {
  const definition: SystemConfigurationDefinition = SYSTEM_CONFIGURATIONS[key];
  switch (definition.valueType) {
    case 'NUMBER':
      return normalizeNumber(definition, value) as
        SystemConfigurationValue<K> | undefined;
    case 'TIME':
      return normalizeTime(definition, value) as
        SystemConfigurationValue<K> | undefined;
    case 'EMAIL':
      return normalizeEmail(value) as SystemConfigurationValue<K> | undefined;
  }
}

/** Keys checked together: the hold reminder must come before the end of the hold. */
export const SYSTEM_CONFIGURATION_LINKED_KEYS: Readonly<
  Partial<Record<SystemConfigurationKey, SystemConfigurationKey>>
> = {
  DELIVERY_HOLD_HOURS: 'DELIVERY_HOLD_REMINDER_HOURS',
  DELIVERY_HOLD_REMINDER_HOURS: 'DELIVERY_HOLD_HOURS',
};

/** A1 cross rule: DELIVERY_HOLD_REMINDER_HOURS < DELIVERY_HOLD_HOURS (0 = no reminder). */
export function isDeliveryHoldPairValid(
  holdHours: number,
  reminderHours: number,
): boolean {
  return reminderHours < holdHours;
}
