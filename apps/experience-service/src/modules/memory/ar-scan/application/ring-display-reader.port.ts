import type { RingDisplay } from '@app/contracts';

export const RING_DISPLAY_READER = Symbol('RING_DISPLAY_READER');

/** AR scan 3D: the recognised ring's locked design (owned by Operations). */
export interface RingDisplayReader {
  /** Undefined on any failure: the scan answer never fails because of the 3D view. */
  read(ringItemId: string): Promise<RingDisplay | undefined>;
}
