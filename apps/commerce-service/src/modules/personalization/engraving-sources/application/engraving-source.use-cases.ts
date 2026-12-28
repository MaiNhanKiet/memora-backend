import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  DESIGN_LIMITS,
  ENGRAVING_REASONS,
  ENGRAVING_SOURCE_LIMITS,
  SOUNDWAVE_DEFAULT_WAVECODE_STYLE,
  SOUNDWAVE_WAVECODE_STYLES,
  SOURCE_TYPES,
  type CurrentPolicies,
  type EngravingSource,
  type EngravingSourceCreateRequest,
  type EngravingSourceDeleteRequest,
  type EngravingSourceListRequest,
  type EngravingSourceListResponse,
  type EngravingSourceRenameRequest,
  type EngravingWave,
  type EngravingWaveRequest,
} from '@app/contracts';
import { SoundWaves } from '../../../shared/engraving-sources/sound-waves';
import { codeOf } from '../../../shared/experience-grpc/asset-files';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import { CURRENT_POLICIES } from './current-policies';
import {
  ENGRAVING_SOURCE_REPOSITORY,
  type EngravingSourceRepository,
  type NewRecording,
  type StoredSource,
} from './engraving-source.repository';
import {
  RECORDING_CLEANER,
  type RecordingCleaner,
} from './recording-cleaner.port';
import { SOURCE_FILES, type SourceFiles } from './source-files.port';

const CONTROL_CHARACTER = /\p{Cc}/u;

@Injectable()
export class EngravingSourceUseCases {
  private readonly logger = new Logger(EngravingSourceUseCases.name);

  constructor(
    @Inject(ENGRAVING_SOURCE_REPOSITORY)
    private readonly sources: EngravingSourceRepository,
    @Inject(SOURCE_FILES) private readonly files: SourceFiles,
    @Inject(RECORDING_CLEANER) private readonly cleaner: RecordingCleaner,
    @Inject(CURRENT_POLICIES) private readonly policies: CurrentPolicies,
    private readonly waves: SoundWaves,
  ) {}

  async list({
    actor,
    sourceType,
  }: EngravingSourceListRequest): Promise<EngravingSourceListResponse> {
    const { customerId } = requireSignedInCustomer(actor);
    if (sourceType && !SOURCE_TYPES.includes(sourceType)) {
      throw new BadRequestException('Invalid source type');
    }
    const sources = await this.sources.list(
      customerId,
      sourceType || undefined,
    );
    return { data: sources.map(toEngravingSource) };
  }

  async create(
    request: EngravingSourceCreateRequest,
  ): Promise<EngravingSource> {
    const { customerId, userId } = requireSignedInCustomer(request.actor);
    if (!isUUID(request.assetId)) {
      throw new BadRequestException('Invalid asset id');
    }
    const assetId = request.assetId.toLowerCase();
    const name = requireName(request.name);
    const existing = await this.sources.findByAsset(customerId, assetId);
    if (existing) return toEngravingSource(existing);

    const { consentVersion } = request;
    if (consentVersion !== this.policies.consentPolicyVersion) {
      throw new PreconditionFailedException(
        ENGRAVING_REASONS.CONSENT_VERSION_OUTDATED,
      );
    }
    await this.requireRecording(assetId, userId);
    const recording = await this.clean(customerId, userId, assetId);
    const source = await this.add(customerId, {
      name,
      assetId,
      processedAssetId: await this.files.storeRecording(userId, recording),
      consentVersion,
    });
    if (!source) throw new ConflictException(ENGRAVING_REASONS.LIMIT_REACHED);
    return toEngravingSource(source);
  }

  /** Three seconds of a recording as they will be engraved. */
  draw({
    actor,
    sourceId,
    style = SOUNDWAVE_DEFAULT_WAVECODE_STYLE,
    segmentStartMs = 0,
  }: EngravingWaveRequest): Promise<EngravingWave> {
    const { customerId } = requireSignedInCustomer(actor);
    if (!SOUNDWAVE_WAVECODE_STYLES.includes(style)) {
      throw new BadRequestException('Invalid style');
    }
    if (
      !Number.isInteger(segmentStartMs) ||
      segmentStartMs < 0 ||
      segmentStartMs > DESIGN_LIMITS.SEGMENT_START_MS
    ) {
      throw new BadRequestException('Invalid segment start');
    }
    return this.waves.draw({
      customerId,
      sourceId: requireSourceId(sourceId),
      style,
      segmentStartMs,
    });
  }

  async rename(
    request: EngravingSourceRenameRequest,
  ): Promise<EngravingSource> {
    const { customerId } = requireSignedInCustomer(request.actor);
    const name = requireName(request.name);
    const source = await this.sources.rename(
      customerId,
      requireSourceId(request.sourceId),
      name,
    );
    if (!source) throw sourceNotFound();
    return toEngravingSource(source);
  }

  async delete(request: EngravingSourceDeleteRequest): Promise<void> {
    const { customerId, userId } = requireSignedInCustomer(request.actor);
    const sourceId = requireSourceId(request.sourceId);
    const source = await this.sources.find(customerId, sourceId);
    if (!source) throw sourceNotFound();
    if (source.isDeleted) return;
    if (await this.sources.isInUse(sourceId)) {
      throw new ConflictException(ENGRAVING_REASONS.SOURCE_IN_USE);
    }
    // The files first: a source is never "deleted" while its recording is still stored.
    await this.files.delete(source.assetIds);
    await this.sources.markDeleted(customerId, sourceId, userId);
  }

  private async clean(
    customerId: string,
    userId: string,
    assetId: string,
  ): Promise<Buffer> {
    const file = await this.files.read(userId, assetId);
    try {
      return await this.cleaner.clean(file);
    } catch (error: unknown) {
      // It can never be engraved. After an outage it stays: the same call can be repeated.
      if (error instanceof BadRequestException) {
        await this.discardUnused(customerId, assetId);
      }
      throw error;
    }
  }

  private async add(
    customerId: string,
    recording: NewRecording,
  ): Promise<StoredSource | undefined> {
    let source: StoredSource | undefined;
    try {
      source = await this.sources.addRecording(
        customerId,
        recording,
        ENGRAVING_SOURCE_LIMITS.SOURCES,
      );
      return source;
    } finally {
      const { processedAssetId } = recording;
      if (!source?.assetIds.includes(processedAssetId)) {
        await this.discardUnused(customerId, processedAssetId);
      }
    }
  }

  /**
   * Asks again first: another call may have used the file, and an error does not say that nothing was
   * written. When nobody can say, the file stays.
   */
  private async discardUnused(
    customerId: string,
    assetId: string,
  ): Promise<void> {
    try {
      if (await this.sources.findByAsset(customerId, assetId)) return;
      this.files.discard(assetId);
    } catch (error: unknown) {
      this.logger.warn(`An unused file may still be stored (${codeOf(error)})`);
    }
  }

  /** The same refusal for every reason, so an id says nothing about the file of somebody else. */
  private async requireRecording(
    assetId: string,
    userId: string,
  ): Promise<void> {
    const file = await this.files.find(assetId);
    const isUsable =
      file?.assetType === 'AUDIO' &&
      file.uploadedByUserId === userId &&
      file.isStored;
    if (!isUsable) {
      throw new PreconditionFailedException(ENGRAVING_REASONS.ASSET_NOT_USABLE);
    }
  }
}

function toEngravingSource(source: StoredSource): EngravingSource {
  const [recordingId] = source.assetIds;
  return {
    sourceId: source.id,
    sourceType: source.sourceType,
    name: source.name,
    assetId: source.sourceType === 'SOUNDWAVE' ? recordingId : undefined,
    consentVersion: source.consentVersion,
    consentedAt: source.consentedAt.toISOString(),
    createdAt: source.createdAt.toISOString(),
    durationMs: source.durationMs,
  };
}

function requireName(value: string | undefined): string {
  const name = value?.trim() ?? '';
  if (
    name === '' ||
    name.length > ENGRAVING_SOURCE_LIMITS.NAME_LENGTH ||
    CONTROL_CHARACTER.test(name)
  ) {
    throw new BadRequestException('Invalid name');
  }
  return name;
}

function requireSourceId(sourceId: string): string {
  if (!isUUID(sourceId)) throw sourceNotFound();
  return sourceId.toLowerCase();
}

function sourceNotFound(): NotFoundException {
  return new NotFoundException(ENGRAVING_REASONS.SOURCE_NOT_FOUND);
}
