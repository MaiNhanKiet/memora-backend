import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type {
  MemoryCardRepository,
  MemoryCardWithGrantsRecord,
} from '../../cards/application/memory-card.repository';
import type { MemoryCardTemplateReader } from '../../templates/application/memory-card-template.reader';
import type {
  MemoryTemplateRecord,
  MemoryTemplateRepository,
} from '../../templates/application/memory-template.repository';
import { SetCardTemplateUseCase } from './set-card-template.use-case';

describe('SetCardTemplateUseCase', () => {
  const actor = {
    userId: '11111111-1111-4111-8111-111111111111',
    customerIdentityId: '22222222-2222-4222-8222-222222222222',
  };
  const card: MemoryCardWithGrantsRecord = {
    id: '33333333-3333-4333-8333-333333333333',
    ringItemId: '44444444-4444-4444-8444-444444444444',
    ownerCustomerIdentityId: actor.customerIdentityId,
    ownerEmail: 'owner@memora.vn',
    status: 'ACTIVE',
    pinFailedAttempts: 0,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
    accessGrants: [],
  };
  const template: MemoryTemplateRecord = {
    id: '99999999-9999-4999-8999-999999999999',
    code: 'ROMANTIC_ROSE',
    name: 'Romantic rose',
    status: 'ACTIVE',
    sortOrder: 0,
    theme: {
      primaryColor: '#B5546A',
      backgroundColor: '#FFF6F7',
      textColor: '#2B2B2B',
      frameStyle: 'NONE',
    },
    sampleSections: [],
    createdByUserId: actor.userId,
    updatedByUserId: actor.userId,
    createdAt: new Date('2026-12-09T00:00:00Z'),
    updatedAt: new Date('2026-12-09T00:00:00Z'),
  };
  const cardTemplate = {
    id: template.id,
    code: template.code,
    name: template.name,
    theme: template.theme,
  };

  const cards = {
    findById: jest.fn(),
    setCardTemplate: jest.fn(),
  };
  const templates = { findById: jest.fn() };
  const eligibility = { check: jest.fn() };
  const reader = { fromRecord: jest.fn() };
  let useCase: SetCardTemplateUseCase;

  beforeEach(() => {
    jest.resetAllMocks();
    cards.findById.mockResolvedValue(card);
    cards.setCardTemplate.mockResolvedValue({ kind: 'updated' });
    templates.findById.mockResolvedValue(template);
    eligibility.check.mockResolvedValue(true);
    reader.fromRecord.mockResolvedValue(cardTemplate);
    useCase = new SetCardTemplateUseCase(
      cards as unknown as MemoryCardRepository,
      templates as unknown as MemoryTemplateRepository,
      eligibility,
      reader as unknown as MemoryCardTemplateReader,
    );
  });

  const choose = (templateId?: string) =>
    useCase.execute({ actor, cardId: card.id, templateId });

  it('lets the owner choose an ACTIVE template, touching only template_id', async () => {
    await expect(choose(template.id)).resolves.toEqual({
      cardId: card.id,
      template: cardTemplate,
    });
    expect(cards.setCardTemplate).toHaveBeenCalledWith(
      card.id,
      actor.customerIdentityId,
      template.id,
    );
  });

  it('clears the template when templateId is absent', async () => {
    await expect(choose(undefined)).resolves.toEqual({
      cardId: card.id,
      template: undefined,
    });
    expect(templates.findById).not.toHaveBeenCalled();
    expect(cards.setCardTemplate).toHaveBeenCalledWith(
      card.id,
      actor.customerIdentityId,
      null,
    );
  });

  it('keeps the content route answers for an unknown or foreign card', async () => {
    cards.findById.mockResolvedValueOnce(undefined);
    await expect(choose(template.id)).rejects.toThrow(NotFoundException);

    cards.findById.mockResolvedValueOnce({
      ...card,
      ownerCustomerIdentityId: '55555555-5555-4555-8555-555555555555',
    });
    await expect(choose(template.id)).rejects.toThrow(ForbiddenException);
    expect(cards.setCardTemplate).not.toHaveBeenCalled();
  });

  it.each(['ERASED', 'DISABLED', 'DELETED'])(
    'answers 409 MEMORY_CARD_NOT_EDITABLE for a %s card',
    async (status) => {
      cards.findById.mockResolvedValue({ ...card, status });
      await expect(choose(template.id)).rejects.toThrow(
        new ConflictException('MEMORY_CARD_NOT_EDITABLE'),
      );
      expect(cards.setCardTemplate).not.toHaveBeenCalled();
    },
  );

  it('requires the same ring and P1 eligibility as editing contents', async () => {
    eligibility.check.mockResolvedValue(false);
    await expect(choose(template.id)).rejects.toThrow('confirmed P1');
    expect(cards.setCardTemplate).not.toHaveBeenCalled();
  });

  it('answers 404 MEMORY_TEMPLATE_NOT_FOUND for an unknown or INACTIVE template', async () => {
    templates.findById.mockResolvedValueOnce(undefined);
    await expect(choose(template.id)).rejects.toThrow(
      new NotFoundException('MEMORY_TEMPLATE_NOT_FOUND'),
    );

    templates.findById.mockResolvedValueOnce({
      ...template,
      status: 'INACTIVE',
    });
    await expect(choose(template.id)).rejects.toThrow(
      new NotFoundException('MEMORY_TEMPLATE_NOT_FOUND'),
    );
    expect(cards.setCardTemplate).not.toHaveBeenCalled();
  });

  it('accepts resending the current template even when it is INACTIVE', async () => {
    cards.findById.mockResolvedValue({ ...card, templateId: template.id });
    templates.findById.mockResolvedValue({ ...template, status: 'INACTIVE' });
    cards.setCardTemplate.mockResolvedValue({ kind: 'unchanged' });

    await expect(choose(template.id)).resolves.toEqual({
      cardId: card.id,
      template: cardTemplate,
    });
  });

  it('maps a template deactivated during the write to MEMORY_TEMPLATE_NOT_FOUND', async () => {
    cards.setCardTemplate.mockResolvedValue({ kind: 'template_unavailable' });
    await expect(choose(template.id)).rejects.toThrow(
      new NotFoundException('MEMORY_TEMPLATE_NOT_FOUND'),
    );
  });

  it('rejects a templateId that is not a UUID', async () => {
    await expect(choose('not-a-uuid')).rejects.toThrow(
      'Template id is invalid',
    );
    expect(cards.findById).not.toHaveBeenCalled();
  });
});
