import {
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { EstimatePriceUseCase } from './estimate-price.use-case';

/** Q3/Q6 (catalog-variant-stop-selling): Final Quote of an order that already exists. */
describe('EstimatePriceUseCase existing order', () => {
  const at = new Date('2026-12-11T00:00:00Z');
  const blank = {
    id: 'pv-blank',
    priceItemId: 'pi-blank',
    amount: 5_000_000,
    currency: 'VND',
    status: 'ACTIVE',
  };

  function useCaseFor(variant: { status: string; maxUpDelta: number }) {
    const reader = {
      validateGemstoneSelections: jest.fn(),
      findVariantById: jest.fn().mockResolvedValue({
        id: 'v-1',
        standardSize: 11,
        maxDownDelta: 0,
        ...variant,
      }),
      findActivePriceVersionByVariantId: jest.fn().mockResolvedValue(blank),
      findActivePriceVersionsByGemstoneOptionIds: jest
        .fn()
        .mockResolvedValue([]),
      findActivePriceVersionByPersonalizationPackage: jest.fn(),
      findActivePriceVersionByMaintenancePlan: jest.fn(),
      findActiveResizeRule: jest.fn().mockResolvedValue(undefined),
    };
    return new EstimatePriceUseCase(reader);
  }
  const request = {
    templateVariantId: 'v-1',
    targetSize: 12,
    gemstoneOptionIds: [],
    personalizationPackage: 'NONE',
  };

  it('prices an order whose variant was stopped and whose resize range was narrowed', async () => {
    const useCase = useCaseFor({ status: 'INACTIVE', maxUpDelta: 0 });
    await expect(
      useCase.snapshot(request, at, { existingOrder: true }),
    ).resolves.toMatchObject({ blankPriceVersionId: 'pv-blank' });
  });

  it('keeps every check for a new estimate', async () => {
    await expect(
      useCaseFor({ status: 'INACTIVE', maxUpDelta: 1 }).snapshot(request, at),
    ).rejects.toThrow(NotFoundException);
    await expect(
      useCaseFor({ status: 'ACTIVE', maxUpDelta: 0 }).snapshot(request, at),
    ).rejects.toThrow(UnprocessableEntityException);
  });
});
