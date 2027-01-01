/**
 * The 26 keys of `platform.settings` (V3): default, meaning and rule. This list is the only
 * place that knows them; a key that was never saved has its default. Never a secret here.
 */
export interface CustomEstimateSetting {
  readonly ai_min_weight_g: number;
  readonly ai_min_labor_vnd: number;
}

export interface DeliveryFeeBand {
  readonly max_km: number;
  readonly fee_vnd: number;
}

/** Working days. */
export interface ClaimSlaSetting {
  readonly decision: number;
  readonly inspection: number;
}

/** Working days until a Preset ring is finished. */
export interface PresetCompletionSetting {
  readonly plain: number;
  readonly engraved: number;
}

/** What a customer needs to reach the store. */
export interface StoreContactSetting {
  readonly name: string;
  readonly address: string;
  /** Ten digits. Null: it is not shown. */
  readonly phone: string | null;
}

export interface SettingValues {
  deposit_percent: number;
  deposit_payment_minutes: number;
  preset_completion_days: PresetCompletionSetting;
  auto_assign_work: boolean;
  unclaimed_order_days: number;
  quote_valid_days: number;
  quote_response_days: number;
  quote_request_daily_limit: number;
  ai_generation_daily_limit: number;
  ai_generation_design_limit: number;
  custom_estimate: CustomEstimateSetting;
  delivery_fee_bands: readonly DeliveryFeeBand[];
  delivery_cutoff_time: string;
  delivery_same_day_cutoff_time: string;
  delivery_booking_days: number;
  delivery_hold_minutes: number;
  delivery_stop_minutes: number;
  delivery_max_customer_failures: number;
  delivery_code_max_attempts: number;
  memory_pin_max_attempts: number;
  warranty_months: number;
  service_warranty_days: number;
  direct_return_days: number;
  claim_sla_days: ClaimSlaSetting;
  claim_pickup_qr_days: number;
  store_holidays: readonly string[];
  store_contact: StoreContactSetting;
}

export type SettingKey = keyof SettingValues;

export interface SettingDefinition<T> {
  readonly defaultValue: T;
  /** Vietnamese, shown on the Admin page and saved in `description`. */
  readonly description: string;
  /** English, for the API document. */
  readonly rule: string;
  /** The clean value, or undefined when it breaks the rule. */
  readonly parse: (value: unknown) => T | undefined;
}

function integer(
  defaultValue: number,
  min: number,
  max: number,
  description: string,
): SettingDefinition<number> {
  return {
    defaultValue,
    description,
    rule: `integer from ${min} to ${max}`,
    parse: (value) => (isInteger(value, min, max) ? value : undefined),
  };
}

function timeOfDay(
  defaultValue: string,
  description: string,
): SettingDefinition<string> {
  return {
    defaultValue,
    description,
    rule: 'HH:mm, Vietnam time',
    parse: (value) =>
      typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
        ? value
        : undefined,
  };
}

export const SETTINGS: {
  readonly [K in SettingKey]: SettingDefinition<SettingValues[K]>;
} = {
  deposit_percent: integer(50, 1, 100, 'Phần trăm cọc trên tiền nhẫn'),
  deposit_payment_minutes: integer(15, 5, 1440, 'Hạn của mã QR cọc (phút)'),
  preset_completion_days: {
    defaultValue: { plain: 3, engraved: 5 },
    description:
      'Số ngày làm việc để làm xong nhẫn có sẵn: không khắc và có khắc',
    rule: '{ plain, engraved }: integers from 1 to 60',
    parse: parsePresetCompletion,
  },
  auto_assign_work: {
    defaultValue: true,
    description:
      'Tự giao nhẫn cho thợ khi khách cọc xong hoặc xác nhận hình khắc',
    rule: 'true or false',
    parse: (value) => (typeof value === 'boolean' ? value : undefined),
  },
  // Above 30: by then the customer was reminded three times and the Manager was told.
  unclaimed_order_days: integer(
    60,
    31,
    365,
    'Số ngày chờ khách nhận nhẫn đã xong trước khi được hủy đơn và giữ cọc',
  ),
  quote_valid_days: integer(3, 1, 90, 'Số ngày báo giá còn hiệu lực'),
  quote_response_days: integer(
    2,
    1,
    30,
    'Số ngày làm việc để cửa hàng trả lời yêu cầu báo giá',
  ),
  quote_request_daily_limit: integer(
    5,
    1,
    100,
    'Số lần gửi yêu cầu báo giá mỗi khách mỗi ngày',
  ),
  ai_generation_daily_limit: integer(
    5,
    0,
    100,
    'Số lần tạo phôi AI mỗi khách mỗi ngày',
  ),
  ai_generation_design_limit: integer(
    3,
    0,
    20,
    'Số lần tạo phôi AI cho mỗi thiết kế',
  ),
  custom_estimate: {
    defaultValue: { ai_min_weight_g: 3, ai_min_labor_vnd: 500_000 },
    description: 'Mức tối thiểu khi ước tính giá phôi tạo bằng AI',
    rule: '{ ai_min_weight_g: above 0 to 100, ai_min_labor_vnd: integer from 0 to 1000000000 }',
    parse: parseCustomEstimate,
  },
  delivery_fee_bands: {
    defaultValue: [
      { max_km: 10, fee_vnd: 0 },
      { max_km: 20, fee_vnd: 50_000 },
      { max_km: 30, fee_vnd: 70_000 },
    ],
    description: 'Phí giao theo khoảng cách từ cửa hàng',
    rule: '1 to 10 bands { max_km, fee_vnd }: max_km rises and is at most 1000, fee_vnd is an integer from 0 to 100000000',
    parse: parseFeeBands,
  },
  delivery_cutoff_time: timeOfDay(
    '16:00',
    'Giờ chốt đặt lịch giao cho ngày hôm sau',
  ),
  delivery_same_day_cutoff_time: timeOfDay(
    '10:00',
    'Giờ ngừng nhận yêu cầu giao trong ngày',
  ),
  delivery_booking_days: integer(
    30,
    1,
    365,
    'Khách đặt lịch giao trước tối đa bao nhiêu ngày',
  ),
  delivery_hold_minutes: integer(
    15,
    5,
    1440,
    'Giữ chỗ lịch giao trong lúc khách thanh toán (phút)',
  ),
  delivery_stop_minutes: integer(
    15,
    1,
    60,
    'Thời gian bàn giao dự tính ở mỗi điểm giao (phút)',
  ),
  delivery_max_customer_failures: integer(
    2,
    1,
    10,
    'Số lần giao không được do khách trước khi chuyển sang nhận tại cửa hàng',
  ),
  delivery_code_max_attempts: integer(5, 1, 20, 'Số lần nhập sai mã nhận hàng'),
  memory_pin_max_attempts: integer(5, 1, 20, 'Số lần nhập sai PIN của Memory'),
  warranty_months: integer(12, 0, 120, 'Thời hạn bảo hành nhẫn (tháng)'),
  service_warranty_days: integer(
    30,
    0,
    3650,
    'Bảo hành của lần sửa tính phí (ngày)',
  ),
  direct_return_days: integer(
    7,
    0,
    365,
    'Số ngày được trả hàng khi lỗi lớn do MEMORA',
  ),
  claim_sla_days: {
    defaultValue: { decision: 2, inspection: 3 },
    description:
      'Số ngày làm việc để đánh giá yêu cầu hậu mãi và kiểm tra nhẫn',
    rule: '{ decision, inspection }: integers from 1 to 60',
    parse: parseClaimSla,
  },
  claim_pickup_qr_days: integer(
    7,
    1,
    30,
    'Số ngày mã QR nhận nhẫn hậu mãi còn hiệu lực',
  ),
  store_holidays: {
    defaultValue: [],
    description: 'Các ngày nghỉ lễ của cửa hàng, dạng YYYY-MM-DD',
    rule: 'at most 366 different dates YYYY-MM-DD, saved in order',
    parse: parseHolidays,
  },
  store_contact: {
    defaultValue: {
      name: 'Memora',
      address: 'Đại học FPT TP.HCM, 7 Đ. D1, phường Tăng Nhơn Phú, TP.HCM',
      phone: null,
    },
    description: 'Tên, địa chỉ và số điện thoại cửa hàng hiện cho khách',
    rule: '{ name: 1 to 100 characters, address: 1 to 300 characters, phone: 10 digits from 0, or null }',
    parse: parseStoreContact,
  },
};

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

export function isSettingKey(key: string): key is SettingKey {
  return Object.hasOwn(SETTINGS, key);
}

/** The clean value of a key, or undefined when it breaks the rule. */
export function parseSettingValue<K extends SettingKey>(
  key: K,
  value: unknown,
): SettingValues[K] | undefined {
  return SETTINGS[key].parse(value);
}

function isInteger(value: unknown, min: number, max: number): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= min &&
    value <= max
  );
}

/** Exactly these keys, so a typo in a name is refused instead of being ignored. */
function record(
  value: unknown,
  keys: readonly string[],
): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => own.includes(key))
    ? (value as Record<string, unknown>)
    : undefined;
}

function parseCustomEstimate(
  value: unknown,
): CustomEstimateSetting | undefined {
  const input = record(value, ['ai_min_weight_g', 'ai_min_labor_vnd']);
  if (input === undefined) return undefined;
  const { ai_min_weight_g: weight, ai_min_labor_vnd: labor } = input;
  return typeof weight === 'number' &&
    weight > 0 &&
    weight <= 100 &&
    isInteger(labor, 0, 1_000_000_000)
    ? { ai_min_weight_g: weight, ai_min_labor_vnd: labor }
    : undefined;
}

function parseClaimSla(value: unknown): ClaimSlaSetting | undefined {
  const input = record(value, ['decision', 'inspection']);
  if (input === undefined) return undefined;
  const { decision, inspection } = input;
  return isInteger(decision, 1, 60) && isInteger(inspection, 1, 60)
    ? { decision, inspection }
    : undefined;
}

function parsePresetCompletion(
  value: unknown,
): PresetCompletionSetting | undefined {
  const input = record(value, ['plain', 'engraved']);
  if (input === undefined) return undefined;
  const { plain, engraved } = input;
  return isInteger(plain, 1, 60) && isInteger(engraved, 1, 60)
    ? { plain, engraved }
    : undefined;
}

function parseHolidays(value: unknown): readonly string[] | undefined {
  if (!Array.isArray(value) || value.length > 366) return undefined;
  const days: string[] = [];
  for (const item of value as unknown[]) {
    if (!isDate(item) || days.includes(item)) return undefined;
    days.push(item);
  }
  return days.sort();
}

function parseStoreContact(value: unknown): StoreContactSetting | undefined {
  const input = record(value, ['name', 'address', 'phone']);
  if (input === undefined) return undefined;
  const { phone } = input;
  const name = shortText(input.name, 100);
  const address = shortText(input.address, 300);
  const isPhone =
    phone === null || (typeof phone === 'string' && /^0\d{9}$/.test(phone));
  return name && address && isPhone ? { name, address, phone } : undefined;
}

function shortText(value: unknown, max: number): string | undefined {
  const text = typeof value === 'string' ? value.trim() : '';
  return text.length > 0 && text.length <= max ? text : undefined;
}

/** A real calendar day, so 2027-02-30 is refused. */
function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function parseFeeBands(value: unknown): readonly DeliveryFeeBand[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > 10) {
    return undefined;
  }
  const bands: DeliveryFeeBand[] = [];
  let previousKm = 0;
  for (const item of value as unknown[]) {
    const input = record(item, ['max_km', 'fee_vnd']);
    if (input === undefined) return undefined;
    const { max_km: maxKm, fee_vnd: fee } = input;
    if (
      typeof maxKm !== 'number' ||
      !(maxKm > previousKm && maxKm <= 1000) ||
      !isInteger(fee, 0, 100_000_000)
    ) {
      return undefined;
    }
    bands.push({ max_km: maxKm, fee_vnd: fee });
    previousKm = maxKm;
  }
  return bands;
}
