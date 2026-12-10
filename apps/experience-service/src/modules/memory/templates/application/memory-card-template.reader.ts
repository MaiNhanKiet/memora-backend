import { Inject, Injectable } from '@nestjs/common';
import type { MemoryCardTemplate } from '@app/contracts';
import {
  MEMORY_STORAGE_PORT,
  type MemoryStoragePort,
} from '../../contents/application/memory-storage.port';
import { toMemoryCardTemplate } from './memory-template.mapper';
import {
  SIGNATURE_ARTWORK_SIGNER,
  type SignatureArtworkSigner,
} from './signature-artwork-signer.port';
import {
  MEMORY_TEMPLATE_REPOSITORY,
  type MemoryTemplateRecord,
  type MemoryTemplateRepository,
} from './memory-template.repository';

/** The look columns of a card that shape its template view. */
export interface CardLook {
  /** MK-SIG: single-card reads sign the ring's engraving artwork with it. */
  readonly ringItemId?: string;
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
    @Inject(SIGNATURE_ARTWORK_SIGNER)
    private readonly signatureArtwork: SignatureArtworkSigner,
  ) {}

  /**
   * Template of one card for an already-authorized viewer, with the ring's processed engraving
   * artwork for the poster signature slot (MK-SIG). Lists use forCards, without the artwork.
   */
  async forCard(card: CardLook): Promise<MemoryCardTemplate | undefined> {
    if (!card.templateId) return undefined;
    const [template, artwork] = await Promise.all([
      this.templates.findById(card.templateId),
      card.ringItemId
        ? this.signatureArtwork.sign(card.ringItemId).catch(() => undefined)
        : Promise.resolve(undefined),
    ]);
    if (!template) return undefined;
    const view = await this.fromRecord(template, card);
    return artwork ? { ...view, signatureArtwork: artwork } : view;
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
