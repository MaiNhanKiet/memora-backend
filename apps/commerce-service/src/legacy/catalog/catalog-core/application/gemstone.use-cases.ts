import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CreateGemstoneOptionRequest,
  GemstoneOptionResponse,
  ListGemstoneOptionsRequest,
  ListGemstoneOptionsResponse,
  ListGemstoneSlotsRequest,
  ListGemstoneSlotsResponse,
  UpdateCompatibilitiesRequest,
  UpdateCompatibilitiesResponse,
} from '@app/contracts';
import {
  toGemstoneOptionResponse,
  toGemstoneSlotResponse,
} from './catalog.mapper';
import {
  CATALOG_READ_CACHE,
  type CatalogReadCache,
} from './catalog-read-cache.port';
import {
  CATALOG_REPOSITORY,
  type CatalogRepository,
} from './catalog.repository';

@Injectable()
export class ListGemstoneOptionsUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  execute(
    request: ListGemstoneOptionsRequest,
  ): Promise<ListGemstoneOptionsResponse> {
    return this.cache.read('gemstone-options', request, () =>
      this.load(request),
    );
  }

  private async load(
    request: ListGemstoneOptionsRequest,
  ): Promise<ListGemstoneOptionsResponse> {
    const page = Math.max(1, request.pagination?.page ?? 1);
    const limit = Math.min(100, Math.max(1, request.pagination?.limit ?? 20));
    const skip = (page - 1) * limit;

    const { rows, total } = await this.repository.findManyGemstoneOptions({
      skip,
      take: limit,
      stoneType: request.stoneType,
      shape: request.shape,
      isCertified: request.isCertified,
      status: 'ACTIVE',
    });

    const totalPages = total <= 0 ? 0 : Math.ceil(total / limit);

    return {
      data: rows.map((g) => toGemstoneOptionResponse(g)),
      pagination: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }
}

@Injectable()
export class ListGemstoneSlotsUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  execute(
    request: ListGemstoneSlotsRequest,
  ): Promise<ListGemstoneSlotsResponse> {
    return this.cache.read('gemstone-slots', request, () => this.load(request));
  }

  private async load(
    request: ListGemstoneSlotsRequest,
  ): Promise<ListGemstoneSlotsResponse> {
    const rawSlots = await this.repository.findGemstoneSlotsByTemplateId(
      request.templateId,
    );
    return {
      data: rawSlots.map((s) => toGemstoneSlotResponse(s, request.templateId)),
    };
  }
}

@Injectable()
export class CreateGemstoneOptionUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  async execute(
    request: CreateGemstoneOptionRequest,
  ): Promise<GemstoneOptionResponse> {
    const existing = await this.repository.findGemstoneOptionByCode(
      request.code,
    );
    if (existing) {
      throw new ConflictException(
        `Gemstone option with code '${request.code}' already exists`,
      );
    }

    const created = await this.repository.createGemstoneOption({
      code: request.code,
      name: request.name,
      stoneType: request.stoneType,
      shape: request.shape,
      lengthMm: request.lengthMm,
      widthMm: request.widthMm,
      colorGrade: request.colorGrade,
      clarityGrade: request.clarityGrade,
      certifiedRequired: request.certifiedRequired ?? false,
      status: 'ACTIVE',
    });

    await this.cache.invalidate();
    return toGemstoneOptionResponse(created);
  }
}

@Injectable()
export class UpdateCompatibilitiesUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  async execute(
    request: UpdateCompatibilitiesRequest,
  ): Promise<UpdateCompatibilitiesResponse> {
    const variant = await this.repository.findTemplateVariantById(
      request.templateVariantId,
    );
    if (!variant) {
      throw new NotFoundException(
        `Variant with ID '${request.templateVariantId}' not found`,
      );
    }
    // The group must belong to the variant's own template (any template status).
    const groupTemplateId = await this.repository.findGemstoneGroupTemplateId(
      request.gemstoneGroupId,
    );
    if (groupTemplateId !== variant.ringTemplateId) {
      throw new NotFoundException('GEMSTONE_GROUP_NOT_IN_TEMPLATE');
    }
    await this.requireStoneForRequiredGroup(request, variant);

    const result = await this.repository.updateCompatibilities(
      request.templateVariantId,
      request.gemstoneGroupId,
      request.gemstoneOptionIds,
      request.expectedRevision || undefined,
    );

    await this.cache.invalidate();
    return {
      templateVariantId: request.templateVariantId,
      gemstoneGroupId: request.gemstoneGroupId,
      allowedOptionIds: result.gemstoneOptionIds,
      updatedCount: result.gemstoneOptionIds.length,
      revision: result.revision,
    };
  }

  /**
   * Decided 2026-12-11 (with PS-01..03): on an ACTIVE or PAUSED template, a required group of an
   * ACTIVE variant must keep at least one ACTIVE stone, else the customer cannot configure the
   * ring. A DRAFT template changes freely (publish checks it).
   */
  private async requireStoneForRequiredGroup(
    request: UpdateCompatibilitiesRequest,
    variant: { readonly ringTemplateId: string; readonly status: string },
  ): Promise<void> {
    if (variant.status !== 'ACTIVE') return;
    const [group, template] = await Promise.all([
      this.repository.findGemstoneGroup(request.gemstoneGroupId),
      this.repository.findTemplateById(variant.ringTemplateId),
    ]);
    if (!group?.isRequired) return;
    if (template?.status !== 'ACTIVE' && template?.status !== 'PAUSED') return;
    const active = await this.repository.countActiveGemstoneOptions(
      request.gemstoneOptionIds ?? [],
    );
    if (active === 0) {
      throw new ConflictException(`GEMSTONE_GROUP_REQUIRED:${group.code}`);
    }
  }
}
