// Contract gRPC của Commerce Inventory, khớp proto/commerce/v1/inventory.proto.

import type { Observable } from 'rxjs';
import type { Metadata } from '@grpc/grpc-js';
import type { VerifiedActor } from '../common/actor';

export interface StockLotResponse {
  id: string;
  stockCode: string;
  stockType: string;
  templateVariantId?: string;
  gemstoneOptionId?: string;
  lotCode?: string;
  supplierRef?: string;
  quantityOnHand: number;
  quantityReserved: number;
  unitCost?: number;
  locationCode?: string;
  status: string;
  receivedAt?: string;
  updatedAt: string;
}

// INVEN-001: List Ring Blank Stocks
export interface ListRingBlankStocksRequest {
  templateVariantId?: string;
  status?: string;
  limit?: number;
  offset?: number;
}

export interface ListRingBlankStocksResponse {
  items: StockLotResponse[];
  total: number;
}

// INVEN-002: Receive Ring Blank Stock
export interface ReceiveRingBlankStockRequest {
  templateVariantId: string;
  lotCode?: string;
  supplierRef?: string;
  quantity: number;
  unitCost?: number;
  locationCode?: string;
  receivedAt?: string;
  performedByUserId?: string;
  requestId?: string;
}

// INVEN-003: List Gemstone Batches
export interface ListGemstoneBatchesRequest {
  gemstoneOptionId?: string;
  status?: string;
  limit?: number;
  offset?: number;
}

export interface ListGemstoneBatchesResponse {
  items: StockLotResponse[];
  total: number;
}

// INVEN-004: Receive Gemstone Batch
export interface ReceiveGemstoneBatchRequest {
  gemstoneOptionId: string;
  lotCode?: string;
  supplierRef?: string;
  quantity: number;
  unitCost?: number;
  locationCode?: string;
  receivedAt?: string;
  performedByUserId?: string;
  requestId?: string;
}

// INVEN-005 & INVEN-006: Certified Gemstones
export interface CertifiedGemstoneResponse {
  id: string;
  internalCode: string;
  gemstoneOptionId: string;
  certificateProvider?: string;
  certificateNumber?: string;
  certificateUrl?: string;
  certificateMetadataJson?: string;
  purchaseCost?: number;
  status: string;
  locationCode?: string;
  receivedAt?: string;
  updatedAt: string;
}

export interface ListCertifiedGemstoneAvailabilityRequest {
  gemstoneOptionId?: string;
  status?: string;
  limit?: number;
  offset?: number;
  templateVariantId?: string;
  slotNumber?: number;
}

export interface ListCertifiedGemstoneAvailabilityResponse {
  items: (Pick<
    CertifiedGemstoneResponse,
    | 'id'
    | 'gemstoneOptionId'
    | 'certificateProvider'
    | 'certificateNumber'
    | 'status'
  > & { saleAmount?: number; currency?: string; priceVersionId?: string })[];
  total: number;
}

export interface CreateCertifiedGemstoneRequest {
  internalCode: string;
  gemstoneOptionId: string;
  certificateProvider?: string;
  certificateNumber?: string;
  certificateUrl?: string;
  certificateMetadataJson?: string;
  purchaseCost?: number;
  locationCode?: string;
  performedByUserId?: string;
  requestId?: string;
}

// INVEN-012: Inventory Movements (Audit Ledger)
export interface InventoryMovementResponse {
  id: string;
  movementType: string;
  stockLotId?: string;
  certifiedGemstoneId?: string;
  allocationId?: string;
  ringItemId?: string;
  productionAttemptId?: string;
  quantity: number;
  unitCostSnapshot?: number;
  reason?: string;
  performedByUserId?: string;
  occurredAt: string;
  metadataJson?: string;
}

export interface ListInventoryAllocationsRequest {
  actor: VerifiedActor;
  orderId?: string;
  ringItemId?: string;
  status?: string;
  page: number;
  limit: number;
}

export interface InventoryAllocationListItem {
  id: string;
  ringItemId: string;
  orderId: string;
  /** STOCK_LOT | CERTIFIED_GEMSTONE */
  kind: string;
  stockLotId?: string;
  certifiedGemstoneId?: string;
  quantity: number;
  status: string;
  expiresAt?: string;
  productionAttemptId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ListInventoryAllocationsResponse {
  items: InventoryAllocationListItem[];
  page: number;
  limit: number;
  total: number;
}

export interface ListInventoryMovementsRequest {
  productionAttemptId?: string;
  stockLotId?: string;
  certifiedGemstoneId?: string;
  movementType?: string;
  limit?: number;
  offset?: number;
}

export interface ListInventoryMovementsResponse {
  items: InventoryMovementResponse[];
  total: number;
}

// INVEN-013: Adjust Inventory
export interface AdjustInventoryRequest {
  stockLotId: string;
  adjustedQuantity: number;
  reason: string;
  metadataJson?: string;
  performedByUserId?: string;
  requestId?: string;
  expectedQuantity?: number;
  expectedStatus?: string;
}

// -----------------------------------------------------------------------------
// Inventory Allocations & Stock Lifecycle (INVEN-007..011)
// -----------------------------------------------------------------------------

export interface AllocationResponse {
  id: string;
  ringItemId: string;
  productionAttemptId?: string;
  stockLotId?: string;
  certifiedGemstoneId?: string;
  quantity: number;
  status: string;
  expiresAt?: string;
  allocatedByUserId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface HoldInventoryRequest {
  actor: VerifiedActor;
  ringItemId: string;
  stockLotId?: string;
  certifiedGemstoneId?: string;
  quantity?: number;
  ttlMinutes?: number;
}

export interface ReserveInventoryRequest {
  actor: VerifiedActor;
  allocationId: string;
}

export interface AllocateInventoryRequest {
  actor: VerifiedActor;
  allocationId: string;
  productionAttemptId: string;
}

export interface ConsumeInventoryRequest {
  actor: VerifiedActor;
  allocationId: string;
}

export interface ReleaseInventoryRequest {
  actor: VerifiedActor;
  allocationId: string;
  reason?: string;
}

export interface ExtendCertifiedGemstoneReservationRequest {
  actor: VerifiedActor;
  allocationId: string;
  requestedExpiresAt: string;
  expectedExpiresAt: string;
  reason: string;
}

export interface ExtendCertifiedGemstoneReservationResponse {
  allocation: AllocationResponse;
  maximumExpiresAt: string;
}

export interface PreviewProductionMaterialsRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
}

export interface ProductionMaterialPreviewLot {
  stockLotId: string;
  stockCode: string;
  kind: string;
  quantity: number;
}

export interface ProductionMaterialShortage {
  kind: string;
  referenceId: string;
  missing: number;
}

/** G08.1a. Read-only preview of the lots that allocation would pick now. */
export interface ProductionMaterialPreview {
  lots: ProductionMaterialPreviewLot[];
  certifiedGemstoneIds: string[];
  shortages: ProductionMaterialShortage[];
  certifiedReady: boolean;
}

export interface InventoryServiceClient {
  extendCertifiedGemstoneReservation(
    request: ExtendCertifiedGemstoneReservationRequest,
    metadata?: Metadata,
  ): Observable<ExtendCertifiedGemstoneReservationResponse>;
  previewProductionMaterials(
    request: PreviewProductionMaterialsRequest,
    metadata?: Metadata,
  ): Observable<ProductionMaterialPreview>;
  allocateProductionMaterials(
    request: AllocateProductionMaterialsRequest,
    metadata?: Metadata,
  ): Observable<ProductionMaterialAllocations>;
  consumeProductionMaterials(
    request: ConsumeProductionMaterialsRequest,
    metadata?: Metadata,
  ): Observable<ProductionMaterialAllocations>;
  writeOffProductionMaterials(
    request: WriteOffProductionMaterialsRequest,
    metadata?: Metadata,
  ): Observable<WriteOffProductionMaterialsResponse>;
  /** Plan C J-01. Read-only: allocations and consumption of one production attempt. */
  listProductionAttemptMaterials(
    request: ListProductionAttemptMaterialsRequest,
    metadata?: Metadata,
  ): Observable<ListProductionAttemptMaterialsResponse>;
  listRingBlankStocks(
    request: ListRingBlankStocksRequest,
    metadata?: Metadata,
  ): Observable<ListRingBlankStocksResponse>;

  receiveRingBlankStock(
    request: ReceiveRingBlankStockRequest,
    metadata?: Metadata,
  ): Observable<StockLotResponse>;

  listGemstoneBatches(
    request: ListGemstoneBatchesRequest,
    metadata?: Metadata,
  ): Observable<ListGemstoneBatchesResponse>;

  receiveGemstoneBatch(
    request: ReceiveGemstoneBatchRequest,
    metadata?: Metadata,
  ): Observable<StockLotResponse>;

  listCertifiedGemstoneAvailability(
    request: ListCertifiedGemstoneAvailabilityRequest,
    metadata?: Metadata,
  ): Observable<ListCertifiedGemstoneAvailabilityResponse>;

  createCertifiedGemstone(
    request: CreateCertifiedGemstoneRequest,
    metadata?: Metadata,
  ): Observable<CertifiedGemstoneResponse>;

  listInventoryMovements(
    request: ListInventoryMovementsRequest,
    metadata?: Metadata,
  ): Observable<ListInventoryMovementsResponse>;

  listInventoryAllocations(
    request: ListInventoryAllocationsRequest,
    metadata?: Metadata,
  ): Observable<ListInventoryAllocationsResponse>;

  adjustInventory(
    request: AdjustInventoryRequest,
    metadata?: Metadata,
  ): Observable<StockLotResponse>;

  holdInventory(
    request: HoldInventoryRequest,
    metadata?: Metadata,
  ): Observable<AllocationResponse>;

  reserveInventory(
    request: ReserveInventoryRequest,
    metadata?: Metadata,
  ): Observable<AllocationResponse>;

  allocateInventory(
    request: AllocateInventoryRequest,
    metadata?: Metadata,
  ): Observable<AllocationResponse>;

  consumeInventory(
    request: ConsumeInventoryRequest,
    metadata?: Metadata,
  ): Observable<AllocationResponse>;

  releaseInventory(
    request: ReleaseInventoryRequest,
    metadata?: Metadata,
  ): Observable<AllocationResponse>;
}

export interface AllocateProductionMaterialsRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
  attemptId: string;
  lockId: string;
  postScrap?: PostScrapAllocation;
  readonly claimId?: string;
  readonly expectedPlanFingerprint?: string;
}

export const CERTIFIED_STONE_RECOVERY_ACTIONS = [
  'REUSE_ORIGINAL',
  'REPLACE_EQUIVALENT',
] as const;

export interface CertifiedStoneDecision {
  sourceAllocationId: string;
  action: (typeof CERTIFIED_STONE_RECOVERY_ACTIONS)[number];
  inspectionNote: string;
  certificateNumber: string;
  replacementGemstoneId?: string;
}

export interface PostScrapAllocation {
  exceptionId: string;
  sourceAttemptId: string;
  finalConfirmationId: string;
  writeOffs: ProductionWriteOffMovement[];
  certifiedStoneDecisions?: CertifiedStoneDecision[];
}

export interface ConsumeProductionMaterialsRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  attemptId: string;
  allocationIds: string[];
  readonly claimId?: string;
}

export interface ProductionWriteOffItem {
  allocationId: string;
  quantity: number;
}

export interface ProductionWriteOffMovement extends ProductionWriteOffItem {
  movementId: string;
}

export interface WriteOffProductionMaterialsRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  ringItemVersionId: string;
  finalConfirmationId: string;
  attemptId: string;
  qcResultId: string;
  reason: string;
  evidenceNote: string;
  materials: ProductionWriteOffItem[];
  readonly claimId?: string;
}

export interface WriteOffProductionMaterialsResponse {
  attemptId: string;
  qcResultId: string;
  writeOffs: ProductionWriteOffMovement[];
}

export interface ProductionMaterialAllocation {
  allocationId: string;
  kind: string;
  quantity: number;
  certifiedGemstoneId?: string;
  certifiedStone?: CertifiedStoneAllocationProof;
}

export interface ReplacementCertificate {
  gemstoneSlotId: string;
  lockedCertificateProvider: string;
  lockedCertificateNumber: string;
  certificateProvider: string;
  certificateNumber: string;
}

export interface CertifiedStoneAllocationProof extends ReplacementCertificate {
  sourceAllocationId: string;
  lockedGemstoneId: string;
  certifiedGemstoneId: string;
}

export interface ProductionMaterialAllocations {
  allocations: ProductionMaterialAllocation[];
}

/** Plan C J-01. Read-only: the allocations of one production attempt (no stock levels or costs). */
export interface ListProductionAttemptMaterialsRequest {
  actor: VerifiedActor;
  orderId: string;
  ringItemId: string;
  attemptId: string;
}

export interface ProductionAttemptMaterial extends MaterialIdentity {
  allocationId: string;
  /** RING_BLANK | GEMSTONE | CERTIFIED_GEMSTONE */
  kind: string;
  quantity: number;
  /** Allocation status: ALLOCATED | CONSUMED | RELEASED. */
  status: string;
  certifiedGemstoneId?: string;
  gemstoneOptionId?: string;
  /** Sum of the CONSUME movements of this allocation for the attempt. */
  consumedQuantity: number;
  allocatedAt: string;
  /** J-BE-04: always PIECE (whole blanks and stones). */
  quantityUnit: MaterialQuantityUnit;
}

export const MATERIAL_QUANTITY_UNITS = ['PIECE'] as const;
export type MaterialQuantityUnit = (typeof MATERIAL_QUANTITY_UNITS)[number];

/** J-BE-04: business identification of an allocated material; never costs or stock levels. */
export interface MaterialIdentity {
  /** Blank: "<template> - <material>"; gemstone: the gemstone option name. */
  displayName?: string;
  /** Blank: material and standard size; gemstone: type, shape, size and grades. */
  specification?: string;
  /** Stock lot code, or the internal code of a certified stone. */
  stockCode?: string;
  /** Certified stone only. */
  certificateProvider?: string;
  certificateNumber?: string;
}

export interface ListProductionAttemptMaterialsResponse {
  materials: ProductionAttemptMaterial[];
}

export interface InventoryServiceHandler {
  extendCertifiedGemstoneReservation(
    request: ExtendCertifiedGemstoneReservationRequest,
  ): Promise<ExtendCertifiedGemstoneReservationResponse>;
  previewProductionMaterials(
    request: PreviewProductionMaterialsRequest,
  ): Promise<ProductionMaterialPreview>;
  allocateProductionMaterials(
    request: AllocateProductionMaterialsRequest,
  ): Promise<ProductionMaterialAllocations>;
  consumeProductionMaterials(
    request: ConsumeProductionMaterialsRequest,
  ): Promise<ProductionMaterialAllocations>;
  writeOffProductionMaterials(
    request: WriteOffProductionMaterialsRequest,
  ): Promise<WriteOffProductionMaterialsResponse>;
  listProductionAttemptMaterials(
    request: ListProductionAttemptMaterialsRequest,
  ): Promise<ListProductionAttemptMaterialsResponse>;
  listRingBlankStocks(
    request: ListRingBlankStocksRequest,
  ): Promise<ListRingBlankStocksResponse>;

  receiveRingBlankStock(
    request: ReceiveRingBlankStockRequest,
  ): Promise<StockLotResponse>;

  listGemstoneBatches(
    request: ListGemstoneBatchesRequest,
  ): Promise<ListGemstoneBatchesResponse>;

  receiveGemstoneBatch(
    request: ReceiveGemstoneBatchRequest,
  ): Promise<StockLotResponse>;

  listCertifiedGemstoneAvailability(
    request: ListCertifiedGemstoneAvailabilityRequest,
  ): Promise<ListCertifiedGemstoneAvailabilityResponse>;

  createCertifiedGemstone(
    request: CreateCertifiedGemstoneRequest,
  ): Promise<CertifiedGemstoneResponse>;

  listInventoryMovements(
    request: ListInventoryMovementsRequest,
  ): Promise<ListInventoryMovementsResponse>;

  listInventoryAllocations(
    request: ListInventoryAllocationsRequest,
  ): Promise<ListInventoryAllocationsResponse>;

  adjustInventory(request: AdjustInventoryRequest): Promise<StockLotResponse>;

  holdInventory(request: HoldInventoryRequest): Promise<AllocationResponse>;
  reserveInventory(
    request: ReserveInventoryRequest,
  ): Promise<AllocationResponse>;
  allocateInventory(
    request: AllocateInventoryRequest,
  ): Promise<AllocationResponse>;
  consumeInventory(
    request: ConsumeInventoryRequest,
  ): Promise<AllocationResponse>;
  releaseInventory(
    request: ReleaseInventoryRequest,
  ): Promise<AllocationResponse>;
}
