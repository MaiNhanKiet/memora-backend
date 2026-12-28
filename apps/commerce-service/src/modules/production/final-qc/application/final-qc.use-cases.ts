import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  CERTIFIED_STONE_RECOVERY_ACTIONS,
  FINAL_QC_QUEUE_STATUSES,
  type CertifiedStoneDecision,
  type ApplyFinalQcDispositionRequest,
  type GetOrderFinalQcProofRequest,
  type ListFinalQcQueueRequest,
  type RecordFinalQcRequest,
  type CreateFinalQcEvidenceUploadsRequest,
  type ListAttemptFinalQcResultsRequest,
  type ApplyFinalQcDispositionResponse,
  type ProductionWriteOffItem,
  type ResolveScrapExceptionRequest,
  type ResolveHandoverExceptionRequest,
  type BeginHandoverRecoveryRequest,
  type ResolveProductionExceptionResponse,
  type VerifiedActor,
  type FinalQcChecklist,
  type FinalQcErrorCode,
  type ProductionEngraving,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  ENGRAVING_ASSET_PORT,
  type EngravingAssetPort,
} from '../../../personalization/placement/application/engraving-asset.port';
import {
  PRODUCTION_MATERIALS,
  type ProductionMaterials,
  type StoredEngraving,
} from '../../work-orders/application/work-order.repository';
import { presignStoredEngraving } from '../../work-orders/application/work-order-engraving';
import {
  FinalQcEvidenceUseCase,
  type StoredQcEvidence,
} from './final-qc-evidence.use-case';
import { WorkOrderPlanningUseCases } from '../../work-orders/application/work-order-planning.use-cases';
import {
  FINAL_QC_REPOSITORY,
  type FinalQcDispositionInput,
  type FinalQcRepository,
  type FinalQcTarget,
  type ResolveScrapInput,
  type ScrapFinalQcInput,
} from './final-qc.repository';

/** FP/SW rings, and claim work that re-engraves one (C-12), must report the engraving (MF02-S09, BR21). */
const ENGRAVING_REQUIRED: FinalQcErrorCode = 'FINAL_QC_ENGRAVING_REQUIRED';
/** NONE rings and claim QC without re-engraving have no engraving to report. */
const ENGRAVING_NOT_APPLICABLE: FinalQcErrorCode =
  'FINAL_QC_ENGRAVING_NOT_APPLICABLE';

function hasEntries(value: unknown) {
  return Array.isArray(value) && value.length > 0;
}

@Injectable()
export class FinalQcUseCases {
  constructor(
    @Inject(FINAL_QC_REPOSITORY) private readonly repository: FinalQcRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly workOrders: WorkOrderPlanningUseCases,
    @Inject(PRODUCTION_MATERIALS)
    private readonly materials: ProductionMaterials,
    private readonly photos: FinalQcEvidenceUseCase,
    @Inject(ENGRAVING_ASSET_PORT)
    private readonly engraving: EngravingAssetPort,
  ) {}

  async queue({
    orderId,
    page,
    limit,
    status = 'AWAITING_QC',
  }: ListFinalQcQueueRequest) {
    if (
      (orderId !== undefined && !isUUID(orderId)) ||
      !FINAL_QC_QUEUE_STATUSES.includes(status) ||
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException('Invalid Final QC queue filters');
    }
    const result = await this.repository.queue(orderId, page, limit, status);
    return {
      ...result,
      items: await Promise.all(result.items.map((item) => this.signed(item))),
    };
  }

  /** Swaps the stored SVG key for a short-lived URL (never logged); NONE rings have none. */
  private async signed<T extends { engraving?: StoredEngraving }>(
    record: T,
  ): Promise<Omit<T, 'engraving'> & { engraving?: ProductionEngraving }> {
    const { engraving, ...rest } = record;
    return engraving
      ? {
          ...rest,
          engraving: await presignStoredEngraving(engraving, this.engraving),
        }
      : rest;
  }

  async createEvidenceUploads(
    request: CreateFinalQcEvidenceUploadsRequest,
    reviewerId: string,
  ) {
    if (!isUUID(request.attemptId))
      throw new BadRequestException('Invalid Final QC attempt');
    const claim = await this.repository.claimTarget(
      request.attemptId,
      reviewerId,
    );
    if (claim)
      return this.photos.prepare(request.attemptId, reviewerId, request.files);
    const target = await this.repository.findTarget(request.attemptId);
    const order = await this.getLockedOrder(target);
    if (order.status !== 'IN_PRODUCTION')
      throw new ConflictException('Order is not in production');
    await this.repository.assertCanUploadEvidence(target, reviewerId);
    return this.photos.prepare(target.attemptId, reviewerId, request.files);
  }

  async listAttemptResults(request: ListAttemptFinalQcResultsRequest) {
    if (!isUUID(request.attemptId))
      throw new BadRequestException('Invalid Final QC attempt');
    const claimId = await this.repository.findAttemptClaimId(request.attemptId);
    const rows = await this.repository.listQcResults(request.attemptId);
    const engraving = await this.repository.findEngravingEvidence(
      request.attemptId,
    );
    return {
      results: await Promise.all(
        rows.map(async ({ evidence, reviewerId: _reviewerId, ...row }) => ({
          ...row,
          evidence: await this.photos.view(evidence),
        })),
      ),
      ...(await this.signed(engraving)),
      ...(claimId && { claimId }),
    };
  }

  async record(
    {
      attemptId,
      workOrderId,
      result,
      checklist,
      notes,
      evidenceIds = [],
      claimId,
      requestId,
      measuredSizeBefore,
      measuredSizeAfter,
    }: RecordFinalQcRequest,
    reviewerId: string,
  ) {
    if (
      !isUUID(attemptId) ||
      (workOrderId !== undefined && !isUUID(workOrderId)) ||
      (result !== 'PASS' && result !== 'FAIL')
    ) {
      throw new BadRequestException('Invalid Final QC attempt or result');
    }
    const note = notes?.trim();
    // `engraving` counts when given; whether it must be given depends on the ring (below).
    const marks = [
      checklist?.design,
      checklist?.gemstone,
      checklist?.size,
      checklist?.finishing,
      checklist?.safety,
      ...(checklist?.engraving === undefined ? [] : [checklist.engraving]),
    ];
    if (
      marks.some((value) => typeof value !== 'boolean') ||
      (result === 'PASS') !== marks.every((value) => value === true) ||
      (note?.length ?? 0) > 1000
    ) {
      throw new BadRequestException(
        'Final QC result must match the completed checklist',
      );
    }
    const answers: FinalQcChecklist = {
      design: checklist.design,
      gemstone: checklist.gemstone,
      size: checklist.size,
      finishing: checklist.finishing,
      safety: checklist.safety,
      ...(checklist.engraving !== undefined && {
        engraving: checklist.engraving,
      }),
    };
    if (
      result === 'FAIL' &&
      (!note ||
        evidenceIds.length < 1 ||
        evidenceIds.length > 5 ||
        new Set(evidenceIds).size !== evidenceIds.length)
    )
      throw new BadRequestException(
        'Final QC FAIL requires a note and one to five distinct photos',
      );

    if (claimId !== undefined) {
      if (!isUUID(claimId) || !requestId || !isUUID(requestId) || !workOrderId)
        throw new BadRequestException(
          'Claim, request and Work Order identifiers are required',
        );
      const target = await this.repository.claimTarget(attemptId, reviewerId);
      if (
        !target ||
        target.claimId !== claimId ||
        target.workOrderId !== workOrderId
      )
        throw new ConflictException('QC does not match the claim Work Order');
      // C-12 / Q10: claim work that re-engraves (REMAKE or RE_ENGRAVING on an FP/SW ring) is
      // checked like sales Final QC; other claim work has no engraving to report.
      if (target.engraved && answers.engraving === undefined)
        throw new BadRequestException(ENGRAVING_REQUIRED);
      if (!target.engraved && answers.engraving !== undefined)
        throw new BadRequestException(ENGRAVING_NOT_APPLICABLE);
      if (target.requestedSize !== undefined) {
        if (
          !measuredSizeBefore ||
          !measuredSizeAfter ||
          !Number.isFinite(measuredSizeBefore) ||
          !Number.isFinite(measuredSizeAfter) ||
          measuredSizeBefore <= 0 ||
          measuredSizeAfter <= 0
        ) {
          throw new BadRequestException(
            'Measured sizes before and after resize are required',
          );
        }
        if (
          result === 'PASS' &&
          Math.round(measuredSizeAfter * 100) !==
            Math.round(target.requestedSize * 100)
        ) {
          throw new ConflictException(
            'Measured size does not match the approved resize',
          );
        }
      }
      if (target.paidService) {
        const finance = await this.orders.getClaimFinanceStatus(claimId);
        if (!finance.paid || finance.decisionEventId !== attemptId)
          throw new ConflictException(
            'The approved service quote must be paid',
          );
      }
      const evidence =
        result === 'FAIL'
          ? await this.photos.finalize(
              attemptId,
              reviewerId,
              [...evidenceIds].sort(),
            )
          : undefined;
      const qcResultId = await this.repository.recordClaimQc(
        claimId,
        requestId,
        {
          attemptId,
          workOrderId,
          reviewerId,
          result,
          checklist,
          notes: note || undefined,
          evidence,
          measuredSizeBefore,
          measuredSizeAfter,
        },
      );
      return { qcResultId, result, orderStatus: 'COMPLETED' };
    }
    const target = await this.repository.findTarget(attemptId);
    const order = await this.getLockedOrder(target);
    // F1/F5: each ring by its own type. FP/SW must answer `engraving`; NONE must not.
    const engraved = await this.repository.findEngravingSource(target);
    if (engraved && answers.engraving === undefined)
      throw new BadRequestException(ENGRAVING_REQUIRED);
    if (!engraved && answers.engraving !== undefined)
      throw new BadRequestException(ENGRAVING_NOT_APPLICABLE);
    const orderedIds = [...evidenceIds].sort();
    let evidence: StoredQcEvidence[] | undefined;
    if (result === 'FAIL') {
      const results = await this.repository.listQcResults(target.attemptId);
      const replay = results.find(
        (item) =>
          item.reviewerId === reviewerId &&
          (!workOrderId || item.workOrderId === workOrderId.toLowerCase()) &&
          item.evidence
            .map((photo) => photo.evidenceId)
            .sort()
            .join(',') === orderedIds.join(','),
      );
      if (!replay) {
        await this.repository.assertCanUploadEvidence(target, reviewerId);
        evidence = await this.photos.finalize(
          target.attemptId,
          reviewerId,
          orderedIds,
        );
      } else {
        evidence = replay.evidence;
      }
    }
    const qcResultId = await this.repository.record(
      {
        attemptId,
        workOrderId: workOrderId?.toLowerCase(),
        reviewerId,
        result,
        checklist: answers,
        notes: note || undefined,
        evidence,
      },
      target,
      order.status === 'IN_PRODUCTION',
    );
    const proof = await this.repository.getProof(
      target.orderId,
      target.finalConfirmationId,
    );
    const orderStatus = proof.ready
      ? (
          await this.orders.markReady({
            orderId: target.orderId,
            finalConfirmationId: target.finalConfirmationId,
          })
        ).status
      : order.status;
    return { qcResultId, result, orderStatus };
  }

  async applyDisposition(
    {
      qcResultId,
      disposition,
      stepId,
      reason,
      actor,
      evidenceNote,
      materials,
    }: ApplyFinalQcDispositionRequest,
    managerId: string,
  ) {
    const normalizedReason = reason?.trim();
    if (
      !isUUID(qcResultId) ||
      !normalizedReason ||
      normalizedReason.length > 1000
    ) {
      throw new BadRequestException('Invalid Final QC disposition or reason');
    }
    const input: FinalQcDispositionInput = {
      qcResultId: qcResultId.toLowerCase(),
      managerId,
      reason: normalizedReason,
    };
    if (disposition === 'SCRAP') {
      if (stepId !== undefined)
        throw new BadRequestException(
          'SCRAP does not take a production step ID',
        );
      return this.applyScrap(input, actor, evidenceNote, materials);
    }
    if (
      (disposition !== 'REWORK' && evidenceNote !== undefined) ||
      materials?.length
    )
      throw new BadRequestException(
        'Material write-off evidence is specific to SCRAP',
      );
    if (
      disposition === 'REWORK' &&
      typeof stepId === 'string' &&
      isUUID(stepId)
    ) {
      const note = evidenceNote?.trim();
      if (!note || note.length > 1000)
        throw new BadRequestException('REWORK requires an evidence note');
      const target = await this.repository.findDispositionTarget(
        input.qcResultId,
      );
      const order = await this.getLockedOrder(target);
      return this.repository.applyDisposition(
        { ...input, stepId: stepId.toLowerCase(), evidenceNote: note },
        target,
        order.status === 'IN_PRODUCTION',
      );
    }
    if (disposition !== 'REMAKE' || stepId !== undefined) {
      throw new BadRequestException(
        'REWORK requires a step ID and REMAKE cannot specify one',
      );
    }

    const target = await this.repository.findDispositionTarget(
      input.qcResultId,
    );
    const [order, production] = await Promise.all([
      this.getLockedOrder(target),
      this.orders.getProductionContext(target.orderId),
    ]);
    const ring = production.items?.find(
      (item) =>
        item.ringItemId === target.ringItemId &&
        item.ringItemVersionId === target.ringItemVersionId,
    );
    if (
      production.finalConfirmationId !== target.finalConfirmationId ||
      !ring ||
      ring.gemstones?.some((gem) => gem.certifiedGemstoneId)
    ) {
      throw new ConflictException(
        'Remake requires a confirmed ring with a blank and ordinary stones only',
      );
    }

    const preparation = await this.workOrders.prepareRemake(
      target.orderId,
      target.finalConfirmationId,
      target.attemptId,
      ring,
    );
    const decision = await this.repository.beginRemake(
      input,
      target,
      preparation.sourceWorkOrderId,
      order.status === 'IN_PRODUCTION' && production.status === 'IN_PRODUCTION',
    );
    let work = decision.workOrder;
    if (!work) {
      const planned = await this.workOrders.planRemake(
        preparation,
        decision.newAttemptId,
        input.qcResultId,
        actor,
        decision.managerId,
      );
      work = { id: planned.workOrderId, status: planned.status };
    }
    return {
      qcResultId: input.qcResultId,
      disposition: 'REMAKE' as const,
      attemptId: target.attemptId,
      newAttemptId: decision.newAttemptId,
      workOrderId: work.id,
      workOrderStatus: work.status,
    };
  }

  resolveHandoverException(
    request: ResolveHandoverExceptionRequest,
    managerId: string,
  ) {
    const { exceptionId, requestId, decision, stepId } = request;
    const reason = request.reason?.trim();
    if (
      !isUUID(exceptionId) ||
      !isUUID(requestId) ||
      !reason ||
      reason.length > 1000 ||
      hasEntries(request.certifiedStoneDecisions) ||
      (decision === 'REWORK'
        ? !stepId || !isUUID(stepId)
        : stepId !== undefined)
    )
      throw new BadRequestException('Invalid handover recovery decision');
    return this.repository.resolveHandoverException({
      exceptionId: exceptionId.toLowerCase(),
      requestId: requestId.toLowerCase(),
      decision,
      managerId,
      reason,
      stepId: stepId?.toLowerCase(),
    });
  }

  async synchronizeHandoverRecovery(
    request: BeginHandoverRecoveryRequest,
    action: 'BEGIN' | 'FINISH',
  ): Promise<boolean> {
    if (action === 'BEGIN') {
      const state = await this.orders.beginRecovery(request);
      return (
        state.status === 'IN_PRODUCTION' &&
        state.recoveryId === request.recoveryId
      );
    }
    const proof = await this.repository.getProof(
      request.orderId,
      request.finalConfirmationId,
      request.recoveryId,
    );
    if (!proof.ready || proof.recoveryId !== request.recoveryId) return false;
    const state = await this.orders.markReady(request);
    if (
      state.status !== 'READY_FOR_HANDOVER' ||
      state.recoveryId !== request.recoveryId
    )
      return false;
    await this.repository.acknowledgeHandoverRecovery(
      request.orderId,
      request.recoveryId,
    );
    return true;
  }

  async resolveProductionException(
    {
      actor,
      reason,
      exceptionId,
      decision,
      certifiedStoneDecisions,
    }: ResolveScrapExceptionRequest,
    managerId: string,
  ): Promise<ResolveProductionExceptionResponse> {
    const normalizedReason = reason?.trim();
    if (
      !isUUID(exceptionId) ||
      decision !== 'REMAKE' ||
      !normalizedReason ||
      normalizedReason.length > 1000
    )
      throw new BadRequestException('Invalid post-scrap production decision');
    const input: ResolveScrapInput = {
      exceptionId: exceptionId.toLowerCase(),
      managerId,
      reason: normalizedReason,
      certifiedStoneDecisions: this.normalizeStoneDecisions(
        certifiedStoneDecisions ?? [],
      ),
    };
    const target = await this.repository.findScrapTarget(input.exceptionId);
    const [order, production] = await Promise.all([
      this.getLockedOrder(target),
      this.orders.getProductionContext(target.orderId),
    ]);
    const ring = production.items?.find(
      (item) =>
        item.ringItemId === target.ringItemId &&
        item.ringItemVersionId === target.ringItemVersionId,
    );
    if (!ring || production.finalConfirmationId !== target.finalConfirmationId)
      throw new ConflictException('Remake requires the confirmed ring version');
    if (
      input.certifiedStoneDecisions.length !==
      (ring.gemstones?.filter(({ certifiedGemstoneId }) => certifiedGemstoneId)
        .length ?? 0)
    )
      throw new ConflictException(
        'Select an action for every certified gemstone',
      );
    const preparation = await this.workOrders.prepareRemake(
      target.orderId,
      target.finalConfirmationId,
      target.attemptId,
      ring,
    );
    const recovery = await this.repository.beginScrapRecovery(
      input,
      target,
      preparation.sourceWorkOrderId,
      order.status === 'IN_PRODUCTION' && production.status === 'IN_PRODUCTION',
    );
    let work = recovery.workOrder;
    if (!work) {
      try {
        const planned = await this.workOrders.planRemake(
          preparation,
          recovery.newAttemptId,
          input.exceptionId,
          actor,
          recovery.managerId,
          {
            exceptionId: input.exceptionId,
            sourceAttemptId: target.attemptId,
            finalConfirmationId: target.finalConfirmationId,
            writeOffs: recovery.writeOffs,
            certifiedStoneDecisions: input.certifiedStoneDecisions,
          },
          recovery.approvedSelections,
        );
        work = { id: planned.workOrderId, status: planned.status };
      } catch (error) {
        if (
          input.certifiedStoneDecisions.length &&
          error instanceof ConflictException
        )
          await this.repository.allowRecoveryReselection(
            recovery.recoveryId,
            input.certifiedStoneDecisions,
          );
        throw error;
      }
    }
    return {
      exceptionId: input.exceptionId,
      decision,
      sourceAttemptId: target.attemptId,
      newAttemptId: recovery.newAttemptId,
      workOrderId: work.id,
      workOrderStatus: work.status,
    };
  }

  private normalizeStoneDecisions(stones: CertifiedStoneDecision[]) {
    const normalized = stones
      .map((stone): CertifiedStoneDecision => {
        if (
          !isUUID(stone.sourceAllocationId) ||
          !CERTIFIED_STONE_RECOVERY_ACTIONS.includes(stone.action) ||
          !stone.inspectionNote?.trim() ||
          stone.inspectionNote.length > 1000 ||
          !stone.certificateNumber?.trim() ||
          stone.certificateNumber.length > 150 ||
          (stone.action === 'REPLACE_EQUIVALENT'
            ? !isUUID(stone.replacementGemstoneId)
            : stone.replacementGemstoneId !== undefined)
        )
          throw new BadRequestException(
            'Invalid certified gemstone recovery decision',
          );
        return {
          sourceAllocationId: stone.sourceAllocationId.toLowerCase(),
          action: stone.action,
          inspectionNote: stone.inspectionNote.trim(),
          certificateNumber: stone.certificateNumber.trim(),
          replacementGemstoneId: stone.replacementGemstoneId?.toLowerCase(),
        };
      })
      .sort((left, right) =>
        left.sourceAllocationId.localeCompare(right.sourceAllocationId),
      );
    if (
      new Set(normalized.map(({ sourceAllocationId }) => sourceAllocationId))
        .size !== normalized.length
    )
      throw new BadRequestException('Duplicate certified gemstone decision');
    return normalized;
  }

  private async applyScrap(
    disposition: FinalQcDispositionInput,
    actor: VerifiedActor,
    evidence: string | undefined,
    selection: ProductionWriteOffItem[] | undefined,
  ): Promise<ApplyFinalQcDispositionResponse> {
    const evidenceNote = evidence?.trim();
    if (
      !evidenceNote ||
      evidenceNote.length > 1000 ||
      !selection?.length ||
      selection.some(
        (item) =>
          !isUUID(item.allocationId) ||
          !Number.isInteger(item.quantity) ||
          item.quantity <= 0 ||
          item.quantity > 2147483647,
      )
    ) {
      throw new BadRequestException(
        'Select the consumed materials and describe their condition',
      );
    }
    const materials = selection
      .map((item) => ({
        allocationId: item.allocationId.toLowerCase(),
        quantity: item.quantity,
      }))
      .sort((a, b) => a.allocationId.localeCompare(b.allocationId));
    if (
      new Set(materials.map((item) => item.allocationId)).size !==
      materials.length
    )
      throw new BadRequestException('Duplicate scrap allocation');

    const input: ScrapFinalQcInput = {
      ...disposition,
      evidenceNote,
      materials,
    };
    const target = await this.repository.findDispositionTarget(
      input.qcResultId,
    );
    const order = await this.getLockedOrder(target);
    let decision = await this.repository.beginScrap(
      input,
      target,
      order.status === 'IN_PRODUCTION',
    );
    if (!decision.completedAt) {
      const receipt = await this.materials.writeOff({
        actor,
        ...target,
        qcResultId: input.qcResultId,
        reason: decision.reason,
        evidenceNote: decision.evidenceNote,
        materials: decision.materials,
      });
      const writeOffs = receipt.writeOffs
        ?.slice()
        .sort((a, b) => a.allocationId.localeCompare(b.allocationId));
      if (
        receipt.attemptId !== target.attemptId ||
        receipt.qcResultId !== input.qcResultId ||
        !writeOffs ||
        writeOffs.length !== materials.length ||
        new Set(writeOffs.map((item) => item.movementId)).size !==
          materials.length ||
        !materials.every(
          (item, index) =>
            writeOffs[index].allocationId === item.allocationId &&
            writeOffs[index].quantity === item.quantity &&
            isUUID(writeOffs[index].movementId),
        )
      ) {
        throw new ServiceUnavailableException(
          'Commerce write-off proof is incomplete',
        );
      }
      decision = await this.repository.completeScrap(input, target, writeOffs);
    }
    return {
      qcResultId: input.qcResultId,
      disposition: 'SCRAP',
      attemptId: target.attemptId,
      workOrderId: decision.workOrderId,
      workOrderStatus: decision.workOrderStatus,
      attemptStatus: 'SCRAPPED',
      writeOffs: decision.writeOffs,
    };
  }

  /**
   * Every Final QC action (record, photos, rework, remake, scrap) accepts NONE, FP and SW rings
   * of a PICKUP or DELIVERY order; handover recovery keeps its own scope (F6).
   */
  private async getLockedOrder(target: FinalQcTarget) {
    const order = await this.orders.getContext(target.orderId);
    if (
      (order.fulfillmentMode !== 'PICKUP' &&
        order.fulfillmentMode !== 'DELIVERY' &&
        !(await this.repository.isHandoverRecoveryRing(target))) ||
      order.finalConfirmationId !== target.finalConfirmationId ||
      !order.items?.some(
        (item) =>
          item.ringItemId === target.ringItemId &&
          item.ringItemVersionId === target.ringItemVersionId,
      )
    ) {
      throw new ConflictException(
        'Final QC target does not match the confirmed order for this action',
      );
    }
    return order;
  }

  getProof({
    orderId,
    finalConfirmationId,
    recoveryId,
    purpose,
  }: GetOrderFinalQcProofRequest) {
    if (!isUUID(orderId) || !isUUID(finalConfirmationId)) {
      throw new BadRequestException('Invalid Final QC proof query');
    }
    if (
      (recoveryId !== undefined && !isUUID(recoveryId)) ||
      (purpose !== undefined && purpose !== 'BEGIN_HANDOVER_RECOVERY')
    )
      throw new BadRequestException('Invalid handover proof scope');
    return this.repository.getProof(
      orderId,
      finalConfirmationId,
      recoveryId,
      purpose,
    );
  }
}
