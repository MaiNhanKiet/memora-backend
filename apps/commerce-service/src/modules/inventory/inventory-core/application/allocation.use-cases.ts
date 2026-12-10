import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  isValidPagination,
  parseVerifiedActor,
  requireUserActor,
} from '@app/common';
import { isISO8601, isUUID } from 'class-validator';
import {
  MATERIAL_ALLOCATION_PROOF,
  type MaterialAllocationProofReader,
} from './material-allocation-proof.port';
import { CERTIFIED_STONE_RECOVERY_ACTIONS } from '@app/contracts';
import type {
  AllocateProductionMaterialsRequest,
  PreviewProductionMaterialsRequest,
  ConsumeProductionMaterialsRequest,
  ListProductionAttemptMaterialsRequest,
  ListProductionAttemptMaterialsResponse,
  WriteOffProductionMaterialsRequest,
  AllocateInventoryRequest,
  AllocationResponse,
  ConsumeInventoryRequest,
  HoldInventoryRequest,
  ReleaseInventoryRequest,
  ReserveInventoryRequest,
  ExtendCertifiedGemstoneReservationRequest,
  ListInventoryAllocationsRequest,
  ListInventoryAllocationsResponse,
  ExtendCertifiedGemstoneReservationResponse,
} from '@app/contracts';
import { toAllocationResponse } from './inventory.mapper';
import {
  INVENTORY_REPOSITORY,
  type InventoryRepository,
} from './inventory.repository';

import {
  CLAIM_MATERIAL_CONTEXT,
  type ClaimMaterialContext,
} from './claim-material-context.port';

@Injectable()
export class ProductionMaterialsUseCases {
  constructor(
    @Inject(INVENTORY_REPOSITORY)
    private readonly inventory: InventoryRepository,
    @Inject(CLAIM_MATERIAL_CONTEXT)
    private readonly claimMaterial: ClaimMaterialContext,
  ) {}

  async allocate(request: AllocateProductionMaterialsRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    if (
      ![
        request.orderId,
        request.ringItemId,
        request.ringItemVersionId,
        request.attemptId,
        request.lockId,
      ].every((id) => isUUID(id))
    ) {
      throw new BadRequestException('Invalid production material allocation');
    }
    const recovery = request.postScrap;
    const expected = request.expectedPlanFingerprint;
    if (
      expected !== undefined &&
      (!/^[0-9a-f]{16}$/.test(expected) ||
        recovery ||
        request.claimId !== undefined)
    ) {
      throw new BadRequestException(
        'Invalid expected production material plan',
      );
    }
    if (recovery) {
      const stones = recovery.certifiedStoneDecisions ?? [];
      if (
        ![
          recovery.exceptionId,
          recovery.sourceAttemptId,
          recovery.finalConfirmationId,
        ].every((id) => isUUID(id)) ||
        recovery.sourceAttemptId === request.attemptId ||
        !recovery.writeOffs?.length ||
        recovery.writeOffs.some(
          ({ movementId, allocationId, quantity }) =>
            !isUUID(movementId) ||
            !isUUID(allocationId) ||
            !Number.isInteger(quantity) ||
            quantity < 1,
        ) ||
        new Set(recovery.writeOffs.map(({ allocationId }) => allocationId))
          .size !== recovery.writeOffs.length ||
        new Set(stones.map(({ sourceAllocationId }) => sourceAllocationId))
          .size !== stones.length ||
        stones.some(
          (stone) =>
            !isUUID(stone.sourceAllocationId) ||
            !CERTIFIED_STONE_RECOVERY_ACTIONS.includes(stone.action) ||
            !stone.inspectionNote?.trim() ||
            stone.inspectionNote.length > 1000 ||
            !stone.certificateNumber?.trim() ||
            stone.certificateNumber.length > 150 ||
            (stone.action === 'REPLACE_EQUIVALENT'
              ? !isUUID(stone.replacementGemstoneId)
              : stone.replacementGemstoneId !== undefined),
        )
      ) {
        throw new BadRequestException('Invalid post-scrap material allocation');
      }
    }
    if (request.claimId !== undefined) {
      if (!isUUID(request.claimId) || request.postScrap)
        throw new BadRequestException('Invalid claim material scope');
      const context = await this.claimMaterial.verify(
        { ...request, claimId: request.claimId },
        true,
      );
      return this.inventory.allocateProductionMaterials(
        request,
        actor.userId,
        context.certifiedStoneDecisions,
      );
    }
    return this.inventory.allocateProductionMaterials(request, actor.userId);
  }

  /** G08.1a. Read-only: nothing is reserved or written. */
  preview(request: PreviewProductionMaterialsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    if (
      ![request.orderId, request.ringItemId, request.ringItemVersionId].every(
        (id) => isUUID(id),
      )
    ) {
      throw new BadRequestException('Invalid production material preview');
    }
    return this.inventory.previewProductionMaterials(request);
  }

  /**
   * Plan C J-01. Read-only: the allocations of one production attempt of the order ring and what
   * was consumed. Operations scopes the caller to the assigned Work Order before it asks.
   */
  async listAttemptMaterials(
    request: ListProductionAttemptMaterialsRequest,
  ): Promise<ListProductionAttemptMaterialsResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    if (
      ![request.orderId, request.ringItemId, request.attemptId].every((id) =>
        isUUID(id),
      )
    ) {
      throw new BadRequestException(
        'Invalid production attempt material scope',
      );
    }
    return {
      materials: await this.inventory.findProductionAttemptMaterials({
        orderId: request.orderId.toLowerCase(),
        ringItemId: request.ringItemId.toLowerCase(),
        attemptId: request.attemptId.toLowerCase(),
      }),
    };
  }

  async consume(request: ConsumeProductionMaterialsRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    if (
      !request.allocationIds?.length ||
      new Set(request.allocationIds).size !== request.allocationIds.length ||
      ![
        request.orderId,
        request.ringItemId,
        request.attemptId,
        ...request.allocationIds,
      ].every((id) => isUUID(id))
    ) {
      throw new BadRequestException('Invalid production material consumption');
    }
    if (request.claimId !== undefined) {
      if (!isUUID(request.claimId))
        throw new BadRequestException('Invalid claim material scope');
      await this.claimMaterial.verify(
        { ...request, claimId: request.claimId },
        false,
      );
    }
    return this.inventory.consumeProductionMaterials(request, actor.userId);
  }

  async writeOff(request: WriteOffProductionMaterialsRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    const reason = request.reason?.trim();
    const evidenceNote = request.evidenceNote?.trim();
    if (
      !reason ||
      reason.length > 1000 ||
      !evidenceNote ||
      evidenceNote.length > 1000 ||
      ![
        request.orderId,
        request.ringItemId,
        request.ringItemVersionId,
        request.finalConfirmationId,
        request.attemptId,
        request.qcResultId,
      ].every((id) => isUUID(id)) ||
      !request.materials?.length ||
      request.materials.some(
        (item) =>
          !isUUID(item.allocationId) ||
          !Number.isInteger(item.quantity) ||
          item.quantity <= 0 ||
          item.quantity > 2147483647,
      )
    ) {
      throw new BadRequestException('Invalid production write-off');
    }
    const materials = request.materials
      .map((item) => ({
        allocationId: item.allocationId.toLowerCase(),
        quantity: item.quantity,
      }))
      .sort((a, b) => a.allocationId.localeCompare(b.allocationId));
    if (
      new Set(materials.map((item) => item.allocationId)).size !==
      materials.length
    ) {
      throw new BadRequestException('Duplicate write-off allocation');
    }
    if (request.claimId !== undefined) {
      if (!isUUID(request.claimId))
        throw new BadRequestException('Invalid claim material scope');
      await this.claimMaterial.verifyScrap({
        ...request,
        claimId: request.claimId,
      });
    }
    return this.inventory.writeOffProductionMaterials(
      {
        ...request,
        qcResultId: request.qcResultId.toLowerCase(),
        attemptId: request.attemptId.toLowerCase(),
        reason,
        evidenceNote,
        materials,
      },
      actor.userId,
    );
  }
}

function mapAllocationTransitionError(
  error: unknown,
  invalidStatusMessage: string,
): never {
  if (error instanceof Error) {
    if (error.message === 'ALLOCATION_NOT_FOUND') {
      throw new NotFoundException(error.message);
    }
    if (error.message === 'INVALID_ALLOCATION_STATUS') {
      throw new BadRequestException(invalidStatusMessage);
    }
  }
  throw error;
}

@Injectable()
export class HoldInventoryUseCase {
  constructor(
    @Inject(INVENTORY_REPOSITORY)
    private readonly repository: InventoryRepository,
  ) {}

  async execute(request: HoldInventoryRequest): Promise<AllocationResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    if (!request.stockLotId && !request.certifiedGemstoneId) {
      throw new BadRequestException(
        'Either stockLotId or certifiedGemstoneId must be provided',
      );
    }

    const quantity =
      request.quantity && request.quantity > 0 ? request.quantity : 1;
    const ttlMinutes =
      request.ttlMinutes && request.ttlMinutes > 0 ? request.ttlMinutes : 60;
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    try {
      const created = await this.repository.holdInventory({
        ringItemId: request.ringItemId,
        stockLotId: request.stockLotId,
        certifiedGemstoneId: request.certifiedGemstoneId,
        quantity,
        expiresAt,
        allocatedByUserId: actor.userId,
      });

      return toAllocationResponse(created);
    } catch (error) {
      if (error instanceof Error) {
        if (error.message === 'INVALID_CERTIFIED_ALLOCATION') {
          throw new BadRequestException(
            'An exact gemstone requires quantity 1 and cannot use a stock lot',
          );
        }
        if (
          error.message === 'STOCK_LOT_NOT_FOUND' ||
          error.message === 'CERTIFIED_GEMSTONE_NOT_FOUND'
        ) {
          throw new NotFoundException(error.message);
        }
        if (
          error.message === 'STOCK_INSUFFICIENT' ||
          error.message === 'GEMSTONE_NOT_AVAILABLE'
        ) {
          throw new ConflictException(error.message);
        }
      }
      throw error;
    }
  }
}

@Injectable()
export class ReserveInventoryUseCase {
  constructor(
    @Inject(INVENTORY_REPOSITORY)
    private readonly repository: InventoryRepository,
  ) {}

  async execute(request: ReserveInventoryRequest): Promise<AllocationResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));

    try {
      const updated = await this.repository.reserveInventory({
        allocationId: request.allocationId,
        allocatedByUserId: actor.userId,
      });

      return toAllocationResponse(updated);
    } catch (error) {
      mapAllocationTransitionError(
        error,
        'Allocation can only be reserved from HOLD status',
      );
    }
  }
}

@Injectable()
export class AllocateInventoryUseCase {
  constructor(
    @Inject(INVENTORY_REPOSITORY)
    private readonly repository: InventoryRepository,
    @Inject(MATERIAL_ALLOCATION_PROOF)
    private readonly proofs: MaterialAllocationProofReader,
  ) {}

  async execute(
    request: AllocateInventoryRequest,
  ): Promise<AllocationResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    if (!isUUID(request.productionAttemptId) || !isUUID(request.allocationId)) {
      throw new BadRequestException('productionAttemptId is required');
    }

    try {
      const proof = await this.proofs.get(request.productionAttemptId);
      const updated = await this.repository.allocateInventory({
        proof,
        allocationId: request.allocationId,
        productionAttemptId: request.productionAttemptId,
        allocatedByUserId: actor.userId,
      });

      return toAllocationResponse(updated);
    } catch (error) {
      mapAllocationTransitionError(
        error,
        'Allocation must be in HOLD or RESERVED status to allocate',
      );
    }
  }
}

@Injectable()
export class ConsumeInventoryUseCase {
  constructor(
    @Inject(INVENTORY_REPOSITORY)
    private readonly repository: InventoryRepository,
  ) {}

  async execute(request: ConsumeInventoryRequest): Promise<AllocationResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));

    try {
      const updated = await this.repository.consumeInventory({
        allocationId: request.allocationId,
        allocatedByUserId: actor.userId,
      });

      return toAllocationResponse(updated);
    } catch (error) {
      mapAllocationTransitionError(
        error,
        'Allocation must be in ALLOCATED status to consume',
      );
    }
  }
}

@Injectable()
export class ReleaseInventoryUseCase {
  constructor(
    @Inject(INVENTORY_REPOSITORY)
    private readonly repository: InventoryRepository,
  ) {}

  async execute(request: ReleaseInventoryRequest): Promise<AllocationResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));

    try {
      const updated = await this.repository.releaseInventory({
        allocationId: request.allocationId,
        reason: request.reason,
        allocatedByUserId: actor.userId,
      });

      return toAllocationResponse(updated);
    } catch (error) {
      mapAllocationTransitionError(
        error,
        'Cannot release already consumed or released allocation',
      );
    }
  }
}

@Injectable()
export class ListInventoryAllocationsUseCase {
  constructor(
    @Inject(INVENTORY_REPOSITORY)
    private readonly repository: InventoryRepository,
  ) {}

  async execute(
    request: ListInventoryAllocationsRequest,
  ): Promise<ListInventoryAllocationsResponse> {
    requireUserActor(parseVerifiedActor(request.actor));
    const { orderId, ringItemId, status } = request;
    if (!orderId && !ringItemId)
      throw new BadRequestException('orderId or ringItemId is required');
    if (
      (orderId !== undefined && !isUUID(orderId)) ||
      (ringItemId !== undefined && !isUUID(ringItemId)) ||
      (status !== undefined &&
        !['HOLD', 'RESERVED', 'ALLOCATED', 'CONSUMED', 'RELEASED'].includes(
          status,
        )) ||
      !isValidPagination(request.page, request.limit)
    )
      throw new BadRequestException('Invalid allocation filter');
    const { items, total } = await this.repository.findAllocations({
      orderId: orderId?.toLowerCase(),
      ringItemId: ringItemId?.toLowerCase(),
      status,
      limit: request.limit,
      offset: (request.page - 1) * request.limit,
    });
    return {
      items: items.map((allocation) => ({
        id: allocation.id,
        ringItemId: allocation.ringItemId,
        orderId: allocation.orderId,
        kind: allocation.certifiedGemstoneId
          ? 'CERTIFIED_GEMSTONE'
          : 'STOCK_LOT',
        stockLotId: allocation.stockLotId,
        certifiedGemstoneId: allocation.certifiedGemstoneId,
        quantity: allocation.quantity,
        status: allocation.status,
        expiresAt: allocation.expiresAt?.toISOString(),
        productionAttemptId: allocation.productionAttemptId,
        createdAt: allocation.createdAt.toISOString(),
        updatedAt: allocation.updatedAt.toISOString(),
      })),
      page: request.page,
      limit: request.limit,
      total,
    };
  }
}

@Injectable()
export class ExtendCertifiedGemstoneReservationUseCase {
  constructor(
    @Inject(INVENTORY_REPOSITORY)
    private readonly repository: InventoryRepository,
  ) {}

  async execute(
    request: ExtendCertifiedGemstoneReservationRequest,
  ): Promise<ExtendCertifiedGemstoneReservationResponse> {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    const reason = request.reason?.trim();
    const validTimestamp = (value: string) =>
      isISO8601(value, { strict: true }) && /(?:Z|[+-]\d\d:\d\d)$/.test(value);
    if (
      !isUUID(request.allocationId) ||
      !reason ||
      reason.length > 1000 ||
      !validTimestamp(request.expectedExpiresAt) ||
      !validTimestamp(request.requestedExpiresAt)
    ) {
      throw new BadRequestException(
        'Invalid certified gemstone reservation extension',
      );
    }
    const result = await this.repository.extendCertifiedReservation({
      allocationId: request.allocationId,
      requestedAt: new Date(request.requestedExpiresAt),
      expectedAt: new Date(request.expectedExpiresAt),
      actorId: actor.userId,
      reason,
    });
    return {
      allocation: toAllocationResponse(result.allocation),
      maximumExpiresAt: result.maximumExpiresAt.toISOString(),
    };
  }
}
