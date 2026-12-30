import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  Memory,
  MemoryContent,
  MemoryRing,
  MemorySignature,
  MemorySlotContent,
  MemoryTemplateLook,
  SharedMemory,
} from '@app/contracts';
import { revisionOf, valueOf } from '../domain/memory-content';
import { MemoryFiles } from './memory-files';
import { MEMORY_RINGS, type MemoryRings } from './memory-rings.port';
import type { MemoryTemplateOf, StoredMemory } from './memory.repository';

/** The answers about a memory. */
@Injectable()
export class MemoryViews {
  private readonly logger = new Logger(MemoryViews.name);

  constructor(
    private readonly files: MemoryFiles,
    @Inject(MEMORY_RINGS) private readonly rings: MemoryRings,
  ) {}

  /** Nothing of the content. A memory whose ring is not given is left out. */
  async cards(
    memories: readonly StoredMemory[],
    rings: readonly MemoryRing[],
  ): Promise<Memory[]> {
    // Two memories can have the same template from before and after a change.
    const looks = await this.looks(memories.map(({ template }) => template));
    return memories.flatMap((memory, index) => {
      const ring = rings.find(
        ({ ringItemId }) => ringItemId === memory.ringItemId,
      );
      if (!ring) return [];
      const { status } = memory;
      return [
        {
          memoryId: memory.id,
          status,
          ring,
          template: looks[index],
          shared: status === 'ACTIVE' && memory.pinHash !== undefined,
          canEdit: status !== 'DISABLED',
          canShare: status === 'ACTIVE',
          activatedAt: memory.activatedAt?.toISOString(),
          createdAt: memory.createdAt.toISOString(),
          updatedAt: memory.updatedAt.toISOString(),
        },
      ];
    });
  }

  async content(memory: StoredMemory): Promise<MemoryContent> {
    const [{ memoryId, template, slots }, signature] = await Promise.all([
      this.page(memory),
      this.signature(memory),
    ]);
    return {
      memoryId,
      status: memory.status,
      template,
      slots,
      revision: revisionOf(memory.template?.id, memory.content),
      signature,
      newerTemplate: memory.hasNewerTemplate,
    };
  }

  /** What somebody with the PIN sees. */
  async shared(memory: StoredMemory): Promise<SharedMemory> {
    const [page, signature] = await Promise.all([
      this.page(memory),
      memory.showsSignature ? this.signature(memory) : undefined,
    ]);
    return signature ? { ...page, signature } : page;
  }

  /** The page is shown without it rather than not at all. */
  private async signature({
    ringItemId,
    showsSignature,
  }: StoredMemory): Promise<MemorySignature | undefined> {
    try {
      const { engravingType: type, artworkAssetId } =
        await this.rings.signature(ringItemId);
      if (!type || !artworkAssetId) return undefined;
      if (!showsSignature) return { type, visible: false };
      const files = await this.files.open([artworkAssetId]);
      return { type, visible: true, file: files.get(artworkAssetId) };
    } catch {
      this.logger.warn('A memory is shown without its signature');
      return undefined;
    }
  }

  private async page({
    id,
    template,
    content,
  }: StoredMemory): Promise<SharedMemory> {
    if (!template) return { memoryId: id };
    const values = template.slots.map((slot) => ({
      slot,
      value: valueOf(slot, content),
    }));
    const [files, [look]] = await Promise.all([
      this.files.open(
        values.flatMap(({ slot, value }) =>
          slot.type !== 'TEXT' && value !== undefined ? [value] : [],
        ),
      ),
      this.looks([template]),
    ]);
    return {
      memoryId: id,
      template: look,
      slots: values.map(({ slot, value }): MemorySlotContent => {
        if (value === undefined) return { slot };
        return slot.type === 'TEXT'
          ? { slot, text: value }
          : { slot, file: files.get(value) };
      }),
    };
  }

  /** In the same order. */
  async looks<T extends MemoryTemplateOf | undefined>(
    templates: readonly T[],
  ): Promise<(MemoryTemplateLook | Extract<T, undefined>)[]> {
    const previews = await this.files.previews(
      templates.flatMap((template) => template?.previewAssetId ?? []),
    );
    return templates.map((template) =>
      template === undefined
        ? (undefined as Extract<T, undefined>)
        : {
            templateId: template.id,
            code: template.code,
            name: template.name,
            textColor: template.textColor,
            backgroundColor: template.backgroundColor,
            preview: template.previewAssetId
              ? previews.get(template.previewAssetId)
              : undefined,
          },
    );
  }
}
