import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AdminGemstoneLayoutResponse,
  GemstoneLayoutCompatibility,
  ReplaceGemstoneLayoutRequest,
} from '@app/contracts';
import {
  CATALOG_READ_CACHE,
  type CatalogReadCache,
} from './catalog-read-cache.port';
import { compatibilityRevision } from './catalog.mapper';
import {
  CATALOG_REPOSITORY,
  type CatalogRepository,
} from './catalog.repository';
import {
  GEMSTONE_GROUP_SELECTION_MODE,
  GemstoneLayoutRuleError,
  gemstoneLayoutRevision,
  parseGemstoneLayout,
  type GemstoneLayoutGroupValue,
  type StoredGemstoneGroup,
} from './gemstone-layout';

const REVISION = /^[0-9a-f]{16}$/;

/**
 * CAT-LAYOUT read: groups, slots and the allowed options of every variant x group, whatever the
 * template status (the public configuration-options read only serves ACTIVE templates).
 */
async function toLayoutResponse(
  repository: CatalogRepository,
  templateId: string,
  templateStatus: string,
  groups: readonly StoredGemstoneGroup[],
): Promise<AdminGemstoneLayoutResponse> {
  const variants = await repository.findAllVariantsByTemplateId(templateId);
  const rows = await repository.findCompatibilityRows(
    variants.map(({ id }) => id),
  );
  const sets = new Map<string, string[]>();
  for (const row of rows) {
    const key = `${row.templateVariantId}:${row.gemstoneGroupId}`;
    sets.set(key, [...(sets.get(key) ?? []), row.gemstoneOptionId]);
  }
  const compatibilities: GemstoneLayoutCompatibility[] = variants.flatMap(
    (variant) =>
      groups.map((group) => {
        const ids = sets.get(`${variant.id}:${group.id}`) ?? [];
        return {
          templateVariantId: variant.id,
          gemstoneGroupId: group.id,
          gemstoneOptionIds: [...ids].sort(),
          revision: compatibilityRevision(ids),
        };
      }),
  );
  return {
    templateId,
    templateStatus,
    revision: gemstoneLayoutRevision(groups),
    groups: groups.map((group) => ({
      id: group.id,
      code: group.code,
      name: group.name,
      isRequired: group.isRequired,
      selectionMode: GEMSTONE_GROUP_SELECTION_MODE,
      sequenceNo: group.sequenceNo,
      slots: group.slots.map((slot) => ({ ...slot })),
    })),
    compatibilities,
  };
}

@Injectable()
export class GetAdminGemstoneLayoutUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
  ) {}

  async execute(templateId: string): Promise<AdminGemstoneLayoutResponse> {
    const template = await this.repository.findTemplateById(templateId);
    if (!template) {
      throw new NotFoundException(`Template with ID '${templateId}' not found`);
    }
    const groups = await this.repository.findGemstoneLayout(templateId);
    return toLayoutResponse(
      this.repository,
      templateId,
      template.status,
      groups,
    );
  }
}

/**
 * CAT-LAYOUT write: replaces the whole layout. DRAFT templates change freely (D4: removing a group
 * removes its compatibilities); ACTIVE templates may only change glbNodeName (D2).
 */
@Injectable()
export class ReplaceGemstoneLayoutUseCase {
  constructor(
    @Inject(CATALOG_REPOSITORY)
    private readonly repository: CatalogRepository,
    @Inject(CATALOG_READ_CACHE) private readonly cache: CatalogReadCache,
  ) {}

  async execute(
    request: ReplaceGemstoneLayoutRequest,
  ): Promise<AdminGemstoneLayoutResponse> {
    if (!REVISION.test(request.expectedRevision ?? '')) {
      throw new BadRequestException('GEMSTONE_LAYOUT_INVALID:expectedRevision');
    }
    let groups: GemstoneLayoutGroupValue[];
    try {
      groups = parseGemstoneLayout(request.groups);
    } catch (error: unknown) {
      if (error instanceof GemstoneLayoutRuleError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
    const stored = await this.repository.replaceGemstoneLayout(
      request.templateId,
      request.expectedRevision,
      groups,
    );
    await this.cache.invalidate();
    const template = await this.repository.findTemplateById(request.templateId);
    return toLayoutResponse(
      this.repository,
      request.templateId,
      template?.status ?? 'DRAFT',
      stored,
    );
  }
}
