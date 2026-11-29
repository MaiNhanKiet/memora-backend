import { createHash } from 'node:crypto';

export type ContentCheck = 'OK' | 'INVALID' | 'EMPTY';

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

/**
 * Basic content check (KNOW-002): a PDF starts with `%PDF-`; Markdown and plain text must be
 * valid UTF-8 without NUL bytes and not blank. Anything deeper is the Python service's job.
 */
export function checkKnowledgeContent(
  contentType: string,
  bytes: Uint8Array,
): ContentCheck {
  if (bytes.byteLength === 0) {
    return 'EMPTY';
  }
  if (contentType === 'application/pdf') {
    return PDF_MAGIC.every((byte, index) => bytes[index] === byte)
      ? 'OK'
      : 'INVALID';
  }
  if (bytes.includes(0)) {
    return 'INVALID';
  }
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return 'INVALID';
  }
  return text.trim() === '' ? 'EMPTY' : 'OK';
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Content type of a stored source object, from the extension of its key. */
export function contentTypeOfObjectKey(objectKey: string): string {
  if (objectKey.endsWith('.pdf')) {
    return 'application/pdf';
  }
  if (objectKey.endsWith('.md')) {
    return 'text/markdown';
  }
  return 'text/plain';
}

/** Compares a stored media type with the declared one, ignoring parameters and case. */
export function sameMediaType(
  stored: string | undefined,
  declared: string,
): boolean {
  if (stored === undefined) {
    return false;
  }
  const base = stored.split(';')[0]?.trim().toLowerCase();
  return base === declared.toLowerCase();
}
