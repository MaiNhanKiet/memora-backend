export const RECORDING_CLEANER = Symbol('RECORDING_CLEANER');

export interface RecordingCleaner {
  /**
   * The canonical recording of any audio file. 400 with an `ENGRAVING_AUDIO_*` code when it can never
   * be engraved, 503 `PROCESSING_WORKER_UNAVAILABLE` when nobody can say.
   */
  clean(file: Buffer): Promise<Buffer>;
}
