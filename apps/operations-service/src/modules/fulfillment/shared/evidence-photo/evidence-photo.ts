/** Largest evidence photo a Store or shipper may attach to a fulfillment exception. */
export const EVIDENCE_PHOTO_MAX_BYTES = 3 * 1024 * 1024;

/**
 * True when `file` is a JPEG, PNG or WebP image (checked by its magic bytes,
 * not only the declared content type) no larger than 3 MB.
 */
export function isEvidencePhoto(
  file: Buffer,
  contentType: string | undefined,
): contentType is 'image/jpeg' | 'image/png' | 'image/webp' {
  if (!file.length || file.length > EVIDENCE_PHOTO_MAX_BYTES) return false;
  return (
    (contentType === 'image/jpeg' &&
      file.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) ||
    (contentType === 'image/png' &&
      file
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (contentType === 'image/webp' &&
      file.subarray(0, 4).toString() === 'RIFF' &&
      file.subarray(8, 12).toString() === 'WEBP')
  );
}
