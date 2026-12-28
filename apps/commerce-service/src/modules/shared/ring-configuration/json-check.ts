export interface JsonIssue {
  code: string;
  /** Vietnamese. */
  message: string;
  /** Path from the request body, for example `geometrySpec.zones.BAND.width_mm`. */
  field: string;
}

/** Adds an issue for each problem of `value`. Every problem is reported, not only the first. */
export type JsonCheck = (
  value: unknown,
  field: string,
  issues: JsonIssue[],
) => void;

export function invalid(field: string, message: string): JsonIssue {
  return { code: 'VALUE_INVALID', message: `${field}: ${message}`, field };
}

export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** An object with only these keys: a typing mistake is refused, not stored. */
export function object(
  required: Readonly<Record<string, JsonCheck>>,
  optional: Readonly<Record<string, JsonCheck>> = {},
): JsonCheck {
  return (value, field, issues) => {
    if (!isJsonObject(value)) {
      issues.push(invalid(field, 'phải là một object'));
      return;
    }
    for (const key of Object.keys(required)) {
      if (Object.hasOwn(value, key)) continue;
      const missing = `${field}.${key}`;
      issues.push({
        code: 'FIELD_REQUIRED',
        message: `${missing}: còn thiếu`,
        field: missing,
      });
    }
    for (const [key, item] of Object.entries(value)) {
      const path = `${field}.${key}`;
      const check = Object.hasOwn(required, key)
        ? required[key]
        : Object.hasOwn(optional, key)
          ? optional[key]
          : undefined;
      if (check) check(item, path, issues);
      else {
        issues.push({
          code: 'FIELD_UNKNOWN',
          message: `${path}: không có trong quy định`,
          field: path,
        });
      }
    }
  };
}

/** An object whose keys are codes. */
export function record(key: RegExp, item: JsonCheck): JsonCheck {
  return (value, field, issues) => {
    if (!isJsonObject(value)) {
      issues.push(invalid(field, 'phải là một object'));
      return;
    }
    for (const [name, entry] of Object.entries(value)) {
      const path = `${field}.${name}`;
      if (key.test(name)) item(entry, path, issues);
      else issues.push(invalid(path, 'mã không hợp lệ'));
    }
  };
}

export function list(
  item: JsonCheck,
  {
    min = 0,
    max = 100,
    unique = false,
  }: { min?: number; max?: number; unique?: boolean } = {},
): JsonCheck {
  return (value, field, issues) => {
    if (!Array.isArray(value) || value.length < min || value.length > max) {
      issues.push(invalid(field, `phải là danh sách ${min} đến ${max} mục`));
      return;
    }
    value.forEach((entry: unknown, index) =>
      item(entry, `${field}[${index}]`, issues),
    );
    if (unique && new Set(value).size !== value.length) {
      issues.push(invalid(field, 'có mục bị lặp'));
    }
  };
}

/** Exactly these items in this order. */
export function tuple(...items: readonly JsonCheck[]): JsonCheck {
  return (value, field, issues) => {
    if (!Array.isArray(value) || value.length !== items.length) {
      issues.push(invalid(field, `phải là danh sách ${items.length} mục`));
      return;
    }
    items.forEach((item, index) =>
      item(value[index], `${field}[${index}]`, issues),
    );
  };
}

export function number({
  min,
  max = 1_000_000,
  above,
  decimals,
}: {
  min?: number;
  max?: number;
  /** Greater than, not equal. */
  above?: number;
  decimals?: number;
}): JsonCheck {
  const range =
    above === undefined
      ? min === undefined
        ? `tối đa ${max}`
        : `từ ${min} đến ${max}`
      : `lớn hơn ${above}, tối đa ${max}`;
  const kind =
    decimals === undefined
      ? 'số'
      : decimals === 0
        ? 'số nguyên'
        : `số có tối đa ${decimals} chữ số thập phân`;
  return (value, field, issues) => {
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value > max ||
      (min !== undefined && value < min) ||
      (above !== undefined && value <= above) ||
      (decimals !== undefined && Number(value.toFixed(decimals)) !== value)
    ) {
      issues.push(invalid(field, `phải là ${kind} ${range}`));
    }
  };
}

export function text(pattern: RegExp = /\S/, max = 120): JsonCheck {
  return (value, field, issues) => {
    if (
      typeof value !== 'string' ||
      value.length > max ||
      !pattern.test(value)
    ) {
      issues.push(invalid(field, `phải là chữ hợp lệ, tối đa ${max} ký tự`));
    }
  };
}

export function oneOf(values: readonly string[]): JsonCheck {
  return (value, field, issues) => {
    if (typeof value !== 'string' || !values.includes(value)) {
      issues.push(invalid(field, `phải là một trong ${values.join(', ')}`));
    }
  };
}

export const boolean: JsonCheck = (value, field, issues) => {
  if (typeof value !== 'boolean') {
    issues.push(invalid(field, 'phải là true hoặc false'));
  }
};
