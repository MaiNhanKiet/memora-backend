import { wakeOrderPaymentForStone } from '../../../shared/order-payment-scheduling/infrastructure/prisma-order-payment-schedule';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { computePlanFingerprint } from '@app/common';
import type {
  AllocateProductionMaterialsRequest,
  PreviewProductionMaterialsRequest,
  ProductionMaterialPreview,
  MaterialAllocationProof,
  CertifiedStoneAllocationProof,
  PostScrapAllocation,
  ClaimCertifiedStoneDecision,
  ConsumeProductionMaterialsRequest,
  ListProductionAttemptMaterialsRequest,
  MaterialIdentity,
  ProductionAttemptMaterial,
  WriteOffProductionMaterialsRequest,
  WriteOffProductionMaterialsResponse,
  ProductionMaterialAllocation,
  ProductionMaterialAllocations,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/legacy/client';
import type {
  allocations,
  certified_gemstones,
  inventory_movements,
  ring_item_version_gemstones,
  stock_lots,
} from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { findActiveCertifiedGemstonePriceVersions } from '../../../shared/pricing/infrastructure/active-prices';
import type {
  AllocationListFilter,
  AllocationListRecord,
  AllocationRecord,
  CertifiedGemstoneRecord,
  InventoryMovementRecord,
  InventoryRepository,
  StockLotRecord,
  AvailableStock,
} from '../application/inventory.repository';

import {
  availableCertifiedGemstones,
  lockAllocationGemstone,
  lockCertifiedGemstones,
  recordCertifiedRelease,
  restoreCertifiedAvailability,
  setCertifiedGemstoneAssignments,
} from './prisma-certified-gemstone-allocations';
import {
  lockAllocationStockLot,
  lockStockLots,
  releaseStockLotAllocation,
} from './prisma-stock-lot-allocations';

const STONE_RECOVERY_SOURCE = 'POST_SCRAP_REMAKE';
const CLAIM_STONE_RECOVERY_SOURCE = 'AFTER_SALES_CERTIFIED_REMAKE';

function selectProductionStock(
  templateVariantId: string,
  ordinary: ReadonlyMap<string, number>,
  lots: readonly stock_lots[],
) {
  const selected: { lot: stock_lots; quantity: number }[] = [];
  const shortages: ProductionMaterialPreview['shortages'] = [];
  const requirements = [
    { variant: templateVariantId, option: null, quantity: 1 },
    ...[...ordinary].map(([option, quantity]) => ({
      variant: null,
      option,
      quantity,
    })),
  ];
  for (const requirement of requirements) {
    let remaining = requirement.quantity;
    for (const lot of lots.filter(
      (row) =>
        row.template_variant_id === requirement.variant &&
        row.gemstone_option_id === requirement.option,
    )) {
      const quantity = Math.min(
        remaining,
        lot.quantity_on_hand - lot.quantity_reserved,
      );
      if (quantity <= 0) continue;
      selected.push({ lot, quantity });
      remaining -= quantity;
      if (!remaining) break;
    }
    if (remaining)
      shortages.push({
        kind: requirement.option === null ? 'RING_BLANK' : 'GEMSTONE',
        referenceId: requirement.option ?? templateVariantId,
        missing: remaining,
      });
  }
  return { selected, shortages };
}

function requireProductionMaterialPlan(
  expected: string | undefined,
  lots: readonly { stockLotId: string; quantity: number }[],
  certified: readonly { certified_gemstone_id: string | null }[],
) {
  if (expected === undefined) return;
  const actual = computePlanFingerprint(
    lots,
    certified.flatMap((row) =>
      row.certified_gemstone_id === null ? [] : [row.certified_gemstone_id],
    ),
  );
  if (actual !== expected)
    throw new ConflictException(`PLAN_CHANGED:${actual}`);
}

type CertifiedRecoveryScope = Pick<
  PostScrapAllocation,
  'exceptionId' | 'sourceAttemptId'
> & {
  writeOffs?: PostScrapAllocation['writeOffs'];
  certifiedStoneDecisions?: readonly ClaimCertifiedStoneDecision[];
  claimId?: string;
};

function isJsonObject(
  value: Prisma.JsonValue | undefined,
): value is Prisma.JsonObject {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function readStoneProof(
  metadata: Prisma.JsonValue | undefined,
): CertifiedStoneAllocationProof | undefined {
  if (
    !isJsonObject(metadata) ||
    (metadata.source !== STONE_RECOVERY_SOURCE &&
      metadata.source !== CLAIM_STONE_RECOVERY_SOURCE)
  )
    return undefined;
  const proof = metadata.certifiedStone;
  if (
    !isJsonObject(proof) ||
    typeof proof.sourceAllocationId !== 'string' ||
    typeof proof.gemstoneSlotId !== 'string' ||
    typeof proof.lockedGemstoneId !== 'string' ||
    typeof proof.certifiedGemstoneId !== 'string' ||
    typeof proof.lockedCertificateProvider !== 'string' ||
    typeof proof.lockedCertificateNumber !== 'string' ||
    typeof proof.certificateProvider !== 'string' ||
    typeof proof.certificateNumber !== 'string'
  )
    throw new ConflictException('Invalid certified gemstone allocation proof');
  return {
    sourceAllocationId: proof.sourceAllocationId,
    gemstoneSlotId: proof.gemstoneSlotId,
    lockedGemstoneId: proof.lockedGemstoneId,
    certifiedGemstoneId: proof.certifiedGemstoneId,
    lockedCertificateProvider: proof.lockedCertificateProvider,
    lockedCertificateNumber: proof.lockedCertificateNumber,
    certificateProvider: proof.certificateProvider,
    certificateNumber: proof.certificateNumber,
  };
}

function toStockLotRecord(lot: stock_lots): StockLotRecord {
  return {
    id: lot.id,
    stockCode: lot.stock_code,
    stockType: lot.stock_type,
    templateVariantId: lot.template_variant_id ?? undefined,
    gemstoneOptionId: lot.gemstone_option_id ?? undefined,
    lotCode: lot.lot_code ?? undefined,
    supplierRef: lot.supplier_ref ?? undefined,
    quantityOnHand: lot.quantity_on_hand,
    quantityReserved: lot.quantity_reserved,
    unitCost: lot.unit_cost !== null ? Number(lot.unit_cost) : undefined,
    locationCode: lot.location_code ?? undefined,
    status: lot.status,
    receivedAt: lot.received_at ?? undefined,
    updatedAt: lot.updated_at,
  };
}

function toCertifiedGemstoneRecord(
  gem: certified_gemstones,
): CertifiedGemstoneRecord {
  return {
    id: gem.id,
    internalCode: gem.internal_code,
    gemstoneOptionId: gem.gemstone_option_id,
    certificateProvider: gem.certificate_provider ?? undefined,
    certificateNumber: gem.certificate_number ?? undefined,
    certificateUrl: gem.certificate_url ?? undefined,
    certificateMetadataJson: gem.certificate_metadata_json ?? undefined,
    purchaseCost:
      gem.purchase_cost !== null ? Number(gem.purchase_cost) : undefined,
    status: gem.status,
    locationCode: gem.location_code ?? undefined,
    receivedAt: gem.received_at ?? undefined,
    updatedAt: gem.updated_at,
  };
}

function toInventoryMovementRecord(
  m: inventory_movements,
): InventoryMovementRecord {
  return {
    id: m.id,
    movementType: m.movement_type,
    stockLotId: m.stock_lot_id ?? undefined,
    certifiedGemstoneId: m.certified_gemstone_id ?? undefined,
    allocationId: m.allocation_id ?? undefined,
    ringItemId: m.ring_item_id ?? undefined,
    productionAttemptId: m.production_attempt_id ?? undefined,
    quantity: m.quantity,
    unitCostSnapshot:
      m.unit_cost_snapshot !== null ? Number(m.unit_cost_snapshot) : undefined,
    reason: m.reason ?? undefined,
    performedByUserId: m.performed_by_user_id ?? undefined,
    occurredAt: m.occurred_at,
    metadataJson: m.metadata_json ?? undefined,
  };
}

function toAllocationRecord(a: allocations): AllocationRecord {
  return {
    id: a.id,
    ringItemId: a.ring_item_id,
    productionAttemptId: a.production_attempt_id ?? undefined,
    stockLotId: a.stock_lot_id ?? undefined,
    certifiedGemstoneId: a.certified_gemstone_id ?? undefined,
    quantity: a.quantity,
    status: a.status,
    expiresAt: a.expires_at ?? undefined,
    allocatedByUserId: a.allocated_by_user_id ?? undefined,
    createdAt: a.created_at,
    updatedAt: a.updated_at,
  };
}

/**
 * Lot status after an adjustment. Only the ACTIVE <-> INACTIVE zero-stock flip is
 * automatic; any other status (BLOCKED, for example a QC hold) is kept as it is.
 */
export function nextLotStatus(current: string, nextOnHand: number): string {
  if (nextOnHand === 0 && current === 'ACTIVE') return 'INACTIVE';
  if (nextOnHand > 0 && current === 'INACTIVE') return 'ACTIVE';
  return current;
}

@Injectable()
export class PrismaInventoryRepository implements InventoryRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async previewProductionMaterials(
    request: PreviewProductionMaterialsRequest,
  ): Promise<ProductionMaterialPreview> {
    const item = await this.prisma.ring_items.findFirst({
      where: {
        id: request.ringItemId,
        order_id: request.orderId,
        current_version_id: request.ringItemVersionId,
        orders: { status: { in: ['PRODUCTION_AUTHORIZED', 'IN_PRODUCTION'] } },
        final_confirmation_items: {
          some: {
            ring_item_version_id: request.ringItemVersionId,
            final_confirmations: {
              order_id: request.orderId,
              status: 'ACTIVE',
            },
          },
        },
      },
      include: {
        ring_item_versions_ring_items_current_version_idToring_item_versions: {
          include: { ring_item_version_gemstones: true },
        },
      },
    });
    const version =
      item?.ring_item_versions_ring_items_current_version_idToring_item_versions;
    if (!version)
      throw new ConflictException(
        'Ring is not authorized for material allocation',
      );
    const gems = version.ring_item_version_gemstones;
    const certifiedIds = gems.flatMap((gem) =>
      gem.certified_gemstone_id ? [gem.certified_gemstone_id] : [],
    );
    const ordinary = new Map<string, number>();
    for (const gem of gems) {
      if (!gem.certified_gemstone_id)
        ordinary.set(
          gem.gemstone_option_id,
          (ordinary.get(gem.gemstone_option_id) ?? 0) + 1,
        );
    }
    const reserved = certifiedIds.length
      ? await this.prisma.allocations.findMany({
          where: {
            ring_item_id: request.ringItemId,
            certified_gemstone_id: { in: certifiedIds },
            status: 'RESERVED',
            production_attempt_id: null,
            expires_at: null,
            certified_gemstones: { status: 'RESERVED' },
          },
          select: { certified_gemstone_id: true },
        })
      : [];
    const lots = await this.prisma.stock_lots.findMany({
      where: {
        status: 'ACTIVE',
        OR: [
          { template_variant_id: version.template_variant_id },
          { gemstone_option_id: { in: [...ordinary.keys()] } },
        ],
      },
      orderBy: [{ received_at: 'asc' }, { id: 'asc' }],
    });
    const { selected, shortages } = selectProductionStock(
      version.template_variant_id,
      ordinary,
      lots,
    );
    return {
      lots: selected.map(({ lot, quantity }) => ({
        stockLotId: lot.id,
        stockCode: lot.stock_code,
        kind: lot.stock_type,
        quantity,
      })),
      certifiedGemstoneIds: reserved.flatMap((row) =>
        row.certified_gemstone_id ? [row.certified_gemstone_id] : [],
      ),
      shortages,
      certifiedReady: reserved.length === certifiedIds.length,
    };
  }

  allocateProductionMaterials(
    request: AllocateProductionMaterialsRequest,
    actorId: string,
    claimStones: readonly ClaimCertifiedStoneDecision[] = [],
  ): Promise<ProductionMaterialAllocations> {
    return this.prisma.$transaction(async (tx) => {
      const recovery = request.postScrap;
      await this.lockProductionOrder(
        tx,
        request.orderId,
        request.claimId
          ? ['COMPLETED']
          : recovery
            ? ['IN_PRODUCTION']
            : ['PRODUCTION_AUTHORIZED', 'IN_PRODUCTION'],
      );
      // Post-scrap remake (F3/F4): NONE, FP and SW rings of PICKUP and DELIVERY orders alike.
      const item = await tx.ring_items.findFirst({
        where: {
          id: request.ringItemId,
          order_id: request.orderId,
          current_version_id: request.ringItemVersionId,
          final_confirmation_items: {
            some: {
              final_confirmation_id: recovery?.finalConfirmationId,
              ring_item_version_id: request.ringItemVersionId,
              final_confirmations: {
                order_id: request.orderId,
                status: 'ACTIVE',
              },
            },
          },
        },
        include: {
          ring_item_versions_ring_items_current_version_idToring_item_versions:
            { include: { ring_item_version_gemstones: true } },
        },
      });
      const version =
        item?.ring_item_versions_ring_items_current_version_idToring_item_versions;
      if (!version)
        throw new ConflictException(
          'Ring is not authorized for material allocation',
        );

      const previous = await tx.allocations.findMany({
        where: { production_attempt_id: request.attemptId },
        include: { stock_lots: true },
        orderBy: { id: 'asc' },
      });
      if (previous.length) {
        if (
          previous.some(
            (row) =>
              row.ring_item_id !== request.ringItemId ||
              !['ALLOCATED', 'CONSUMED'].includes(row.status),
          )
        ) {
          throw new ConflictException(
            'Production attempt has conflicting allocations',
          );
        }
        requireProductionMaterialPlan(
          request.expectedPlanFingerprint,
          previous.flatMap((row) =>
            row.stock_lot_id === null
              ? []
              : [{ stockLotId: row.stock_lot_id, quantity: row.quantity }],
          ),
          previous,
        );
        if (!recovery && !claimStones.length)
          return {
            allocations: previous.map((row) => this.productionAllocation(row)),
          };
        const movements = await tx.inventory_movements.findMany({
          where: {
            allocation_id: { in: previous.map((row) => row.id) },
            movement_type: 'ALLOCATE',
          },
        });
        return {
          allocations: previous.map((row) => {
            const saved = movements.find(
              (movement) => movement.allocation_id === row.id,
            )?.metadata_json;
            const proof = readStoneProof(saved);
            if (
              row.certified_gemstone_id &&
              (!proof ||
                !isJsonObject(saved) ||
                saved.exceptionId !==
                  (recovery?.exceptionId ?? request.attemptId) ||
                (recovery &&
                  saved.sourceAttemptId !== recovery.sourceAttemptId) ||
                (!recovery && saved.claimId !== request.claimId) ||
                proof.certifiedGemstoneId !== row.certified_gemstone_id)
            )
              throw new ConflictException(
                'Production attempt has a different certified recovery',
              );
            return this.productionAllocation(row, proof);
          }),
        };
      }

      const gems = version.ring_item_version_gemstones;
      const certifiedIds = gems.flatMap((gem) =>
        gem.certified_gemstone_id ? [gem.certified_gemstone_id] : [],
      );
      const ordinary = new Map<string, number>();
      for (const gem of gems) {
        if (!gem.certified_gemstone_id)
          ordinary.set(
            gem.gemstone_option_id,
            (ordinary.get(gem.gemstone_option_id) ?? 0) + 1,
          );
      }
      const sourceAttempts = claimStones.length
        ? await tx.allocations.findMany({
            where: {
              id: { in: claimStones.map((stone) => stone.sourceAllocationId) },
              ring_item_id: request.ringItemId,
              status: 'CONSUMED',
              certified_gemstone_id: { not: null },
            },
            select: { production_attempt_id: true },
          })
        : [];
      const sourceAttemptId = sourceAttempts[0]?.production_attempt_id;
      if (
        claimStones.length &&
        (!request.claimId ||
          !sourceAttemptId ||
          sourceAttemptId === request.attemptId ||
          sourceAttempts.length !== claimStones.length ||
          sourceAttempts.some(
            (row) => row.production_attempt_id !== sourceAttemptId,
          ))
      ) {
        throw new ConflictException(
          'Certified stones must belong to a consumed attempt of this ring',
        );
      }
      const claimRecovery =
        sourceAttemptId && request.claimId
          ? {
              exceptionId: request.attemptId,
              sourceAttemptId,
              certifiedStoneDecisions: claimStones,
              claimId: request.claimId,
            }
          : undefined;
      const recoveryScope = recovery ?? claimRecovery;
      const recovered = recoveryScope
        ? await this.prepareCertifiedRecovery(tx, request, recoveryScope, gems)
        : [];
      const certified = recoveryScope
        ? []
        : await tx.allocations.findMany({
            where: {
              ring_item_id: request.ringItemId,
              certified_gemstone_id: { in: certifiedIds },
            },
            orderBy: { certified_gemstone_id: 'asc' },
          });
      for (const row of certified) await lockAllocationGemstone(tx, row.id);
      const reserved = recoveryScope
        ? []
        : await tx.allocations.findMany({
            where: {
              ring_item_id: request.ringItemId,
              certified_gemstone_id: { in: certifiedIds },
              status: 'RESERVED',
              production_attempt_id: null,
              expires_at: null,
              certified_gemstones: { status: 'RESERVED' },
            },
          });
      const options = [...ordinary.keys()];
      const candidates = await tx.stock_lots.findMany({
        where: {
          status: 'ACTIVE',
          OR: [
            { template_variant_id: version.template_variant_id },
            { gemstone_option_id: { in: options } },
          ],
        },
        select: { id: true },
      });
      await lockStockLots(
        tx,
        candidates.map((row) => row.id),
      );
      const lots = await tx.stock_lots.findMany({
        where: {
          id: { in: candidates.map((row) => row.id) },
          status: 'ACTIVE',
        },
        orderBy: [{ received_at: 'asc' }, { id: 'asc' }],
      });
      const { selected, shortages } = selectProductionStock(
        version.template_variant_id,
        ordinary,
        lots,
      );
      requireProductionMaterialPlan(
        request.expectedPlanFingerprint,
        selected.map(({ lot, quantity }) => ({ stockLotId: lot.id, quantity })),
        reserved,
      );
      if (!recoveryScope && reserved.length !== certifiedIds.length)
        throw new ConflictException(
          'The authorized certified reservation is missing',
        );
      if (shortages.length)
        throw new ConflictException(
          'Insufficient material for the locked ring',
        );

      const result: ProductionMaterialAllocation[] = [];
      for (const { lot, quantity } of selected) {
        await tx.stock_lots.update({
          where: { id: lot.id },
          data: { quantity_reserved: { increment: quantity } },
        });
        const row = await tx.allocations.create({
          data: {
            ring_item_id: request.ringItemId,
            production_attempt_id: request.attemptId,
            stock_lot_id: lot.id,
            quantity,
            status: 'ALLOCATED',
            allocated_by_user_id: actorId,
          },
        });
        await this.recordProductionMovement(
          tx,
          row,
          'ALLOCATE',
          actorId,
          lot.unit_cost,
        );
        result.push(this.productionAllocation({ ...row, stock_lots: lot }));
      }
      for (const reservation of reserved) {
        const gem = await tx.certified_gemstones.update({
          where: { id: reservation.certified_gemstone_id ?? '' },
          data: { status: 'ALLOCATED' },
        });
        const row = await tx.allocations.update({
          where: { id: reservation.id },
          data: {
            status: 'ALLOCATED',
            production_attempt_id: request.attemptId,
            allocated_by_user_id: actorId,
          },
        });
        await this.recordProductionMovement(
          tx,
          row,
          'ALLOCATE',
          actorId,
          gem.purchase_cost,
        );
        result.push(this.productionAllocation({ ...row, stock_lots: null }));
      }
      for (const {
        gem,
        proof,
        inspected,
        note,
        sourceAttemptId,
        exceptionId,
        action,
        claimId,
        consentEvidenceId,
        stoneToWriteOff,
      } of recovered) {
        if (claimId && stoneToWriteOff) {
          await tx.certified_gemstones.updateMany({
            where: {
              id: stoneToWriteOff.id,
              status: { in: ['USED', 'DAMAGED'] },
            },
            data: { status: 'DAMAGED', updated_at: new Date() },
          });
          await this.recordProductionMovement(
            tx,
            stoneToWriteOff.allocation,
            'WRITE_OFF',
            actorId,
            stoneToWriteOff.purchaseCost,
            {
              source: 'AFTER_SALES_CERTIFIED_REMAKE',
              claimId,
              replacementGemstoneId: gem.id,
              consentEvidenceId: consentEvidenceId ?? null,
              decisionId: exceptionId,
            },
          );
        }
        await tx.certified_gemstones.update({
          where: { id: gem.id },
          data: { status: 'ALLOCATED', updated_at: new Date() },
        });
        const row = await tx.allocations.create({
          data: {
            ring_item_id: request.ringItemId,
            production_attempt_id: request.attemptId,
            certified_gemstone_id: gem.id,
            quantity: 1,
            status: 'ALLOCATED',
            allocated_by_user_id: actorId,
          },
        });
        await this.recordProductionMovement(
          tx,
          row,
          'ALLOCATE',
          actorId,
          action === 'REUSE_ORIGINAL'
            ? new Prisma.Decimal(0)
            : gem.purchase_cost,
          {
            source: claimId
              ? CLAIM_STONE_RECOVERY_SOURCE
              : STONE_RECOVERY_SOURCE,
            ...(claimId && {
              claimId,
              consentEvidenceId: consentEvidenceId ?? null,
            }),
            sourceAttemptId,
            exceptionId,
            action,
            inspectionNote: note,
            certifiedStone: { ...proof },
            certificateMetadata: inspected,
          },
        );
        result.push(
          this.productionAllocation({ ...row, stock_lots: null }, proof),
        );
      }
      return { allocations: result };
    });
  }

  private async prepareCertifiedRecovery(
    tx: Prisma.TransactionClient,
    request: AllocateProductionMaterialsRequest,
    recovery: CertifiedRecoveryScope,
    gems: ring_item_version_gemstones[],
  ) {
    const { exceptionId, sourceAttemptId, writeOffs, claimId } = recovery;
    const where = {
      ring_item_id: request.ringItemId,
      production_attempt_id: sourceAttemptId,
    };
    const evidence = await tx.inventory_movements.findMany({
      where: { ...where, movement_type: 'WRITE_OFF' },
    });
    if (
      writeOffs &&
      (evidence.length !== writeOffs.length ||
        !writeOffs.every((entry) =>
          evidence.some(
            (proof) =>
              proof.id === entry.movementId &&
              proof.allocation_id === entry.allocationId &&
              proof.quantity === entry.quantity &&
              isJsonObject(proof.metadata_json) &&
              proof.metadata_json.qcResultId === exceptionId &&
              proof.metadata_json.source === 'FINAL_QC_SCRAP',
          ),
        ))
    )
      throw new ConflictException(
        'Post-scrap allocation requires the recorded write-offs',
      );

    const source = await tx.allocations.findMany({
      where: {
        ...where,
        status: 'CONSUMED',
        certified_gemstone_id: { not: null },
      },
    });
    const lockedStones = gems.filter(
      (gem) => gem.certified_gemstone_id !== null,
    );
    const choices = recovery.certifiedStoneDecisions ?? [];
    if (
      source.length !== lockedStones.length ||
      choices.length !== source.length
    )
      throw new ConflictException(
        'Select a recovery for each locked certified gemstone',
      );
    const stoneIds = [
      ...source.flatMap(
        ({ certified_gemstone_id }) => certified_gemstone_id ?? [],
      ),
      ...choices.flatMap(
        ({ replacementGemstoneId }) => replacementGemstoneId ?? [],
      ),
    ];
    await lockCertifiedGemstones(tx, [...new Set(stoneIds)]);
    const movements = await tx.inventory_movements.findMany({
      where: { ...where, movement_type: { in: ['ALLOCATE', 'CONSUME'] } },
    });
    const actualIds = new Set<string>();
    const slots = new Set<string>();
    return Promise.all(
      choices.map(async (choice) => {
        const row = source.find(
          (allocation) => allocation.id === choice.sourceAllocationId,
        );
        const usedId = row?.certified_gemstone_id;
        const consumed = movements.filter(
          (move) =>
            move.allocation_id === row?.id &&
            move.movement_type === 'CONSUME' &&
            move.certified_gemstone_id === usedId &&
            move.quantity === 1,
        );
        if (!row || !usedId || row.quantity !== 1 || consumed.length !== 1)
          throw new ConflictException(
            'Certified gemstone consumption does not match the scrapped attempt',
          );
        const prior = readStoneProof(
          movements.find(
            (move) =>
              move.allocation_id === row.id &&
              move.movement_type === 'ALLOCATE',
          )?.metadata_json,
        );
        const locked = lockedStones.find((gem) =>
          prior
            ? gem.gemstone_slot_id === prior.gemstoneSlotId &&
              gem.certified_gemstone_id === prior.lockedGemstoneId &&
              prior.certifiedGemstoneId === usedId
            : gem.certified_gemstone_id === usedId,
        );
        const lockedId = locked?.certified_gemstone_id;
        if (!locked || !lockedId || slots.has(locked.gemstone_slot_id))
          throw new ConflictException(
            'Certified gemstone does not match its locked position',
          );
        slots.add(locked.gemstone_slot_id);

        const replacing = choice.action === 'REPLACE_EQUIVALENT';
        const actualId = replacing ? choice.replacementGemstoneId : usedId;
        const writtenOff = evidence.some(
          (movement) => movement.allocation_id === row.id,
        );
        if (
          !actualId ||
          (!claimId && replacing !== writtenOff) ||
          (claimId && replacing && !choice.consentEvidenceId) ||
          actualIds.has(actualId) ||
          (replacing && (actualId === usedId || actualId === lockedId))
        )
          throw new ConflictException(
            'Certified gemstone recovery does not match the write-off',
          );
        actualIds.add(actualId);
        const [original, used, gem, priorRecovery] = await Promise.all([
          tx.certified_gemstones.findUnique({ where: { id: lockedId } }),
          tx.certified_gemstones.findUnique({ where: { id: usedId } }),
          tx.certified_gemstones.findFirst({
            where: {
              id: actualId,
              status: replacing ? 'AVAILABLE' : 'USED',
              allocations: {
                none: { status: { in: ['HOLD', 'RESERVED', 'ALLOCATED'] } },
              },
            },
          }),
          tx.inventory_movements.findFirst({
            where: {
              movement_type: 'ALLOCATE',
              metadata_json: {
                path: ['certifiedStone', 'sourceAllocationId'],
                equals: row.id,
              },
            },
            select: { id: true },
          }),
        ]);
        if (
          priorRecovery ||
          !original?.certificate_provider ||
          !original.certificate_number ||
          !used ||
          !(replacing && claimId
            ? ['USED', 'DAMAGED', 'SCRAPPED'].includes(used.status)
            : used.status === (replacing ? 'SCRAPPED' : 'USED')) ||
          !gem?.certificate_provider ||
          gem.certificate_number !== choice.certificateNumber ||
          gem.gemstone_option_id !== locked.gemstone_option_id ||
          !this.matchesLockedCertificate(
            original.certificate_metadata_json,
            gem.certificate_metadata_json,
          )
        )
          throw new ConflictException(
            'Certified gemstone is unavailable or differs from the locked specifications',
          );
        return {
          gem,
          sourceAttemptId,
          exceptionId,
          claimId,
          consentEvidenceId: choice.consentEvidenceId,
          stoneToWriteOff:
            replacing && claimId && !writtenOff
              ? {
                  id: used.id,
                  allocation: row,
                  purchaseCost: used.purchase_cost,
                }
              : undefined,
          action: choice.action,
          note: choice.inspectionNote,
          inspected: gem.certificate_metadata_json,
          proof: {
            sourceAllocationId: row.id,
            gemstoneSlotId: locked.gemstone_slot_id,
            lockedGemstoneId: lockedId,
            certifiedGemstoneId: gem.id,
            lockedCertificateProvider: original.certificate_provider,
            lockedCertificateNumber: original.certificate_number,
            certificateProvider: gem.certificate_provider,
            certificateNumber: gem.certificate_number,
          },
        };
      }),
    );
  }

  private matchesLockedCertificate(
    locked: Prisma.JsonValue,
    candidate: Prisma.JsonValue,
  ) {
    if (!isJsonObject(locked)) return locked === null;
    return ['carat', 'cut', 'color', 'clarity'].every((field) => {
      const value = locked[field];
      if (value === undefined) return true;
      return (
        (typeof value === 'string' || typeof value === 'number') &&
        isJsonObject(candidate) &&
        candidate[field] === value
      );
    });
  }

  consumeProductionMaterials(
    request: ConsumeProductionMaterialsRequest,
    actorId: string,
  ): Promise<ProductionMaterialAllocations> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockProductionOrder(
        tx,
        request.orderId,
        request.claimId ? ['COMPLETED'] : ['IN_PRODUCTION'],
      );
      const read = () =>
        tx.allocations.findMany({
          where: {
            id: { in: request.allocationIds },
            production_attempt_id: request.attemptId,
            ring_item_id: request.ringItemId,
            ring_items: { order_id: request.orderId },
          },
          include: { stock_lots: true, certified_gemstones: true },
          orderBy: { id: 'asc' },
        });
      const candidates = await read();
      if (candidates.length !== request.allocationIds.length)
        throw new ConflictException('Materials do not belong to this attempt');
      for (const row of [...candidates].sort((a, b) =>
        (a.certified_gemstone_id ?? '').localeCompare(
          b.certified_gemstone_id ?? '',
        ),
      )) {
        if (row.certified_gemstone_id) await lockAllocationGemstone(tx, row.id);
      }
      await lockStockLots(
        tx,
        candidates.flatMap((row) =>
          row.stock_lot_id ? [row.stock_lot_id] : [],
        ),
      );
      const rows = await read();
      const certifiedAllocations = await tx.inventory_movements.findMany({
        where: {
          allocation_id: {
            in: rows
              .filter((row) => row.certified_gemstone_id)
              .map((row) => row.id),
          },
          movement_type: 'ALLOCATE',
        },
      });
      const certifiedMetadata = new Map(
        certifiedAllocations.map((entry) => [
          entry.allocation_id,
          entry.metadata_json,
        ]),
      );
      const debited = new Map<string, number>();
      for (const row of rows) {
        if (row.status === 'CONSUMED') continue;
        if (row.status !== 'ALLOCATED')
          throw new ConflictException('Materials must be allocated');
        const lot = row.stock_lots;
        const gem = row.certified_gemstones;
        if (lot) {
          const alreadyDebited = debited.get(lot.id) ?? 0;
          const total = alreadyDebited + row.quantity;
          if (lot.quantity_on_hand < total || lot.quantity_reserved < total)
            throw new ConflictException('Stock balance is inconsistent');
          await tx.stock_lots.update({
            where: { id: lot.id },
            data: {
              quantity_on_hand: { decrement: row.quantity },
              quantity_reserved: { decrement: row.quantity },
              status: lot.quantity_on_hand === total ? 'INACTIVE' : lot.status,
            },
          });
          debited.set(lot.id, total);
        } else if (gem?.status === 'ALLOCATED') {
          await tx.certified_gemstones.update({
            where: { id: gem.id },
            data: { status: 'USED' },
          });
        } else {
          throw new ConflictException('Certified stone is not allocated');
        }
        await tx.allocations.update({
          where: { id: row.id },
          data: { status: 'CONSUMED' },
        });
        const metadata = certifiedMetadata.get(row.id);
        const recovery = readStoneProof(metadata);
        await this.recordProductionMovement(
          tx,
          row,
          'CONSUME',
          actorId,
          recovery &&
            isJsonObject(metadata) &&
            metadata.action === 'REUSE_ORIGINAL'
            ? new Prisma.Decimal(0)
            : (lot?.unit_cost ?? gem?.purchase_cost ?? null),
          recovery && isJsonObject(metadata) ? metadata : undefined,
        );
      }
      return {
        allocations: rows.map((row) =>
          this.productionAllocation(
            row,
            readStoneProof(certifiedMetadata.get(row.id)),
          ),
        ),
      };
    });
  }

  writeOffProductionMaterials(
    request: WriteOffProductionMaterialsRequest,
    actorId: string,
  ): Promise<WriteOffProductionMaterialsResponse> {
    const {
      orderId,
      ringItemId,
      attemptId,
      qcResultId,
      reason,
      evidenceNote,
      materials,
    } = request;
    return this.prisma.$transaction(async (tx) => {
      await this.lockProductionOrder(
        tx,
        orderId,
        request.claimId ? ['COMPLETED'] : ['IN_PRODUCTION'],
      );
      const source = request.claimId
        ? 'AFTER_SALES_QC_SCRAP'
        : 'FINAL_QC_SCRAP';
      const order = await tx.orders.findUniqueOrThrow({
        where: { id: orderId },
        select: {
          fulfillment_mode: true,
          owner_customer_identity_id: true,
          quotes_orders_current_quote_idToquotes: {
            select: { id: true, quote_type: true, status: true },
          },
        },
      });
      const quote = order.quotes_orders_current_quote_idToquotes;
      // Final QC SCRAP (F3/F4): PICKUP and DELIVERY orders; claim scrap keeps PICKUP only.
      if (
        (request.claimId
          ? order.fulfillment_mode !== 'PICKUP'
          : order.fulfillment_mode !== 'PICKUP' &&
            order.fulfillment_mode !== 'DELIVERY') ||
        quote?.quote_type !== 'FINAL' ||
        quote.status !== 'ACCEPTED'
      ) {
        throw new ConflictException(
          'Write-off requires the confirmed production order',
        );
      }
      const ring = await tx.ring_items.findFirst({
        where: {
          id: ringItemId,
          order_id: orderId,
          current_version_id: request.ringItemVersionId,
          final_confirmation_items: {
            some: {
              final_confirmation_id: request.finalConfirmationId,
              ring_item_version_id: request.ringItemVersionId,
              final_confirmations: {
                order_id: orderId,
                quote_id: quote.id,
                confirmed_by_customer_identity_id:
                  order.owner_customer_identity_id,
                status: 'ACTIVE',
              },
            },
          },
        },
        select: { id: true },
      });
      if (!ring)
        throw new ConflictException(
          'Write-off requires the confirmed production ring',
        );

      const previous = await tx.inventory_movements.findMany({
        where: { production_attempt_id: attemptId, movement_type: 'WRITE_OFF' },
      });
      if (previous.length) {
        if (previous.length !== materials.length)
          throw new ConflictException(
            'Production attempt has a different write-off',
          );
        const writeOffs = materials.map(({ allocationId, quantity }) => {
          const movement = previous.find(
            (entry) => entry.allocation_id === allocationId,
          );
          const metadata = movement?.metadata_json;
          if (
            !movement ||
            movement.ring_item_id !== ringItemId ||
            movement.quantity !== quantity ||
            movement.reason !== reason ||
            !metadata ||
            typeof metadata !== 'object' ||
            Array.isArray(metadata) ||
            metadata.source !== source ||
            metadata.qcResultId !== qcResultId ||
            metadata.evidenceNote !== evidenceNote
          )
            throw new ConflictException(
              'Production attempt has a different write-off',
            );
          return { allocationId, quantity, movementId: movement.id };
        });
        return { attemptId, qcResultId, writeOffs };
      }

      const ids = materials.map((item) => item.allocationId);
      const allocations = await tx.allocations.findMany({
        where: {
          id: { in: ids },
          ring_item_id: ringItemId,
          production_attempt_id: attemptId,
        },
        orderBy: { certified_gemstone_id: 'asc' },
      });
      if (allocations.length !== ids.length)
        throw new ConflictException(
          'Write-off materials do not belong to this attempt',
        );
      for (const allocation of allocations) {
        if (allocation.certified_gemstone_id)
          await lockAllocationGemstone(tx, allocation.id);
      }
      await lockStockLots(
        tx,
        allocations.flatMap((row) =>
          row.stock_lot_id ? [row.stock_lot_id] : [],
        ),
      );
      const consumed = await tx.inventory_movements.findMany({
        where: { allocation_id: { in: ids }, movement_type: 'CONSUME' },
      });

      const writeOffs: WriteOffProductionMaterialsResponse['writeOffs'] = [];
      for (const { allocationId, quantity } of materials) {
        const allocation = allocations.find((row) => row.id === allocationId);
        const evidence = consumed.filter(
          (movement) => movement.allocation_id === allocationId,
        );
        const [movement] = evidence;
        if (
          !allocation ||
          allocation.status !== 'CONSUMED' ||
          quantity > allocation.quantity ||
          !movement ||
          evidence.length !== 1 ||
          movement.quantity !== allocation.quantity ||
          movement.ring_item_id !== ringItemId ||
          movement.production_attempt_id !== attemptId ||
          movement.stock_lot_id !== allocation.stock_lot_id ||
          movement.certified_gemstone_id !== allocation.certified_gemstone_id
        ) {
          throw new ConflictException(
            'Write-off requires matching material consumption',
          );
        }
        if (allocation.certified_gemstone_id) {
          const updated = await tx.certified_gemstones.updateMany({
            where: { id: allocation.certified_gemstone_id, status: 'USED' },
            data: { status: 'SCRAPPED', updated_at: new Date() },
          });
          if (updated.count !== 1 || quantity !== 1)
            throw new ConflictException(
              'Only the used certified gemstone can be scrapped',
            );
        }
        const written = await tx.inventory_movements.create({
          data: {
            movement_type: 'WRITE_OFF',
            stock_lot_id: allocation.stock_lot_id,
            certified_gemstone_id: allocation.certified_gemstone_id,
            allocation_id: allocationId,
            ring_item_id: ringItemId,
            production_attempt_id: attemptId,
            quantity,
            unit_cost_snapshot: movement.unit_cost_snapshot,
            reason,
            performed_by_user_id: actorId,
            metadata_json: {
              source,
              ...(request.claimId && { claimId: request.claimId }),
              qcResultId,
              evidenceNote,
              alreadyConsumed: true,
            },
          },
          select: { id: true },
        });
        writeOffs.push({ allocationId, quantity, movementId: written.id });
      }
      return { attemptId, qcResultId, writeOffs };
    });
  }

  private async lockProductionOrder(
    tx: Prisma.TransactionClient,
    orderId: string,
    statuses: string[],
  ) {
    const [order] = await tx.$queryRaw<{ status: string }[]>`
      SELECT status FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE
    `;
    if (!order || !statuses.includes(order.status))
      throw new ConflictException(
        'Order is not at the required production milestone',
      );
  }

  private productionAllocation(
    row: allocations & { stock_lots: stock_lots | null },
    certifiedStone?: CertifiedStoneAllocationProof,
  ): ProductionMaterialAllocation {
    return {
      allocationId: row.id,
      quantity: row.quantity,
      kind: row.stock_lots?.stock_type ?? 'CERTIFIED_GEMSTONE',
      certifiedGemstoneId: row.certified_gemstone_id ?? undefined,
      certifiedStone,
    };
  }

  private async recordProductionMovement(
    tx: Prisma.TransactionClient,
    row: allocations,
    movement: 'ALLOCATE' | 'CONSUME' | 'WRITE_OFF',
    actorId: string,
    cost: Prisma.Decimal | null,
    metadata?: Prisma.InputJsonObject,
  ) {
    await tx.inventory_movements.create({
      data: {
        movement_type: movement,
        stock_lot_id: row.stock_lot_id,
        certified_gemstone_id: row.certified_gemstone_id,
        allocation_id: row.id,
        ring_item_id: row.ring_item_id,
        production_attempt_id: row.production_attempt_id,
        quantity: row.quantity,
        performed_by_user_id: actorId,
        unit_cost_snapshot: cost,
        metadata_json: metadata,
      },
    });
  }

  async findRingBlankStocks(filter: {
    templateVariantId?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ items: StockLotRecord[]; total: number }> {
    const where: Prisma.stock_lotsWhereInput = {
      stock_type: 'RING_BLANK',
      ...(filter.templateVariantId
        ? { template_variant_id: filter.templateVariantId }
        : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.stock_lots.findMany({
        where,
        take: filter.limit,
        skip: filter.offset,
        orderBy: { updated_at: 'desc' },
      }),
      this.prisma.stock_lots.count({ where }),
    ]);

    return { items: items.map((l) => toStockLotRecord(l)), total };
  }

  /**
   * Runs `create` in a transaction. With a request id the row is stored under that id:
   * `replay` runs first inside the transaction, and a concurrent duplicate that loses on
   * the primary key is resolved by reading the winner.
   */
  private async createOnce<T>(
    requestId: string | undefined,
    replay: (
      db: Prisma.TransactionClient | LegacyPrismaService,
      requestId: string,
    ) => Promise<T | undefined>,
    create: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (!requestId) return this.prisma.$transaction(create);
    try {
      return await this.prisma.$transaction(
        async (tx) => (await replay(tx, requestId)) ?? (await create(tx)),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const raced = await replay(this.prisma, requestId);
        if (raced) return raced;
      }
      throw error;
    }
  }

  /** Same request id and same fields return the lot already received; anything else is a conflict. */
  private async replayStockReceipt(
    db: Prisma.TransactionClient | LegacyPrismaService,
    requestId: string,
    expected: {
      stockType: 'RING_BLANK' | 'GEMSTONE';
      templateVariantId?: string;
      gemstoneOptionId?: string;
      lotCode?: string;
      supplierRef?: string;
      quantity: number;
      unitCost?: number;
      locationCode?: string;
    },
  ): Promise<stock_lots | undefined> {
    const lot = await db.stock_lots.findUnique({ where: { id: requestId } });
    if (!lot) return undefined;
    const receipt = await db.inventory_movements.findFirst({
      where: { stock_lot_id: lot.id, movement_type: 'RECEIVE' },
      orderBy: { occurred_at: 'asc' },
      select: { quantity: true },
    });
    const sameCost =
      expected.unitCost === undefined
        ? lot.unit_cost === null
        : lot.unit_cost !== null && Number(lot.unit_cost) === expected.unitCost;
    if (
      lot.stock_type !== expected.stockType ||
      (lot.template_variant_id ?? undefined) !== expected.templateVariantId ||
      (lot.gemstone_option_id ?? undefined) !== expected.gemstoneOptionId ||
      (lot.lot_code ?? undefined) !== expected.lotCode ||
      (lot.supplier_ref ?? undefined) !== expected.supplierRef ||
      (lot.location_code ?? undefined) !== expected.locationCode ||
      receipt?.quantity !== expected.quantity ||
      !sameCost
    ) {
      throw new ConflictException('REQUEST_ID_IN_USE');
    }
    return lot;
  }

  async receiveRingBlankStock(params: {
    requestId?: string;
    templateVariantId: string;
    lotCode?: string;
    supplierRef?: string;
    quantity: number;
    unitCost?: number;
    locationCode?: string;
    receivedAt?: Date;
    performedByUserId?: string;
  }): Promise<StockLotRecord> {
    const stockCode = `RB-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`;
    const row = await this.createOnce(
      params.requestId,
      (db, requestId) =>
        this.replayStockReceipt(db, requestId, {
          stockType: 'RING_BLANK',
          templateVariantId: params.templateVariantId,
          lotCode: params.lotCode,
          supplierRef: params.supplierRef,
          quantity: params.quantity,
          unitCost: params.unitCost,
          locationCode: params.locationCode,
        }),
      async (tx) => {
        const now = new Date();
        const stockLot = await tx.stock_lots.create({
          data: {
            id: params.requestId ?? randomUUID(),
            stock_code: stockCode,
            stock_type: 'RING_BLANK',
            template_variant_id: params.templateVariantId,
            lot_code: params.lotCode,
            supplier_ref: params.supplierRef,
            quantity_on_hand: params.quantity,
            quantity_reserved: 0,
            unit_cost: params.unitCost !== undefined ? params.unitCost : null,
            location_code: params.locationCode,
            status: 'ACTIVE',
            received_at: params.receivedAt ?? now,
            updated_at: now,
          },
        });

        await tx.inventory_movements.create({
          data: {
            movement_type: 'RECEIVE',
            stock_lot_id: stockLot.id,
            quantity: params.quantity,
            unit_cost_snapshot:
              params.unitCost !== undefined ? params.unitCost : null,
            reason: 'Initial ring blank receipt',
            performed_by_user_id: params.performedByUserId ?? null,
            occurred_at: now,
          },
        });

        return stockLot;
      },
    );

    return toStockLotRecord(row);
  }

  async findGemstoneBatches(filter: {
    gemstoneOptionId?: string;
    status?: string;
    limit: number;
    offset: number;
  }): Promise<{ items: StockLotRecord[]; total: number }> {
    const where: Prisma.stock_lotsWhereInput = {
      stock_type: 'GEMSTONE',
      ...(filter.gemstoneOptionId
        ? { gemstone_option_id: filter.gemstoneOptionId }
        : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.stock_lots.findMany({
        where,
        take: filter.limit,
        skip: filter.offset,
        orderBy: { updated_at: 'desc' },
      }),
      this.prisma.stock_lots.count({ where }),
    ]);

    return { items: items.map((l) => toStockLotRecord(l)), total };
  }

  async receiveGemstoneBatch(params: {
    requestId?: string;
    gemstoneOptionId: string;
    lotCode?: string;
    supplierRef?: string;
    quantity: number;
    unitCost?: number;
    locationCode?: string;
    receivedAt?: Date;
    performedByUserId?: string;
  }): Promise<StockLotRecord> {
    const stockCode = `GEM-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000)}`;

    const row = await this.createOnce(
      params.requestId,
      (db, requestId) =>
        this.replayStockReceipt(db, requestId, {
          stockType: 'GEMSTONE',
          gemstoneOptionId: params.gemstoneOptionId,
          lotCode: params.lotCode,
          supplierRef: params.supplierRef,
          quantity: params.quantity,
          unitCost: params.unitCost,
          locationCode: params.locationCode,
        }),
      async (tx) => {
        const now = new Date();
        const stockLot = await tx.stock_lots.create({
          data: {
            id: params.requestId ?? randomUUID(),
            stock_code: stockCode,
            stock_type: 'GEMSTONE',
            gemstone_option_id: params.gemstoneOptionId,
            lot_code: params.lotCode,
            supplier_ref: params.supplierRef,
            quantity_on_hand: params.quantity,
            quantity_reserved: 0,
            unit_cost: params.unitCost !== undefined ? params.unitCost : null,
            location_code: params.locationCode,
            status: 'ACTIVE',
            received_at: params.receivedAt ?? now,
            updated_at: now,
          },
        });

        await tx.inventory_movements.create({
          data: {
            movement_type: 'RECEIVE',
            stock_lot_id: stockLot.id,
            quantity: params.quantity,
            unit_cost_snapshot:
              params.unitCost !== undefined ? params.unitCost : null,
            reason: 'Initial gemstone batch receipt',
            performed_by_user_id: params.performedByUserId ?? null,
            occurred_at: now,
          },
        });

        return stockLot;
      },
    );

    return toStockLotRecord(row);
  }

  async findCertifiedGemstoneAvailability(filter: {
    gemstoneOptionId?: string;
    templateVariantId?: string;
    slotNumber?: number;
    status?: string;
    limit: number;
    offset: number;
  }) {
    const now = new Date();
    const variant = filter.templateVariantId
      ? await this.prisma.template_variants.findFirst({
          where: {
            id: filter.templateVariantId,
            status: 'ACTIVE',
            ring_templates: { status: 'ACTIVE' },
            materials: { status: 'ACTIVE' },
          },
          select: { id: true, ring_template_id: true },
        })
      : undefined;
    if (filter.templateVariantId && !variant)
      throw new NotFoundException('Template variant not found or not active');
    const where: Prisma.certified_gemstonesWhereInput = {
      ...(filter.gemstoneOptionId
        ? { gemstone_option_id: filter.gemstoneOptionId }
        : {}),
      ...(variant &&
        filter.slotNumber !== undefined && {
          gemstone_options: {
            status: 'ACTIVE',
            certified_required: true,
            template_compatibilities: {
              some: {
                template_variant_id: variant.id,
                gemstone_groups: {
                  ring_template_id: variant.ring_template_id,
                  gemstone_slots: { some: { slot_index: filter.slotNumber } },
                },
              },
            },
          },
        }),
      ...(filter.status === 'AVAILABLE'
        ? availableCertifiedGemstones(now)
        : filter.status
          ? { status: filter.status }
          : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.certified_gemstones.findMany({
        where,
        take: filter.limit,
        skip: filter.offset,
        orderBy: { updated_at: 'desc' },
      }),
      this.prisma.certified_gemstones.count({ where }),
    ]);

    const prices = await findActiveCertifiedGemstonePriceVersions(
      this.prisma,
      items.map(({ id }) => id),
      now,
    );
    return {
      items: items.map((gemstone) => {
        const price = prices.find(
          ({ price_items }) =>
            price_items.certified_gemstone_id === gemstone.id,
        );
        return {
          ...toCertifiedGemstoneRecord(
            filter.status === 'AVAILABLE'
              ? { ...gemstone, status: 'AVAILABLE' }
              : gemstone,
          ),
          ...(price && {
            saleAmount: Number(price.amount),
            priceVersionId: price.id,
          }),
        };
      }),
      total,
    };
  }

  async findCertifiedGemstoneByCode(
    internalCode: string,
  ): Promise<CertifiedGemstoneRecord | undefined> {
    const row = await this.prisma.certified_gemstones.findUnique({
      where: { internal_code: internalCode },
    });
    return row ? toCertifiedGemstoneRecord(row) : undefined;
  }

  async findCertifiedGemstoneForRequest(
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
    db: Prisma.TransactionClient | LegacyPrismaService = this.prisma,
  ): Promise<CertifiedGemstoneRecord | undefined> {
    const row = await db.certified_gemstones.findUnique({
      where: { id: requestId },
    });
    if (!row) return undefined;
    if (
      row.internal_code !== expected.internalCode ||
      row.gemstone_option_id !== expected.gemstoneOptionId ||
      (row.certificate_provider ?? undefined) !==
        expected.certificateProvider ||
      (row.certificate_number ?? undefined) !== expected.certificateNumber ||
      (row.certificate_url ?? undefined) !== expected.certificateUrl ||
      (row.purchase_cost === null ? undefined : Number(row.purchase_cost)) !==
        expected.purchaseCost ||
      (row.location_code ?? undefined) !== expected.locationCode
    ) {
      throw new ConflictException('REQUEST_ID_IN_USE');
    }
    return toCertifiedGemstoneRecord(row);
  }

  async createCertifiedGemstone(params: {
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
  }): Promise<CertifiedGemstoneRecord> {
    const expected = {
      internalCode: params.internalCode,
      gemstoneOptionId: params.gemstoneOptionId,
      certificateProvider: params.certificateProvider,
      certificateNumber: params.certificateNumber,
      certificateUrl: params.certificateUrl,
      purchaseCost: params.purchaseCost,
      locationCode: params.locationCode,
    };
    return this.createOnce(
      params.requestId,
      (db, requestId) =>
        this.findCertifiedGemstoneForRequest(requestId, expected, db),
      async (tx) => this.insertCertifiedGemstone(tx, params),
    );
  }

  private async insertCertifiedGemstone(
    tx: Prisma.TransactionClient,
    params: {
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
    },
  ): Promise<CertifiedGemstoneRecord> {
    const now = new Date();
    const gemstone = await tx.certified_gemstones.create({
      data: {
        ...(params.requestId ? { id: params.requestId } : {}),
        internal_code: params.internalCode,
        gemstone_option_id: params.gemstoneOptionId,
        certificate_provider: params.certificateProvider,
        certificate_number: params.certificateNumber,
        certificate_url: params.certificateUrl,
        certificate_metadata_json:
          (params.certificateMetadataJson as
            Prisma.InputJsonValue | undefined) ?? {},
        purchase_cost:
          params.purchaseCost !== undefined ? params.purchaseCost : null,
        location_code: params.locationCode,
        status: 'AVAILABLE',
        received_at: now,
        updated_at: now,
      },
    });

    await tx.inventory_movements.create({
      data: {
        movement_type: 'RECEIVE',
        certified_gemstone_id: gemstone.id,
        quantity: 1,
        unit_cost_snapshot:
          params.purchaseCost !== undefined ? params.purchaseCost : null,
        reason: 'Initial certified gemstone receipt',
        performed_by_user_id: params.performedByUserId ?? null,
        occurred_at: now,
      },
    });

    return toCertifiedGemstoneRecord(gemstone);
  }

  async findProductionAttemptMaterials({
    orderId,
    ringItemId,
    attemptId,
  }: Omit<ListProductionAttemptMaterialsRequest, 'actor'>): Promise<
    ProductionAttemptMaterial[]
  > {
    const [rows, consumed] = await this.prisma.$transaction(
      [
        this.prisma.allocations.findMany({
          where: {
            production_attempt_id: attemptId,
            ring_item_id: ringItemId,
            ring_items: { order_id: orderId },
          },
          select: {
            id: true,
            quantity: true,
            status: true,
            certified_gemstone_id: true,
            created_at: true,
            stock_lots: {
              select: {
                stock_type: true,
                gemstone_option_id: true,
                stock_code: true,
                lot_code: true,
                template_variants: { select: BLANK_IDENTITY_SELECT },
                gemstone_options: { select: GEMSTONE_IDENTITY_SELECT },
              },
            },
            certified_gemstones: {
              select: {
                gemstone_option_id: true,
                internal_code: true,
                certificate_provider: true,
                certificate_number: true,
                gemstone_options: { select: GEMSTONE_IDENTITY_SELECT },
              },
            },
          },
          orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        }),
        this.prisma.inventory_movements.groupBy({
          by: ['allocation_id'],
          where: {
            production_attempt_id: attemptId,
            ring_item_id: ringItemId,
            movement_type: 'CONSUME',
            allocation_id: { not: null },
          },
          orderBy: { allocation_id: 'asc' },
          _sum: { quantity: true },
        }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const used = new Map(
      consumed.map((row) => [row.allocation_id, row._sum?.quantity ?? 0]),
    );
    return rows.map((row) => {
      const gemstoneOptionId =
        row.stock_lots?.gemstone_option_id ??
        row.certified_gemstones?.gemstone_option_id;
      return {
        allocationId: row.id,
        kind: row.stock_lots?.stock_type ?? 'CERTIFIED_GEMSTONE',
        quantity: row.quantity,
        status: row.status,
        ...(row.certified_gemstone_id && {
          certifiedGemstoneId: row.certified_gemstone_id,
        }),
        ...(gemstoneOptionId && { gemstoneOptionId }),
        consumedQuantity: used.get(row.id) ?? 0,
        allocatedAt: row.created_at.toISOString(),
        ...materialIdentity(row),
        quantityUnit: 'PIECE' as const,
      };
    });
  }

  async findAllocations(filter: AllocationListFilter): Promise<{
    items: AllocationListRecord[];
    total: number;
  }> {
    const where: Prisma.allocationsWhereInput = {
      ...(filter.ringItemId ? { ring_item_id: filter.ringItemId } : {}),
      ...(filter.orderId ? { ring_items: { order_id: filter.orderId } } : {}),
      ...(filter.status ? { status: filter.status } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.allocations.findMany({
        where,
        include: { ring_items: { select: { order_id: true } } },
        orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
        take: filter.limit,
        skip: filter.offset,
      }),
      this.prisma.allocations.count({ where }),
    ]);
    return {
      items: rows.map(({ ring_items, ...row }) => ({
        ...toAllocationRecord(row),
        orderId: ring_items.order_id,
      })),
      total,
    };
  }

  async findInventoryMovements(filter: {
    productionAttemptId?: string;
    stockLotId?: string;
    certifiedGemstoneId?: string;
    movementType?: string;
    limit: number;
    offset: number;
  }): Promise<{ items: InventoryMovementRecord[]; total: number }> {
    const where: Prisma.inventory_movementsWhereInput = {
      ...(filter.productionAttemptId
        ? { production_attempt_id: filter.productionAttemptId }
        : {}),
      ...(filter.stockLotId ? { stock_lot_id: filter.stockLotId } : {}),
      ...(filter.certifiedGemstoneId
        ? { certified_gemstone_id: filter.certifiedGemstoneId }
        : {}),
      ...(filter.movementType ? { movement_type: filter.movementType } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.inventory_movements.findMany({
        where,
        take: filter.limit,
        skip: filter.offset,
        orderBy: { occurred_at: 'desc' },
      }),
      this.prisma.inventory_movements.count({ where }),
    ]);

    return { items: items.map((m) => toInventoryMovementRecord(m)), total };
  }

  async adjustInventory(params: {
    requestId?: string;
    expectedQuantity?: number;
    expectedStatus?: string;
    stockLotId: string;
    adjustedQuantity: number;
    reason: string;
    metadataJson?: Record<string, unknown>;
    performedByUserId?: string;
  }): Promise<StockLotRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      await lockStockLots(tx, [params.stockLotId]);
      const lot = await tx.stock_lots.findUnique({
        where: { id: params.stockLotId },
      });
      if (!lot) {
        throw new Error('STOCK_LOT_NOT_FOUND');
      }

      if (params.requestId) {
        // The lot lock serializes same-request adjustments, so this read is final.
        const done = await tx.inventory_movements.findUnique({
          where: { id: params.requestId },
        });
        if (done) {
          if (
            done.movement_type !== 'ADJUST' ||
            done.stock_lot_id !== params.stockLotId ||
            done.quantity !== params.adjustedQuantity ||
            done.reason !== params.reason
          ) {
            throw new ConflictException('REQUEST_ID_IN_USE');
          }
          return lot;
        }
      }
      if (
        params.expectedQuantity !== undefined &&
        params.expectedQuantity !== lot.quantity_on_hand
      ) {
        throw new ConflictException(`QUANTITY_CHANGED:${lot.quantity_on_hand}`);
      }
      if (
        params.expectedStatus !== undefined &&
        params.expectedStatus !== lot.status
      ) {
        throw new ConflictException(`LOT_STATUS_CHANGED:${lot.status}`);
      }

      const nextOnHand = lot.quantity_on_hand + params.adjustedQuantity;
      if (nextOnHand < 0 || nextOnHand < lot.quantity_reserved) {
        throw new Error('STOCK_INSUFFICIENT');
      }

      const now = new Date();
      const updatedLot = await tx.stock_lots.update({
        where: { id: params.stockLotId },
        data: {
          quantity_on_hand: nextOnHand,
          status: nextLotStatus(lot.status, nextOnHand),
          updated_at: now,
        },
      });

      await tx.inventory_movements.create({
        data: {
          ...(params.requestId ? { id: params.requestId } : {}),
          movement_type: 'ADJUST',
          stock_lot_id: params.stockLotId,
          quantity: params.adjustedQuantity,
          unit_cost_snapshot: lot.unit_cost,
          reason: params.reason,
          metadata_json:
            (params.metadataJson as Prisma.InputJsonValue | undefined) ?? {},
          performed_by_user_id: params.performedByUserId ?? null,
          occurred_at: now,
        },
      });

      return updatedLot;
    });

    return toStockLotRecord(row);
  }

  async holdInventory(params: {
    ringItemId: string;
    stockLotId?: string;
    certifiedGemstoneId?: string;
    quantity: number;
    expiresAt: Date;
    allocatedByUserId: string;
  }): Promise<AllocationRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      const [order] = await tx.$queryRaw<{ status: string }[]>`
        SELECT o.status FROM ordering.orders AS o
        JOIN ordering.ring_items AS item ON item.order_id = o.id
        WHERE item.id = ${params.ringItemId}::uuid
        FOR NO KEY UPDATE OF o
      `;
      if (!order) throw new NotFoundException('Ring item not found');
      if (order.status === 'CANCELLED' || order.status === 'EXPIRED_UNPAID') {
        throw new ConflictException(
          'Cannot hold inventory for an inactive order',
        );
      }

      if (params.stockLotId) {
        await lockStockLots(tx, [params.stockLotId]);
        const lot = await tx.stock_lots.findUnique({
          where: { id: params.stockLotId },
        });
        if (!lot) throw new Error('STOCK_LOT_NOT_FOUND');
        const available = lot.quantity_on_hand - lot.quantity_reserved;
        if (available < params.quantity) {
          throw new Error('STOCK_INSUFFICIENT');
        }

        await tx.stock_lots.update({
          where: { id: params.stockLotId },
          data: {
            quantity_reserved: lot.quantity_reserved + params.quantity,
            updated_at: new Date(),
          },
        });
      }

      if (params.certifiedGemstoneId) {
        if (params.stockLotId || params.quantity !== 1) {
          throw new Error('INVALID_CERTIFIED_ALLOCATION');
        }
        const [allocation] =
          (await setCertifiedGemstoneAssignments(
            tx,
            [
              {
                ringItemId: params.ringItemId,
                certifiedGemstoneId: params.certifiedGemstoneId.toLowerCase(),
              },
            ],
            'HOLD',
            { userId: params.allocatedByUserId, expiresAt: params.expiresAt },
          )) ?? [];
        if (!allocation) {
          const gem = await tx.certified_gemstones.findUnique({
            where: { id: params.certifiedGemstoneId },
          });
          throw new Error(
            gem ? 'GEMSTONE_NOT_AVAILABLE' : 'CERTIFIED_GEMSTONE_NOT_FOUND',
          );
        }
        await wakeOrderPaymentForStone(
          tx,
          allocation.ring_item_id,
          params.certifiedGemstoneId,
        );
        return allocation;
      }

      return tx.allocations.create({
        data: {
          ring_item_id: params.ringItemId,
          stock_lot_id: params.stockLotId,
          certified_gemstone_id: params.certifiedGemstoneId,
          quantity: params.quantity,
          status: 'HOLD',
          expires_at: params.expiresAt,
          allocated_by_user_id: params.allocatedByUserId,
        },
      });
    });

    return toAllocationRecord(row);
  }

  async reserveInventory(params: {
    allocationId: string;
    allocatedByUserId: string;
  }): Promise<AllocationRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      // Use the same lock order as payment settlement (order before gemstone).
      await tx.$queryRaw`
        SELECT o.id FROM ordering.orders o
        JOIN ordering.ring_items r ON r.order_id = o.id
        JOIN inventory.allocations a ON a.ring_item_id = r.id
        WHERE a.id = ${params.allocationId}::uuid FOR NO KEY UPDATE OF o
      `;
      await lockAllocationGemstone(tx, params.allocationId);
      await lockAllocationStockLot(tx, params.allocationId);
      const allocation = await tx.allocations.findUnique({
        where: { id: params.allocationId },
      });
      if (!allocation) throw new Error('ALLOCATION_NOT_FOUND');
      if (allocation.status !== 'HOLD') {
        throw new Error('INVALID_ALLOCATION_STATUS');
      }
      if (allocation.certified_gemstone_id) {
        if (!allocation.expires_at || allocation.expires_at <= new Date())
          throw new Error('INVALID_ALLOCATION_STATUS');
        const [reserved] =
          (await setCertifiedGemstoneAssignments(
            tx,
            [
              {
                ringItemId: allocation.ring_item_id,
                certifiedGemstoneId: allocation.certified_gemstone_id,
              },
            ],
            'RESERVED',
          )) ?? [];
        if (!reserved || reserved.id !== allocation.id)
          throw new Error('INVALID_ALLOCATION_STATUS');
        await wakeOrderPaymentForStone(
          tx,
          reserved.ring_item_id,
          allocation.certified_gemstone_id,
        );
        return tx.allocations.update({
          where: { id: reserved.id },
          data: { allocated_by_user_id: params.allocatedByUserId },
        });
      }

      return tx.allocations.update({
        where: { id: params.allocationId },
        data: {
          status: 'RESERVED',
          expires_at: null,
          allocated_by_user_id: params.allocatedByUserId,
          updated_at: new Date(),
        },
      });
    });

    return toAllocationRecord(row);
  }

  async extendCertifiedReservation(input: {
    allocationId: string;
    requestedAt: Date;
    expectedAt: Date;
    reason: string;
    actorId: string;
  }): Promise<{ allocation: AllocationRecord; maximumExpiresAt: Date }> {
    return this.prisma.$transaction(async (tx) => {
      const [order] = await tx.$queryRaw<{ status: string }[]>`
        SELECT o.status FROM ordering.orders o
        JOIN ordering.ring_items r ON r.order_id = o.id
        JOIN inventory.allocations a ON a.ring_item_id = r.id
        WHERE a.id = ${input.allocationId}::uuid FOR NO KEY UPDATE OF o
      `;
      if (!order) throw new NotFoundException('Allocation not found');
      if (
        ![
          'DESIGN_IN_PROGRESS',
          'PENDING_FINAL_QUOTE',
          'AWAITING_FINAL_CONFIRMATION',
          'AWAITING_P2',
        ].includes(order.status)
      ) {
        throw new ConflictException(
          'Reservation extensions are only available before Production Authorization',
        );
      }
      await lockAllocationGemstone(tx, input.allocationId);
      const row = await tx.allocations.findUnique({
        where: { id: input.allocationId },
        include: { certified_gemstones: { select: { status: true } } },
      });
      const now = new Date();
      if (
        !row ||
        row.status !== 'RESERVED' ||
        !row.expires_at ||
        row.expires_at <= now ||
        row.certified_gemstones?.status !== 'RESERVED'
      ) {
        throw new ConflictException(
          'Certified gemstone reservation is no longer active',
        );
      }
      const reserved = await tx.inventory_movements.findFirst({
        where: { allocation_id: row.id, movement_type: 'RESERVE' },
        orderBy: [{ occurred_at: 'desc' }, { id: 'desc' }],
      });
      if (!reserved)
        throw new ConflictException('Reservation start could not be verified');
      const maximumExpiresAt = new Date(
        reserved.occurred_at.getTime() + 14 * 24 * 60 * 60 * 1000,
      );
      const metadata = isJsonObject(reserved.metadata_json)
        ? reserved.metadata_json
        : {};
      const history = Array.isArray(metadata.reservationExtensions)
        ? metadata.reservationExtensions
        : [];
      const audit = {
        previousExpiresAt: input.expectedAt.toISOString(),
        expiresAt: input.requestedAt.toISOString(),
        actorId: input.actorId,
        reason: input.reason,
      };
      if (
        row.expires_at.getTime() === input.requestedAt.getTime() &&
        history.some(
          (entry) =>
            isJsonObject(entry) &&
            entry.previousExpiresAt === audit.previousExpiresAt &&
            entry.expiresAt === audit.expiresAt &&
            entry.actorId === audit.actorId &&
            entry.reason === audit.reason,
        )
      ) {
        return { allocation: toAllocationRecord(row), maximumExpiresAt };
      }
      if (
        row.expires_at.getTime() !== input.expectedAt.getTime() ||
        input.requestedAt <= row.expires_at ||
        input.requestedAt > maximumExpiresAt
      ) {
        throw new ConflictException(
          'Reservation changed or the requested extension is outside its allowed period',
        );
      }
      const updated = await tx.allocations.update({
        where: { id: row.id },
        data: { expires_at: input.requestedAt, updated_at: now },
      });
      await tx.inventory_movements.update({
        where: { id: reserved.id },
        data: {
          metadata_json: {
            ...metadata,
            reservationExtensions: [
              ...history,
              { ...audit, recordedAt: now.toISOString() },
            ],
          },
        },
      });
      return { allocation: toAllocationRecord(updated), maximumExpiresAt };
    });
  }

  async allocateInventory(params: {
    proof: MaterialAllocationProof;
    allocationId: string;
    productionAttemptId: string;
    allocatedByUserId: string;
  }): Promise<AllocationRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      const proof = params.proof;
      await this.lockProductionOrder(tx, proof.orderId, [
        'PRODUCTION_AUTHORIZED',
        'IN_PRODUCTION',
      ]);
      const item = await tx.ring_items.findFirst({
        where: {
          id: proof.ringItemId,
          order_id: proof.orderId,
          current_version_id: proof.ringItemVersionId,
          final_confirmation_items: {
            some: {
              final_confirmation_id: proof.finalConfirmationId,
              ring_item_version_id: proof.ringItemVersionId,
              final_confirmations: {
                status: 'ACTIVE',
                order_id: proof.orderId,
              },
            },
          },
        },
        include: {
          ring_item_versions_ring_items_current_version_idToring_item_versions:
            { include: { ring_item_version_gemstones: true } },
        },
      });
      if (!item || proof.attemptId !== params.productionAttemptId)
        throw new ConflictException(
          'Production lock does not match the allocation',
        );
      await lockAllocationGemstone(tx, params.allocationId);
      await lockAllocationStockLot(tx, params.allocationId);
      const allocation = await tx.allocations.findUnique({
        where: { id: params.allocationId },
        include: {
          certified_gemstones: { select: { purchase_cost: true } },
          stock_lots: { select: { unit_cost: true } },
        },
      });
      if (!allocation || allocation.ring_item_id !== item.id)
        throw new ConflictException(
          'Allocation does not belong to the production ring',
        );
      if (
        allocation.status === 'ALLOCATED' &&
        allocation.production_attempt_id === proof.attemptId
      )
        return allocation;
      if (!proof.openForAllocation)
        throw new ConflictException(
          'Production attempt is not open for material allocation',
        );
      if (
        allocation.production_attempt_id &&
        allocation.production_attempt_id !== proof.attemptId
      ) {
        throw new ConflictException(
          'Allocation is bound to a different attempt',
        );
      }
      if (allocation.certified_gemstone_id) {
        const lockedStones =
          item
            .ring_item_versions_ring_items_current_version_idToring_item_versions
            ?.ring_item_version_gemstones ?? [];
        if (
          !lockedStones.some(
            (stone) =>
              stone.certified_gemstone_id === allocation.certified_gemstone_id,
          )
        ) {
          throw new ConflictException(
            'Certified gemstone does not match the locked version',
          );
        }
        if (allocation.status !== 'RESERVED')
          throw new Error('INVALID_ALLOCATION_STATUS');
        const gemstone = await tx.certified_gemstones.updateMany({
          where: { id: allocation.certified_gemstone_id, status: 'RESERVED' },
          data: { status: 'ALLOCATED', updated_at: new Date() },
        });
        if (!gemstone.count) throw new Error('INVALID_ALLOCATION_STATUS');
      } else if (
        allocation.status !== 'RESERVED' &&
        allocation.status !== 'HOLD'
      ) {
        throw new Error('INVALID_ALLOCATION_STATUS');
      }

      const updated = await tx.allocations.update({
        where: { id: params.allocationId },
        data: {
          status: 'ALLOCATED',
          production_attempt_id: params.productionAttemptId,
          allocated_by_user_id: params.allocatedByUserId,
          updated_at: new Date(),
        },
      });
      await this.recordProductionMovement(
        tx,
        updated,
        'ALLOCATE',
        params.allocatedByUserId,
        allocation.certified_gemstones?.purchase_cost ??
          allocation.stock_lots?.unit_cost ??
          null,
        { lockId: proof.lockId, ringItemVersionId: proof.ringItemVersionId },
      );
      return updated;
    });

    return toAllocationRecord(row);
  }

  async consumeInventory(params: {
    allocationId: string;
    allocatedByUserId: string;
  }): Promise<AllocationRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      await lockAllocationGemstone(tx, params.allocationId);
      await lockAllocationStockLot(tx, params.allocationId);
      const allocation = await tx.allocations.findUnique({
        where: { id: params.allocationId },
        include: { stock_lots: true, certified_gemstones: true },
      });
      if (!allocation) throw new Error('ALLOCATION_NOT_FOUND');
      await this.requireNonRecoveryAllocation(tx, allocation);
      if (allocation.status !== 'ALLOCATED') {
        throw new Error('INVALID_ALLOCATION_STATUS');
      }

      const now = new Date();
      if (allocation.stock_lot_id && allocation.stock_lots) {
        const lot = allocation.stock_lots;
        const nextOnHand = lot.quantity_on_hand - allocation.quantity;
        const nextReserved = lot.quantity_reserved - allocation.quantity;
        if (nextOnHand < 0 || nextReserved < 0) {
          throw new ConflictException(
            'Stock reservation balance is inconsistent',
          );
        }
        await tx.stock_lots.update({
          where: { id: allocation.stock_lot_id },
          data: {
            quantity_on_hand: nextOnHand,
            quantity_reserved: nextReserved,
            status: nextOnHand <= 0 ? 'INACTIVE' : 'ACTIVE',
            updated_at: now,
          },
        });

        await tx.inventory_movements.create({
          data: {
            movement_type: 'CONSUME',
            stock_lot_id: allocation.stock_lot_id,
            allocation_id: allocation.id,
            ring_item_id: allocation.ring_item_id,
            production_attempt_id: allocation.production_attempt_id,
            quantity: allocation.quantity,
            unit_cost_snapshot: lot.unit_cost,
            reason: 'Consumed for production',
            performed_by_user_id: params.allocatedByUserId || null,
            occurred_at: now,
          },
        });
      }

      if (allocation.certified_gemstone_id && allocation.certified_gemstones) {
        const gem = allocation.certified_gemstones;
        await tx.certified_gemstones.update({
          where: { id: allocation.certified_gemstone_id },
          data: { status: 'USED', updated_at: now },
        });

        await tx.inventory_movements.create({
          data: {
            movement_type: 'CONSUME',
            certified_gemstone_id: allocation.certified_gemstone_id,
            allocation_id: allocation.id,
            ring_item_id: allocation.ring_item_id,
            production_attempt_id: allocation.production_attempt_id,
            quantity: 1,
            unit_cost_snapshot: gem.purchase_cost ?? 0,
            reason: 'Mounted gemstone for production',
            performed_by_user_id: params.allocatedByUserId || null,
            occurred_at: now,
          },
        });
      }

      return tx.allocations.update({
        where: { id: params.allocationId },
        data: { status: 'CONSUMED', updated_at: now },
      });
    });

    return toAllocationRecord(row);
  }

  async releaseInventory(params: {
    allocationId: string;
    reason?: string;
    allocatedByUserId: string;
  }): Promise<AllocationRecord> {
    const row = await this.prisma.$transaction(async (tx) => {
      await lockAllocationGemstone(tx, params.allocationId);
      await lockAllocationStockLot(tx, params.allocationId);
      const allocation = await tx.allocations.findUnique({
        where: { id: params.allocationId },
        include: { stock_lots: true, certified_gemstones: true },
      });
      if (!allocation) throw new Error('ALLOCATION_NOT_FOUND');
      await this.requireNonRecoveryAllocation(tx, allocation);
      if (
        allocation.status === 'CONSUMED' ||
        allocation.status === 'RELEASED' ||
        allocation.status === 'EXPIRED'
      ) {
        throw new Error('INVALID_ALLOCATION_STATUS');
      }

      const now = new Date();
      if (allocation.stock_lot_id) {
        return releaseStockLotAllocation(
          tx,
          { ...allocation, stock_lot_id: allocation.stock_lot_id },
          now,
          params.reason ?? 'Stock lot allocation released',
          params.allocatedByUserId,
        );
      }

      const released = await tx.allocations.update({
        where: { id: params.allocationId },
        data: { status: 'RELEASED', updated_at: now },
      });
      if (allocation.certified_gemstone_id) {
        await restoreCertifiedAvailability(tx, allocation, now);
        await recordCertifiedRelease(
          tx,
          allocation,
          params.reason ?? 'Certified gemstone released',
          now,
          params.allocatedByUserId,
        );
      }
      return released;
    });

    return toAllocationRecord(row);
  }

  private async requireNonRecoveryAllocation(
    tx: Prisma.TransactionClient,
    allocation: allocations,
  ) {
    if (!allocation.certified_gemstone_id || !allocation.production_attempt_id)
      return;
    const recovery = await tx.inventory_movements.findFirst({
      where: {
        allocation_id: allocation.id,
        movement_type: 'ALLOCATE',
        metadata_json: { path: ['source'], equals: STONE_RECOVERY_SOURCE },
      },
      select: { id: true },
    });
    if (recovery)
      throw new ConflictException(
        'Manage this certified gemstone through its recovery Work Order',
      );
  }

  async findAvailableStock(input: {
    variantIds: string[];
    gemstoneOptionIds: string[];
  }): Promise<AvailableStock> {
    const variants = new Set<string>();
    const stones = new Set<string>();
    if (input.variantIds.length === 0 && input.gemstoneOptionIds.length === 0) {
      return { variantIds: variants, gemstoneOptionIds: stones };
    }
    const [lots, certified] = await Promise.all([
      this.prisma.stock_lots.findMany({
        where: {
          status: 'ACTIVE',
          OR: [
            {
              stock_type: 'RING_BLANK',
              template_variant_id: { in: input.variantIds },
            },
            {
              stock_type: 'GEMSTONE',
              gemstone_option_id: { in: input.gemstoneOptionIds },
            },
          ],
        },
        select: {
          stock_type: true,
          template_variant_id: true,
          gemstone_option_id: true,
          quantity_on_hand: true,
          quantity_reserved: true,
        },
      }),
      input.gemstoneOptionIds.length === 0
        ? Promise.resolve([])
        : this.prisma.certified_gemstones.findMany({
            where: {
              status: 'AVAILABLE',
              gemstone_option_id: { in: input.gemstoneOptionIds },
            },
            select: { gemstone_option_id: true },
            distinct: ['gemstone_option_id'],
          }),
    ]);
    for (const lot of lots) {
      if (Number(lot.quantity_on_hand) - Number(lot.quantity_reserved) <= 0) {
        continue;
      }
      if (lot.stock_type === 'RING_BLANK' && lot.template_variant_id) {
        variants.add(lot.template_variant_id);
      } else if (lot.stock_type === 'GEMSTONE' && lot.gemstone_option_id) {
        stones.add(lot.gemstone_option_id);
      }
    }
    for (const stone of certified) {
      if (stone.gemstone_option_id) {
        stones.add(stone.gemstone_option_id);
      }
    }
    return { variantIds: variants, gemstoneOptionIds: stones };
  }
}

const BLANK_IDENTITY_SELECT = {
  standard_size: true,
  ring_templates: { select: { name: true } },
  materials: { select: { name: true } },
} as const satisfies Prisma.template_variantsSelect;

const GEMSTONE_IDENTITY_SELECT = {
  name: true,
  stone_type: true,
  shape: true,
  length_mm: true,
  width_mm: true,
  color_grade: true,
  clarity_grade: true,
} as const satisfies Prisma.gemstone_optionsSelect;

type BlankIdentityRow = Prisma.template_variantsGetPayload<{
  select: typeof BLANK_IDENTITY_SELECT;
}>;
type GemstoneIdentityRow = Prisma.gemstone_optionsGetPayload<{
  select: typeof GEMSTONE_IDENTITY_SELECT;
}>;

/** J-BE-04: business identification of an allocation (names, codes, certificate), never costs. */
function materialIdentity(row: {
  stock_lots: {
    stock_code: string;
    lot_code: string | null;
    template_variants: BlankIdentityRow | null;
    gemstone_options: GemstoneIdentityRow | null;
  } | null;
  certified_gemstones: {
    internal_code: string;
    certificate_provider: string | null;
    certificate_number: string | null;
    gemstone_options: GemstoneIdentityRow;
  } | null;
}): MaterialIdentity {
  const certified = row.certified_gemstones;
  const blank = row.stock_lots?.template_variants;
  const gemstone =
    certified?.gemstone_options ?? row.stock_lots?.gemstone_options;
  const stockCode =
    certified?.internal_code ??
    row.stock_lots?.lot_code ??
    row.stock_lots?.stock_code;
  return {
    ...(blank && {
      displayName: `${blank.ring_templates.name} - ${blank.materials.name}`,
      specification: `${blank.materials.name}, size ${Number(blank.standard_size)}`,
    }),
    ...(gemstone && {
      displayName: gemstone.name,
      specification: gemstoneSpecification(gemstone),
    }),
    ...(stockCode && { stockCode }),
    ...(certified?.certificate_provider && {
      certificateProvider: certified.certificate_provider,
    }),
    ...(certified?.certificate_number && {
      certificateNumber: certified.certificate_number,
    }),
  };
}

function gemstoneSpecification(option: GemstoneIdentityRow): string {
  return [
    option.stone_type,
    option.shape,
    `${Number(option.length_mm)}x${Number(option.width_mm)} mm`,
    option.color_grade && `color ${option.color_grade}`,
    option.clarity_grade && `clarity ${option.clarity_grade}`,
  ]
    .filter(Boolean)
    .join(', ');
}
