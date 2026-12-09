import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CATALOG_COLLECTIONS } from '@app/contracts';
import type {
  CollectionDetailResponse,
  CollectionSummaryResponse,
  CollectionTemplateResponse,
  GetCollectionByCodeRequest,
  ListCollectionsRequest,
  ListCollectionsResponse,
} from '@app/contracts';
import {
  CATALOG_READ_CACHE,
  type CatalogReadCache,
} from './catalog-read-cache.port';
import {
  CATALOG_REPOSITORY,
  type CatalogRepository,
  type CollectionVariantRow,
} from './catalog.repository';

@Injectable()
export class ListCollectionsUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  execute(_request: ListCollectionsRequest): Promise<ListCollectionsResponse> {
    return this.cache.read('collections', {}, () => this.load());
  }

  private async load(): Promise<ListCollectionsResponse> {
    const rows = await this.repository.findSellableCollectionVariants();
    const data: CollectionSummaryResponse[] = [];
    for (const collection of CATALOG_COLLECTIONS) {
      const inCollection = rows.filter((r) =>
        r.collectionCodes.includes(collection.code),
      );
      if (inCollection.length === 0) continue;
      data.push({
        code: collection.code,
        name: collection.name,
        sortOrder: collection.sortOrder,
        templateCount: new Set(inCollection.map((r) => r.templateId)).size,
        variantCount: inCollection.length,
      });
    }
    return { data: data.sort((a, b) => a.sortOrder - b.sortOrder) };
  }
}

@Injectable()
export class GetCollectionByCodeUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  execute(
    request: GetCollectionByCodeRequest,
  ): Promise<CollectionDetailResponse> {
    return this.cache.read('collection', request, () => this.load(request));
  }

  private async load(
    request: GetCollectionByCodeRequest,
  ): Promise<CollectionDetailResponse> {
    const collection = CATALOG_COLLECTIONS.find((c) => c.code === request.code);
    if (!collection) {
      throw new NotFoundException(`Collection '${request.code}' not found`);
    }
    const rows = await this.repository.findSellableCollectionVariants(
      collection.code,
    );
    return {
      code: collection.code,
      name: collection.name,
      sortOrder: collection.sortOrder,
      templates: groupByTemplate(rows),
    };
  }
}

function groupByTemplate(
  rows: readonly CollectionVariantRow[],
): CollectionTemplateResponse[] {
  const byTemplate = new Map<string, CollectionTemplateResponse>();
  for (const row of rows) {
    const existing = byTemplate.get(row.templateId);
    if (existing) {
      existing.variantIds.push(row.variantId);
    } else {
      byTemplate.set(row.templateId, {
        templateId: row.templateId,
        templateCode: row.templateCode,
        name: row.templateName,
        variantIds: [row.variantId],
      });
    }
  }
  return [...byTemplate.values()];
}
