import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import {
  FINAL_QC_QUEUE_STATUSES,
  type ApplyFinalQcDispositionRequest,
  type GetOrderFinalQcProofRequest,
  type ListFinalQcQueueRequest,
  type RecordFinalQcRequest,
  type ApplyFinalQcDispositionResponse,
  type ProductionWriteOffItem,
  type VerifiedActor,
} from '@app/contracts';
import { CommerceOrderMilestonesClient } from '../../../../grpc/commerce-order-milestones.client';
import {
  PRODUCTION_MATERIALS,
  type ProductionMaterials,
} from '../../work-orders/application/work-order.repository';
import { WorkOrderPlanningUseCases } from '../../work-orders/application/work-order-planning.use-cases';
import {
  FINAL_QC_REPOSITORY,
  type FinalQcDispositionInput,
  type FinalQcRepository,
  type FinalQcTarget,
  type ScrapFinalQcInput,
} from './final-qc.repository';

@Injectable()
export class FinalQcUseCases {
  constructor(
    @Inject(FINAL_QC_REPOSITORY) private readonly repository: FinalQcRepository,
    private readonly orders: CommerceOrderMilestonesClient,
    private readonly workOrders: WorkOrderPlanningUseCases,
    @Inject(PRODUCTION_MATERIALS)
    private readonly materials: ProductionMaterials,
  ) {}

  queue({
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
    return this.repository.queue(orderId, page, limit, status);
  }

  async record(
    { attemptId, workOrderId, result, checklist, notes }: RecordFinalQcRequest,
    reviewerId: string,
  ) {
    if (
      !isUUID(attemptId) ||
      (workOrderId !== undefined && !isUUID(workOrderId)) ||
      (result !== 'PASS' && result !== 'FAIL')
    ) {
      throw new BadRequestException('Invalid Final QC attempt or result');
    }
    const marks = [
      checklist?.design,
      checklist?.gemstone,
      checklist?.size,
      checklist?.finishing,
      checklist?.safety,
    ];
    if (
      marks.some((value) => typeof value !== 'boolean') ||
      (result === 'PASS') !== marks.every((value) => value === true) ||
      (notes?.length ?? 0) > 1000
    ) {
      throw new BadRequestException(
        'Final QC result must match the completed checklist',
      );
    }
    const target = await this.repository.findTarget(attemptId);
    const order = await this.getLockedOrder(target);
    const qcResultId = await this.repository.record(
      {
        attemptId,
        workOrderId: workOrderId?.toLowerCase(),
        reviewerId,
        result,
        checklist,
        notes: notes?.trim() || undefined,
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
    if (evidenceNote !== undefined || materials?.length)
      throw new BadRequestException(
        'Material write-off evidence is specific to SCRAP',
      );
    if (
      disposition === 'REWORK' &&
      typeof stepId === 'string' &&
      isUUID(stepId)
    ) {
      const target = await this.repository.findDispositionTarget(
        input.qcResultId,
      );
      const order = await this.getLockedOrder(target);
      return this.repository.applyDisposition(
        { ...input, stepId: stepId.toLowerCase() },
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

  private async getLockedOrder(target: FinalQcTarget) {
    const order = await this.orders.getContext(target.orderId);
    if (
      !order.allNone ||
      order.fulfillmentMode !== 'PICKUP' ||
      order.finalConfirmationId !== target.finalConfirmationId ||
      !order.items?.some(
        (item) =>
          item.ringItemId === target.ringItemId &&
          item.ringItemVersionId === target.ringItemVersionId,
      )
    ) {
      throw new ConflictException(
        'Final QC target does not match a confirmed All-NONE pickup order',
      );
    }
    return order;
  }

  getProof({ orderId, finalConfirmationId }: GetOrderFinalQcProofRequest) {
    if (!isUUID(orderId) || !isUUID(finalConfirmationId)) {
      throw new BadRequestException('Invalid Final QC proof query');
    }
    return this.repository.getProof(orderId, finalConfirmationId);
  }
}
