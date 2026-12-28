import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { ProductionMaterialsUseCases } from './allocation.use-cases';
import type { ClaimMaterialContext } from './claim-material-context.port';
import type { InventoryRepository } from './inventory.repository';
import type { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { PrismaInventoryRepository } from '../infrastructure/prisma-inventory.repository';

// Plan C J-01: read-only allocations of one production attempt for the jeweler app.
describe('ProductionMaterialsUseCases.listAttemptMaterials', () => {
  function setup() {
    const inventory = {
      findProductionAttemptMaterials: jest.fn().mockResolvedValue([]),
    };
    return {
      inventory,
      useCases: new ProductionMaterialsUseCases(
        inventory as unknown as InventoryRepository,
        {} as ClaimMaterialContext,
      ),
    };
  }

  it('reads the attempt of the order ring with lower-case ids', async () => {
    const { useCases, inventory } = setup();
    const [orderId, ringItemId, attemptId] = [
      randomUUID().toUpperCase(),
      randomUUID(),
      randomUUID(),
    ];
    await expect(
      useCases.listAttemptMaterials({
        actor: { userId: randomUUID() },
        orderId,
        ringItemId,
        attemptId,
      }),
    ).resolves.toEqual({ materials: [] });
    expect(inventory.findProductionAttemptMaterials).toHaveBeenCalledWith({
      orderId: orderId.toLowerCase(),
      ringItemId,
      attemptId,
    });
  });

  it('rejects an invalid scope before reading', async () => {
    const { useCases, inventory } = setup();
    await expect(
      useCases.listAttemptMaterials({
        actor: { userId: randomUUID() },
        orderId: 'order',
        ringItemId: randomUUID(),
        attemptId: randomUUID(),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(inventory.findProductionAttemptMaterials).not.toHaveBeenCalled();
  });
});

// J-BE-04: business identity of each allocation, never costs or stock levels.
describe('PrismaInventoryRepository.findProductionAttemptMaterials identity', () => {
  const gemstone = {
    name: 'Kim cương tròn 3 ly',
    stone_type: 'Diamond',
    shape: 'Round',
    length_mm: 3,
    width_mm: 3,
    color_grade: 'F',
    clarity_grade: null,
  };
  const at = new Date('2026-12-10T00:00:00.000Z');
  const rows = [
    {
      id: 'blank',
      quantity: 1,
      status: 'ALLOCATED',
      certified_gemstone_id: null,
      created_at: at,
      stock_lots: {
        stock_type: 'RING_BLANK',
        gemstone_option_id: null,
        stock_code: 'STK-BLANK-01',
        lot_code: 'LOT-7',
        template_variants: {
          standard_size: 12,
          ring_templates: { name: 'Memora Bar Ring' },
          materials: { name: 'Yellow Gold 18K' },
        },
        gemstone_options: null,
      },
      certified_gemstones: null,
    },
    {
      id: 'stone',
      quantity: 1,
      status: 'CONSUMED',
      certified_gemstone_id: 'cg1',
      created_at: at,
      stock_lots: null,
      certified_gemstones: {
        gemstone_option_id: 'opt1',
        internal_code: 'CG-0001',
        certificate_provider: 'GIA',
        certificate_number: '2141234567',
        gemstone_options: gemstone,
      },
    },
  ];

  it('names blanks and stones, gives codes and the certificate, counts in pieces', async () => {
    const prisma = {
      allocations: { findMany: jest.fn() },
      inventory_movements: { groupBy: jest.fn() },
      $transaction: jest
        .fn()
        .mockResolvedValue([
          rows,
          [{ allocation_id: 'stone', _sum: { quantity: 1 } }],
        ]),
    };
    const materials = await new PrismaInventoryRepository(
      prisma as unknown as LegacyPrismaService,
    ).findProductionAttemptMaterials({
      orderId: randomUUID(),
      ringItemId: randomUUID(),
      attemptId: randomUUID(),
    });
    expect(materials[0]).toMatchObject({
      kind: 'RING_BLANK',
      displayName: 'Memora Bar Ring - Yellow Gold 18K',
      specification: 'Yellow Gold 18K, size 12',
      stockCode: 'LOT-7',
      quantityUnit: 'PIECE',
    });
    expect(materials[0]).not.toHaveProperty('certificateNumber');
    expect(materials[1]).toMatchObject({
      kind: 'CERTIFIED_GEMSTONE',
      displayName: 'Kim cương tròn 3 ly',
      specification: 'Diamond, Round, 3x3 mm, color F',
      stockCode: 'CG-0001',
      certificateProvider: 'GIA',
      certificateNumber: '2141234567',
      consumedQuantity: 1,
      quantityUnit: 'PIECE',
    });
    expect(JSON.stringify(materials)).not.toMatch(/cost/i);
  });
});
