import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { PrismaCatalogRepository } from './prisma-catalog.repository';

/** PS-01..03: required groups missing an ACTIVE stone for some ACTIVE variant. */
describe('PrismaCatalogRepository.findRequiredGroupsWithoutStones', () => {
  function setup(
    groups: { id: string; code: string }[],
    variants: { id: string }[],
    allowed: { gemstone_group_id: string; template_variant_id: string }[],
  ) {
    const prisma = {
      gemstone_groups: { findMany: jest.fn().mockResolvedValue(groups) },
      template_variants: { findMany: jest.fn().mockResolvedValue(variants) },
      template_compatibilities: {
        findMany: jest.fn().mockResolvedValue(allowed),
      },
    };
    return {
      prisma,
      repository: new PrismaCatalogRepository(
        prisma as unknown as LegacyPrismaService,
      ),
    };
  }

  it('lists a required group when one ACTIVE variant has no stone', async () => {
    const { repository } = setup(
      [
        { id: 'g-main', code: 'MAIN' },
        { id: 'g-side', code: 'SIDE' },
      ],
      [{ id: 'v-10' }, { id: 'v-12' }],
      [
        { gemstone_group_id: 'g-main', template_variant_id: 'v-10' },
        { gemstone_group_id: 'g-side', template_variant_id: 'v-10' },
        { gemstone_group_id: 'g-side', template_variant_id: 'v-12' },
      ],
    );
    await expect(
      repository.findRequiredGroupsWithoutStones('t'),
    ).resolves.toEqual(['MAIN']);
  });

  it('passes a plain ring or a template without ACTIVE variants', async () => {
    const plain = setup([], [{ id: 'v-10' }], []);
    await expect(
      plain.repository.findRequiredGroupsWithoutStones('t'),
    ).resolves.toEqual([]);
    expect(
      plain.prisma.template_compatibilities.findMany,
    ).not.toHaveBeenCalled();
    const none = setup([{ id: 'g', code: 'MAIN' }], [], []);
    await expect(
      none.repository.findRequiredGroupsWithoutStones('t'),
    ).resolves.toEqual([]);
  });

  it('counts only ACTIVE stones and only required groups and ACTIVE variants', async () => {
    const { prisma, repository } = setup(
      [{ id: 'g', code: 'MAIN' }],
      [{ id: 'v' }],
      [],
    );
    await repository.findRequiredGroupsWithoutStones('t');
    expect(prisma.gemstone_groups.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ring_template_id: 't', is_required: true },
      }),
    );
    expect(prisma.template_variants.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ring_template_id: 't', status: 'ACTIVE' },
      }),
    );
    expect(prisma.template_compatibilities.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          gemstone_options: { status: 'ACTIVE' },
        }) as object,
      }),
    );
  });
});
