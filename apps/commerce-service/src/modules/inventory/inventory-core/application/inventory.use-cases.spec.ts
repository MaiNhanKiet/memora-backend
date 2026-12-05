import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  AllocateInventoryUseCase,
  ConsumeInventoryUseCase,
  HoldInventoryUseCase,
  ReleaseInventoryUseCase,
  ReserveInventoryUseCase,
} from './allocation.use-cases';
import {
  CreateCertifiedGemstoneUseCase,
  ListCertifiedGemstoneAvailabilityUseCase,
} from './certified-gemstone.use-cases';
import { INVENTORY_REPOSITORY } from './inventory.repository';
import { MATERIAL_ALLOCATION_PROOF } from './material-allocation-proof.port';
import {
  AdjustInventoryUseCase,
  ListRingBlankStocksUseCase,
  ReceiveGemstoneBatchUseCase,
  ReceiveRingBlankStockUseCase,
} from './stock-lot.use-cases';

describe('Inventory Use Cases', () => {
  let listRingBlankStocksUseCase: ListRingBlankStocksUseCase;
  let receiveRingBlankStockUseCase: ReceiveRingBlankStockUseCase;
  let receiveGemstoneBatchUseCase: ReceiveGemstoneBatchUseCase;
  let adjustInventoryUseCase: AdjustInventoryUseCase;
  let createCertifiedGemstoneUseCase: CreateCertifiedGemstoneUseCase;
  let listCertifiedGemstoneAvailabilityUseCase: ListCertifiedGemstoneAvailabilityUseCase;
  let holdInventoryUseCase: HoldInventoryUseCase;
  let reserveInventoryUseCase: ReserveInventoryUseCase;
  let allocateInventoryUseCase: AllocateInventoryUseCase;
  let consumeInventoryUseCase: ConsumeInventoryUseCase;
  let releaseInventoryUseCase: ReleaseInventoryUseCase;

  const mockRepository = {
    findRingBlankStocks: jest.fn(),
    receiveRingBlankStock: jest.fn(),
    findGemstoneBatches: jest.fn(),
    receiveGemstoneBatch: jest.fn(),
    findCertifiedGemstoneAvailability: jest.fn(),
    findCertifiedGemstoneByCode: jest.fn(),
    createCertifiedGemstone: jest.fn(),
    findInventoryMovements: jest.fn(),
    adjustInventory: jest.fn(),
    holdInventory: jest.fn(),
    reserveInventory: jest.fn(),
    allocateInventory: jest.fn(),
    consumeInventory: jest.fn(),
    releaseInventory: jest.fn(),
  };

  const readAllocationProof = jest.fn();

  const validUserId = '11111111-1111-4111-8111-111111111111';

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ListRingBlankStocksUseCase,
        ReceiveRingBlankStockUseCase,
        ReceiveGemstoneBatchUseCase,
        AdjustInventoryUseCase,
        CreateCertifiedGemstoneUseCase,
        ListCertifiedGemstoneAvailabilityUseCase,
        HoldInventoryUseCase,
        ReserveInventoryUseCase,
        AllocateInventoryUseCase,
        ConsumeInventoryUseCase,
        ReleaseInventoryUseCase,
        { provide: INVENTORY_REPOSITORY, useValue: mockRepository },
        {
          provide: MATERIAL_ALLOCATION_PROOF,
          useValue: { get: readAllocationProof },
        },
      ],
    }).compile();

    listRingBlankStocksUseCase = module.get<ListRingBlankStocksUseCase>(
      ListRingBlankStocksUseCase,
    );
    receiveRingBlankStockUseCase = module.get<ReceiveRingBlankStockUseCase>(
      ReceiveRingBlankStockUseCase,
    );
    receiveGemstoneBatchUseCase = module.get<ReceiveGemstoneBatchUseCase>(
      ReceiveGemstoneBatchUseCase,
    );
    adjustInventoryUseCase = module.get<AdjustInventoryUseCase>(
      AdjustInventoryUseCase,
    );
    createCertifiedGemstoneUseCase = module.get<CreateCertifiedGemstoneUseCase>(
      CreateCertifiedGemstoneUseCase,
    );
    listCertifiedGemstoneAvailabilityUseCase = module.get(
      ListCertifiedGemstoneAvailabilityUseCase,
    );
    holdInventoryUseCase =
      module.get<HoldInventoryUseCase>(HoldInventoryUseCase);
    reserveInventoryUseCase = module.get<ReserveInventoryUseCase>(
      ReserveInventoryUseCase,
    );
    allocateInventoryUseCase = module.get<AllocateInventoryUseCase>(
      AllocateInventoryUseCase,
    );
    consumeInventoryUseCase = module.get<ConsumeInventoryUseCase>(
      ConsumeInventoryUseCase,
    );
    releaseInventoryUseCase = module.get<ReleaseInventoryUseCase>(
      ReleaseInventoryUseCase,
    );
    jest.clearAllMocks();
  });

  describe('public gemstone availability', () => {
    it('returns only the fields needed to select an available gemstone', async () => {
      const expected = {
        id: 'gem-1',
        gemstoneOptionId: 'option-1',
        certificateProvider: 'GIA',
        status: 'AVAILABLE',
      };
      mockRepository.findCertifiedGemstoneAvailability.mockResolvedValue({
        items: [
          {
            ...expected,
            purchaseCost: 200,
            locationCode: 'store',
            certificateMetadataJson: { internal: true },
          },
        ],
        total: 1,
      });
      await expect(
        listCertifiedGemstoneAvailabilityUseCase.execute({}),
      ).resolves.toEqual({ items: [expected], total: 1 });
    });

    it('passes the chosen slot and returns sale pricing without internal inventory fields', async () => {
      const templateVariantId = '11111111-1111-4111-8111-111111111111';
      const item = {
        id: 'stone-1',
        gemstoneOptionId: 'gem-1',
        certificateProvider: 'GIA',
        certificateNumber: '1234',
        saleAmount: 3500000,
        priceVersionId: 'price-1',
        status: 'AVAILABLE',
      };
      mockRepository.findCertifiedGemstoneAvailability.mockResolvedValue({
        items: [{ ...item, purchaseCost: 1000000, locationCode: 'store' }],
        total: 1,
      });
      await expect(
        listCertifiedGemstoneAvailabilityUseCase.execute({
          templateVariantId,
          slotNumber: 1,
        }),
      ).resolves.toEqual({ items: [{ ...item, currency: 'VND' }], total: 1 });
      expect(
        mockRepository.findCertifiedGemstoneAvailability,
      ).toHaveBeenCalledWith(
        expect.objectContaining({ templateVariantId, slotNumber: 1 }),
      );
    });

    it('rejects non-available status before reading inventory', async () => {
      await expect(
        listCertifiedGemstoneAvailabilityUseCase.execute({
          status: 'RESERVED',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(
        mockRepository.findCertifiedGemstoneAvailability,
      ).not.toHaveBeenCalled();
    });
  });

  describe('StockLot UseCases', () => {
    it('should return paginated ring blank stock lots', async () => {
      mockRepository.findRingBlankStocks.mockResolvedValue({
        items: [
          {
            id: 'lot-1',
            stockCode: 'RB-1',
            stockType: 'RING_BLANK',
            quantityOnHand: 10,
            quantityReserved: 2,
            status: 'ACTIVE',
            updatedAt: new Date(),
          },
        ],
        total: 1,
      });

      const res = await listRingBlankStocksUseCase.execute({});
      expect(res.items).toHaveLength(1);
      expect(res.total).toBe(1);
    });

    it('should validate quantity > 0 when receiving ring blank or gemstone batch', async () => {
      await expect(
        receiveRingBlankStockUseCase.execute({
          templateVariantId: 'v-1',
          quantity: 0,
        }),
      ).rejects.toThrow(UnprocessableEntityException);

      await expect(
        receiveGemstoneBatchUseCase.execute({
          gemstoneOptionId: 'g-1',
          quantity: -1,
        }),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('should adjust inventory and map repository errors', async () => {
      await expect(
        adjustInventoryUseCase.execute({
          stockLotId: 'lot-1',
          adjustedQuantity: 0,
          reason: 'audit',
        }),
      ).rejects.toThrow(UnprocessableEntityException);

      mockRepository.adjustInventory.mockRejectedValue(
        new Error('STOCK_LOT_NOT_FOUND'),
      );
      await expect(
        adjustInventoryUseCase.execute({
          stockLotId: 'lot-1',
          adjustedQuantity: 5,
          reason: 'audit',
        }),
      ).rejects.toThrow(NotFoundException);

      mockRepository.adjustInventory.mockRejectedValue(
        new Error('STOCK_INSUFFICIENT'),
      );
      await expect(
        adjustInventoryUseCase.execute({
          stockLotId: 'lot-1',
          adjustedQuantity: -100,
          reason: 'audit',
        }),
      ).rejects.toThrow(UnprocessableEntityException);
    });
  });

  describe('CertifiedGemstone UseCases', () => {
    it('should throw ConflictException if internal code exists', async () => {
      mockRepository.findCertifiedGemstoneByCode.mockResolvedValue({
        id: 'cg-1',
      });

      await expect(
        createCertifiedGemstoneUseCase.execute({
          internalCode: 'GIA-001',
          gemstoneOptionId: 'g-1',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should create certified gemstone successfully', async () => {
      mockRepository.findCertifiedGemstoneByCode.mockResolvedValue(undefined);
      mockRepository.createCertifiedGemstone.mockResolvedValue({
        id: 'cg-1',
        internalCode: 'GIA-001',
        gemstoneOptionId: 'g-1',
        status: 'AVAILABLE',
        updatedAt: new Date(),
      });

      const res = await createCertifiedGemstoneUseCase.execute({
        internalCode: 'GIA-001',
        gemstoneOptionId: 'g-1',
      });

      expect(res.internalCode).toBe('GIA-001');
      expect(res.status).toBe('AVAILABLE');
    });
  });

  describe('Allocation UseCases', () => {
    it('should hold, reserve, allocate, consume, and release inventory', async () => {
      const baseAlloc = {
        id: 'alloc-1',
        ringItemId: 'ri-1',
        stockLotId: 'lot-1',
        quantity: 1,
        status: 'HOLD',
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      mockRepository.holdInventory.mockResolvedValue(baseAlloc);
      const held = await holdInventoryUseCase.execute({
        actor: { userId: validUserId },
        ringItemId: 'ri-1',
        stockLotId: 'lot-1',
        quantity: 1,
      });
      expect(held.status).toBe('HOLD');

      mockRepository.reserveInventory.mockResolvedValue({
        ...baseAlloc,
        status: 'RESERVED',
      });
      const reserved = await reserveInventoryUseCase.execute({
        actor: { userId: validUserId },
        allocationId: 'alloc-1',
      });
      expect(reserved.status).toBe('RESERVED');

      mockRepository.allocateInventory.mockResolvedValue({
        ...baseAlloc,
        status: 'ALLOCATED',
      });
      const attemptId = '22222222-2222-4222-8222-222222222222';
      const allocationId = '33333333-3333-4333-8333-333333333333';
      const proof = { attemptId, ringItemId: baseAlloc.ringItemId };
      readAllocationProof.mockResolvedValue(proof);
      const allocated = await allocateInventoryUseCase.execute({
        actor: { userId: validUserId },
        allocationId,
        productionAttemptId: attemptId,
      });
      expect(allocated.status).toBe('ALLOCATED');
      expect(readAllocationProof).toHaveBeenCalledWith(attemptId);
      expect(mockRepository.allocateInventory).toHaveBeenCalledWith({
        allocationId,
        productionAttemptId: attemptId,
        allocatedByUserId: validUserId,
        proof,
      });

      mockRepository.consumeInventory.mockResolvedValue({
        ...baseAlloc,
        status: 'CONSUMED',
      });
      const consumed = await consumeInventoryUseCase.execute({
        actor: { userId: validUserId },
        allocationId: 'alloc-1',
      });
      expect(consumed.status).toBe('CONSUMED');

      mockRepository.releaseInventory.mockResolvedValue({
        ...baseAlloc,
        status: 'RELEASED',
      });
      const released = await releaseInventoryUseCase.execute({
        actor: { userId: validUserId },
        allocationId: 'alloc-1',
        reason: 'cancelled',
      });
      expect(released.status).toBe('RELEASED');
    });
  });
});
