import { Injectable, Logger } from '@nestjs/common';
import { isRecord } from '@app/common';
import { ENGRAVING_REASONS } from '@app/contracts';
import { recordingDurationMs } from '../../../shared/engraving-sources/canonical-recording';
import { orOutage } from '../../../shared/outage';
import {
  ProcessingWorker,
  readText,
  unexpectedAnswer,
} from '../../../shared/processing-worker/processing-worker';
import type { RecordingCleaner } from '../application/recording-cleaner.port';

const TIMEOUT_MS = 20_000;

const REFUSALS: ReadonlyMap<unknown, string> = new Map([
  ['AUDIO_UNREADABLE', ENGRAVING_REASONS.AUDIO_UNREADABLE],
  ['AUDIO_DURATION_INVALID', ENGRAVING_REASONS.AUDIO_DURATION],
  ['AUDIO_SILENT', ENGRAVING_REASONS.AUDIO_SILENT],
]);

/** `POST /v1/soundwave/clean` of docs/api/personalization/processing-worker.md. */
@Injectable()
export class ProcessingWorkerRecordingCleanerAdapter implements RecordingCleaner {
  private readonly logger = new Logger(
    ProcessingWorkerRecordingCleanerAdapter.name,
  );

  constructor(private readonly worker: ProcessingWorker) {}

  clean(file: Buffer): Promise<Buffer> {
    return orOutage(
      ENGRAVING_REASONS.WORKER_UNAVAILABLE,
      this.logger,
      async () =>
        readRecording(
          await this.worker.post(
            '/v1/soundwave/clean',
            { audioBase64: file.toString('base64') },
            { timeoutMs: TIMEOUT_MS, refusals: REFUSALS },
          ),
        ),
    );
  }
}

/** The length is read from the size of the file ever after, so both have to agree. */
function readRecording(data: unknown): Buffer {
  if (!isRecord(data)) throw unexpectedAnswer();
  const file = Buffer.from(readText(data.audioBase64), 'base64');
  const difference = recordingDurationMs(file.length) - Number(data.durationMs);
  // Half a millisecond may be rounded up here and down there.
  if (!(Math.abs(difference) <= 1)) throw unexpectedAnswer();
  return file;
}
