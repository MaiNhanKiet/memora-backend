import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ReasonedException, type ErrorReason } from '@app/common';
import {
  MEMORY_REASONS,
  type MemoryContent,
  type MemoryContentSaveRequest,
  type MemoryRequest,
  type MemorySignatureRequest,
  type MemoryTemplateChoiceRequest,
} from '@app/contracts';
import { memoryRefusal } from '../../shared/application/memory-errors';
import { MemoryFiles } from '../../shared/application/memory-files';
import { MemoryViews } from '../../shared/application/memory-views';
import {
  MEMORY_REPOSITORY,
  type MemoryRepository,
} from '../../shared/application/memory.repository';
import {
  MEMORY_RINGS,
  type MemoryRings,
} from '../../shared/application/memory-rings.port';
import type { TemplateCopy } from '../../shared/domain/template-config';
import {
  fileIdsOf,
  moveContent,
  onlyRemoves,
  revisionOf,
} from '../../shared/domain/memory-content';
import {
  TEMPLATE_REPOSITORY,
  type TemplateRepository,
} from '../../templates/application/template.repository';
import { readContent } from '../domain/read-content';
import { OwnMemories, type OwnMemory } from './own-memories';

/** What is in a memory. Only its owner comes here, and nothing of it is ever logged. */
@Injectable()
export class MemoryContentUseCases {
  constructor(
    private readonly own: OwnMemories,
    private readonly files: MemoryFiles,
    private readonly views: MemoryViews,
    @Inject(MEMORY_REPOSITORY) private readonly memories: MemoryRepository,
    @Inject(TEMPLATE_REPOSITORY) private readonly templates: TemplateRepository,
    @Inject(MEMORY_RINGS) private readonly rings: MemoryRings,
  ) {}

  async get({ actor, memoryId }: MemoryRequest): Promise<MemoryContent> {
    const { memory } = await this.own.require(actor, memoryId);
    return this.views.content(memory);
  }

  /**
   * All of it at once: what is left out is empty afterwards. The owner of a DISABLED memory can still delete
   * what they put into it, and nothing else.
   */
  async save({
    actor,
    memoryId,
    slots = [],
    expectedRevision,
  }: MemoryContentSaveRequest): Promise<MemoryContent> {
    const own = requireRevision(
      await this.own.require(actor, memoryId),
      expectedRevision,
    );
    const { template, content: before, status } = own.memory;
    if (!template) throw memoryRefusal(MEMORY_REASONS.TEMPLATE_REQUIRED);
    const read = readContent(template.slots, slots);
    if ('problems' in read) throw contentInvalid(read.problems);
    const { content } = read;
    if (status === 'DISABLED' && !onlyRemoves(before, content)) {
      throw memoryRefusal(MEMORY_REASONS.DISABLED);
    }
    // What was already in this slot was checked when it came.
    const problems = await this.files.problems(
      template.slots.flatMap(({ key, type }) =>
        type !== 'TEXT' && content[key] && content[key] !== before[key]
          ? [{ key, type, assetId: content[key] }]
          : [],
      ),
      own.userId,
    );
    if (problems.length > 0) throw contentInvalid(problems);
    return this.write(own, template.id, content);
  }

  /** The same template again takes what a Manager changed in it. */
  async chooseTemplate({
    actor,
    memoryId,
    templateId,
    expectedRevision,
  }: MemoryTemplateChoiceRequest): Promise<MemoryContent> {
    const own = requireRevision(
      await this.own.requireEditable(actor, memoryId),
      expectedRevision,
    );
    const { memory } = own;
    if (memory.template?.id === templateId && !memory.hasNewerTemplate) {
      return this.views.content(memory);
    }
    const template = await this.templates.find(templateId);
    if (!template) throw memoryRefusal(MEMORY_REASONS.TEMPLATE_NOT_FOUND);
    return this.write(
      own,
      template.id,
      moveContent(memory.content, memory.template?.slots ?? [], template.slots),
      template,
    );
  }

  /** Whoever opens the memory sees the engraving then, so it is off until the owner says so. */
  async setSignature({
    actor,
    memoryId,
    visible = false,
  }: MemorySignatureRequest): Promise<MemoryContent> {
    const { memory, userId } = await this.own.requireEditable(actor, memoryId);
    if (visible) {
      const { artworkAssetId } = await this.rings.signature(memory.ringItemId);
      if (!artworkAssetId) throw memoryRefusal(MEMORY_REASONS.NO_SIGNATURE);
    }
    const saved = await this.memories.setSignature(memory.id, visible, userId);
    // It could be edited a moment ago.
    if (!saved) throw memoryRefusal(MEMORY_REASONS.DISABLED);
    return this.views.content(saved);
  }

  private async write(
    { memory, userId }: OwnMemory,
    templateId: string,
    content: Readonly<Record<string, string>>,
    templateCopy?: TemplateCopy,
  ): Promise<MemoryContent> {
    const kept = fileIdsOf(content);
    const saved = await this.memories.saveContent({
      memoryId: memory.id,
      actorUserId: userId,
      expectedRevision: revisionOf(memory.template?.id, memory.content),
      templateId,
      templateCopy,
      content,
      removableFileIds: await this.files.removable(
        fileIdsOf(memory.content).filter((id) => !kept.includes(id)),
      ),
    });
    switch (saved.outcome) {
      case 'SAVED':
        await this.files.discard(saved.unusedFiles);
        return this.views.content(saved.memory);
      case 'FILE_TAKEN':
        throw contentInvalid([
          {
            code: 'FILE_IN_USE',
            message: 'Một tệp đã được dùng ở kỷ niệm khác hoặc đã bị xóa.',
          },
        ]);
      default:
        throw memoryRefusal(MEMORY_REASONS[saved.outcome]);
    }
  }
}

function requireRevision(own: OwnMemory, expected: string): OwnMemory {
  const { template, content } = own.memory;
  if (revisionOf(template?.id, content) !== expected) {
    throw memoryRefusal(MEMORY_REASONS.CHANGED);
  }
  return own;
}

function contentInvalid(problems: readonly ErrorReason[]): ReasonedException {
  return new ReasonedException(
    HttpStatus.BAD_REQUEST,
    MEMORY_REASONS.CONTENT_INVALID,
    problems,
  );
}
