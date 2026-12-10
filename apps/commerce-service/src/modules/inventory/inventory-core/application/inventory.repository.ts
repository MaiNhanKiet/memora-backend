import type { MaterialAllocationProof } from '@app/contracts';
import type {
  AllocateProductionMaterialsRequest,
  PreviewProductionMaterialsRequest,
  ProductionMaterialPreview,
  ClaimCertifiedStoneDecision,
  ConsumeProductionMaterialsRequest,
  ListProductionAttemptMaterialsRequest,
  ProductionAttemptMaterial,
  ProductionMaterialAllocations,
  WriteOffProductionMaterialsRequest,
  WriteOffProductionMaterialsResponse,
} from '@app/contracts';

export const INVENTORY_REPOSITORY = Symbol('INVENTORY_REPOSITORY');

/** Variants with an available blank and stone options with available stock (read only). */
export interface AvailableStock {
  readonly variantIds: ReadonlySet<string>;
  readonly gemstoneOptionIds: ReadonlySet<string>;
}

export interface StockLotRecord {
  readonly id: string;
  readonly stockCode: string;
  readonly stockType: string;
  readonly templateVariantId?: string;
  readonly gemstoneOptionId?: string;
  readonly lotCode?: string;
  readonly supplierRef?: string;
  readonly quantityOnHand: number;
  readonly quantityReserved: number;
  readonly unitCost?: number;
  readonly locationCode?: string;
  readonly status: string;
  readonly receivedAt?: Date;
  readonly updatedAt: Date;
}

export interface CertifiedGemstoneRecord {
  readonly id: string;
  readonly internalCode: string;
  readonly gemstoneOptionId: string;
  readonly certificateProvider?: string;
  readonly certificateNumber?: string;
  readonly certificateUrl?: string;
  readonly certificateMetadataJson?: unknown;
  readonly purchaseCost?: number;
  readonly status: string;
  readonly locationCode?: string;
  readonly receivedAt?: Date;
  readonly updatedAt: Date;
}

export interface InventoryMovementRecord {
  readonly id: string;
  readonly movementType: string;
  readonly stockLotId?: string;
  readonly certifiedGemstoneId?: string;
  readonly allocationId?: string;
  readonly ringItemId?: string;
  readonly productionAttemptId?: string;
  readonly quantity: number;
  readonly unitCostSnapshot?: number;
  readonly reason?: string;
  readonly performedByUserId?: string;
  readonly occurredAt: Date;
  readonly metadataJson?: unknown;
}

export interface AllocationRecord {
  readonly id: string;
  readonly ringItemId: string;
  readonly productionAttemptId?: string;
  readonly stockLotId?: string;
  readonly certifiedGemstoneId?: string;
  readonly quantity: number;
  readonly status: string;
  readonly expiresAt?: Date;
  readonly allocatedByUserId?: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface AllocationListFilter {
  readonly orderId?: string;
  readonly ringItemId?: string;
  readonly status?: string;
  readonly limit: number;
  readonly offset: number;
}

export interface AllocationListRecord extends AllocationRecord {
  readonly orderId: string;
}

export interface InventoryRepository {
  /**
   * Stock snapshot for the consultation chat (D-AI-02 phase 2); never holds anything. Available
   * = an ACTIVE lot with on hand > reserved, or an AVAILABLE certified stone.
   */
  findAvailableStock(input: {
    variantIds: string[];
    gemstoneOptionIds: string[];
  }): Promise<AvailableStock>;

  /** Read-only twin of `allocateProductionMaterials` for a new original Work Order. */
  previewProductionMaterials(
    request: PreviewProductionMaterialsRequest,
  ): Promise<ProductionMaterialPreview>;
  allocateProductionMaterials(
    request: AllocateProductionMaterialsRequest,
    actorId: string,
    certifiedClaimRecovery?: readonly ClaimCertifiedStoneDecision[],
  ): Promise<ProductionMaterialAllocations>;
  consumeProductionMaterials(
    request: ConsumeProductionMaterialsRequest,
    actorId: string,
  ): Promise<ProductionMaterialAllocations>;
  writeOffProductionMaterials(
    request: WriteOffProductionMaterialsRequest,
    actorId: string,
  ): Promise<WriteOffProductionMaterialsResponse>;
  /**
   * Plan C J-01. Read-only: allocations of the attempt for this order ring, with what was
   * consumed. Never stock levels, lots or costs.
   */
  findProductionAttemptMaterials(
    request: Omit<ListProductionAttemptMaterialsRequest, 'actor'>,
  ): Promise<ProductionAttemptMaterial[]>;
  findRingBlankStocks(filter: {
    templateVariantId?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ items: StockLotRecord[]; total: number }>;

  receiveRingBlankStock(params: {
    requestId?: string;
    templateVariantId: string;
    lotCode?: string;
    supplierRef?: string;
    quantity: number;
    unitCost?: number;
    locationCode?: string;
    receivedAt?: Date;
    performedByUserId?: string;
  }): Promise<StockLotRecord>;

  findGemstoneBatches(filter: {
    gemstoneOptionId?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ items: StockLotRecord[]; total: number }>;

  receiveGemstoneBatch(params: {
    requestId?: string;
    gemstoneOptionId: string;
    lotCode?: string;
    supplierRef?: string;
    quantity: number;
    unitCost?: number;
    locationCode?: string;
    receivedAt?: Date;
    performedByUserId?: string;
  }): Promise<StockLotRecord>;

  findCertifiedGemstoneAvailability(filter: {
    gemstoneOptionId?: string;
    templateVariantId?: string;
    slotNumber?: number;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{
    items: (CertifiedGemstoneRecord & {
      saleAmount?: number;
      priceVersionId?: string;
    })[];
    total: number;
  }>;

  findCertifiedGemstoneByCode(
    internalCode: string,
  ): Promise<CertifiedGemstoneRecord | undefined>;

  findCertifiedGemstoneForRequest(
    requestId: string,
    expected: {
      internalCode: string;
      gemstoneOptionId: string;
      certificateProvider?: string;
      certificateNumber?: string;
      certificateUrl?: string;
      purchaseCost?: number;
      locationCode?: string;
    },
  ): Promise<CertifiedGemstoneRecord | undefined>;

  createCertifiedGemstone(params: {
    requestId?: string;
    internalCode: string;
    gemstoneOptionId: string;
    certificateProvider?: string;
    certificateNumber?: string;
    certificateUrl?: string;
    certificateMetadataJson?: Record<string, unknown>;
    purchaseCost?: number;
    locationCode?: string;
    performedByUserId?: string;
  }): Promise<CertifiedGemstoneRecord>;

  findAllocations(
    filter: AllocationListFilter,
  ): Promise<{ items: AllocationListRecord[]; total: number }>;

  findInventoryMovements(filter: {
    productionAttemptId?: string;
    stockLotId?: string;
    certifiedGemstoneId?: string;
    movementType?: string;
    limit: number;
    offset: number;
  }): Promise<{ items: InventoryMovementRecord[]; total: number }>;

  adjustInventory(params: {
    requestId?: string;
    expectedQuantity?: number;
    expectedStatus?: string;
    stockLotId: string;
    adjustedQuantity: number;
    reason: string;
    metadataJson?: Record<string, unknown>;
    performedByUserId?: string;
  }): Promise<StockLotRecord>;

  holdInventory(params: {
    ringItemId: string;
    stockLotId?: string;
    certifiedGemstoneId?: string;
    quantity: number;
    expiresAt: Date;
    allocatedByUserId: string;
  }): Promise<AllocationRecord>;

  reserveInventory(params: {
    allocationId: string;
    allocatedByUserId: string;
  }): Promise<AllocationRecord>;

  extendCertifiedReservation(input: {
    allocationId: string;
    requestedAt: Date;
    expectedAt: Date;
    reason: string;
    actorId: string;
  }): Promise<{ allocation: AllocationRecord; maximumExpiresAt: Date }>;

  allocateInventory(params: {
    proof: MaterialAllocationProof;
    allocationId: string;
    productionAttemptId: string;
    allocatedByUserId: string;
  }): Promise<AllocationRecord>;

  consumeInventory(params: {
    allocationId: string;
    allocatedByUserId: string;
  }): Promise<AllocationRecord>;

  releaseInventory(params: {
    allocationId: string;
    reason?: string;
    allocatedByUserId: string;
  }): Promise<AllocationRecord>;
}
