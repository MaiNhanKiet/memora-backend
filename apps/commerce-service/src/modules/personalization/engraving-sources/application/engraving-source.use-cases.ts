import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  PreconditionFailedException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  ENGRAVING_REASONS,
  ENGRAVING_SOURCE_LIMITS,
  SOURCE_TYPES,
  type CurrentPolicies,
  type EngravingSource,
  type EngravingSourceCreateRequest,
  type EngravingSourceDeleteRequest,
  type EngravingSourceListRequest,
  type EngravingSourceListResponse,
  type EngravingSourceRenameRequest,
} from '@app/contracts';
import { requireSignedInCustomer } from '../../../shared/signed-in-customer';
import { CURRENT_POLICIES } from './current-policies';
import {
  ENGRAVING_SOURCE_REPOSITORY,
  type EngravingSourceRepository,
  type StoredSource,
} from './engraving-source.repository';
import { SOURCE_FILES, type SourceFiles } from './source-files.port';

const CONTROL_CHARACTER = /\p{Cc}/u;

@Injectable()
export class EngravingSourceUseCases {
  constructor(
    @Inject(ENGRAVING_SOURCE_REPOSITORY)
    private readonly sources: EngravingSourceRepository,
    @Inject(SOURCE_FILES) private readonly files: SourceFiles,
    @Inject(CURRENT_POLICIES) private readonly policies: CurrentPolicies,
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
    const source = await this.sources.addRecording(
      customerId,
      { name, assetId, consentVersion },
      ENGRAVING_SOURCE_LIMITS.SOURCES,
    );
    if (!source) throw new ConflictException(ENGRAVING_REASONS.LIMIT_REACHED);
    return toEngravingSource(source);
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
    // The files first: a source is never "deleted" while its recording is still stored.
    await this.files.delete(source.assetIds);
    await this.sources.markDeleted(customerId, sourceId, userId);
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
