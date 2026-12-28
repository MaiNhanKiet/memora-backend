import { Injectable } from '@nestjs/common';
import { isRecord } from '@app/common';
import type {
  ListSoundwaveStylesResponse,
  SoundwaveStyle,
} from '@app/contracts';
import {
  ProcessingWorker,
  readText,
  unexpectedAnswer,
} from '../../../shared/processing-worker/processing-worker';
import type { WaveStyles } from '../application/wave-styles.port';

/** Shorter than the wait of the Gateway, so the customer gets our answer. */
const TIMEOUT_MS = 4000;

/** `GET /v1/soundwave/presets` of docs/api/personalization/processing-worker.md. */
@Injectable()
export class ProcessingWorkerWaveStylesAdapter implements WaveStyles {
  constructor(private readonly worker: ProcessingWorker) {}

  async list(): Promise<ListSoundwaveStylesResponse> {
    const data = await this.worker.get('/v1/soundwave/presets', TIMEOUT_MS);
    if (!isRecord(data) || !Array.isArray(data.styles)) {
      throw unexpectedAnswer();
    }
    return {
      defaultStyle: readText(data.defaultStyle),
      styles: data.styles.map(readStyle),
    };
  }
}

function readStyle(value: unknown): SoundwaveStyle {
  if (!isRecord(value)) throw unexpectedAnswer();
  return {
    code: readText(value.code),
    name: readText(value.name),
    description: readText(value.description),
    decoder: readText(value.decoder),
    sampleSvg: readText(value.sampleSvg),
  };
}
