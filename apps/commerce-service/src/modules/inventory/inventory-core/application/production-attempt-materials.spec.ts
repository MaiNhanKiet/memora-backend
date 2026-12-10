import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { ProductionMaterialsUseCases } from './allocation.use-cases';
import type { ClaimMaterialContext } from './claim-material-context.port';
import type { InventoryRepository } from './inventory.repository';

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
