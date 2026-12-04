import { Inject, Injectable, Logger } from '@nestjs/common';
import { SOUNDWAVE_SEGMENT_MS } from '@app/contracts';
import {
  PROCESSING_WORKER_PORT,
  ProcessingWorkerError,
  type ProcessingWorkerPort,
} from '../../shared/source-processing/application/processing-worker.port';
import { placementErrors, PlacementReason } from './placement.errors';

/**
 * Object-key prefix of the files rendered for ONE ring item version (segment, style and
 * artwork are per ring; the audio file is shared). Never collides with the source prefix
 * `personalization/soundwave/{orderId}/selected/{sourceId}/`, so the source-level re-segment
 * and the PERSO-034 style cleanup (which only delete source keys) cannot touch ring files.
 */
export function ringWavecodePrefix(
  orderId: string,
  ringItemVersionId: string,
): string {
  return `personalization/soundwave/${orderId}/rings/${ringItemVersionId}/`;
}

/** `vectorChecksum` used in the placement hash while the ring owns its artwork. */
export const RING_ARTWORK_CHECKSUM = 'RING_WAVECODE_ARTWORK';

export interface RingWavecodeRequest {
  readonly sourceId: string;
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly rawAssetKey: string;
  readonly contentType: string;
  /** metadata.durationMs: the value the worker compares its measurement with. */
  readonly declaredDurationMs: number;
  readonly segmentStartMs: number;
  readonly style: string;
}

/**
 * Renders the wavecode of one ring through the EXISTING worker contract: `soundwave/process`
 * with the shared audio, the ring's segment and style and a ring-scoped `outputPrefix`.
 * Repeating the call overwrites the same keys, so a retry is safe.
 */
@Injectable()
export class RingWavecodeService {
  private readonly logger = new Logger(RingWavecodeService.name);

  constructor(
    @Inject(PROCESSING_WORKER_PORT)
    private readonly worker: ProcessingWorkerPort,
  ) {}

  /** The vector SVG key (inside the ring prefix) of the rendered wavecode. */
  async render(request: RingWavecodeRequest): Promise<string> {
    const outputPrefix = ringWavecodePrefix(
      request.orderId,
      request.ringItemVersionId,
    );
    try {
      const processed = await this.worker.processSoundwave({
        sourceId: request.sourceId,
        rawKey: request.rawAssetKey,
        outputPrefix,
        contentType: request.contentType,
        declaredDurationMs: request.declaredDurationMs,
        segmentStartMs: request.segmentStartMs,
        segmentDurationMs: SOUNDWAVE_SEGMENT_MS,
        style: request.style,
        context: {
          orderId: request.orderId,
          ringItemIds: [request.ringItemId],
        },
      });
      const files =
        processed.wavecode.styles?.[request.style]?.vectorSvg ??
        processed.outputs.vectorSvg;
      if (!files.key.startsWith(outputPrefix)) {
        this.logger.warn(
          `Worker answered outside the ring prefix for version ${request.ringItemVersionId}`,
        );
        throw placementErrors.conflict(PlacementReason.RING_WAVECODE_FAILED);
      }
      return files.key;
    } catch (error: unknown) {
      if (error instanceof ProcessingWorkerError && error.kind === 'DATA') {
        this.logger.warn(
          `Ring wavecode of version ${request.ringItemVersionId} rejected: ${error.failureCode ?? error.message}`,
        );
        throw placementErrors.conflict(PlacementReason.RING_WAVECODE_FAILED);
      }
      if (error instanceof ProcessingWorkerError) {
        this.logger.warn(
          `Ring wavecode of version ${request.ringItemVersionId} failed (${error.kind})`,
        );
        throw placementErrors.workerUnavailable();
      }
      throw error;
    }
  }
}
