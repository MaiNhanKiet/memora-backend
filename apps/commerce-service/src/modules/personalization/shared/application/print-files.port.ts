export const PRINT_FILES = Symbol('PRINT_FILES');

/** RAW: as the device sent it. CLEANED: what is drawn from. ARTWORK: what is engraved. */
export type PrintFileKind = 'RAW' | 'CLEANED' | 'ARTWORK';

/**
 * Private files of a customer. The first two show their finger: nobody but the staff who take the
 * print opens them, and they are never logged (PER-03, PER-09). 503 while the storage is away.
 */
export interface PrintFiles {
  /** Gives the asset id. A file that was not sent completely is deleted. */
  store(customerId: string, kind: PrintFileKind, file: Buffer): Promise<string>;
  /** Of a RAW or CLEANED one. */
  read(customerId: string, assetId: string): Promise<Buffer>;
  /** Of a RAW or CLEANED one, for one minute. */
  link(
    customerId: string,
    assetId: string,
  ): Promise<{ readonly url: string; readonly expiresAt: string }>;
  /** Never rejects: for files that nothing points at any more. */
  discard(assetIds: readonly string[]): Promise<void>;
}
