import { Inject, Injectable } from '@nestjs/common';
import type { MemoryCardTemplate } from '@app/contracts';
import {
  MEMORY_STORAGE_PORT,
  type MemoryStoragePort,
} from '../../contents/application/memory-storage.port';
import { toMemoryCardTemplate } from './memory-template.mapper';
import {
  MEMORY_TEMPLATE_REPOSITORY,
  type MemoryTemplateRecord,
  type MemoryTemplateRepository,
} from './memory-template.repository';

/**
 * Template of a card for the read paths. The template is a live reference: whatever its status
 * now (ACTIVE or INACTIVE), the card shows it.
 */
@Injectable()
export class MemoryCardTemplateReader {
  constructor(
    @Inject(MEMORY_TEMPLATE_REPOSITORY)
    private readonly templates: MemoryTemplateRepository,
    @Inject(MEMORY_STORAGE_PORT)
    private readonly storage: MemoryStoragePort,
  ) {}

  async forCard(
    templateId: string | undefined,
  ): Promise<MemoryCardTemplate | undefined> {
    if (!templateId) return undefined;
    const template = await this.templates.findById(templateId);
    return template ? this.fromRecord(template) : undefined;
  }

  fromRecord(template: MemoryTemplateRecord): Promise<MemoryCardTemplate> {
    return toMemoryCardTemplate(template, this.storage);
  }

  /** Templates of several cards, keyed by template id. */
  async forCards(
    templateIds: readonly (string | undefined)[],
  ): Promise<ReadonlyMap<string, MemoryCardTemplate>> {
    const ids = [
      ...new Set(templateIds.filter((id): id is string => Boolean(id))),
    ];
    if (ids.length === 0) return new Map();
    const templates = await this.templates.findByIds(ids);
    const mapped = await Promise.all(
      templates.map(
        async (template) =>
          [
            template.id,
            await toMemoryCardTemplate(template, this.storage),
          ] as const,
      ),
    );
    return new Map(mapped);
  }
}
