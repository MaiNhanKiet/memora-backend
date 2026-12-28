import type { PrintLook } from '../domain/open-print';

export const PRINT_WORKER = Symbol('PRINT_WORKER');

/**
 * The Python worker. 503 `PROCESSING_WORKER_UNAVAILABLE` while it is away, and a 422 code of
 * ENGRAVING_REASONS when the print cannot be used.
 */
export interface PrintWorker {
  /** Black lines on white, in the size every frame is cut from. */
  clean(image: Buffer): Promise<Buffer>;
  /** The SVG that is engraved. The same print and look give the same one. */
  draw(cleaned: Buffer, look: PrintLook): Promise<string>;
}
