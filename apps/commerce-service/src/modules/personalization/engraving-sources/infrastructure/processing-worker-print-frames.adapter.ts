import { Injectable } from '@nestjs/common';
import { isRecord } from '@app/common';
import type {
  FingerprintFrame,
  ListFingerprintFramesResponse,
} from '@app/contracts';
import {
  ProcessingWorker,
  readText,
  unexpectedAnswer,
} from '../../../shared/processing-worker/processing-worker';
import type { PrintFrames } from '../application/print-frames.port';

/** Shorter than the wait of the Gateway, so the customer gets our answer. */
const TIMEOUT_MS = 4000;

/** `GET /v1/fingerprint/presets` of docs/api/personalization/processing-worker.md. */
@Injectable()
export class ProcessingWorkerPrintFramesAdapter implements PrintFrames {
  constructor(private readonly worker: ProcessingWorker) {}

  async list(): Promise<ListFingerprintFramesResponse> {
    const data = await this.worker.get('/v1/fingerprint/presets', TIMEOUT_MS);
    if (!isRecord(data) || !Array.isArray(data.shapes)) {
      throw unexpectedAnswer();
    }
    return {
      defaultShape: readText(data.defaultShape),
      shapes: data.shapes.map(readFrame),
    };
  }
}

function readFrame(value: unknown): FingerprintFrame {
  if (!isRecord(value)) throw unexpectedAnswer();
  return {
    code: readText(value.code),
    name: readText(value.name),
    description: readText(value.description),
    sampleSvg: readText(value.sampleSvg),
  };
}
