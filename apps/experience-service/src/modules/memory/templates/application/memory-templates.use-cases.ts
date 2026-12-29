import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  ReasonedException,
  parseVerifiedActor,
  requireUserActor,
  type ErrorReason,
} from '@app/common';
import {
  MEMORY_REASONS,
  type MemoryTemplate,
  type MemoryTemplateCreateRequest,
  type MemoryTemplateListRequest,
  type MemoryTemplateListResponse,
  type MemoryTemplateRequest,
  type MemoryTemplateUpdateRequest,
} from '@app/contracts';
import { memoryRefusal } from '../../shared/application/memory-errors';
import { MemoryFiles } from '../../shared/application/memory-files';
import { MemoryViews } from '../../shared/application/memory-views';
import {
  templateProblems,
  type TemplateFields,
} from '../domain/template-rules';
import {
  TEMPLATE_REPOSITORY,
  type StoredTemplate,
  type TemplateRepository,
} from './template.repository';

/** The templates customers choose from. The Gateway checked `catalog.manage`. */
@Injectable()
export class MemoryTemplatesUseCases {
  constructor(
    @Inject(TEMPLATE_REPOSITORY) private readonly templates: TemplateRepository,
    private readonly files: MemoryFiles,
    private readonly views: MemoryViews,
  ) {}

  async list({
    active,
  }: MemoryTemplateListRequest): Promise<MemoryTemplateListResponse> {
    return { items: await this.answer(await this.templates.list(active)) };
  }

  async get({ templateId }: MemoryTemplateRequest): Promise<MemoryTemplate> {
    const template = isUUID(templateId)
      ? await this.templates.find(templateId)
      : undefined;
    if (!template) throw memoryRefusal(MEMORY_REASONS.TEMPLATE_NOT_FOUND);
    return this.one(template);
  }

  async create(request: MemoryTemplateCreateRequest): Promise<MemoryTemplate> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const fields = {
      code: request.code,
      name: request.name.trim(),
      textColor: request.textColor,
      backgroundColor: request.backgroundColor,
      slots: request.slots ?? [],
      sortOrder: request.sortOrder ?? 0,
    };
    const { previewAssetId } = request;
    await this.check(fields, previewAssetId);
    const created = await this.templates.create(
      { ...fields, previewAssetId },
      userId,
    );
    if (created === 'CODE_EXISTS') {
      throw memoryRefusal(MEMORY_REASONS.TEMPLATE_CODE_EXISTS);
    }
    return this.one(created);
  }

  /** A slot that goes away takes nothing with it: what customers put there is kept and not shown. */
  async update(request: MemoryTemplateUpdateRequest): Promise<MemoryTemplate> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const { templateId, previewAssetId, active } = request;
    const expectedUpdatedAt = new Date(request.expectedUpdatedAt);
    if (Number.isNaN(expectedUpdatedAt.getTime())) {
      throw memoryRefusal(MEMORY_REASONS.TEMPLATE_STALE);
    }
    const fields = {
      name: request.name?.trim(),
      textColor: request.textColor,
      backgroundColor: request.backgroundColor,
      slots: request.slots && (request.slots.items ?? []),
      sortOrder: request.sortOrder,
    };
    await this.check(fields, previewAssetId);
    const updated = isUUID(templateId)
      ? await this.templates.update(
          templateId,
          {
            ...fields,
            previewAssetId: previewAssetId === '' ? null : previewAssetId,
            isActive: active,
          },
          { actorUserId: userId, expectedUpdatedAt },
        )
      : 'NOT_FOUND';
    if (updated === 'NOT_FOUND') {
      throw memoryRefusal(MEMORY_REASONS.TEMPLATE_NOT_FOUND);
    }
    if (updated === 'STALE') throw memoryRefusal(MEMORY_REASONS.TEMPLATE_STALE);
    return this.one(updated);
  }

  private async check(
    fields: TemplateFields,
    previewAssetId: string | undefined,
  ): Promise<void> {
    const problems: ErrorReason[] = templateProblems(fields);
    if (
      previewAssetId &&
      !(
        isUUID(previewAssetId) &&
        (await this.files.isPublicPicture(previewAssetId))
      )
    ) {
      problems.push({
        field: 'previewAssetId',
        code: 'PREVIEW_INVALID',
        message: 'Ảnh mẫu là một ảnh công khai đã tải lên xong.',
      });
    }
    if (problems.length === 0) return;
    throw new ReasonedException(
      HttpStatus.BAD_REQUEST,
      MEMORY_REASONS.TEMPLATE_INVALID,
      problems,
    );
  }

  private async one(template: StoredTemplate): Promise<MemoryTemplate> {
    const [answer] = await this.answer([template]);
    return answer;
  }

  private async answer(
    templates: readonly StoredTemplate[],
  ): Promise<MemoryTemplate[]> {
    const looks = await this.views.looks(templates);
    return templates.map((template) => ({
      templateId: template.id,
      code: template.code,
      name: template.name,
      ...looks.get(template.id),
      slots: [...template.slots],
      sortOrder: template.sortOrder,
      active: template.isActive,
      usageCount: template.usageCount,
      createdAt: template.createdAt.toISOString(),
      updatedAt: template.updatedAt.toISOString(),
    }));
  }
}
