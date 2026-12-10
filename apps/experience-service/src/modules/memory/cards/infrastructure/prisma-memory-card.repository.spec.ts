import type { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { PrismaMemoryCardRepository } from './prisma-memory-card.repository';

/** MT-08 / MK-03 at the persistence edge: a template choice writes the look columns and nothing else. */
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

  const card = (status: string, template_id: string | null, extra = {}) => ({
    status,
    template_id,
    template_version: template_id ? 1 : null,
    signature_visible: false,
    ...extra,
  });

  it('sets the look only, leaving updated_at (the content revision) and contents alone', async () => {
    const { tx, repository } = repositoryWith([
      [card('ACTIVE', null)],
      [{ status: 'ACTIVE', template_version: 2 }],
    ]);

    await expect(
      repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({
      kind: 'updated',
      templateVersion: 2,
      signatureVisible: false,
    });

    expect(tx.memory_cards.update).toHaveBeenCalledWith({
      where: { id: cardId },
      data: {
        template_id: templateId,
        template_version: 2,
        signature_visible: false,
      },
    });
    expect(tx.memory_contents.updateMany).not.toHaveBeenCalled();
    expect(tx.memory_contents.create).not.toHaveBeenCalled();
  });

  it('accepts the current template unchanged, even INACTIVE, without writing', async () => {
    const { tx, repository } = repositoryWith([
      [card('ACTIVE', templateId)],
      [{ status: 'INACTIVE', template_version: 1 }],
    ]);

    await expect(
      repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({
      kind: 'unchanged',
      templateVersion: 1,
      signatureVisible: false,
    });
    expect(tx.memory_cards.update).not.toHaveBeenCalled();
  });

  it('D2: keeps the pinned version of the same template until the version is sent', async () => {
    const keep = repositoryWith([
      [card('ACTIVE', templateId)],
      [{ status: 'ACTIVE', template_version: 3 }],
    ]);
    await expect(
      keep.repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toMatchObject({ kind: 'unchanged', templateVersion: 1 });
    expect(keep.tx.memory_cards.update).not.toHaveBeenCalled();

    const repin = repositoryWith([
      [card('ACTIVE', templateId)],
      [{ status: 'ACTIVE', template_version: 3 }],
    ]);
    await expect(
      repin.repository.setCardTemplate(cardId, ownerId, templateId, {
        expectedVersion: 3,
      }),
    ).resolves.toMatchObject({ kind: 'updated', templateVersion: 3 });
    expect(repin.tx.memory_cards.update).toHaveBeenCalledWith({
      where: { id: cardId },
      data: {
        template_id: templateId,
        template_version: 3,
        signature_visible: false,
      },
    });
  });

  it('answers version_changed when the app renders another version, without writing', async () => {
    const { tx, repository } = repositoryWith([
      [card('ACTIVE', null)],
      [{ status: 'ACTIVE', template_version: 3 }],
    ]);
    await expect(
      repository.setCardTemplate(cardId, ownerId, templateId, {
        expectedVersion: 2,
      }),
    ).resolves.toEqual({ kind: 'version_changed', currentVersion: 3 });
    expect(tx.memory_cards.update).not.toHaveBeenCalled();
  });

  it('sets the signature flag alone and keeps it when absent', async () => {
    const set = repositoryWith([
      [card('ACTIVE', templateId)],
      [{ status: 'ACTIVE', template_version: 1 }],
    ]);
    await expect(
      set.repository.setCardTemplate(cardId, ownerId, templateId, {
        signatureVisible: true,
      }),
    ).resolves.toEqual({
      kind: 'updated',
      templateVersion: 1,
      signatureVisible: true,
    });

    const keep = repositoryWith([
      [card('ACTIVE', templateId, { signature_visible: true })],
      [{ status: 'ACTIVE', template_version: 1 }],
    ]);
    await expect(
      keep.repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({
      kind: 'unchanged',
      templateVersion: 1,
      signatureVisible: true,
    });
  });

  it('refuses an INACTIVE or missing new template and an ERASED card', async () => {
    const inactive = repositoryWith([
      [card('ACTIVE', null)],
      [{ status: 'INACTIVE', template_version: 1 }],
    ]);
    await expect(
      inactive.repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({ kind: 'template_unavailable' });
    expect(inactive.tx.memory_cards.update).not.toHaveBeenCalled();

    const missing = repositoryWith([[card('PENDING', null)], []]);
    await expect(
      missing.repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({ kind: 'template_unavailable' });

    const erased = repositoryWith([[card('ERASED', null)]]);
    await expect(
      erased.repository.setCardTemplate(cardId, ownerId, templateId),
    ).resolves.toEqual({ kind: 'card_not_editable' });
  });

  it('clears the template and its pinned version with null', async () => {
    const { tx, repository } = repositoryWith([[card('ACTIVE', templateId)]]);
    await expect(
      repository.setCardTemplate(cardId, ownerId, null),
    ).resolves.toEqual({ kind: 'updated', signatureVisible: false });
    expect(tx.memory_cards.update).toHaveBeenCalledWith({
      where: { id: cardId },
      data: {
        template_id: null,
        template_version: null,
        signature_visible: false,
      },
    });
  });
});
