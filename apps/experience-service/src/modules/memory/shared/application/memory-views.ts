import { Injectable } from '@nestjs/common';
import type {
  Memory,
  MemoryContent,
  MemoryRing,
  MemorySlotContent,
  MemoryTemplateLook,
  SharedMemory,
} from '@app/contracts';
import { revisionOf, valueOf } from '../domain/memory-content';
import { MemoryFiles } from './memory-files';
import type { MemoryTemplateOf, StoredMemory } from './memory.repository';

/** The answers about a memory. */
@Injectable()
export class MemoryViews {
  constructor(private readonly files: MemoryFiles) {}

  /** Nothing of the content. A memory whose ring is not given is left out. */
  async cards(
    memories: readonly StoredMemory[],
    rings: readonly MemoryRing[],
  ): Promise<Memory[]> {
    const looks = await this.looks(
      memories.flatMap(({ template }) => (template ? [template] : [])),
    );
    return memories.flatMap((memory) => {
      const ring = rings.find(
        ({ ringItemId }) => ringItemId === memory.ringItemId,
      );
      if (!ring) return [];
      const { status, template } = memory;
      return [
        {
          memoryId: memory.id,
          status,
          ring,
          template: template && looks.get(template.id),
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
    const { memoryId, template, slots } = await this.shared(memory);
    return {
      memoryId,
      status: memory.status,
      template,
      slots,
      revision: revisionOf(memory.template?.id, memory.content),
    };
  }

  /** What somebody with the PIN sees. */
  async shared({ id, template, content }: StoredMemory): Promise<SharedMemory> {
    if (!template) return { memoryId: id };
    const values = template.slots.map((slot) => ({
      slot,
      value: valueOf(slot, content),
    }));
    const [files, looks] = await Promise.all([
      this.files.open(
        values.flatMap(({ slot, value }) =>
          slot.type !== 'TEXT' && value !== undefined ? [value] : [],
        ),
      ),
      this.looks([template]),
    ]);
    return {
      memoryId: id,
      template: looks.get(template.id),
      slots: values.map(({ slot, value }): MemorySlotContent => {
        if (value === undefined) return { slot };
        return slot.type === 'TEXT'
          ? { slot, text: value }
          : { slot, file: files.get(value) };
      }),
    };
  }

  async looks(
    templates: readonly MemoryTemplateOf[],
  ): Promise<Map<string, MemoryTemplateLook>> {
    const previews = await this.files.previews(
      templates.flatMap(({ previewAssetId }) =>
        previewAssetId ? [previewAssetId] : [],
      ),
    );
    return new Map(
      templates.map((template) => [
        template.id,
        {
          templateId: template.id,
          code: template.code,
          name: template.name,
          textColor: template.textColor,
          backgroundColor: template.backgroundColor,
          preview: template.previewAssetId
            ? previews.get(template.previewAssetId)
            : undefined,
        },
      ]),
    );
  }
}
