import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { computePlanFingerprint } from '@app/common';
import { isUUID } from 'class-validator';
import type {
  CertifiedStoneDecision,
  CreateWorkOrderRequest,
  GetOrderProductionContextResponse,
  ProductionClaimContext,
  ProductionWorkOrder,
  AssignWorkOrderRequest,
  ListAssignedWorkOrdersRequest,
  ListWorkOrderPlanningOptionsRequest,
  PreviewWorkOrderRequest,
  WorkOrderPreview,
  ProductionOrderRing,
  PostScrapAllocation,
  ProductionMaterialAllocation,
  VerifiedActor,
} from '@app/contracts';
import { qcEvidenceViews } from './qc-evidence-views';
import {
  ENGRAVING_ASSET_PORT,
  type EngravingAssetPort,
} from '../../../personalization/placement/application/engraving-asset.port';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../../personalization/shared/object-storage/object-storage.port';
import {
  RING_AR_TARGET_PORT,
  type RingArTargetPort,
} from '../../../personalization/ar-target/application/ring-ar-target.port';
import { checksumLockedSvg, withEngravingUrl } from './work-order-engraving';
import {
  claimWorkContext,
  requiresPaidServiceQuote,
  type ClaimFinanceRead,
} from './claim-work-context';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  WORK_ORDER_REPOSITORY,
  JEWELER_AUTHORIZATION,
  PRODUCTION_MATERIALS,
  type WorkOrderRepository,
  type ProductionMaterials,
  type ProductionPreparation,
  type RemakePreparation,
  type JewelerAuthorization,
  type ClaimQcSizes,
} from './work-order.repository';

import {
  CLAIM_RESOLUTION_REPOSITORY,
  type ClaimResolutionRepository,
} from '../../../after-sales/claims/application/claim-resolution.repository';

/** J-05b: the detail's orderStatus when Commerce does not answer. */
export const ORDER_STATUS_UNKNOWN = 'UNKNOWN';

@Injectable()
export class WorkOrderPlanningUseCases {
  private readonly logger = new Logger(WorkOrderPlanningUseCases.name);

  constructor(
    @Inject(WORK_ORDER_REPOSITORY)
    private readonly workOrders: WorkOrderRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    @Inject(PRODUCTION_MATERIALS)
    private readonly materials: ProductionMaterials,
    @Inject(CLAIM_RESOLUTION_REPOSITORY)
    private readonly claims: ClaimResolutionRepository,
    @Inject(JEWELER_AUTHORIZATION) private readonly iam: JewelerAuthorization,
    @Inject(ENGRAVING_ASSET_PORT)
    private readonly engraving: EngravingAssetPort,
    @Inject(OBJECT_STORAGE_PORT) private readonly storage: ObjectStoragePort,
    @Inject(RING_AR_TARGET_PORT) private readonly arTargets: RingArTargetPort,
  ) {}

  async create(request: CreateWorkOrderRequest, managerId: string) {
    const { orderId, ringItemId, routeId, actor } = request;
    if (![orderId, ringItemId, routeId].every((id) => isUUID(id)))
      throw new BadRequestException('Invalid Work Order inputs');
    if (
      (request.requestId !== undefined && !isUUID(request.requestId, '4')) ||
      (request.expectedRouteVersion !== undefined &&
        (!Number.isInteger(request.expectedRouteVersion) ||
          request.expectedRouteVersion < 1)) ||
      (request.expectedPlanFingerprint !== undefined &&
        !/^[0-9a-f]{16}$/.test(request.expectedPlanFingerprint))
    )
      throw new BadRequestException('Invalid Work Order request controls');
    if (request.claimId !== undefined) {
      if (
        request.requestId !== undefined ||
        request.expectedRouteVersion !== undefined ||
        request.expectedPlanFingerprint !== undefined
      )
        throw new BadRequestException(
          'requestId, expectedRouteVersion and expectedPlanFingerprint apply to the original Work Order only',
        );
      if (!isUUID(request.claimId))
        throw new BadRequestException('Invalid claim identifier');
      const claim = await this.claims.getContext(request.claimId);
      if (
        claim.orderId !== orderId ||
        claim.ringItemId !== ringItemId ||
        claim.status !== 'RESOLUTION_IN_PROGRESS' ||
        claim.holder !== 'STORE' ||
        ![
          'WARRANTY_AUTHORIZED',
          'PLAN_AUTHORIZED',
          'WAITING_SERVICE_QUOTE',
          'REMAKE_AUTHORIZED',
          'REWORK_AUTHORIZED',
        ].includes(claim.processingStatus ?? '')
      ) {
        throw new ConflictException(
          'Approved claim and store custody are required',
        );
      }
      if (claim.processingStatus === 'WAITING_SERVICE_QUOTE') {
        const finance = await this.orders.getClaimFinanceStatus(claim.claimId);
        if (!finance.paid || finance.decisionEventId !== claim.decisionEventId)
          throw new ConflictException(
            'The current approved service quote must be paid before planning',
          );
      }
      const order = await this.orders.getProductionContext(orderId);
      const ring = order.items?.find(
        (item) =>
          item.ringItemId === ringItemId &&
          item.ringItemVersionId === claim.ringItemVersionId,
      );
      if (order.status !== 'COMPLETED' || !ring)
        throw new ConflictException('The original confirmed ring is required');
      const certifiedCount =
        ring.gemstones?.filter((gem) => gem.certifiedGemstoneId).length ?? 0;
      if (
        claim.decisionCode === 'REMAKE_APPROVED' &&
        certifiedCount &&
        (claim.certifiedStoneDecisions?.length !== certifiedCount ||
          claim.certifiedInspectionEventId !== claim.custodyId)
      ) {
        throw new ConflictException(
          'A verified certified-stone recovery or replacement is required before remake',
        );
      }
      const input = await this.workOrders.prepareClaim(
        claim,
        ring,
        routeId,
        managerId,
      );
      // A6: a remake or rework builds the AR target again (same key, overwritten).
      const rebuildTarget = ['REMAKE_AUTHORIZED', 'REWORK_AUTHORIZED'].includes(
        claim.processingStatus ?? '',
      );
      const planned = input.claimWork?.requiresMaterials
        ? await this.allocateAndPlan(
            input,
            actor,
            managerId,
            undefined,
            undefined,
            claim.certifiedStoneDecisions?.length
              ? [claim.certifiedStoneDecisions]
              : undefined,
          )
        : await this.workOrders.plan(input, [], managerId);
      if (rebuildTarget) this.queueArTarget(orderId, ring);
      return planned;
    }
    const context = await this.orders.getProductionContext(orderId);
    const ring = context.items?.find((item) => item.ringItemId === ringItemId);
    if (
      !ring ||
      !['PRODUCTION_AUTHORIZED', 'IN_PRODUCTION'].includes(context.status)
    ) {
      throw new ConflictException(
        'Order must be authorized before creating a Work Order',
      );
    }
    // 409 ENGRAVING_NOT_APPROVED / ENGRAVING_ASSET_MISSING: no package without its engraving.
    const locked = await this.engraving.getLockedEngravingAsset({
      orderId,
      ringItemId,
      ringItemVersionId: ring.ringItemVersionId,
    });
    const input = await this.workOrders.prepare(
      orderId,
      context.finalConfirmationId,
      ring,
      routeId,
      managerId,
      locked.kind === 'ENGRAVED'
        ? {
            ...locked,
            svgChecksum: await checksumLockedSvg(
              this.storage,
              locked.vectorAssetKey,
            ),
          }
        : undefined,
      request.expectedRouteVersion,
    );
    const preparation = {
      ...input,
      workOrderId: request.requestId?.toLowerCase(),
    };
    const planned =
      input.existingWorkOrderId !== undefined
        ? await this.workOrders.plan(preparation, [], managerId)
        : await this.allocateAndPlan(
            {
              ...preparation,
              expectedPlanFingerprint: request.expectedPlanFingerprint,
            },
            actor,
            managerId,
          );
    this.queueArTarget(orderId, ring);
    return planned;
  }

  /**
   * A6. After the Work Order is committed: builds the ring's AR target and records its key on
   * the memory card. Not awaited and never rejects, so it cannot delay, fail or roll back the
   * Work Order; a repeat (or the next remake) overwrites the same key.
   */
  private queueArTarget(orderId: string, ring: ProductionOrderRing): void {
    void this.arTargets.createForRingItem({
      orderId,
      ringItemId: ring.ringItemId,
      ringItemVersionId: ring.ringItemVersionId,
      templateVariantId: ring.templateVariantId,
    });
  }

  /**
   * G08.1a. Read-only: what `create` would use now. The route version goes back as
   * `expectedRouteVersion`; the system still picks the lots, this only shows them.
   */
  async preview(request: PreviewWorkOrderRequest): Promise<WorkOrderPreview> {
    const { orderId, ringItemId, routeId } = request;
    if (![orderId, ringItemId, routeId].every((id) => isUUID(id)))
      throw new BadRequestException('Invalid Work Order preview inputs');
    const context = await this.orders.getProductionContext(orderId);
    const ring = context.items?.find((item) => item.ringItemId === ringItemId);
    if (
      !ring ||
      !['PRODUCTION_AUTHORIZED', 'IN_PRODUCTION'].includes(context.status)
    ) {
      throw new ConflictException(
        'Order must be authorized before creating a Work Order',
      );
    }
    const locked = await this.engraving.getLockedEngravingAsset({
      orderId,
      ringItemId,
      ringItemVersionId: ring.ringItemVersionId,
    });
    const plan = await this.workOrders.previewPrepare(
      orderId,
      context.finalConfirmationId,
      ring,
      routeId,
      locked.kind === 'ENGRAVED',
    );
    const materials = plan.existingWorkOrderId
      ? undefined
      : await this.materials.preview({
          actor: request.actor,
          orderId,
          ringItemId,
          ringItemVersionId: ring.ringItemVersionId,
        });
    return {
      orderId,
      ringItemId,
      ringItemVersionId: ring.ringItemVersionId,
      routeId,
      routeVersion: plan.routeVersion,
      lockId: plan.lockId,
      finalConfirmationId: context.finalConfirmationId,
      steps: plan.steps.map((step) => ({
        code: step.code,
        name: step.name,
        sequenceNo: step.sequenceNo,
        requiredSkills: step.requiredSkills,
        depthMeasurementRequired: step.laser?.depthMeasurementRequired,
      })),
      lots: materials?.lots ?? [],
      certifiedGemstoneIds: materials?.certifiedGemstoneIds ?? [],
      planFingerprint: computePlanFingerprint(
        materials?.lots ?? [],
        materials?.certifiedGemstoneIds ?? [],
      ),
      shortages: materials?.shortages ?? [],
      certifiedReady: materials?.certifiedReady ?? true,
      existingWorkOrderId: plan.existingWorkOrderId,
    };
  }

  /**
   * FP/SW rings keep LASER_ENGRAVE (F2): the remake engraves the same locked SVG, so the stored
   * file must still hash to the checksum bound in the package before anything changes state.
   */
  async prepareRemake(
    orderId: string,
    confirmationId: string,
    sourceAttemptId: string,
    ring: ProductionOrderRing,
  ) {
    const preparation = await this.workOrders.prepareRemake(
      orderId,
      confirmationId,
      sourceAttemptId,
      ring,
    );
    const file = preparation.lockedLaserFile;
    if (
      file &&
      (await checksumLockedSvg(this.storage, file.vectorAssetKey)) !==
        file.svgChecksum
    )
      throw new ConflictException(
        'Laser file or profile has changed since the production lock',
      );
    return preparation;
  }

  async planRemake(
    preparation: RemakePreparation,
    newAttemptId: string,
    qcResultId: string,
    actor: VerifiedActor,
    managerId: string,
    postScrap?: PostScrapAllocation,
    approvedSelections?: CertifiedStoneDecision[][],
  ) {
    const planned = await this.allocateAndPlan(
      { ...preparation, attemptId: newAttemptId },
      actor,
      managerId,
      qcResultId,
      postScrap,
      approvedSelections,
    );
    // F2: an engraved remake builds the AR target again once its Work Order is committed.
    if (preparation.lockedLaserFile)
      this.queueArTarget(preparation.orderId, preparation.ring);
    return planned;
  }

  private async allocateAndPlan(
    input: ProductionPreparation & { expectedPlanFingerprint?: string },
    actor: VerifiedActor,
    managerId: string,
    remakeQcResultId?: string,
    postScrap?: PostScrapAllocation,
    approvedSelections?: CertifiedStoneDecision[][],
  ) {
    const { allocations } = await this.materials.allocate({
      actor,
      orderId: input.orderId,
      ringItemId: input.ring.ringItemId,
      ringItemVersionId: input.ring.ringItemVersionId,
      attemptId: input.attemptId,
      lockId: input.lockId,
      claimId: input.claimWork?.claimId,
      postScrap,
      expectedPlanFingerprint: input.expectedPlanFingerprint,
    });
    const acceptedStones =
      postScrap || approvedSelections?.length
        ? this.verifyCertifiedRecovery(
            input.ring,
            allocations ?? [],
            approvedSelections ?? [],
          )
        : undefined;
    return this.workOrders.plan(
      input,
      allocations ?? [],
      managerId,
      remakeQcResultId,
      acceptedStones,
    );
  }

  private verifyCertifiedRecovery(
    ring: ProductionOrderRing,
    allocations: ProductionMaterialAllocation[],
    selections: CertifiedStoneDecision[][],
  ) {
    const lockedIds = (ring.gemstones ?? []).flatMap(
      (gem) => gem.certifiedGemstoneId ?? [],
    );
    const certified = allocations.filter(
      (entry) => entry.kind === 'CERTIFIED_GEMSTONE',
    );
    const proofs = certified.flatMap((entry) =>
      entry.certifiedStone &&
      entry.quantity === 1 &&
      entry.certifiedGemstoneId === entry.certifiedStone.certifiedGemstoneId
        ? [entry.certifiedStone]
        : [],
    );
    const accepted = selections.find(
      (selection) =>
        selection.length === proofs.length &&
        selection.every((choice) =>
          proofs.some(
            (proof) =>
              proof.sourceAllocationId === choice.sourceAllocationId &&
              proof.certificateNumber === choice.certificateNumber &&
              (choice.action === 'REUSE_ORIGINAL' ||
                proof.certifiedGemstoneId === choice.replacementGemstoneId) &&
              isUUID(proof.gemstoneSlotId) &&
              isUUID(proof.certifiedGemstoneId) &&
              proof.certificateProvider &&
              proof.lockedCertificateProvider &&
              proof.lockedCertificateNumber,
          ),
        ),
    );
    if (
      certified.length !== lockedIds.length ||
      proofs.length !== lockedIds.length ||
      new Set(proofs.map((proof) => proof.gemstoneSlotId)).size !==
        proofs.length ||
      new Set(proofs.map((proof) => proof.certifiedGemstoneId)).size !==
        proofs.length ||
      !lockedIds.every((id) =>
        proofs.some((proof) => proof.lockedGemstoneId === id),
      ) ||
      !accepted
    )
      throw new ServiceUnavailableException(
        'The certified gemstone allocation proof is incomplete',
      );
    return accepted;
  }

  async listPlanningOptions({
    orderId,
    ringItemId,
  }: ListWorkOrderPlanningOptionsRequest) {
    if (!isUUID(orderId) || !isUUID(ringItemId))
      throw new BadRequestException('Invalid planning option filters');
    const context = await this.orders.getProductionContext(orderId);
    const ring = context.items?.find((item) => item.ringItemId === ringItemId);
    if (
      !ring ||
      !['PRODUCTION_AUTHORIZED', 'IN_PRODUCTION'].includes(context.status)
    ) {
      throw new ConflictException('Order must be authorized before planning');
    }
    const routes = await this.workOrders.listPlanningRoutes(
      orderId,
      context.finalConfirmationId,
      ring,
    );
    const verified = new Map<string, Promise<boolean>>();
    function verifyKey(id: string, laser: boolean) {
      return id + ':' + laser;
    }
    return {
      routes: await Promise.all(
        routes.map(async (route) => {
          const laser = route.steps.some(
            ({ code }) => code === 'LASER_ENGRAVE',
          );
          const candidates: string[] = [];
          for (const id of route.eligibleJewelerIds) {
            const key = verifyKey(id, laser);
            let eligible = verified.get(key);
            if (!eligible) {
              eligible = this.iam
                .requireEligible(id, laser)
                .then(() => true)
                .catch((error: unknown) => {
                  if (error instanceof ConflictException) return false;
                  throw error;
                });
              verified.set(key, eligible);
            }
            if (await eligible) candidates.push(id);
          }
          return { ...route, eligibleJewelerIds: candidates };
        }),
      ),
    };
  }

  getMaterialAllocationProof(attemptId: string) {
    if (!isUUID(attemptId))
      throw new BadRequestException('Invalid production attempt');
    return this.workOrders.getMaterialAllocationProof(attemptId);
  }

  async assign(
    {
      workOrderId,
      jewelerUserId,
      reason,
      expectedAssignmentId,
      expectUnassigned,
    }: AssignWorkOrderRequest,
    managerId: string,
  ) {
    if (
      !isUUID(workOrderId) ||
      !isUUID(jewelerUserId) ||
      (reason?.length ?? 0) > 1000 ||
      (expectUnassigned === true
        ? expectedAssignmentId !== undefined
        : !isUUID(expectedAssignmentId))
    )
      throw new BadRequestException('Invalid assignment');
    const work = await this.workOrders.getManaged(workOrderId);
    await this.iam.requireEligible(
      jewelerUserId,
      work.steps?.some(({ code }) => code === 'LASER_ENGRAVE'),
    );
    return this.workOrders.assign(
      workOrderId,
      jewelerUserId,
      managerId,
      reason?.trim() || undefined,
      expectedAssignmentId?.toLowerCase() ?? null,
    );
  }

  async list(
    { status, page, limit }: ListAssignedWorkOrdersRequest,
    jewelerId: string,
  ) {
    if (
      (status && !['ASSIGNED', 'IN_PROGRESS', 'COMPLETED'].includes(status)) ||
      !Number.isInteger(page) ||
      page < 1 ||
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new BadRequestException('Invalid assigned Work Order filters');
    }
    const result = await this.workOrders.list(jewelerId, status, page, limit);
    const labels = orderLabels(
      await this.productionContexts(result.items.map((item) => item.orderId)),
    );
    return {
      ...result,
      items: result.items.map((item) => ({ ...item, ...labels(item) })),
    };
  }

  /**
   * Assigned detail. Plan C read-back: J-02 originalPackage (with the presigned engraving),
   * J-04 claimContext, J-05b orderStatus from Commerce (UNKNOWN when Commerce does not answer).
   */
  async get(
    workOrderId: string,
    jewelerId: string,
  ): Promise<ProductionWorkOrder> {
    if (!isUUID(workOrderId))
      throw new BadRequestException('Invalid Work Order id');
    const { claimType, claimQcSizes, qcEvidence, ...work } =
      await this.workOrders.get(workOrderId, jewelerId);
    const [roundEvidence, sourceEvidence] = await Promise.all([
      qcEvidenceViews(this.storage, qcEvidence?.round),
      qcEvidenceViews(this.storage, qcEvidence?.source),
    ]);
    const contexts = await this.productionContexts([work.orderId]);
    const claimContext =
      work.claimId && claimType
        ? await this.claimContext(work.claimId, claimType, jewelerId, {
            packageSize: work.targetSize,
            qcSizes: claimQcSizes,
          })
        : undefined;
    const detail = await withEngravingUrl(
      {
        ...work,
        ...orderLabels(contexts)(work),
        orderStatus: contexts.get(work.orderId)?.status ?? ORDER_STATUS_UNKNOWN,
        ...(claimContext && { claimContext }),
        // J-BE-08: QC photos of the round and of the corrective source, 300 s URLs.
        ...(work.qcRound &&
          roundEvidence && {
            qcRound: { ...work.qcRound, evidence: roundEvidence },
          }),
        ...(work.correctiveContext &&
          sourceEvidence && {
            correctiveContext: {
              ...work.correctiveContext,
              evidence: sourceEvidence,
            },
          }),
      },
      this.engraving,
    );
    return detail.originalPackage && detail.engraving
      ? {
          ...detail,
          originalPackage: {
            ...detail.originalPackage,
            engraving: detail.engraving,
          },
        }
      : detail;
  }

  /**
   * J-04: the claim gates of `requireClaimWork`, read without failing the detail. A claim that
   * cannot be read drops the field; a finance status Commerce does not return is reported as
   * SERVICE_QUOTE_STATUS_UNKNOWN.
   */
  private async claimContext(
    claimId: string,
    claimType: string,
    jewelerId: string,
    sizes: { packageSize?: number; qcSizes?: ClaimQcSizes } = {},
  ): Promise<ProductionClaimContext | undefined> {
    let claim: Awaited<ReturnType<ClaimResolutionRepository['getContext']>>;
    try {
      claim = await this.claims.getContext(claimId);
    } catch (error: unknown) {
      if (!(error instanceof HttpException)) throw error;
      this.logger.warn(
        `Claim context unavailable for claim ${claimId}: ${error.name}`,
      );
      return undefined;
    }
    let finance: ClaimFinanceRead | undefined;
    if (requiresPaidServiceQuote(claim)) {
      finance = await this.orders
        .getClaimFinanceStatus(claimId)
        .catch((): ClaimFinanceRead => 'UNAVAILABLE');
    }
    return claimWorkContext({
      claim,
      claimType,
      jewelerId,
      finance,
      ...sizes,
    });
  }

  private productionContexts(
    orderIds: string[],
  ): Promise<Map<string, GetOrderProductionContextResponse>> {
    return productionContextsOf(this.orders, orderIds);
  }
}

/** Commerce production contexts by order; an order Commerce does not answer is left out. */
export async function productionContextsOf(
  orders: Pick<OrderMilestones, 'getProductionContext'>,
  orderIds: readonly string[],
): Promise<Map<string, GetOrderProductionContextResponse>> {
  return new Map(
    (
      await Promise.allSettled(
        [...new Set(orderIds)].map(async (orderId) => ({
          orderId,
          context: await orders.getProductionContext(orderId),
        })),
      )
    ).flatMap((result) =>
      result.status === 'fulfilled'
        ? [[result.value.orderId, result.value.context] as const]
        : [],
    ),
  );
}

/**
 * J-R01..03 display labels from the Commerce production context: order number and the
 * catalog names of the locked ring version. Best effort, like the dispatch manifest: a
 * Commerce failure, or a ring whose version differs from the Work Order package, only
 * drops these optional fields.
 */
export function orderLabels(
  contexts: Map<string, GetOrderProductionContextResponse>,
) {
  return (work: {
    orderId: string;
    ringItemId: string;
    ringItemVersionId: string;
  }) => {
    const context = contexts.get(work.orderId);
    const ring = context?.items?.find(
      (item) =>
        item.ringItemId === work.ringItemId &&
        item.ringItemVersionId === work.ringItemVersionId,
    );
    return {
      ...(context?.orderNumber && { orderNo: context.orderNumber }),
      ...(ring?.templateName && { templateName: ring.templateName }),
      ...(ring?.materialName && { materialName: ring.materialName }),
      // J-BE-03: a catalog reference picture of the template, never the final design.
      ...(ring?.templateImageUrl && {
        thumbnailUrl: ring.templateImageUrl,
        thumbnailKind: 'CATALOG_REFERENCE' as const,
      }),
    };
  };
}
