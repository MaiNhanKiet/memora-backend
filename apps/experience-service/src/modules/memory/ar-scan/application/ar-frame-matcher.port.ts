import type { ArFrameMatch, ArFrameTarget } from '@app/contracts';

export const AR_FRAME_MATCHER = Symbol('AR_FRAME_MATCHER');

/** Which ring AR target one camera frame shows (matched by Operations' AR worker). */
export interface ArFrameMatcher {
  match(frame: Uint8Array, targets: ArFrameTarget[]): Promise<ArFrameMatch>;
}
