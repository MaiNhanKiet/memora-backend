import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/object-storage/object-storage.port';
import {
  PROCESSING_WORKER_PORT,
  type ProcessingWorkerPort,
} from '../../shared/source-processing/application/processing-worker.port';
import { sourceOutputPrefix } from '../../shared/source-processing/source-processing.constants';
import { AR_PENDING, type FreshArResult } from './ar-check.rules';
import {
  PLACEMENT_REPOSITORY,
  type PlacementRecord,
  type PlacementRepository,
} from './placement.repository';
import type { ItemContext, SourceContext } from './placement-support';
import {
  ringAlphaPngKey,
  ringWavecodePrefix,
  type RenderedRingWavecode,
} from './ring-wavecode.service';

/**
 * Checker version this backend expects (the worker's CHECKER_VERSION). A stored result from
 * another version is stale and is measured again when the customer submits the design.
 */
export const EXPECTED_AR_CHECKER_VERSION = 'ar-sift-1';

const MAX_ARTWORK_BYTES = 5 * 1024 * 1024;

/** The image the AR scanner is measured on and where the worker may write its report. */
export interface ArArtwork {
  /** Transparent PNG of the design (A3). */
  readonly key: string;
  /** The worker requires `key` to sit under this prefix. */
  readonly outputPrefix: string;
  /** sha256 of the PNG when known without reading it; unset for ring-owned artwork. */
  readonly sha256?: string;
}

export interface ArCheckRequest {
  readonly orderId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly sourceId: string;
  readonly placementHash: string;
  /** [width_mm, height_mm] of the placement. */
  readonly sizeMm: readonly [number, number];
  /** Undefined when the artwork PNG cannot be located: the result is stored as PENDING. */
  readonly artwork: ArArtwork | undefined;
}

/**
 * A1..A3. Measures whether the AR scanner can read a saved placement. Never throws: a
 * timeout, a worker error or a storage error is stored as PENDING and the customer's action
 * still succeeds. Needs OPERATIONS_AR_CHECK_ENABLED.
 */
@Injectable()
export class ArCheckService {
  private readonly logger = new Logger(ArCheckService.name);

  constructor(
    @Inject(PROCESSING_WORKER_PORT)
    private readonly worker: ProcessingWorkerPort,
    @Inject(PLACEMENT_REPOSITORY)
    private readonly repository: PlacementRepository,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
    private readonly config: ConfigService,
  ) {}

  isEnabled(): boolean {
    return this.config.get<boolean>('operations.arCheckEnabled') === true;
  }

  /** The artwork of a placement that was just saved (the PNG of the design the placement sits on). */
  artworkAfterSave(
    item: ItemContext,
    source: SourceContext,
    rendered: RenderedRingWavecode | undefined,
  ): ArArtwork | undefined {
    if (rendered !== undefined) {
      return rendered.png === undefined
        ? undefined
        : {
            key: rendered.png.key,
            outputPrefix: ringWavecodePrefix(item.orderId, item.versionId),
            sha256: rendered.png.sha256,
          };
    }
    return {
      key: source.png.key,
      outputPrefix: sourceOutputPrefix(
        item.package,
        item.orderId,
        source.sourceId,
      ),
      sha256: source.png.checksum,
    };
  }

  /** Same artwork as `artworkAfterSave`, rebuilt from a stored placement (submit re-check). */
  artworkOfStored(
    item: ItemContext,
    source: SourceContext,
    stored: PlacementRecord,
  ): ArArtwork {
    const ringPrefix = ringWavecodePrefix(item.orderId, item.versionId);
    if (stored.vectorAssetKey.startsWith(ringPrefix)) {
      return {
        key: ringAlphaPngKey(stored.vectorAssetKey),
        outputPrefix: ringPrefix,
      };
    }
    return {
      key: source.png.key,
      outputPrefix: sourceOutputPrefix(
        item.package,
        item.orderId,
        source.sourceId,
      ),
      sha256: source.png.checksum,
    };
  }

  /** The placement row as it is now (with the AR result); `fallback` when it cannot be read. */
  async reload(
    ringItemVersionId: string,
    fallback: PlacementRecord,
  ): Promise<PlacementRecord> {
    try {
      return (
        (await this.repository.findPlacement(ringItemVersionId)) ?? fallback
      );
    } catch {
      return fallback;
    }
  }

  /** Measures and stores; returns the worker's numbers when it answered, else undefined. */
  async check(request: ArCheckRequest): Promise<FreshArResult | undefined> {
    if (!this.isEnabled()) {
      return undefined;
    }
    try {
      const { artwork } = request;
      if (
        artwork === undefined ||
        !artwork.key.startsWith(artwork.outputPrefix)
      ) {
        throw new Error('artwork is not under its output prefix');
      }
      const result = await this.worker.checkArScannability({
        sourceId: request.sourceId,
        outputPrefix: artwork.outputPrefix,
        artworkKey: artwork.key,
        artworkSizeMm: [request.sizeMm[0], request.sizeMm[1]],
        context: {
          orderId: request.orderId,
          ringItemIds: [request.ringItemId],
        },
      });
      await this.repository.saveArCheck({
        ringItemVersionId: request.ringItemVersionId,
        placementHash: request.placementHash,
        verdict: result.verdict,
        artworkSha256: result.artwork.sha256,
        checkerVersion: result.checkerVersion,
        checkedAt: new Date(),
      });
      return {
        verdict: result.verdict,
        label: result.label,
        passed: result.passed,
        total: result.total,
      };
    } catch (error: unknown) {
      this.logger.warn(
        `AR check of version ${request.ringItemVersionId} stays PENDING: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      await this.markPending(request);
      return undefined;
    }
  }

  /**
   * Submit (A2): measures again a ring whose result is missing, PENDING or stale (artwork
   * sha256 or checker version differs). Never throws and never blocks the submit.
   */
  async recheckIfNeeded(
    item: ItemContext,
    source: SourceContext,
    stored: PlacementRecord,
  ): Promise<void> {
    if (!this.isEnabled()) {
      return;
    }
    try {
      const artwork = this.artworkOfStored(item, source, stored);
      if (!(await this.isStale(stored, artwork))) {
        return;
      }
      await this.check({
        orderId: item.orderId,
        ringItemId: item.ringItemId,
        ringItemVersionId: item.versionId,
        sourceId: source.sourceId,
        placementHash: stored.placementHash,
        sizeMm: [stored.widthMm, stored.heightMm],
        artwork,
      });
    } catch (error: unknown) {
      this.logger.warn(
        `AR re-check of version ${item.versionId} skipped: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  private async isStale(
    stored: PlacementRecord,
    artwork: ArArtwork,
  ): Promise<boolean> {
    if (
      stored.arVerdict === undefined ||
      stored.arVerdict === AR_PENDING ||
      stored.arCheckerVersion !== EXPECTED_AR_CHECKER_VERSION
    ) {
      return true;
    }
    const sha256 = artwork.sha256 ?? (await this.sha256Of(artwork.key));
    return sha256 === undefined || sha256 !== stored.arArtworkSha256;
  }

  private async sha256Of(key: string): Promise<string | undefined> {
    const bytes = await this.storage.getObject(key, MAX_ARTWORK_BYTES);
    return bytes === undefined
      ? undefined
      : createHash('sha256').update(bytes).digest('hex');
  }

  private async markPending(request: ArCheckRequest): Promise<void> {
    try {
      await this.repository.saveArCheck({
        ringItemVersionId: request.ringItemVersionId,
        placementHash: request.placementHash,
        verdict: AR_PENDING,
      });
    } catch (error: unknown) {
      this.logger.warn(
        `AR PENDING of version ${request.ringItemVersionId} was not stored: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }
}
