import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import type {
  CreateTemplateGalleryUploadUrlsRequest,
  CreateTemplateGalleryUploadUrlsResponse,
  ReplaceTemplateGalleryRequest,
  TemplateResponse,
} from '@app/contracts';
import {
  CATALOG_CDN_BASE_URL,
  DEFAULT_CATALOG_CDN_BASE_URL,
  toTemplateResponse,
} from './catalog.mapper';
import {
  CATALOG_READ_CACHE,
  type CatalogReadCache,
} from './catalog-read-cache.port';
import {
  CATALOG_REPOSITORY,
  type CatalogRepository,
  type GalleryImageRecord,
  type RingTemplateRecord,
} from './catalog.repository';
import {
  TEMPLATE_GALLERY_STORAGE,
  type TemplateGalleryStorage,
} from './template-gallery-storage';

export const GALLERY_MAX_IMAGES = 5;
export const GALLERY_MAX_BYTES = 5 * 1024 * 1024;
export const GALLERY_UPLOAD_EXPIRES_SECONDS = 900;
const EXTENSIONS: Readonly<Record<string, string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const UUID_PATTERN =
  '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

export function galleryKeyPrefix(templateId: string): string {
  return `templates/${templateId}/gallery/`;
}

function galleryKeyPattern(templateId: string): RegExp {
  return new RegExp(
    `^templates/${templateId}/gallery/${UUID_PATTERN}\\.(jpg|png|webp)$`,
    'i',
  );
}

async function requireTemplate(
  repository: CatalogRepository,
  templateId: string,
): Promise<RingTemplateRecord> {
  const template = await repository.findTemplateById(templateId);
  if (!template) {
    throw new NotFoundException(`Template with ID '${templateId}' not found`);
  }
  return template;
}

function requireStorage(
  storage: TemplateGalleryStorage,
): TemplateGalleryStorage {
  if (!storage.isConfigured) {
    throw new ServiceUnavailableException('CATALOG_STORAGE_UNAVAILABLE');
  }
  return storage;
}

@Injectable()
export class CreateTemplateGalleryUploadUrlsUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(TEMPLATE_GALLERY_STORAGE)
    private readonly storage: TemplateGalleryStorage,
  ) {}

  async execute(
    request: CreateTemplateGalleryUploadUrlsRequest,
  ): Promise<CreateTemplateGalleryUploadUrlsResponse> {
    const files = request.files ?? [];
    if (files.length < 1 || files.length > GALLERY_MAX_IMAGES) {
      throw new BadRequestException(
        `Request 1 to ${GALLERY_MAX_IMAGES} upload URLs at a time`,
      );
    }
    for (const file of files) {
      if (!(file.contentType in EXTENSIONS)) {
        throw new BadRequestException(
          'Gallery images must be image/jpeg, image/png or image/webp',
        );
      }
      if (
        !Number.isInteger(file.sizeBytes) ||
        file.sizeBytes < 1 ||
        file.sizeBytes > GALLERY_MAX_BYTES
      ) {
        throw new BadRequestException(
          `Gallery image size must be between 1 and ${GALLERY_MAX_BYTES} bytes`,
        );
      }
    }
    const template = await requireTemplate(this.repository, request.templateId);
    if (template.status === 'ARCHIVED') {
      throw new BadRequestException('Cannot update an ARCHIVED template');
    }
    const storage = requireStorage(this.storage);

    const data = await Promise.all(
      files.map(async (file) => {
        const assetKey = `${galleryKeyPrefix(template.id)}${randomUUID()}.${EXTENSIONS[file.contentType]}`;
        const uploadUrl = await storage.presignUpload({
          key: assetKey,
          contentType: file.contentType,
          sizeBytes: file.sizeBytes,
          expiresInSeconds: GALLERY_UPLOAD_EXPIRES_SECONDS,
        });
        return {
          assetKey,
          uploadUrl,
          expiresInSeconds: GALLERY_UPLOAD_EXPIRES_SECONDS,
          contentType: file.contentType,
        };
      }),
    );
    return { data };
  }
}

@Injectable()
export class ReplaceTemplateGalleryUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Inject(TEMPLATE_GALLERY_STORAGE)
    private readonly storage: TemplateGalleryStorage,
    @Optional()
    @Inject(CATALOG_CDN_BASE_URL)
    private readonly cdnBaseUrl: string = DEFAULT_CATALOG_CDN_BASE_URL,
  ) {}

  async execute(
    request: ReplaceTemplateGalleryRequest,
  ): Promise<TemplateResponse> {
    const inputs = request.images ?? [];
    if (inputs.length > GALLERY_MAX_IMAGES) {
      throw new BadRequestException(
        `A template has at most ${GALLERY_MAX_IMAGES} gallery images`,
      );
    }
    const template = await requireTemplate(this.repository, request.templateId);
    if (template.status === 'ARCHIVED') {
      throw new BadRequestException('Cannot update an ARCHIVED template');
    }

    const keyPattern = galleryKeyPattern(template.id);
    const keys = new Set<string>();
    const orders = new Set<number>();
    for (const input of inputs) {
      if (!keyPattern.test(input.assetKey)) {
        throw new BadRequestException(
          `Gallery asset keys must be under ${galleryKeyPrefix(template.id)}`,
        );
      }
      if (keys.has(input.assetKey)) {
        throw new BadRequestException('Duplicate gallery asset key');
      }
      keys.add(input.assetKey);
      if (!Number.isInteger(input.sortOrder) || input.sortOrder < 0) {
        throw new BadRequestException(
          'Gallery sortOrder must be a non-negative integer',
        );
      }
      if (orders.has(input.sortOrder)) {
        throw new BadRequestException('Duplicate gallery sortOrder');
      }
      orders.add(input.sortOrder);
    }
    const primaryCount = inputs.filter((image) => image.isPrimary).length;
    if (primaryCount > 1 || (inputs.length > 0 && primaryCount !== 1)) {
      throw new BadRequestException(
        'A non-empty gallery needs exactly one primary image',
      );
    }
    // A published template must keep the primary image Publish required.
    // A PAUSED template is published too: resume needs the cover image.
    if (
      (template.status === 'ACTIVE' || template.status === 'PAUSED') &&
      primaryCount !== 1
    ) {
      throw new ConflictException('TEMPLATE_PRIMARY_IMAGE_REQUIRED');
    }

    // Only keys that are not already stored need a bucket check.
    const stored = new Map(
      template.galleryImages.map((image) => [image.assetKey, image]),
    );
    const fresh = inputs.filter((input) => !stored.has(input.assetKey));
    if (fresh.length > 0) {
      const storage = requireStorage(this.storage);
      await Promise.all(
        fresh.map((input) => this.assertObject(storage, input.assetKey)),
      );
    }

    const knownIds = new Set(template.galleryImages.map((image) => image.id));
    const usedIds = new Set<string>();
    const images: GalleryImageRecord[] = inputs.map((input) => {
      const keep = stored.get(input.assetKey);
      let id = keep?.id;
      if (!id && input.id && knownIds.has(input.id)) id = input.id;
      if (!id || usedIds.has(id)) id = randomUUID();
      usedIds.add(id);
      return {
        id,
        assetKey: input.assetKey,
        sortOrder: input.sortOrder,
        isPrimary: input.isPrimary,
      };
    });

    const updated = await this.repository.replaceTemplateGallery(
      template.id,
      images,
      request.expectedRevision || undefined,
    );
    await this.cache.invalidate();
    return toTemplateResponse(updated, this.cdnBaseUrl);
  }

  private async assertObject(
    storage: TemplateGalleryStorage,
    assetKey: string,
  ): Promise<void> {
    const info = await storage.headObject(assetKey);
    if (!info) {
      throw new BadRequestException(`GALLERY_OBJECT_MISSING:${assetKey}`);
    }
    if (!info.contentType || !(info.contentType in EXTENSIONS)) {
      throw new BadRequestException(`GALLERY_OBJECT_TYPE_INVALID:${assetKey}`);
    }
    if (
      info.sizeBytes === undefined ||
      info.sizeBytes < 1 ||
      info.sizeBytes > GALLERY_MAX_BYTES
    ) {
      throw new BadRequestException(`GALLERY_OBJECT_SIZE_INVALID:${assetKey}`);
    }
  }
}
