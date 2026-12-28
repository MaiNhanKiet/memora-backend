import { Prisma } from '../../../../../generated/legacy/client';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { PrismaCatalogRepository } from './prisma-catalog.repository';

/** CAT-VARIANT-STATUS R1-R5 and Q4, checked under the template lock. */
describe('PrismaCatalogRepository variant status', () => {
  const variantId = '11111111-1111-4111-8111-111111111111';
  const templateId = '22222222-2222-4222-8222-222222222222';
  const now = new Date('2026-12-11T00:00:00Z');
  const row = (status: string) => ({
    id: variantId,
    ring_template_id: templateId,
    material_id: 'm-1',
    standard_size: new Prisma.Decimal(12),
    max_up_delta: null,
    max_down_delta: null,
    resize_method: null,
    added_metal_allowed: false,
    local_wall_thickness_mm: new Prisma.Decimal(1.8),
    min_remaining_wall_thickness_mm: new Prisma.Decimal(1.2),
    max_safe_engraving_depth_mm: new Prisma.Decimal(0.3),
    status,
    collection_codes: [],
    created_by_user_id: null,
    created_at: now,
    updated_at: now,
  });

  function setup(options: {
    variantStatus: string;
    templateStatus: string;
    materialStatus?: string;
    sellableAfter?: number;
  }) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: templateId }]),
      template_variants: {
        findUnique: jest.fn().mockResolvedValue({
          status: options.variantStatus,
          ring_template_id: templateId,
          materials: { status: options.materialStatus ?? 'ACTIVE' },
        }),
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue(row(options.variantStatus)),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue(row('X')),
        create: jest.fn(),
        count: jest.fn().mockResolvedValue(options.sellableAfter ?? 1),
      },
      ring_templates: {
        findUnique: jest.fn().mockResolvedValue({
          status: options.templateStatus,
          updated_at: now,
        }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          status: options.templateStatus,
        }),
      },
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

  it('R5: resending the stored status alone writes nothing', async () => {
    const { tx, repository } = setup({
      variantStatus: 'ACTIVE',
      templateStatus: 'ACTIVE',
    });
    await repository.updateVariant(variantId, { status: 'ACTIVE' });
    expect(tx.template_variants.update).not.toHaveBeenCalled();
  });

  it('R1: refuses a status change on an ARCHIVED template', async () => {
    const { tx, repository } = setup({
      variantStatus: 'ACTIVE',
      templateStatus: 'ARCHIVED',
    });
    await expect(
      repository.updateVariant(variantId, { status: 'INACTIVE' }),
    ).rejects.toThrow('TEMPLATE_ARCHIVED');
    expect(tx.template_variants.update).not.toHaveBeenCalled();
  });

  it('R2: an ACTIVE template keeps one sellable variant', async () => {
    const last = setup({
      variantStatus: 'ACTIVE',
      templateStatus: 'ACTIVE',
      sellableAfter: 0,
    });
    await expect(
      last.repository.updateVariant(variantId, { status: 'INACTIVE' }),
    ).rejects.toThrow('VARIANT_LAST_ACTIVE');

    const paused = setup({
      variantStatus: 'ACTIVE',
      templateStatus: 'PAUSED',
      sellableAfter: 0,
    });
    await paused.repository.updateVariant(variantId, { status: 'INACTIVE' });
    expect(paused.tx.template_variants.count).not.toHaveBeenCalled();

    const draft = setup({
      variantStatus: 'ACTIVE',
      templateStatus: 'DRAFT',
      sellableAfter: 0,
    });
    await draft.repository.updateVariant(variantId, { status: 'INACTIVE' });
    expect(draft.tx.template_variants.update).toHaveBeenCalled();
  });

  it('R3: selling again needs an ACTIVE material', async () => {
    const { repository } = setup({
      variantStatus: 'INACTIVE',
      templateStatus: 'ACTIVE',
      materialStatus: 'INACTIVE',
    });
    await expect(
      repository.updateVariant(variantId, { status: 'ACTIVE' }),
    ).rejects.toThrow('MATERIAL_INACTIVE');
  });

  it('Q4: creating an existing (template, material, size) answers VARIANT_EXISTS', async () => {
    const { tx, repository } = setup({
      variantStatus: 'INACTIVE',
      templateStatus: 'ACTIVE',
    });
    tx.template_variants.findFirst.mockResolvedValue({
      id: variantId,
      status: 'INACTIVE',
    });
    await expect(
      repository.createVariant({
        ringTemplateId: templateId,
        materialId: 'm-1',
        standardSize: 12,
        addedMetalAllowed: false,
        localWallThicknessMm: 1.8,
        minRemainingWallThicknessMm: 1.2,
        maxSafeEngravingDepthMm: 0.3,
        status: 'ACTIVE',
      }),
    ).rejects.toThrow(`VARIANT_EXISTS:${variantId}:INACTIVE`);
    expect(tx.template_variants.create).not.toHaveBeenCalled();
  });
});
