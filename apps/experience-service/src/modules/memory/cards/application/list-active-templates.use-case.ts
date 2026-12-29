import { Inject, Injectable } from '@nestjs/common';
import type {
  ActiveTemplatesRequest,
  ActiveTemplatesResponse,
} from '@app/contracts';
import { MemoryViews } from '../../shared/application/memory-views';
import {
  TEMPLATE_REPOSITORY,
  type TemplateRepository,
} from '../../templates/application/template.repository';
import { requireOwner } from './own-memories';

/** What a customer can choose from. */
@Injectable()
export class ListActiveTemplatesUseCase {
  constructor(
    @Inject(TEMPLATE_REPOSITORY) private readonly templates: TemplateRepository,
    private readonly views: MemoryViews,
  ) {}

  async run({
    actor,
  }: ActiveTemplatesRequest): Promise<ActiveTemplatesResponse> {
    requireOwner(actor);
    const templates = await this.templates.list(true);
    const looks = await this.views.looks(templates);
    return {
      items: templates.flatMap(({ id, slots }) => {
        const look = looks.get(id);
        return look ? [{ look, slots: [...slots] }] : [];
      }),
    };
  }
}
