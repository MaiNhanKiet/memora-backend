import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { SOUNDWAVE_SEGMENT_MS } from '@app/contracts';
import {
  PROCESSING_WORKER_PORT,
  ProcessingWorkerError,
  type ProcessingWorkerPort,
} from '../../shared/source-processing/application/processing-worker.port';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../shared/object-storage/object-storage.port';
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

/**
 * `vectorChecksum` of a ring artwork stored before artwork was content-addressed. Such a key
 * has no hash segment, so `ringArtworkChecksumOf` falls back to this value and the hashes
 * already stored keep verifying.
 */
export const RING_ARTWORK_CHECKSUM = 'RING_WAVECODE_ARTWORK';

const ARTWORK_HASH_SEGMENT = /\/by-hash\/([0-9a-f]{64})\//;

/** Ring wavecode renders ("Try", PERSO-016) allowed per ring item version (decision 10/12/2026). */
export const RING_WAVECODE_RENDER_LIMIT = 20;

/**
 * What a ring wavecode "Try" (PERSO-016 with an own segment or style) does: REUSE the render
 * already stored for this version when segment and style are unchanged, RENDER a new one while
 * renders remain, LIMIT once RING_WAVECODE_RENDER_LIMIT renders were used.
 */
export function planRingRender(
  previous:
    | {
        readonly segmentStartMs: number | undefined;
        readonly waveStyle: string | undefined;
        readonly vectorAssetKey: string;
        readonly ringWavecodeRenders: number;
      }
    | undefined,
  wanted: {
    readonly segmentStartMs: number | undefined;
    readonly waveStyle: string | undefined;
  },
  ringPrefix: string,
): 'REUSE' | 'RENDER' | 'LIMIT' {
  if (
    previous !== undefined &&
    previous.segmentStartMs === wanted.segmentStartMs &&
    previous.waveStyle === wanted.waveStyle &&
    previous.vectorAssetKey.startsWith(ringPrefix)
  ) {
    return 'REUSE';
  }
  return (previous?.ringWavecodeRenders ?? 0) >= RING_WAVECODE_RENDER_LIMIT
    ? 'LIMIT'
    : 'RENDER';
}
const MAX_ARTWORK_BYTES = 5 * 1024 * 1024;

/** The `vectorChecksum` that belongs to a stored ring artwork key (sha256 of its SVG). */
export function ringArtworkChecksumOf(vectorAssetKey: string): string {
  return (
    ARTWORK_HASH_SEGMENT.exec(vectorAssetKey)?.[1] ?? RING_ARTWORK_CHECKSUM
  );
}

export interface RenderedRingWavecode {
  /** Content-addressed key inside the ring prefix: `<prefix>by-hash/<sha256>/<file>`. */
  readonly key: string;
  /** sha256 (hex) of the rendered SVG, the `vectorChecksum` of the placement hash. */
  readonly checksum: string;
  /**
   * Transparent PNG of the same wavecode (what the AR check measures), copied next to the SVG
   * as `<svg name>_alpha.png`. Unset when the worker did not report it or the copy failed.
   */
  readonly png?: { readonly key: string; readonly sha256: string };
}

/** Key of the alpha PNG copied next to a content-addressed ring SVG (see `RenderedRingWavecode.png`). */
export function ringAlphaPngKey(vectorAssetKey: string): string {
  return vectorAssetKey.replace(/\.svg$/, '_alpha.png');
}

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
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
  ) {}

  /**
   * Renders the wavecode and copies the SVG to a content-addressed key, so a later render
   * (which overwrites the worker's own key) never changes a file a reviewer is viewing.
   */
  /**
   * Deletes the content-addressed renders of one ring item version except `keepKey`'s folder:
   * the earlier "Try" results nobody references any more. Only `by-hash/` is touched (the worker
   * files and AR outputs of the prefix stay). Never throws: a failed cleanup only leaves files.
   */
  async removeSupersededRenders(
    orderId: string,
    ringItemVersionId: string,
    keepKey: string | undefined,
  ): Promise<number> {
    const prefix = `${ringWavecodePrefix(orderId, ringItemVersionId)}by-hash/`;
    const keepFolder =
      keepKey !== undefined && keepKey.startsWith(prefix)
        ? keepKey.slice(0, keepKey.indexOf('/', prefix.length) + 1)
        : undefined;
    let removed = 0;
    try {
      for (const key of await this.storage.listObjectKeys(prefix)) {
        if (keepFolder !== undefined && key.startsWith(keepFolder)) continue;
        await this.storage.deleteObject(key);
        removed += 1;
      }
    } catch (error: unknown) {
      this.logger.warn(
        `Ring wavecode cleanup of version ${ringItemVersionId} stopped: ${error instanceof Error ? error.name : 'unknown'}`,
      );
    }
    return removed;
  }

  async render(request: RingWavecodeRequest): Promise<RenderedRingWavecode> {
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
      const bytes = await this.storage.getObject(files.key, MAX_ARTWORK_BYTES);
      if (bytes === undefined) {
        this.logger.warn(
          `Rendered artwork of version ${request.ringItemVersionId} is missing in storage`,
        );
        throw placementErrors.conflict(PlacementReason.RING_WAVECODE_FAILED);
      }
      const checksum = createHash('sha256').update(bytes).digest('hex');
      const fileName = files.key.slice(files.key.lastIndexOf('/') + 1);
      const key = `${outputPrefix}by-hash/${checksum}/${fileName}`;
      await this.storage.putObject(key, bytes, checksum, 'image/svg+xml');
      const png = await this.copyAlphaPng(
        processed.wavecode.styles?.[request.style]?.alphaPng ??
          processed.outputs.alphaPng,
        outputPrefix,
        key,
      );
      return { key, checksum, ...(png === undefined ? {} : { png }) };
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

  /** Best effort: a missing PNG only means the AR check of this ring stays PENDING. */
  private async copyAlphaPng(
    file: { readonly key: string } | undefined,
    outputPrefix: string,
    svgKey: string,
  ): Promise<{ key: string; sha256: string } | undefined> {
    if (file === undefined || !file.key.startsWith(outputPrefix)) {
      return undefined;
    }
    try {
      const bytes = await this.storage.getObject(file.key, MAX_ARTWORK_BYTES);
      if (bytes === undefined) {
        return undefined;
      }
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      const key = ringAlphaPngKey(svgKey);
      await this.storage.putObject(key, bytes, sha256, 'image/png');
      return { key, sha256 };
    } catch (error: unknown) {
      this.logger.warn(
        `Ring alpha PNG was not copied: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return undefined;
    }
  }
}
