import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  PLACEMENT_REPOSITORY,
  type PlacementRepository,
} from '../../placement/application/placement.repository';
import {
  ringAlphaPngKey,
  ringWavecodePrefix,
} from '../../placement/application/ring-wavecode.service';
import {
  ENGRAVING_SPEC_PORT,
  type EngravingSpecPort,
} from '../../shared/order-context/engraving-spec.port';
import { readArtworkState } from '../../shared/source-processing/application/artwork-state';
import {
  PROCESSING_WORKER_PORT,
  type ArTargetKind,
  type ProcessingWorkerPort,
} from '../../shared/source-processing/application/processing-worker.port';
import { readWavecodeState } from '../../shared/source-processing/application/wavecode-state';
import { isArTargetPngKey } from './ar-target-key';
import {
  CARD_AR_TARGET_PORT,
  type CardArTargetPort,
  type RingArTargetPort,
  type RingArTargetRequest,
} from './ring-ar-target.port';

const TEMPLATE_CODE = /^[A-Z0-9_]{1,40}$/;

/**
 * A6. Builds `personalization/ar/{orderId}/{ringItemId}/target.png` (+ `target.json`) from the
 * artwork of the locked placement through the worker, then records the key on the memory card.
 * Every failure is logged and swallowed; a repeat overwrites the same key.
 */
@Injectable()
export class RingArTargetService implements RingArTargetPort {
  private readonly logger = new Logger(RingArTargetService.name);

  constructor(
    @Inject(PROCESSING_WORKER_PORT)
    private readonly worker: ProcessingWorkerPort,
    @Inject(PLACEMENT_REPOSITORY)
    private readonly placements: PlacementRepository,
    @Inject(ENGRAVING_SPEC_PORT) private readonly specs: EngravingSpecPort,
    @Inject(CARD_AR_TARGET_PORT) private readonly cards: CardArTargetPort,
    private readonly config: ConfigService,
  ) {}

  async createForRingItem(request: RingArTargetRequest): Promise<void> {
    if (this.config.get<boolean>('operations.arTargetEnabled') !== true) {
      return;
    }
    try {
      await this.build(request);
    } catch (error: unknown) {
      this.logger.warn(
        `AR target of ring item ${request.ringItemId} was not created: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  private async build(request: RingArTargetRequest): Promise<void> {
    const placement = await this.placements.findPlacement(
      request.ringItemVersionId,
    );
    if (placement === undefined) {
      return;
    }
    const source = await this.placements.findSourceById(placement.sourceId);
    if (
      source === undefined ||
      (source.sourceType !== 'FINGERPRINT' && source.sourceType !== 'SOUNDWAVE')
    ) {
      throw new Error('source of the placement is unavailable');
    }
    const kind: ArTargetKind = source.sourceType;
    const artworkKey = this.artworkKey(
      kind,
      request,
      placement.vectorAssetKey,
      source.metadata,
    );
    if (artworkKey === undefined) {
      throw new Error('alpha PNG of the locked artwork was not found');
    }
    const spec = await this.specs.getByTemplateVariant(
      request.templateVariantId,
    );
    const target = await this.worker.createArTarget({
      orderId: request.orderId,
      ringItemId: request.ringItemId,
      kind,
      templateCode: templateCodeOf(spec.templateCode),
      artworkKey,
      artworkSizeMm: [placement.widthMm, placement.heightMm],
      sourceId: placement.sourceId,
      context: {
        orderId: request.orderId,
        ringItemIds: [request.ringItemId],
      },
    });
    const key = target.targetPng.key;
    if (!isArTargetPngKey(key)) {
      throw new Error('worker answered with an unexpected target key');
    }
    if (!this.cards.isConfigured) {
      this.logger.warn(
        'Experience is not configured: AR target key not recorded',
      );
      return;
    }
    // false = the ring item has no memory card yet; the key is recorded when it is created.
    await this.cards.setArTarget(request.ringItemId, key);
  }

  /** PNG of the exact design the placement points at (the locked artwork), not "the current one". */
  private artworkKey(
    kind: ArTargetKind,
    request: RingArTargetRequest,
    vectorAssetKey: string,
    metadata: Readonly<Record<string, unknown>>,
  ): string | undefined {
    if (
      vectorAssetKey.startsWith(
        ringWavecodePrefix(request.orderId, request.ringItemVersionId),
      )
    ) {
      return ringAlphaPngKey(vectorAssetKey);
    }
    if (kind === 'FINGERPRINT') {
      return Object.values(readArtworkState(metadata)?.versions ?? {}).find(
        (version) => version.svgKey === vectorAssetKey,
      )?.pngKey;
    }
    return Object.values(readWavecodeState(metadata)?.styles ?? {}).find(
      (style) => style.svgKey === vectorAssetKey,
    )?.pngKey;
  }
}

function templateCodeOf(code: string | undefined): string {
  const normalized = (code ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '_')
    .slice(0, 40);
  return TEMPLATE_CODE.test(normalized) ? normalized : 'UNKNOWN';
}
