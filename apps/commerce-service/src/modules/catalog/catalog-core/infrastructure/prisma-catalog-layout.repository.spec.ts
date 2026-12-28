import { Prisma } from '../../../../../generated/legacy/client';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  gemstoneLayoutRevision,
  parseGemstoneLayout,
} from '../application/gemstone-layout';
import { PrismaCatalogRepository } from './prisma-catalog.repository';

/** CAT-LAYOUT at the persistence edge: lock, revision, D2 lock and D4 cascade. */
describe('PrismaCatalogRepository.replaceGemstoneLayout', () => {
  const templateId = '11111111-1111-4111-8111-111111111111';
  const storedRow = {
    id: 'g-main',
    code: 'MAIN',
    name: null,
    is_required: true,
    sequence_no: 1,
    gemstone_slots: [
      {
        id: 's1',
        code: 'GEM_SLOT_MAIN_1',
        slot_index: 1,
        glb_node_name: 'GEM_SLOT_MAIN_1',
      },
    ],
  };
  const storedValue = [
    {
      code: 'MAIN',
      isRequired: true,
      sequenceNo: 1,
      slots: [
        {
          code: 'GEM_SLOT_MAIN_1',
          slotIndex: 1,
          glbNodeName: 'GEM_SLOT_MAIN_1',
        },
      ],
    },
  ];

  function setup(status: string, rows = [storedRow]) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: templateId }]),
      ring_templates: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ status, updated_at: new Date() }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ status }),
      },
      gemstone_groups: {
        findMany: jest.fn().mockResolvedValue(rows),
        deleteMany: jest.fn(),
        update: jest.fn(),
        create: jest.fn(),
      },
      gemstone_slots: {
        deleteMany: jest.fn(),
        update: jest.fn(),
        createMany: jest.fn(),
      },
      template_compatibilities: { deleteMany: jest.fn() },
    };
    const prisma = {
      $transaction: jest.fn((run: (client: typeof tx) => unknown) => run(tx)),
    };
    return {
      tx,
      repository: new PrismaCatalogRepository(
        prisma as unknown as LegacyPrismaService,
      ),
    };
  }

  it('answers GEMSTONE_LAYOUT_CHANGED with the stored revision when the revision is stale', async () => {
    const { tx, repository } = setup('DRAFT');
    await expect(
      repository.replaceGemstoneLayout(templateId, '0000000000000000', []),
    ).rejects.toThrow(
      `GEMSTONE_LAYOUT_CHANGED:${gemstoneLayoutRevision(storedValue)}`,
    );
    expect(tx.gemstone_groups.deleteMany).not.toHaveBeenCalled();
  });

  it('D2: locks the structure of an ACTIVE template but lets the node name change', async () => {
    const locked = setup('ACTIVE');
    await expect(
      locked.repository.replaceGemstoneLayout(
        templateId,
        gemstoneLayoutRevision(storedValue),
        parseGemstoneLayout([
          { code: 'MAIN', isRequired: true, slots: [{}, {}] },
        ]),
      ),
    ).rejects.toThrow('GEMSTONE_LAYOUT_LOCKED');

    const node = setup('ACTIVE');
    await node.repository.replaceGemstoneLayout(
      templateId,
      gemstoneLayoutRevision(storedValue),
      parseGemstoneLayout([
        {
          code: 'MAIN',
          isRequired: true,
          slots: [{ glbNodeName: 'Gem_Main' }],
        },
      ]),
    );
    expect(node.tx.gemstone_slots.update).toHaveBeenLastCalledWith({
      where: { id: 's1' },
      data: expect.objectContaining({ glb_node_name: 'Gem_Main' }) as object,
    });
    expect(node.tx.gemstone_groups.deleteMany).not.toHaveBeenCalled();
  });

  it('D4: a DRAFT removing a group drops its compatibilities, slots and the group', async () => {
    const { tx, repository } = setup('DRAFT');
    await repository.replaceGemstoneLayout(
      templateId,
      gemstoneLayoutRevision(storedValue),
      parseGemstoneLayout([{ code: 'SIDE', slots: [{}] }]),
    );
    expect(tx.template_compatibilities.deleteMany).toHaveBeenCalledWith({
      where: { gemstone_group_id: { in: ['g-main'] } },
    });
    expect(tx.gemstone_groups.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['g-main'] } },
    });
    expect(tx.gemstone_groups.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ring_template_id: templateId,
        code: 'SIDE',
        selection_mode: 'INDEPENDENT',
      }) as object,
    });
  });

  it('answers GEMSTONE_SLOT_IN_USE when an order references a removed slot', async () => {
    const { tx, repository } = setup('DRAFT');
    tx.gemstone_slots.deleteMany.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('fk', {
        code: 'P2003',
        clientVersion: 'test',
      }),
    );
    await expect(
      repository.replaceGemstoneLayout(
        templateId,
        gemstoneLayoutRevision(storedValue),
        [],
      ),
    ).rejects.toThrow('GEMSTONE_SLOT_IN_USE');
  });

  it('refuses an ARCHIVED template', async () => {
    const { repository } = setup('ARCHIVED');
    await expect(
      repository.replaceGemstoneLayout(
        templateId,
        gemstoneLayoutRevision(storedValue),
        [],
      ),
    ).rejects.toThrow('TEMPLATE_ARCHIVED');
  });
});
