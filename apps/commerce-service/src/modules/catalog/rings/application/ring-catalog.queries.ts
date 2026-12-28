import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { RpcException } from '@nestjs/microservices';
import { computeTotalPages, getPaginationOffset } from '@app/common';
import {
  CATALOG_REASONS,
  type CatalogConfigurationRequest,
  type CatalogConfigurationResponse,
  type CatalogIssue,
  type CatalogTemplate,
  type CatalogTemplateDetail,
  type CatalogTemplateListRequest,
  type CatalogVariant,
  type CatalogVariantListRequest,
  type PaginatedGrpcResult,
} from '@app/contracts';
import { checkConfiguration } from '../../../shared/ring-configuration';
import {
  CATALOG_ASSETS,
  type CatalogAssets,
} from '../../shared/application/catalog-assets.port';
import {
  optionalUuid,
  requireUuid,
} from '../../shared/application/catalog-input';
import {
  RING_CATALOG_READER,
  type RingCatalogReader,
} from './ring-catalog.reader.port';
import { templateFileIssues } from './template-files';

@Injectable()
export class RingCatalogQueries {
  constructor(
    @Inject(RING_CATALOG_READER) private readonly reader: RingCatalogReader,
    @Inject(CATALOG_ASSETS) private readonly assets: CatalogAssets,
  ) {}

  async listTemplates(
    request: CatalogTemplateListRequest,
    audience: 'PUBLIC' | 'ADMIN',
  ): Promise<PaginatedGrpcResult<CatalogTemplate>> {
    const { page, limit } = request.pagination;
    const { items, total, links } = await this.reader.listTemplates(
      {
        search: request.search?.trim() || undefined,
        materialId: optionalUuid(request.materialId, 'materialId'),
        ringSizeId: optionalUuid(request.ringSizeId, 'ringSizeId'),
        isActive: request.isActive,
        ...getPaginationOffset(page, limit),
      },
      audience,
    );
    await this.assets.attachUrls(links);
    return toPage(items, total, page, limit);
  }

  async getTemplate(
    templateId: string,
    audience: 'PUBLIC' | 'ADMIN',
  ): Promise<CatalogTemplateDetail> {
    const found = await this.reader.findTemplate(
      requireUuid(templateId, 'templateId'),
      audience,
    );
    if (found === null) {
      throw new NotFoundException(CATALOG_REASONS.TEMPLATE_NOT_FOUND);
    }
    const { detail, links } = found;
    const [fileIssues] = await Promise.all([
      audience === 'ADMIN' ? this.fileIssues(detail) : [],
      this.assets.attachUrls(links),
    ]);
    if (audience === 'ADMIN') {
      detail.publishIssues = [...fileIssues, ...(detail.publishIssues ?? [])];
    }
    return detail;
  }

  async listVariants(
    request: CatalogVariantListRequest,
  ): Promise<PaginatedGrpcResult<CatalogVariant>> {
    const { page, limit } = request.pagination;
    const found = await this.reader.listPublicVariants({
      templateId: requireUuid(request.templateId, 'templateId'),
      materialId: optionalUuid(request.materialId, 'materialId'),
      ringSizeId: optionalUuid(request.ringSizeId, 'ringSizeId'),
      usage: request.usage || undefined,
      ...getPaginationOffset(page, limit),
    });
    if (found === null) {
      throw new NotFoundException(CATALOG_REASONS.TEMPLATE_NOT_FOUND);
    }
    await this.assets.attachUrls(found.links);
    return toPage(found.items, found.total, page, limit);
  }

  /** Admin form of variants that were just written. */
  async variants(ids: readonly string[]): Promise<CatalogVariant[]> {
    const { items, links } = await this.reader.variants(ids);
    await this.assets.attachUrls(links);
    return items;
  }

  /** An answer, not an error: the screen shows the reasons while the customer is choosing. */
  async checkConfiguration(
    request: CatalogConfigurationRequest,
  ): Promise<CatalogConfigurationResponse> {
    const ringVariantId = requireUuid(request.ringVariantId, 'ringVariantId');
    const stones = (request.stones ?? []).map((stone, index) => ({
      ...stone,
      gemstoneId: requireUuid(stone.gemstoneId, `stones[${index}].gemstoneId`),
    }));
    const configuration = await this.reader.configuration(
      ringVariantId,
      stones.map(({ gemstoneId }) => gemstoneId),
    );
    return {
      errors: checkConfiguration(
        { ringVariantId, stones, engravings: request.engravings },
        configuration,
      ),
    };
  }

  /** The detail must open while the files cannot be checked. */
  private async fileIssues(
    detail: CatalogTemplateDetail,
  ): Promise<CatalogIssue[]> {
    try {
      return await templateFileIssues(this.assets, {
        glbAssetId: detail.glb.assetId,
        galleryAssetIds: (detail.gallery ?? []).map(({ assetId }) => assetId),
      });
    } catch (error: unknown) {
      if (!(error instanceof RpcException)) throw error;
      return [
        {
          code: 'FILES_NOT_CHECKED',
          message: 'Chưa kiểm tra được tệp GLB và ảnh, hãy thử lại sau',
        },
      ];
    }
  }
}

function toPage<T>(
  data: T[],
  total: number,
  page: number,
  limit: number,
): PaginatedGrpcResult<T> {
  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: computeTotalPages(total, limit),
    },
  };
}
