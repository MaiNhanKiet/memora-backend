import type { ErrorReason } from '@app/common';
import {
  MEMORY_COLOR_PATTERN,
  MEMORY_LIMITS,
  MEMORY_SLOT_KEY_PATTERN,
  MEMORY_SLOT_TYPES,
  MEMORY_TEMPLATE_CODE_PATTERN,
  memoryTextLength,
  type MemorySlot,
} from '@app/contracts';

export interface TemplateFields {
  readonly code?: string;
  readonly name?: string;
  readonly textColor?: string;
  readonly backgroundColor?: string;
  readonly slots?: readonly MemorySlot[];
  readonly sortOrder?: number;
}

/** What is wrong with the fields that are given. */
export function templateProblems(fields: TemplateFields): ErrorReason[] {
  const { code, name, textColor, backgroundColor, slots, sortOrder } = fields;
  const problems: ErrorReason[] = [];
  if (code !== undefined && !MEMORY_TEMPLATE_CODE_PATTERN.test(code)) {
    problems.push({
      field: 'code',
      code: 'CODE_INVALID',
      message: 'Mã mẫu gồm 2 đến 50 chữ in hoa, chữ số hoặc dấu gạch dưới.',
    });
  }
  if (
    name !== undefined &&
    (name === '' || memoryTextLength(name) > MEMORY_LIMITS.TEMPLATE_NAME_LENGTH)
  ) {
    problems.push({
      field: 'name',
      code: 'NAME_INVALID',
      message: `Tên mẫu có từ 1 đến ${MEMORY_LIMITS.TEMPLATE_NAME_LENGTH} ký tự.`,
    });
  }
  for (const [field, color] of Object.entries({ textColor, backgroundColor })) {
    if (color === undefined || MEMORY_COLOR_PATTERN.test(color)) continue;
    problems.push({
      field,
      code: 'COLOR_INVALID',
      message: 'Màu có dạng #RRGGBB.',
    });
  }
  if (
    sortOrder !== undefined &&
    !isIntegerBetween(sortOrder, 0, MEMORY_LIMITS.SORT_ORDER)
  ) {
    problems.push({
      field: 'sortOrder',
      code: 'SORT_ORDER_INVALID',
      message: `Thứ tự là số từ 0 đến ${MEMORY_LIMITS.SORT_ORDER}.`,
    });
  }
  return slots ? [...problems, ...slotProblems(slots)] : problems;
}

/** The limits of a memory are kept by its template: it has no more slots than files are allowed. */
function slotProblems(slots: readonly MemorySlot[]): ErrorReason[] {
  const problems: ErrorReason[] = [];
  const add = (code: string, message: string, index?: number) =>
    problems.push({
      field: index === undefined ? 'slots' : `slots.${index}`,
      code,
      message,
    });
  const count = (wanted: MemorySlot['type']) =>
    slots.filter(({ type }) => type === wanted).length;
  if (slots.length === 0 || slots.length > MEMORY_LIMITS.SLOTS) {
    add('SLOTS_COUNT', `Mẫu có từ 1 đến ${MEMORY_LIMITS.SLOTS} ô.`);
  }
  if (count('IMAGE') > MEMORY_LIMITS.IMAGES) {
    add('TOO_MANY_IMAGES', `Mẫu có tối đa ${MEMORY_LIMITS.IMAGES} ô ảnh.`);
  }
  if (count('AUDIO') > MEMORY_LIMITS.SOUNDS) {
    add('TOO_MANY_SOUNDS', `Mẫu có tối đa ${MEMORY_LIMITS.SOUNDS} ô âm thanh.`);
  }
  slots.forEach(({ key, type, maxLength }, index) => {
    if (!MEMORY_SLOT_KEY_PATTERN.test(key)) {
      add(
        'SLOT_KEY_INVALID',
        'Khóa của ô gồm chữ thường, chữ số, dấu gạch dưới và bắt đầu bằng chữ.',
        index,
      );
    } else if (slots.findIndex((slot) => slot.key === key) !== index) {
      add('SLOT_KEY_TWICE', 'Khóa của ô bị trùng.', index);
    }
    if (!MEMORY_SLOT_TYPES.includes(type)) {
      add('SLOT_TYPE_INVALID', 'Ô là ảnh, chữ hoặc âm thanh.', index);
    }
    if (
      maxLength !== undefined &&
      (type !== 'TEXT' ||
        !isIntegerBetween(maxLength, 1, MEMORY_LIMITS.TEXT_LENGTH))
    ) {
      add(
        'MAX_LENGTH_INVALID',
        `Chỉ ô chữ có số ký tự tối đa, từ 1 đến ${MEMORY_LIMITS.TEXT_LENGTH}.`,
        index,
      );
    }
  });
  return problems;
}

function isIntegerBetween(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}
