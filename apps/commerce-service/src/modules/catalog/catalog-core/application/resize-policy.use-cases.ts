import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  GetResizePoliciesRequest,
  ResizePoliciesResponse,
  UpdateResizePoliciesRequest,
} from '@app/contracts';
import { parseExpectedUpdatedAt, toResizePolicyItem } from './catalog.mapper';
import {
  CATALOG_READ_CACHE,
  type CatalogReadCache,
} from './catalog-read-cache.port';
import {
  CATALOG_REPOSITORY,
  type CatalogRepository,
} from './catalog.repository';

async function loadResizePolicies(
  repository: CatalogRepository,
  filter: { templateVariantId?: string; templateId?: string },
): Promise<ResizePoliciesResponse> {
  const variants = await repository.findResizePolicies(filter);
  return {
    data: variants.map((v) => toResizePolicyItem(v)),
  };
}

@Injectable()
export class GetResizePoliciesUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  execute(request: GetResizePoliciesRequest): Promise<ResizePoliciesResponse> {
    return this.cache.read('resize-policies', request, () =>
      this.load(request),
    );
  }

  private async load(
    request: GetResizePoliciesRequest,
  ): Promise<ResizePoliciesResponse> {
    return loadResizePolicies(this.repository, {
      templateVariantId: request.templateVariantId,
      templateId: request.templateId,
    });
  }
}

@Injectable()
export class UpdateResizePoliciesUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  async execute(
    request: UpdateResizePoliciesRequest,
  ): Promise<ResizePoliciesResponse> {
    const existing = await this.repository.findTemplateVariantById(
      request.templateVariantId,
    );
    if (!existing) {
      throw new NotFoundException(
        `Variant with ID '${request.templateVariantId}' not found`,
      );
    }
    // Same rule as the variant status change (R1): an ARCHIVED template is frozen.
    const template = await this.repository.findTemplateById(
      existing.ringTemplateId,
    );
    if (template?.status === 'ARCHIVED') {
      throw new ConflictException('TEMPLATE_ARCHIVED');
    }

    await this.repository.updateVariant(request.templateVariantId, {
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
      ...(request.minRemainingWallThicknessMm !== undefined
        ? {
            minRemainingWallThicknessMm: request.minRemainingWallThicknessMm,
          }
        : {}),
      ...(request.maxSafeEngravingDepthMm !== undefined
        ? { maxSafeEngravingDepthMm: request.maxSafeEngravingDepthMm }
        : {}),
      ...(request.expectedUpdatedAt
        ? {
            expectedUpdatedAt: parseExpectedUpdatedAt(
              request.expectedUpdatedAt,
            ),
          }
        : {}),
    });

    await this.cache.invalidate();
    return loadResizePolicies(this.repository, {
      templateVariantId: request.templateVariantId,
    });
  }
}
