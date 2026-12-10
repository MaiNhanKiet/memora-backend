import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  MEMORY_TEMPLATE_IMAGE_MAX_BYTES,
  MEMORY_TEMPLATE_IMAGE_MIME_TYPES,
  type CreateMemoryTemplateRequest,
  type DeleteMemoryTemplateRequest,
  type DeleteMemoryTemplateResponse,
  type GetMemoryTemplateRequest,
  type InitiateMediaUploadResponse,
  type InitiateTemplateMediaUploadRequest,
  type ListActiveTemplatesRequest,
  type ListActiveTemplatesResponse,
  type ListMemoryTemplatesRequest,
  type ListMemoryTemplatesResponse,
  type MemoryTemplateItem,
  type UpdateMemoryTemplateRequest,
  type VerifiedActor,
} from '@app/contracts';
import {
  MEMORY_STORAGE_PORT,
  type MemoryStoragePort,
} from '../../contents/application/memory-storage.port';
import {
  MemoryTemplateRuleError,
  parseKitTemplateId,
  parseTemplateAssetKey,
  parseTemplateCode,
  parseTemplateDescription,
  parseTemplateName,
  parseTemplateSampleSections,
  parseTemplateSortOrder,
  parseTemplateStatus,
  parseTemplateTheme,
  parseTemplateVersion,
} from '../domain/memory-template.policy';
import {
  toMemoryTemplateItem,
  toMemoryTemplateItemWithUsage,
  toMemoryTemplateOption,
} from './memory-template.mapper';
import {
  MEMORY_TEMPLATE_REPOSITORY,
  type MemoryTemplatePatch,
  type MemoryTemplateRepository,
} from './memory-template.repository';

export const MEMORY_TEMPLATE_ERROR_CODES = {
  notFound: 'MEMORY_TEMPLATE_NOT_FOUND',
  codeExists: 'MEMORY_TEMPLATE_CODE_EXISTS',
  kitIdExists: 'MEMORY_TEMPLATE_KIT_ID_EXISTS',
  stale: 'MEMORY_TEMPLATE_STALE',
  invalid: 'MEMORY_TEMPLATE_INVALID',
  assetNotUploaded: 'MEMORY_TEMPLATE_ASSET_NOT_UPLOADED',
  mediaTypeNotAllowed: 'MEMORY_MEDIA_TYPE_NOT_ALLOWED',
  mediaTypeMismatch: 'MEMORY_MEDIA_TYPE_MISMATCH',
} as const;

const TEMPLATE_UPLOAD_LINK_SECONDS = 15 * 60;
const TEMPLATE_IMAGE_TYPES: readonly string[] =
  MEMORY_TEMPLATE_IMAGE_MIME_TYPES;

/** Runs a domain parse and turns a broken rule into a 400 with its stable code. */
function parse<T>(read: () => T): T {
  try {
    return read();
  } catch (error: unknown) {
    if (error instanceof MemoryTemplateRuleError) {
      throw new BadRequestException(error.code);
    }
    throw error;
  }
}

function requireTemplateId(templateId: string): string {
  if (!isUUID(templateId)) {
    throw new NotFoundException(MEMORY_TEMPLATE_ERROR_CODES.notFound);
  }
  return templateId;
}

function requireAdminUser(actor: VerifiedActor): string {
  return requireUserActor(parseVerifiedActor(actor)).userId;
}

/** Admin catalog of Digital Memory templates (MT-01 to MT-06). */
@Injectable()
export class MemoryTemplateAdminUseCases {
  constructor(
    @Inject(MEMORY_TEMPLATE_REPOSITORY)
    private readonly templates: MemoryTemplateRepository,
    @Inject(MEMORY_STORAGE_PORT)
    private readonly storage: MemoryStoragePort,
  ) {}

  async list(
    request: ListMemoryTemplatesRequest,
  ): Promise<ListMemoryTemplatesResponse> {
    requireAdminUser(request.actor);
    const rawStatus: string | undefined = request.status;
    const status =
      rawStatus === undefined || rawStatus === ''
        ? undefined
        : parse(() => parseTemplateStatus(rawStatus));
    const rows = await this.templates.list(status);
    return {
      items: await Promise.all(
        rows.map((row) => toMemoryTemplateItemWithUsage(row, this.storage)),
      ),
    };
  }

  async get(request: GetMemoryTemplateRequest): Promise<MemoryTemplateItem> {
    requireAdminUser(request.actor);
    const id = requireTemplateId(request.templateId);
    const template = await this.templates.findById(id);
    if (!template) {
      throw new NotFoundException(MEMORY_TEMPLATE_ERROR_CODES.notFound);
    }
    const usageCount = await this.templates.countUsage(id);
    return toMemoryTemplateItem(template, usageCount, this.storage);
  }

  async create(
    request: CreateMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem> {
    const actorUserId = requireAdminUser(request.actor);
    const input = parse(() => ({
      code: parseTemplateCode(request.code),
      name: parseTemplateName(request.name),
      description: parseTemplateDescription(request.description),
      sortOrder: parseTemplateSortOrder(request.sortOrder),
      theme: parseTemplateTheme(request.theme),
      sampleSections: parseTemplateSampleSections(request.sampleSections),
      previewAssetKey: parseTemplateAssetKey(
        request.previewAssetKey,
        'previewAssetKey',
      ),
      backgroundAssetKey: parseTemplateAssetKey(
        request.backgroundAssetKey,
        'backgroundAssetKey',
      ),
      kitTemplateId: parseKitTemplateId(request.kitTemplateId),
      templateVersion:
        request.templateVersion === undefined
          ? 1
          : parseTemplateVersion(request.templateVersion),
    }));
    await this.requireUploadedImages([
      input.previewAssetKey,
      input.backgroundAssetKey,
    ]);

    const outcome = await this.templates.create({ ...input, actorUserId });
    if (outcome.kind === 'code_exists') {
      throw new ConflictException(MEMORY_TEMPLATE_ERROR_CODES.codeExists);
    }
    if (outcome.kind === 'kit_id_exists') {
      throw new ConflictException(MEMORY_TEMPLATE_ERROR_CODES.kitIdExists);
    }
    return toMemoryTemplateItem(outcome.template, 0, this.storage);
  }

  async update(
    request: UpdateMemoryTemplateRequest,
  ): Promise<MemoryTemplateItem> {
    const actorUserId = requireAdminUser(request.actor);
    const id = requireTemplateId(request.templateId);
    const expectedUpdatedAt = new Date(request.expectedUpdatedAt);
    if (
      typeof request.expectedUpdatedAt !== 'string' ||
      Number.isNaN(expectedUpdatedAt.getTime())
    ) {
      throw new BadRequestException(MEMORY_TEMPLATE_ERROR_CODES.invalid);
    }
    const patch = parse(() => this.toPatch(request));

    const current = await this.templates.findById(id);
    if (!current) {
      throw new NotFoundException(MEMORY_TEMPLATE_ERROR_CODES.notFound);
    }
    // MK-06: a template version only goes up; cards keep the version they pinned.
    if (
      patch.templateVersion !== undefined &&
      patch.templateVersion < current.templateVersion
    ) {
      throw new BadRequestException(MEMORY_TEMPLATE_ERROR_CODES.invalid);
    }
    await this.requireUploadedImages([
      patch.previewAssetKey !== current.previewAssetKey
        ? patch.previewAssetKey
        : undefined,
      patch.backgroundAssetKey !== current.backgroundAssetKey
        ? patch.backgroundAssetKey
        : undefined,
    ]);

    const outcome = await this.templates.update(
      id,
      expectedUpdatedAt,
      patch,
      actorUserId,
    );
    if (outcome.kind === 'not_found') {
      throw new NotFoundException(MEMORY_TEMPLATE_ERROR_CODES.notFound);
    }
    if (outcome.kind === 'stale') {
      throw new ConflictException(MEMORY_TEMPLATE_ERROR_CODES.stale);
    }
    if (outcome.kind === 'kit_id_exists') {
      throw new ConflictException(MEMORY_TEMPLATE_ERROR_CODES.kitIdExists);
    }
    const usageCount = await this.templates.countUsage(id);
    return toMemoryTemplateItem(outcome.template, usageCount, this.storage);
  }

  async delete(
    request: DeleteMemoryTemplateRequest,
  ): Promise<DeleteMemoryTemplateResponse> {
    const actorUserId = requireAdminUser(request.actor);
    const id = requireTemplateId(request.templateId);
    const outcome = await this.templates.deleteOrDeactivate(id, actorUserId);
    if (outcome.kind === 'not_found') {
      throw new NotFoundException(MEMORY_TEMPLATE_ERROR_CODES.notFound);
    }
    return outcome.kind === 'deleted'
      ? { result: 'DELETED' }
      : { result: 'DEACTIVATED', usageCount: outcome.usageCount };
  }

  async initiateMediaUpload(
    request: InitiateTemplateMediaUploadRequest,
  ): Promise<InitiateMediaUploadResponse> {
    requireAdminUser(request.actor);
    const contentType = (request.contentType ?? '').trim().toLowerCase();
    if (!TEMPLATE_IMAGE_TYPES.includes(contentType)) {
      throw new BadRequestException(
        MEMORY_TEMPLATE_ERROR_CODES.mediaTypeNotAllowed,
      );
    }
    const fileSize = Number(request.fileSize);
    if (
      !Number.isFinite(fileSize) ||
      fileSize <= 0 ||
      fileSize > MEMORY_TEMPLATE_IMAGE_MAX_BYTES
    ) {
      throw new BadRequestException(
        'File size must be between 1 byte and 10MB',
      );
    }

    const key = `memory-templates/${randomUUID()}/${safeFileName(request.fileName)}`;
    const { uploadUrl, expiresAt } = await this.storage.presignUploadUrl(
      key,
      contentType,
      TEMPLATE_UPLOAD_LINK_SECONDS,
    );
    return { uploadUrl, assetKey: key, expiresAt: expiresAt.toISOString() };
  }

  private toPatch(request: UpdateMemoryTemplateRequest): MemoryTemplatePatch {
    const clearable = (
      value: string | undefined,
      field: 'previewAssetKey' | 'backgroundAssetKey',
    ) =>
      value === undefined
        ? {}
        : { [field]: parseTemplateAssetKey(value, field) ?? null };
    return {
      ...(request.name !== undefined
        ? { name: parseTemplateName(request.name) }
        : {}),
      ...(request.description !== undefined
        ? { description: parseTemplateDescription(request.description) ?? null }
        : {}),
      ...(request.sortOrder !== undefined
        ? { sortOrder: parseTemplateSortOrder(request.sortOrder) }
        : {}),
      ...(request.theme !== undefined
        ? { theme: parseTemplateTheme(request.theme) }
        : {}),
      ...(request.sampleSections !== undefined
        ? {
            sampleSections: parseTemplateSampleSections(
              request.sampleSections.items ?? [],
            ),
          }
        : {}),
      ...(request.status !== undefined
        ? { status: parseTemplateStatus(request.status) }
        : {}),
      ...clearable(request.previewAssetKey, 'previewAssetKey'),
      ...clearable(request.backgroundAssetKey, 'backgroundAssetKey'),
      ...(request.kitTemplateId !== undefined
        ? { kitTemplateId: parseKitTemplateId(request.kitTemplateId) ?? null }
        : {}),
      ...(request.templateVersion !== undefined
        ? { templateVersion: parseTemplateVersion(request.templateVersion) }
        : {}),
    };
  }

  /** A newly referenced image must exist and be an allowed image type. */
  private async requireUploadedImages(
    keys: readonly (string | null | undefined)[],
  ): Promise<void> {
    for (const key of keys) {
      if (!key) continue;
      const head = await this.storage.headObject(key);
      if (!head) {
        throw new BadRequestException(
          MEMORY_TEMPLATE_ERROR_CODES.assetNotUploaded,
        );
      }
      const contentType = head.contentType?.split(';')[0]?.trim().toLowerCase();
      if (!contentType || !TEMPLATE_IMAGE_TYPES.includes(contentType)) {
        throw new BadRequestException(
          MEMORY_TEMPLATE_ERROR_CODES.mediaTypeMismatch,
        );
      }
    }
  }
}

function safeFileName(fileName: string | undefined): string {
  const cleaned = (fileName ?? '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120);
  return cleaned === '' || cleaned === '.' || cleaned === '..'
    ? 'image'
    : cleaned;
}

/** MT-07: the ACTIVE catalog a customer chooses from, by sortOrder. */
@Injectable()
export class ListActiveTemplatesUseCase {
  constructor(
    @Inject(MEMORY_TEMPLATE_REPOSITORY)
    private readonly templates: MemoryTemplateRepository,
    @Inject(MEMORY_STORAGE_PORT)
    private readonly storage: MemoryStoragePort,
  ) {}

  async execute(
    request: ListActiveTemplatesRequest,
  ): Promise<ListActiveTemplatesResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const rows = await this.templates.listActive();
    return {
      items: await Promise.all(
        rows.map((row) => toMemoryTemplateOption(row, this.storage)),
      ),
    };
  }
}
