import { Injectable, Logger } from '@nestjs/common';
import { isRecord } from '@app/common';
import { ENGRAVING_REASONS } from '@app/contracts';
import { orOutage } from '../../../shared/outage';
import {
  ProcessingWorker,
  readText,
} from '../../../shared/processing-worker/processing-worker';
import type { PrintWorker } from '../application/print-worker.port';
import type { PrintLook } from '../domain/open-print';

const TIMEOUT_MS = 15_000;

const REFUSALS: ReadonlyMap<unknown, string> = new Map([
  ['IMAGE_UNREADABLE', ENGRAVING_REASONS.PRINT_UNREADABLE],
  ['FINGERPRINT_REGION_NOT_FOUND', ENGRAVING_REASONS.PRINT_UNREADABLE],
  ['FRAME_COVERAGE_TOO_LOW', ENGRAVING_REASONS.PRINT_UNUSABLE],
  ['PLACEMENT_TOO_SMALL', ENGRAVING_REASONS.PRINT_UNUSABLE],
]);

/** `/v1/fingerprint/clean` and `draw` of docs/api/personalization/processing-worker.md. */
@Injectable()
export class ProcessingWorkerPrintsAdapter implements PrintWorker {
  private readonly logger = new Logger(ProcessingWorkerPrintsAdapter.name);

  constructor(private readonly worker: ProcessingWorker) {}

  async clean(image: Buffer): Promise<Buffer> {
    const cleaned = await this.ask(
      '/v1/fingerprint/clean',
      { imageBase64: image.toString('base64') },
      'imageBase64',
    );
    return Buffer.from(cleaned, 'base64');
  }

  draw(cleaned: Buffer, { frame, sizeMm }: PrintLook): Promise<string> {
    return this.ask(
      '/v1/fingerprint/draw',
      { imageBase64: cleaned.toString('base64'), shape: frame, sizeMm },
      'svg',
    );
  }

  private ask(path: string, body: object, answer: string): Promise<string> {
    return orOutage(
      ENGRAVING_REASONS.WORKER_UNAVAILABLE,
      this.logger,
      async () => {
        const data = await this.worker.post(path, body, {
          timeoutMs: TIMEOUT_MS,
          refusals: REFUSALS,
        });
        return readText(isRecord(data) ? data[answer] : undefined);
      },
    );
  }
}
