// Digital Memory content and template limits shared by the Gateway (DTO validation) and
// experience-service (re-checked before every write). docs/plans/archive/memory-templates.md T8, T10.

/** T8: most content items one card holds. */
export const MEMORY_CONTENT_MAX_ITEMS = 50;
/** T8: most sample sections one template holds. */
export const MEMORY_TEMPLATE_MAX_SAMPLE_SECTIONS = 50;
/** T8: largest layoutJson, counted in UTF-8 bytes. */
export const MEMORY_LAYOUT_JSON_MAX_BYTES = 8 * 1024;

/** MIME types a card media upload may declare, by content type (T10). */
export const MEMORY_MEDIA_MIME_TYPES = {
  IMAGE: ['image/jpeg', 'image/png', 'image/webp', 'image/heic'],
  AUDIO: ['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav'],
  VIDEO: ['video/mp4', 'video/quicktime'],
} as const;

export type MemoryMediaKind = keyof typeof MEMORY_MEDIA_MIME_TYPES;

export const MEMORY_MEDIA_ALLOWED_MIME_TYPES: readonly string[] = [
  ...MEMORY_MEDIA_MIME_TYPES.IMAGE,
  ...MEMORY_MEDIA_MIME_TYPES.AUDIO,
  ...MEMORY_MEDIA_MIME_TYPES.VIDEO,
];

/** Template preview and background images (MT-06). */
export const MEMORY_TEMPLATE_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export const MEMORY_TEMPLATE_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

/**
 * True when `value` parses as a JSON object (not an array, null or scalar) and is at most
 * MEMORY_LAYOUT_JSON_MAX_BYTES UTF-8 bytes long.
 */
export function isMemoryLayoutJson(value: string): boolean {
  if (Buffer.byteLength(value, 'utf8') > MEMORY_LAYOUT_JSON_MAX_BYTES) {
    return false;
  }
  try {
    const parsed: unknown = JSON.parse(value);
    return (
      typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
    );
  } catch {
    return false;
  }
}

/** Media kind of a MIME type by its top-level type (`image/`, `audio/`, `video/`). */
export function memoryMediaKindOf(
  mimeType: string | undefined,
): MemoryMediaKind | undefined {
  const top = mimeType?.split('/')[0]?.trim().toLowerCase();
  if (top === 'image') return 'IMAGE';
  if (top === 'audio') return 'AUDIO';
  if (top === 'video') return 'VIDEO';
  return undefined;
}
