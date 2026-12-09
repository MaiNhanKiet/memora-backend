import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { PrismaMemoryCardRepository } from './prisma-memory-card.repository';

/** MT-08 at the persistence edge: a template change writes template_id and nothing else. */
describe('PrismaMemoryCardRepository.setCardTemplate', () => {
  const cardId = '33333333-3333-4333-8333-333333333333';
  const ownerId = '22222222-2222-4222-8222-222222222222';
  const templateId = '99999999-9999-4999-8999-999999999999';

  function repositoryWith(rows: unknown[][]) {
    const tx = {
      $queryRaw: jest.fn(),
      memory_cards: { update: jest.fn() },
      memory_contents: { updateMany: jest.fn(), create: jest.fn() },
    };
    for (const result of rows) tx.$queryRaw.mockResolvedValueOnce(result);
    const prisma = {
      $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)),
    };
    return {
      tx,
      repository: new PrismaMemoryCardRepository(
        prisma as unknown as PrismaService,
      ),
    };
  }

  it('sets template_id only, leaving updated_at (the content revision) and contents alone', async () => {
    const { tx, repository } = repositoryWith([
      [{ status: 'ACTIVE', template_id: null }],
      [{ status: 'ACTIVE' }],
    ]);

    await expect(
      repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({ kind: 'updated' });

    expect(tx.memory_cards.update).toHaveBeenCalledWith({
      where: { id: cardId },
      data: { template_id: templateId },
    });
    expect(tx.memory_contents.updateMany).not.toHaveBeenCalled();
    expect(tx.memory_contents.create).not.toHaveBeenCalled();
  });

  it('accepts the current template unchanged, even INACTIVE, without writing', async () => {
    const { tx, repository } = repositoryWith([
      [{ status: 'ACTIVE', template_id: templateId }],
    ]);

    await expect(
      repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({ kind: 'unchanged' });
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.memory_cards.update).not.toHaveBeenCalled();
  });

  it('refuses an INACTIVE or missing new template and an ERASED card', async () => {
    const inactive = repositoryWith([
      [{ status: 'ACTIVE', template_id: null }],
      [{ status: 'INACTIVE' }],
    ]);
    await expect(
      inactive.repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({ kind: 'template_unavailable' });
    expect(inactive.tx.memory_cards.update).not.toHaveBeenCalled();

    const missing = repositoryWith([
      [{ status: 'PENDING', template_id: null }],
      [],
    ]);
    await expect(
      missing.repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({ kind: 'template_unavailable' });

    const erased = repositoryWith([[{ status: 'ERASED', template_id: null }]]);
    await expect(
      erased.repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({ kind: 'card_not_editable' });
  });

  it('clears the template with null', async () => {
    const { tx, repository } = repositoryWith([
      [{ status: 'ACTIVE', template_id: templateId }],
    ]);
    await expect(
      repository.setCardTemplate(cardId, ownerId, null),
    ).resolves.toEqual({ kind: 'updated' });
    expect(tx.memory_cards.update).toHaveBeenCalledWith({
      where: { id: cardId },
      data: { template_id: null },
    });
  });
});
