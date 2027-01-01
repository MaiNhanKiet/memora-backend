export const SCAN_PICTURES = Symbol('SCAN_PICTURES');

/** The pictures the worker compares a camera frame with. It reads them from its own storage, by key. */
export interface ScanPictures {
  has(key: string): Promise<boolean>;
  save(key: string, png: Buffer): Promise<void>;
}
