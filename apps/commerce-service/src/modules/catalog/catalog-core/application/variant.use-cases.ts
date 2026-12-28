import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CATALOG_COLLECTION_CODES } from '@app/contracts';
import type {
  CreateVariantRequest,
  ListTemplateVariantsRequest,
  ListTemplateVariantsResponse,
  TemplateVariantResponse,
  UpdateVariantRequest,
} from '@app/contracts';
import { CATALOG_STOCK, type CatalogStock } from './catalog-stock.port';
import { parseExpectedUpdatedAt, toVariantResponse } from './catalog.mapper';
import {
  CATALOG_READ_CACHE,
  type CatalogReadCache,
} from './catalog-read-cache.port';
import {
  CATALOG_REPOSITORY,
  type CatalogRepository,
} from './catalog.repository';

export const VARIANT_STATUSES = ['ACTIVE', 'INACTIVE'] as const;

@Injectable()
export class ListTemplateVariantsUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
    @Inject(CATALOG_STOCK) private readonly stock: CatalogStock,
  ) {}

  /** Variants come from the cache; `inStock` is computed on every call. */
  async execute(
    request: ListTemplateVariantsRequest,
  ): Promise<ListTemplateVariantsResponse> {
    const { data } = await this.cache.read('variants', request, async () => {
      const rows = await this.repository.findVariantsByTemplateId(
        request.templateId,
        request.materialId,
        'ACTIVE',
      );
      return { data: rows.map((v) => toVariantResponse(v)) };
    });
    const { variants } = await this.stock.find({
      variantIds: data.map(({ id }) => id),
      gemstoneOptionIds: [],
    });
    return {
      data: data.map((variant) => ({
        ...variant,
        inStock: (variants.get(variant.id.toLowerCase()) ?? 0) > 0,
      })),
    };
  }
}

@Injectable()
export class CreateVariantUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  async execute(
    request: CreateVariantRequest,
  ): Promise<TemplateVariantResponse> {
    const template = await this.repository.findTemplateById(
      request.ringTemplateId,
    );
    if (!template) {
      throw new NotFoundException(
        `Template with ID '${request.ringTemplateId}' not found`,
      );
    }
    if (template.status === 'ARCHIVED') {
      throw new ConflictException('TEMPLATE_ARCHIVED');
    }
    const material = await this.repository.findMaterialById(request.materialId);
    if (!material) {
      throw new NotFoundException(
        `Material with ID '${request.materialId}' not found`,
      );
    }

    const created = await this.repository.createVariant({
      ringTemplateId: request.ringTemplateId,
      materialId: request.materialId,
      standardSize: request.standardSize,
      maxUpDelta: request.maxUpDelta,
      maxDownDelta: request.maxDownDelta,
      resizeMethod: request.resizeMethod,
      addedMetalAllowed: request.addedMetalAllowed ?? false,
      localWallThicknessMm: request.localWallThicknessMm,
      minRemainingWallThicknessMm: request.minRemainingWallThicknessMm,
      maxSafeEngravingDepthMm: request.maxSafeEngravingDepthMm,
      status: 'ACTIVE',
      createdByUserId: request.createdByUserId,
      ...(request.expectedTemplateUpdatedAt
        ? {
            expectedTemplateUpdatedAt: parseExpectedUpdatedAt(
              request.expectedTemplateUpdatedAt,
            ),
          }
        : {}),
    });

    await this.cache.invalidate();
    return toVariantResponse(created);
  }
}

@Injectable()
export class UpdateVariantUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  async execute(
    request: UpdateVariantRequest,
  ): Promise<TemplateVariantResponse> {
    const existing = await this.repository.findTemplateVariantById(
      request.variantId,
    );
    if (!existing) {
      throw new NotFoundException(
        `Variant with ID '${request.variantId}' not found`,
      );
    }

    // Q1: a variant is sold (ACTIVE) or stopped (INACTIVE); nothing else is written.
    if (
      request.status !== undefined &&
      !(VARIANT_STATUSES as readonly string[]).includes(request.status)
    ) {
      throw new BadRequestException('VARIANT_STATUS_INVALID');
    }

    const collectionCodes = request.collectionCodes?.codes;
    if (collectionCodes !== undefined) {
      const invalid = collectionCodes.filter(
        (code) => !CATALOG_COLLECTION_CODES.includes(code),
      );
      if (invalid.length > 0) {
        throw new BadRequestException(
          `Unknown collection code(s): ${invalid.join(', ')}`,
        );
      }
      if (new Set(collectionCodes).size !== collectionCodes.length) {
        throw new BadRequestException('collectionCodes must be unique');
      }
    }

    const updated = await this.repository.updateVariant(request.variantId, {
      ...(request.standardSize !== undefined
        ? { standardSize: request.standardSize }
        : {}),
      ...(request.maxUpDelta !== undefined
        ? { maxUpDelta: request.maxUpDelta }
        : {}),
      ...(request.maxDownDelta !== undefined
        ? { maxDownDelta: request.maxDownDelta }
        : {}),
      ...(request.resizeMethod !== undefined
        ? { resizeMethod: request.resizeMethod }
        : {}),
      ...(request.addedMetalAllowed !== undefined
        ? { addedMetalAllowed: request.addedMetalAllowed }
        : {}),
      ...(request.localWallThicknessMm !== undefined
        ? { localWallThicknessMm: request.localWallThicknessMm }
        : {}),
      ...(request.minRemainingWallThicknessMm !== undefined
        ? { minRemainingWallThicknessMm: request.minRemainingWallThicknessMm }
        : {}),
      ...(request.maxSafeEngravingDepthMm !== undefined
        ? { maxSafeEngravingDepthMm: request.maxSafeEngravingDepthMm }
        : {}),
      ...(request.status !== undefined ? { status: request.status } : {}),
      ...(collectionCodes !== undefined ? { collectionCodes } : {}),
      ...(request.expectedUpdatedAt
        ? {
            expectedUpdatedAt: parseExpectedUpdatedAt(
              request.expectedUpdatedAt,
            ),
          }
        : {}),
      ...(request.expectedTemplateUpdatedAt
        ? {
            expectedTemplateUpdatedAt: parseExpectedUpdatedAt(
              request.expectedTemplateUpdatedAt,
            ),
          }
        : {}),
    });

    await this.cache.invalidate();
    return toVariantResponse(updated);
  }
}
