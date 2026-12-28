export const ARTWORK_FILES = Symbol('ARTWORK_FILES');

/** The private files that are sent to the engraving machine. */
export interface ArtworkFiles {
  /** One asset id per drawing. When one cannot be stored, none is, and the answer is 503. */
  store(customerId: string, svgs: readonly string[]): Promise<string[]>;
  /** Never rejects. */
  discard(assetIds: readonly string[]): Promise<void>;
}
