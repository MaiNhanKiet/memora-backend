import type { AssetType } from './asset.rules';
import type { MemorySlotType } from './memory.grpc';

const MB = 1024 * 1024;

/** Of one memory, so also of the slots of one template. */
export const MEMORY_LIMITS = {
  IMAGES: 6,
  SOUNDS: 1,
  IMAGE_BYTES: 5 * MB,
  /** Technical limits. */
  SLOTS: 30,
  /** Of a text in a slot that says nothing about it. */
  TEXT_LENGTH: 2000,
  TEMPLATE_NAME_LENGTH: 100,
  SORT_ORDER: 10_000,
} as const;

/** The format of the PIN of a memory. */
export const MEMORY_PIN_PATTERN = /^\d{4,6}$/;
export const MEMORY_TEMPLATE_CODE_PATTERN = /^[A-Z0-9_]{2,50}$/;
/** Of a slot, in `config` and in `content`. */
export const MEMORY_SLOT_KEY_PATTERN = /^[a-z][a-z0-9_]{0,49}$/;
export const MEMORY_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;

/** What kind of file a slot takes. A TEXT takes none. */
export const MEMORY_SLOT_FILES: Readonly<
  Partial<Record<MemorySlotType, AssetType>>
> = { IMAGE: 'IMAGE', AUDIO: 'AUDIO' };

/** The length a person sees: Unicode code points after NFC. */
export function memoryTextLength(text: string): number {
  return [...text.normalize('NFC')].length;
}
