import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { PrismaPricingRepository } from './prisma-pricing.repository';

/** Price item list: variant/template filters and versions read explicitly (not the 1:1 include). */
describe('PrismaPricingRepository.findPriceItems', () => {
  const now = new Date('2026-12-11T00:00:00Z');
  const item = {
    id: 'pi-1',
    price_type: 'RING_BLANK',
    template_variant_id: 'v-1',
    gemstone_option_id: null,
    certified_gemstone_id: null,
    personalization_package: null,
    code: 'RB-01',
    status: 'ACTIVE',
    created_at: now,
    updated_at: now,
  };
  const version = (id: string, status: string, versionNo: number) => ({
    id,
    price_item_id: 'pi-1',
    amount: 1000,
    currency: 'VND',
    version_no: versionNo,
    status,
    effective_from: null,
    effective_to: null,
    source_type: 'MANUAL',
    market_snapshot_json: null,
    review_note: null,
    created_by_user_id: null,
    reviewed_by_user_id: null,
    reviewed_at: null,
    created_at: now,
  });

  function setup(versions: unknown[]) {
    const prisma = {
      price_items: {
        findMany: jest.fn().mockResolvedValue([item]),
        count: jest.fn().mockResolvedValue(1),
      },
      price_versions: { findMany: jest.fn().mockResolvedValue(versions) },
    };
    return {
      prisma,
      repository: new PrismaPricingRepository(
        prisma as unknown as LegacyPrismaService,
      ),
    };
  }

  it('narrows to RING_BLANK items of a variant or of a template', async () => {
    const { prisma, repository } = setup([]);
    await repository.findPriceItems({
      templateVariantId: 'v-1',
      limit: 20,
      offset: 0,
    });
    await repository.findPriceItems({
      ringTemplateId: 't-1',
      limit: 20,
      offset: 0,
    });
    const calls = prisma.price_items.findMany.mock.calls as [
      { where: unknown },
    ][];
    expect(calls[0][0].where).toEqual({
      price_type: 'RING_BLANK',
      template_variant_id: 'v-1',
    });
    expect(calls[1][0].where).toEqual({
      price_type: 'RING_BLANK',
      template_variants: { ring_template_id: 't-1' },
    });
  });

  it('splits ACTIVE, DRAFT and the newest version from every version of the item', async () => {
    // Newest first, as the query orders them: v3 DRAFT, v2 ACTIVE, v1 REJECTED.
    const { repository } = setup([
      version('pv-3', 'DRAFT', 3),
      version('pv-2', 'ACTIVE', 2),
      version('pv-1', 'REJECTED', 1),
    ]);
    const { items } = await repository.findPriceItems({ limit: 20, offset: 0 });
    expect(items[0].activePriceVersion?.id).toBe('pv-2');
    expect(items[0].pendingPriceVersions.map(({ id }) => id)).toEqual(['pv-3']);
    expect(items[0].latestPriceVersionId).toBe('pv-3');
  });

  it('has no active or latest version for an item without versions', async () => {
    const { repository } = setup([]);
    const { items } = await repository.findPriceItems({ limit: 20, offset: 0 });
    expect(items[0]).toMatchObject({
      activePriceVersion: undefined,
      pendingPriceVersions: [],
      latestPriceVersionId: undefined,
    });
  });
});
