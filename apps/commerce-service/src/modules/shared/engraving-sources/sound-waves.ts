import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { isRecord } from '@app/common';
import {
  ASSET_REASONS,
  ENGRAVING_REASONS,
  type EngravingWave,
  type SoundwaveWavecodeStyle,
} from '@app/contracts';
import { PrismaService } from '../../../persistence/prisma/prisma.service';
import { AssetFiles } from '../experience-grpc/asset-files';
import { receiveFile } from '../experience-grpc/file-transfer';
import { orOutage } from '../outage';
import {
  ProcessingWorker,
  readText,
} from '../processing-worker/processing-worker';
import { hasSegment, RECORDING_TRANSFER_MS } from './canonical-recording';
import { ownEngravingSources } from './own-engraving-sources';

const DRAW_TIMEOUT_MS = 10_000;

const REFUSALS: ReadonlyMap<unknown, string> = new Map([
  ['SEGMENT_OUT_OF_RANGE', ENGRAVING_REASONS.SEGMENT_OUT_OF_RANGE],
  ['AUDIO_SILENT', ENGRAVING_REASONS.AUDIO_SILENT],
]);

export interface WantedWave {
  /** Owner of the source and, because a customer is an account, of its files. */
  readonly customerId: string;
  readonly sourceId: string;
  readonly style: SoundwaveWavecodeStyle;
  readonly segmentStartMs: number;
}

/** Sound waves as they will be engraved. The recording itself never leaves this class. */
@Injectable()
export class SoundWaves {
  private readonly logger = new Logger(SoundWaves.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: AssetFiles,
    private readonly worker: ProcessingWorker,
  ) {}

  async draw(wanted: WantedWave): Promise<EngravingWave> {
    const { customerId, sourceId, style, segmentStartMs } = wanted;
    const source = (
      await ownEngravingSources(this.prisma, customerId, [sourceId])
    ).get(sourceId);
    if (source?.sourceType !== 'SOUNDWAVE' || source.isDeleted) {
      throw new NotFoundException(ENGRAVING_REASONS.SOURCE_NOT_FOUND);
    }
    const { recording } = source;
    if (!recording) {
      throw new PreconditionFailedException(ENGRAVING_REASONS.SOURCE_NOT_READY);
    }
    if (!hasSegment(recording.durationMs, segmentStartMs)) {
      throw new BadRequestException(ENGRAVING_REASONS.SEGMENT_OUT_OF_RANGE);
    }
    const file = await orOutage(
      ASSET_REASONS.STORAGE_UNAVAILABLE,
      this.logger,
      async () => {
        const { url } = await this.files.getUrl(customerId, recording.assetId);
        return receiveFile(url, RECORDING_TRANSFER_MS);
      },
    );
    return { svg: await this.svgOf(file, wanted), style, segmentStartMs };
  }

  private svgOf(
    file: Buffer,
    { style, segmentStartMs }: WantedWave,
  ): Promise<string> {
    return orOutage(
      ENGRAVING_REASONS.WORKER_UNAVAILABLE,
      this.logger,
      async () => {
        const data = await this.worker.post(
          '/v1/soundwave/draw',
          { audioBase64: file.toString('base64'), segmentStartMs, style },
          { timeoutMs: DRAW_TIMEOUT_MS, refusals: REFUSALS },
        );
        return readText(isRecord(data) ? data.svg : undefined);
      },
    );
  }
}
