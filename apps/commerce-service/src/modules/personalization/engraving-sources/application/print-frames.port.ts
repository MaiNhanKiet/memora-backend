import type { ListFingerprintFramesResponse } from '@app/contracts';

export const PRINT_FRAMES = Symbol('PRINT_FRAMES');

/** The outlines the Python worker can engrave a fingerprint in. Rejects when it does not answer. */
export interface PrintFrames {
  list(): Promise<ListFingerprintFramesResponse>;
}
