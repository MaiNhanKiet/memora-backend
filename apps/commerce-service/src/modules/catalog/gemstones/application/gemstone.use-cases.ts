import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  computeTotalPages,
  getPaginationOffset,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import {
  CATALOG_REASONS,
  GEMSTONE_ORIGINS,
  type CatalogGemstone,
  type CatalogGemstoneCreateRequest,
  type CatalogGemstoneListRequest,
  type CatalogGemstoneUpdateRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import {
  invalid,
  oneOf,
  type JsonIssue,
} from '../../../shared/ring-configuration';
import {
  CATALOG_ASSETS,
  requireUsable,
  type CatalogAssets,
} from '../../shared/application/catalog-assets.port';
import { refuse } from '../../shared/application/catalog-errors';
import {
  codeText,
  measure,
  nameText,
  optionalUuid,
  readExpectedUpdatedAt,
  requireChange,
  requireUuid,
  requireValid,
  skuText,
} from '../../shared/application/catalog-input';
import {
  GEMSTONE_REPOSITORY,
  type GemstoneRepository,
  type GemstoneView,
} from './gemstone.repository';

const REASONS = {
  exists: CATALOG_REASONS.SKU_EXISTS,
  notFound: CATALOG_REASONS.GEMSTONE_NOT_FOUND,
  changed: CATALOG_REASONS.GEMSTONE_CHANGED,
};

@Injectable()
export class GemstoneUseCases {
  constructor(
    @Inject(GEMSTONE_REPOSITORY)
    private readonly gemstones: GemstoneRepository,
    @Inject(CATALOG_ASSETS) private readonly assets: CatalogAssets,
  ) {}

  async list(
    request: CatalogGemstoneListRequest,
    audience: 'PUBLIC' | 'ADMIN',
  ): Promise<PaginatedGrpcResult<CatalogGemstone>> {
    const { page, limit } = request.pagination;
    const { items, total, links } = await this.gemstones.list(
      {
        gemstoneType: request.gemstoneType || undefined,
        shape: request.shape || undefined,
        color: request.color || undefined,
        search: request.search?.trim() || undefined,
        ...getPaginationOffset(page, limit),
      },
      audience,
    );
    await this.assets.attachUrls(links);
    return {
      data: items,
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  async create(
    request: CatalogGemstoneCreateRequest,
  ): Promise<CatalogGemstone> {
    requireUserActor(parseVerifiedActor(request.actor));
    const issues: JsonIssue[] = [];
    skuText(request.sku, 'sku', issues);
    nameText(request.name, 'name', issues);
    oneOf(GEMSTONE_ORIGINS)(request.origin, 'origin', issues);
    codeText(request.shape, 'shape', issues);
    codeText(request.color, 'color', issues);
    measure(request.lengthMm, 'lengthMm', issues);
    measure(request.widthMm, 'widthMm', issues);
    measure(request.heightMm, 'heightMm', issues);
    if (request.shape === 'ROUND' && request.lengthMm !== request.widthMm) {
      issues.push(invalid('widthMm', 'đá tròn có chiều rộng bằng chiều dài'));
    }
    requireValid(issues);
    if (!(await this.gemstones.typeExists(request.gemstoneType))) {
      throw new NotFoundException(CATALOG_REASONS.GEMSTONE_TYPE_NOT_FOUND);
    }
    const glbAssetId = optionalUuid(request.glbAssetId, 'glbAssetId');
    await this.requireGlb(glbAssetId);
    return this.answer(
      this.gemstones.create({
        sku: request.sku,
        name: request.name.trim(),
        gemstoneType: request.gemstoneType,
        origin: request.origin,
        shape: request.shape,
        lengthMm: request.lengthMm,
        widthMm: request.widthMm,
        heightMm: request.heightMm,
        color: request.color,
        glbAssetId,
      }),
    );
  }

  /** The physical data and the SKU never change: another stone is another SKU (CAT-16). */
  async update(
    request: CatalogGemstoneUpdateRequest,
  ): Promise<CatalogGemstone> {
    requireUserActor(parseVerifiedActor(request.actor));
    const { name, isActive } = request;
    requireChange({ name, glbAssetId: request.glbAssetId, isActive });
    const issues: JsonIssue[] = [];
    if (name !== undefined) nameText(name, 'name', issues);
    requireValid(issues);
    const id = requireUuid(request.gemstoneId, 'gemstoneId');
    const expected = readExpectedUpdatedAt(request.expectedUpdatedAt);
    const glbAssetId = optionalUuid(request.glbAssetId, 'glbAssetId');
    await this.requireGlb(glbAssetId);
    return this.answer(
      this.gemstones.update(id, expected, {
        name: name?.trim(),
        glbAssetId: request.glbAssetId === '' ? null : glbAssetId,
        isActive,
      }),
    );
  }

  private async requireGlb(assetId: string | undefined): Promise<void> {
    if (assetId === undefined) return;
    await requireUsable(this.assets, [
      { assetId, type: 'MODEL_3D', field: 'glbAssetId' },
    ]);
  }

  private async answer(work: Promise<GemstoneView>): Promise<CatalogGemstone> {
    const { gemstone, links } = await refuse(work, REASONS);
    await this.assets.attachUrls(links);
    return gemstone;
  }
}
