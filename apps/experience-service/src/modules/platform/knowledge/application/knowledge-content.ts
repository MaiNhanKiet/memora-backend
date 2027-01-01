export type ContentCheck = 'OK' | 'INVALID' | 'EMPTY';

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

/**
 * A PDF starts with `%PDF-`; Markdown and plain text must be valid UTF-8 without NUL bytes and not
 * blank. Anything deeper is the Python service's job.
 */
export function checkKnowledgeContent(
  mimeType: string,
  bytes: Uint8Array,
): ContentCheck {
  if (bytes.byteLength === 0) {
    return 'EMPTY';
  }
  if (mimeType === 'application/pdf') {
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
