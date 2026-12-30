// Limits and answers of the AR scan.

/** AR scan: frames are at most 3 MB and are compared with at most 200 targets. */
export const AR_FRAME_MAX_BYTES = 3 * 1024 * 1024;
export const AR_FRAME_MAX_TARGETS = 200;
/** 503 code the Gateway keeps visible so the scanner can retry later. */
export const AR_SCAN_UNAVAILABLE = 'AR_SCAN_UNAVAILABLE';

export interface ArFrameMatch {
  matched: boolean;
  targetId?: string;
  confidence?: number;
  inliers?: number;
  correlation?: number;
  /** x0, y0, ..., x3, y3 in frame pixels; empty when not matched. */
  quad: number[];
  frameWidth: number;
  frameHeight: number;
  checkerVersion: string;
}
