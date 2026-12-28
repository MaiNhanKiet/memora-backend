import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { CertifiedStoneReservationRequired } from '../application/production-authorization.repository';
import { PrismaProductionAuthorizationRepository } from './prisma-production-authorization.repository';
import { setCertifiedGemstoneAssignments } from '../../../inventory/inventory-core/infrastructure/prisma-certified-gemstone-allocations';

jest.mock(
  '../../../inventory/inventory-core/infrastructure/prisma-certified-gemstone-allocations',
  () => ({ setCertifiedGemstoneAssignments: jest.fn() }),
);

const GEM = '11111111-1111-4111-8111-111111111111';
const RING = '22222222-2222-4222-8222-222222222222';
const candidate = {
  items: [
    {
      ringItemId: RING,
      gemstones: [
        { gemstoneOptionId: 'opt-1', certifiedGemstoneId: GEM, quantity: 1 },
      ],
    },
  ],
};

type Private = {
  requireReservation(tx: unknown, candidate: unknown): Promise<string[]>;
};

function setup(rows: { id: string; fresh: boolean }[]) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue(rows),
    allocations: { update: jest.fn() },
  };
  const repository = new PrismaProductionAuthorizationRepository(
    {} as LegacyPrismaService,
  ) as unknown as Private;
  return { tx, repository };
}

describe('order-flow-gaps 1: certified stone at Production Lock', () => {
  const reserve = setCertifiedGemstoneAssignments as jest.Mock;
  beforeEach(() => reserve.mockReset());

  it('keeps a valid reservation as it is', async () => {
    const { tx, repository } = setup([{ id: 'alloc-1', fresh: true }]);
    await expect(repository.requireReservation(tx, candidate)).resolves.toEqual(
      ['alloc-1'],
    );
    expect(tx.allocations.update).not.toHaveBeenCalled();
  });

  it('renews a reservation past its 7 days instead of blocking the paid order', async () => {
    const { tx, repository } = setup([{ id: 'alloc-1', fresh: false }]);
    await expect(repository.requireReservation(tx, candidate)).resolves.toEqual(
      ['alloc-1'],
    );
    expect(tx.allocations.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'alloc-1' } }),
    );
    expect(reserve).not.toHaveBeenCalled();
  });

  it('reserves the confirmed stone back when it is free again', async () => {
    const { tx, repository } = setup([]);
    reserve.mockResolvedValue([{ id: 'alloc-2' }]);
    await expect(repository.requireReservation(tx, candidate)).resolves.toEqual(
      ['alloc-2'],
    );
    expect(reserve).toHaveBeenCalledWith(
      tx,
      [
        {
          certifiedGemstoneId: GEM,
          ringItemId: RING,
          gemstoneOptionId: 'opt-1',
        },
      ],
      'RESERVED',
    );
  });

  it('still needs the store when the stone is held elsewhere or gone', async () => {
    const { tx, repository } = setup([]);
    reserve.mockResolvedValue(undefined);
    await expect(
      repository.requireReservation(tx, candidate),
    ).rejects.toBeInstanceOf(CertifiedStoneReservationRequired);
  });
});

// J-BE-03: the template's primary catalog image as a reference picture for staff screens.
describe('production context template image', () => {
  type WithImage = {
    templateImage(gallery: unknown): { templateImageUrl?: string };
  };
  const repository = (base?: string) =>
    new PrismaProductionAuthorizationRepository(
      {} as LegacyPrismaService,
      base === undefined
        ? undefined
        : ({ get: () => base } as unknown as ConstructorParameters<
            typeof PrismaProductionAuthorizationRepository
          >[1]),
    ) as unknown as WithImage;

  it('takes the primary image, else the first by sort order', () => {
    expect(
      repository('https://cdn.example/').templateImage([
        {
          asset_key: 'templates/t/gallery/b.png',
          is_primary: false,
          sort_order: 0,
        },
        {
          asset_key: 'templates/t/gallery/a.png',
          is_primary: true,
          sort_order: 1,
        },
      ]),
    ).toEqual({
      templateImageUrl: 'https://cdn.example/templates/t/gallery/a.png',
    });
    expect(
      repository().templateImage([
        { asset_key: 'templates/t/gallery/c.png', sort_order: 2 },
        { asset_key: 'templates/t/gallery/d.png', sort_order: 1 },
      ]),
    ).toEqual({
      templateImageUrl: 'https://cdn.memora.style/templates/t/gallery/d.png',
    });
  });

  it('returns nothing for a template without images', () => {
    expect(repository().templateImage([])).toEqual({});
    expect(repository().templateImage(null)).toEqual({});
  });
});
