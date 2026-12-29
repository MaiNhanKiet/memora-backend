import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { isRecord } from '@app/common';
import {
  AR_FRAME_MAX_TARGETS,
  AR_FRAME_REASONS,
  AR_SCAN_UNAVAILABLE,
  type RingMatch,
  type RingMatchRequest,
  type ScannedRing,
} from '@app/contracts';
import {
  AssetFiles,
  codeOf,
} from '../../../shared/experience-grpc/asset-files';
import { orOutage } from '../../../shared/outage';
import {
  ProcessingWorker,
  unexpectedAnswer,
} from '../../../shared/processing-worker/processing-worker';
import {
  MEMORY_RING_READER,
  type MemoryRingReader,
} from './memory-ring.reader';
import { ScanTargets, type ScanTarget } from './scan-targets';

const SCAN_TIMEOUT_MS = 8000;
const REFUSALS: ReadonlyMap<unknown, string> = new Map([
  ['IMAGE_UNREADABLE', AR_FRAME_REASONS.UNREADABLE],
]);
const TOO_LARGE = 413;

/** Which ring a camera frame shows. The worker compares; the frame is never stored nor logged. */
@Injectable()
export class MatchRingUseCase {
  private readonly logger = new Logger(MatchRingUseCase.name);

  constructor(
    @Inject(MEMORY_RING_READER) private readonly rings: MemoryRingReader,
    private readonly targets: ScanTargets,
    private readonly worker: ProcessingWorker,
    private readonly files: AssetFiles,
  ) {}

  async run({ frame, ringItemIds = [] }: RingMatchRequest): Promise<RingMatch> {
    const ids = ringItemIds.filter((id) => isUUID(id));
    const rings = (await this.rings.scannable(ids)).slice(
      0,
      AR_FRAME_MAX_TARGETS,
    );
    if (rings.length === 0) return {};
    const match = await orOutage<RingMatch>(
      AR_SCAN_UNAVAILABLE,
      this.logger,
      async () => {
        const targets = await this.targets.of(rings);
        return targets.length === 0 ? {} : this.compare(frame, targets);
      },
    );
    const { ringItemId } = match;
    return ringItemId ? { ...match, ring: await this.look(ringItemId) } : match;
  }

  private async compare(
    frame: Uint8Array,
    targets: readonly ScanTarget[],
  ): Promise<RingMatch> {
    try {
      return readMatch(
        await this.worker.post(
          '/v1/ar/scan',
          { frameBase64: Buffer.from(frame).toString('base64'), targets },
          { timeoutMs: SCAN_TIMEOUT_MS, refusals: REFUSALS },
        ),
      );
    } catch (error: unknown) {
      if (codeOf(error) !== TOO_LARGE) throw error;
      throw new BadRequestException(AR_FRAME_REASONS.TOO_LARGE);
    }
  }

  /** The scan is worth an answer without it. */
  private async look(ringItemId: string): Promise<ScannedRing | undefined> {
    try {
      const ring = await this.rings.scanned(ringItemId);
      if (!ring) return undefined;
      const { model, engraving } = ring;
      await this.files.attachPrivateUrls(
        [model, engraving?.artwork].flatMap((link) => link ?? []),
      );
      return ring;
    } catch (error: unknown) {
      this.logger.warn(`A ring is found without its look (${codeOf(error)})`);
      return undefined;
    }
  }
}

function readMatch(data: unknown): RingMatch {
  if (!isRecord(data)) throw unexpectedAnswer();
  const { matched, targetId, confidence, quad, frameWidth, frameHeight } = data;
  if (typeof frameWidth !== 'number' || typeof frameHeight !== 'number') {
    throw unexpectedAnswer();
  }
  if (matched !== true) return { frameWidth, frameHeight };
  if (typeof targetId !== 'string' || typeof confidence !== 'number') {
    throw unexpectedAnswer();
  }
  const corners = Array.isArray(quad) ? (quad as unknown[]).flat() : [];
  return {
    ringItemId: targetId,
    confidence,
    quad: corners.filter((value) => typeof value === 'number'),
    frameWidth,
    frameHeight,
  };
}
