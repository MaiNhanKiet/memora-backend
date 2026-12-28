import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isRecord } from '@app/common';
import type {
  ListSoundwaveStylesResponse,
  SoundwaveStyle,
} from '@app/contracts';
import type { WaveStyles } from '../application/wave-styles.port';

/** Shorter than the wait of the Gateway, so the customer gets our answer. */
const TIMEOUT_MS = 4000;

/** `GET /v1/soundwave/presets` of docs/api/personalization/processing-worker.md. */
@Injectable()
export class ProcessingWorkerWaveStylesAdapter implements WaveStyles {
  constructor(private readonly config: ConfigService) {}

  async list(): Promise<ListSoundwaveStylesResponse> {
    const baseUrl = this.config.get<string>('commerce.processingWorkerUrl');
    const secret = this.config.get<string>('commerce.processingWorkerSecret');
    if (!baseUrl || !secret) throw new Error('worker not configured');
    const response = await fetch(`${baseUrl}/v1/soundwave/presets`, {
      headers: {
        'X-Memora-Worker-Secret': secret,
        'X-Request-Id': randomUUID(),
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`worker answered ${response.status}`);
    return readStyles(await response.json());
  }
}

/** The worker wraps its answer like the Gateway: `{ statusCode, message, data }`. */
function readStyles(body: unknown): ListSoundwaveStylesResponse {
  const data = isRecord(body) ? body.data : undefined;
  if (!isRecord(data) || !Array.isArray(data.styles)) throw malformed();
  return {
    defaultStyle: text(data.defaultStyle),
    styles: data.styles.map(readStyle),
  };
}

function readStyle(value: unknown): SoundwaveStyle {
  if (!isRecord(value)) throw malformed();
  return {
    code: text(value.code),
    name: text(value.name),
    description: text(value.description),
    decoder: text(value.decoder),
    sampleSvg: text(value.sampleSvg),
  };
}

function text(value: unknown): string {
  if (typeof value !== 'string' || value === '') throw malformed();
  return value;
}

function malformed(): Error {
  return new Error('worker answered something else');
}
