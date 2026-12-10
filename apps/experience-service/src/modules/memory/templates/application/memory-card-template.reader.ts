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

/** The look columns of a card that shape its template view. */
export interface CardLook {
  readonly templateId?: string;
  readonly templateVersion?: number;
  readonly signatureVisible: boolean;
}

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

  async forCard(card: CardLook): Promise<MemoryCardTemplate | undefined> {
    if (!card.templateId) return undefined;
    const template = await this.templates.findById(card.templateId);
    return template ? this.fromRecord(template, card) : undefined;
  }

  fromRecord(
    template: MemoryTemplateRecord,
    look: Omit<CardLook, 'templateId'>,
  ): Promise<MemoryCardTemplate> {
    return toMemoryCardTemplate(template, this.storage, look);
  }

  /** Template of each card, keyed by card id. */
  async forCards(
    cards: readonly (CardLook & { readonly id: string })[],
  ): Promise<ReadonlyMap<string, MemoryCardTemplate>> {
    const ids = [
      ...new Set(
        cards
          .map((card) => card.templateId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    if (ids.length === 0) return new Map();
    const templates = new Map(
      (await this.templates.findByIds(ids)).map((t) => [t.id, t] as const),
    );
    const mapped = await Promise.all(
      cards.map(async (card) => {
        const template = card.templateId
          ? templates.get(card.templateId)
          : undefined;
        return template
          ? ([card.id, await this.fromRecord(template, card)] as const)
          : undefined;
      }),
    );
    return new Map(mapped.filter((entry) => entry !== undefined));
  }
}
