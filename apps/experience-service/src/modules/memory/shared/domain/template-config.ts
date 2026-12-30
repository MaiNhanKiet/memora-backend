import {
  MEMORY_SLOT_TYPES,
  type MemorySlot,
  type MemorySlotType,
} from '@app/contracts';
import { isRecord } from '@app/common';

/** `memory_templates.config` as this code uses it. */
export interface TemplateConfig {
  readonly textColor?: string;
  readonly backgroundColor?: string;
  readonly slots: readonly MemorySlot[];
}

/** `memories.template_copy`: what a memory keeps of its template. */
export interface TemplateCopy extends TemplateConfig {
  readonly name: string;
}

/** A slot this code does not know is left out: the page is shown without it. */
export function readTemplateConfig(config: unknown): TemplateConfig {
  const { colors, slots } = isRecord(config) ? config : {};
  const { text, background } = isRecord(colors) ? colors : {};
  return {
    textColor: typeof text === 'string' ? text : undefined,
    backgroundColor: typeof background === 'string' ? background : undefined,
    slots: Array.isArray(slots) ? slots.flatMap(readSlot) : [],
  };
}

export function readTemplateCopy(copy: unknown): TemplateCopy {
  const { name } = isRecord(copy) ? copy : {};
  return {
    name: typeof name === 'string' ? name : '',
    ...readTemplateConfig(copy),
  };
}

export function writeTemplateCopy(copy: TemplateCopy): Record<string, unknown> {
  return { ...writeTemplateConfig(copy), name: copy.name };
}

/** Other keys of the stored value stay as they are. */
export function writeTemplateConfig(
  { textColor, backgroundColor, slots }: TemplateConfig,
  stored: unknown = {},
): Record<string, unknown> {
  const before = isRecord(stored) ? stored : {};
  const colors = isRecord(before.colors) ? before.colors : {};
  return {
    ...before,
    colors: {
      ...colors,
      ...(textColor && { text: textColor }),
      ...(backgroundColor && { background: backgroundColor }),
    },
    slots: slots.map(({ key, type, maxLength }) => ({
      key,
      type,
      ...(maxLength !== undefined && { max_length: maxLength }),
    })),
  };
}

function readSlot(value: unknown): MemorySlot[] {
  if (!isRecord(value) || typeof value.key !== 'string') return [];
  if (!MEMORY_SLOT_TYPES.includes(value.type as MemorySlotType)) return [];
  const slot = { key: value.key, type: value.type as MemorySlotType };
  return typeof value.max_length === 'number'
    ? [{ ...slot, maxLength: value.max_length }]
    : [slot];
}
