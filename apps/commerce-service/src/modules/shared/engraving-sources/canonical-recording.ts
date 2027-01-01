import { SOUNDWAVE_SEGMENT_MS } from '@app/contracts';

/**
 * A recording as the worker cleaned it: WAV, mono, 16 bit, 16,000 Hz
 * (docs/api/personalization/processing-worker.md, section 2.9). At most 1 MB.
 */
const HEADER_BYTES = 44;
const BYTES_PER_MS = 32;

/** One transfer of a recording, the uploaded one of at most 10 MB included. */
export const RECORDING_TRANSFER_MS = 8000;

export function recordingDurationMs(sizeBytes: number): number {
  return Math.round((sizeBytes - HEADER_BYTES) / BYTES_PER_MS);
}

export function hasSegment(durationMs: number, startMs: number): boolean {
  return startMs + SOUNDWAVE_SEGMENT_MS <= durationMs;
}
