import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireCustomerIdentity } from '@app/common';
import type {
  SetCardTemplateRequest,
  SetCardTemplateResponse,
} from '@app/contracts';
import {
  EDITABLE_MEMORY_CARD_STATUSES,
  MEMORY_CARD_REPOSITORY,
  type MemoryCardRepository,
} from '../../cards/application/memory-card.repository';
import { MemoryCardTemplateReader } from '../../templates/application/memory-card-template.reader';
import {
  MEMORY_TEMPLATE_REPOSITORY,
  type MemoryTemplateRepository,
} from '../../templates/application/memory-template.repository';
import {
  MEMORY_CONTENT_ELIGIBILITY,
  type MemoryContentEligibility,
} from './memory-content-eligibility.port';

export const MEMORY_CARD_NOT_EDITABLE = 'MEMORY_CARD_NOT_EDITABLE';
export const MEMORY_TEMPLATE_NOT_FOUND = 'MEMORY_TEMPLATE_NOT_FOUND';

/**
 * MT-08: the card owner chooses, changes or clears the card's template. Only the look changes
 * (T5): memory_contents and the content revision stay untouched.
 */
@Injectable()
export class SetCardTemplateUseCase {
  constructor(
    @Inject(MEMORY_CARD_REPOSITORY)
    private readonly cardRepository: MemoryCardRepository,
    @Inject(MEMORY_TEMPLATE_REPOSITORY)
    private readonly templateRepository: MemoryTemplateRepository,
    @Inject(MEMORY_CONTENT_ELIGIBILITY)
    private readonly eligibility: MemoryContentEligibility,
    private readonly templateReader: MemoryCardTemplateReader,
  ) {}

  async execute(
    request: SetCardTemplateRequest,
  ): Promise<SetCardTemplateResponse> {
    const customerIdentityId = requireCustomerIdentity(
      parseVerifiedActor(request.actor),
    );
    const templateId =
      request.templateId === undefined || request.templateId === ''
        ? null
        : request.templateId;
    if (templateId !== null && !isUUID(templateId)) {
      throw new BadRequestException('Template id is invalid');
    }

    // Same ownership answers as the content routes: unknown card 404, someone else's card 403.
    const card = await this.cardRepository.findById(request.cardId);
    if (!card) throw new NotFoundException('Memory card not found');
    if (card.ownerCustomerIdentityId !== customerIdentityId) {
      throw new ForbiddenException(
        'Only the card owner can edit memory contents',
      );
    }
    if (!EDITABLE_MEMORY_CARD_STATUSES.includes(card.status)) {
      throw new ConflictException(MEMORY_CARD_NOT_EDITABLE);
    }
    if (!(await this.eligibility.check(card.ringItemId, request.actor))) {
      throw new ConflictException(
        'Memory content requires an eligible ring and confirmed P1',
      );
    }

    // A new template must be ACTIVE; resending the card's current one is accepted as is.
    const template =
      templateId === null
        ? undefined
        : await this.templateRepository.findById(templateId);
    if (
      templateId !== null &&
      (!template ||
        (template.status !== 'ACTIVE' && templateId !== card.templateId))
    ) {
      throw new NotFoundException(MEMORY_TEMPLATE_NOT_FOUND);
    }

    const outcome = await this.cardRepository.setCardTemplate(
      card.id,
      customerIdentityId,
      templateId,
    );
    switch (outcome.kind) {
      case 'card_not_found':
        throw new NotFoundException('Memory card not found');
      case 'card_not_editable':
        throw new ConflictException(MEMORY_CARD_NOT_EDITABLE);
      case 'template_unavailable':
        throw new NotFoundException(MEMORY_TEMPLATE_NOT_FOUND);
      case 'updated':
      case 'unchanged':
        break;
    }

    return {
      cardId: card.id,
      template: template
        ? await this.templateReader.fromRecord(template)
        : undefined,
    };
  }
}
