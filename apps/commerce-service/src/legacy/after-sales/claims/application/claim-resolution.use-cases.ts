import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { isValidPagination } from '@app/common';
import {
  CLAIM_EVIDENCE_MAX_UPLOADS,
  CLAIM_RESOLUTION_DECISIONS,
  CLAIM_STAFF_EVIDENCE_CONTENT_TYPES,
  CERTIFIED_STONE_RECOVERY_ACTIONS,
  type AuthorizeClaimRefundRequest,
  type CloseClaimRequest,
  type ListClaimTimelineRequest,
  type ReceiveClaimRingRequest,
  type RecordClaimDecisionRequest,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import { MAINTENANCE_PLAN_QUOTA_EXHAUSTED } from '../../maintenance/application/maintenance-quota';
import { MaintenanceUseCases } from '../../maintenance/application/maintenance.use-cases';
import {
  CLAIM_INTAKE_REPOSITORY,
  type ClaimIntakeRepository,
} from './claim-intake.repository';
import { ClaimIntakeUseCases, normalizedId } from './claim-intake.use-cases';
import { ClaimEvidenceUseCase } from './claim-evidence.use-case';
import {
  CLAIM_RESOLUTION_REPOSITORY,
  type ClaimResolutionRepository,
  type CustodyCommand,
} from './claim-resolution.repository';
import {
  isFixedService,
  parseTargetCompletion,
  requiresTargetCompletion,
} from '../domain/claim-resolution.policy';
import { ClaimReason, obligationsPendingMessage } from './claim.errors';
import { addHoChiMinhCalendarMonths } from '@app/common';

function uuid(input: string) {
  if (!isUUID(input)) throw new BadRequestException('Invalid claim identifier');
  return input.toLowerCase();
}

function requiredText(input: string | undefined, max = 1000) {
  const text = input?.trim();
  if (!text || text.length > max)
    throw new BadRequestException('Invalid claim details');
  return text;
}

function version(input: number) {
  if (!Number.isSafeInteger(input) || input < 0)
    throw new BadRequestException('Invalid decision version');
  return input;
}

function evidenceRevision(input: number) {
  if (!Number.isSafeInteger(input) || input < 0)
    throw new BadRequestException('Invalid expectedEvidenceRevision');
  return input;
}

import {
  PRODUCTION_MATERIALS,
  type ProductionMaterials,
} from '../../../production/work-orders/application/work-order.repository';

/** Processing statuses a RETURN claim holds once the Manager authorized the refund. */
const LEGACY_REFUND_PROCESSING_STATUSES: readonly string[] = [
  'REFUND_AUTHORIZED',
  'REFUND_PENDING',
];

@Injectable()
export class ClaimResolutionUseCases {
  constructor(
    @Inject(CLAIM_RESOLUTION_REPOSITORY)
    private readonly repository: ClaimResolutionRepository,
    @Inject(CLAIM_INTAKE_REPOSITORY)
    private readonly intake: ClaimIntakeRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    private readonly maintenance: MaintenanceUseCases,
    @Inject(PRODUCTION_MATERIALS)
    private readonly materials: ProductionMaterials,
    private readonly evidence: ClaimEvidenceUseCase,
    private readonly uploads: ClaimIntakeUseCases,
  ) {}

  getContext(claimId: string) {
    return this.repository.getContext(uuid(claimId));
  }

  async decide(request: RecordClaimDecisionRequest, userId: string) {
    if (!CLAIM_RESOLUTION_DECISIONS.includes(request.decision))
      throw new BadRequestException('Unknown claim decision');
    const serviceCode =
      request.serviceCode === undefined
        ? undefined
        : requiredText(request.serviceCode, 80).toUpperCase();
    if (
      request.amount !== undefined &&
      (!Number.isSafeInteger(request.amount) || request.amount < 1)
    ) {
      throw new BadRequestException('Invalid approved amount');
    }
    if (
      request.decision === 'APPROVE_PAID_MAINTENANCE' &&
      (!serviceCode ||
        (isFixedService(serviceCode)
          ? serviceCode !== 'RESIZE' && request.amount !== undefined
          : request.amount === undefined))
    ) {
      throw new BadRequestException(
        'A paid service requires a service code and an amount for a custom price',
      );
    }
    if (
      request.decision === 'APPROVE_SERVICE_REFUND' &&
      !request.refundTransactionId
    ) {
      throw new BadRequestException('A service refund transaction is required');
    }
    if (serviceCode === 'RESIZE') {
      const size = request.requestedSize;
      if (
        !size ||
        !Number.isFinite(size) ||
        size < 0.01 ||
        Math.abs(Math.round(size * 100) - size * 100) > 0.000001
      ) {
        throw new BadRequestException('Supply the requested ring size');
      }
      const current = await this.repository.getContext(uuid(request.claimId));
      const order = await this.orders.getProductionContext(current.orderId);
      const ring = order.items?.find(
        (item) =>
          item.ringItemId === current.ringItemId &&
          item.ringItemVersionId === current.ringItemVersionId,
      );
      if (
        !ring ||
        size === ring.targetSize ||
        size > ring.standardSize + (ring.maxResizeUp ?? 0) ||
        size < ring.standardSize - (ring.maxResizeDown ?? 0)
      ) {
        throw new ConflictException(
          'The requested size is outside the allowed template range',
        );
      }
    } else if (request.requestedSize !== undefined) {
      throw new BadRequestException(
        'Requested size only applies to a resize decision',
      );
    }
    const choices = request.certifiedStoneDecisions?.length
      ? request.certifiedStoneDecisions.map((stone) => {
          const replacing = stone.action === 'REPLACE_EQUIVALENT';
          if (
            !CERTIFIED_STONE_RECOVERY_ACTIONS.includes(stone.action) ||
            (replacing
              ? !stone.replacementGemstoneId || !stone.consentEvidenceId
              : stone.replacementGemstoneId !== undefined ||
                stone.consentEvidenceId !== undefined)
          ) {
            throw new BadRequestException(
              'Invalid certified stone decision or missing replacement consent',
            );
          }
          return {
            action: stone.action,
            sourceAllocationId: uuid(stone.sourceAllocationId),
            inspectionNote: requiredText(stone.inspectionNote),
            certificateNumber: requiredText(stone.certificateNumber, 150),
            replacementGemstoneId: stone.replacementGemstoneId
              ? uuid(stone.replacementGemstoneId)
              : undefined,
            consentEvidenceId: stone.consentEvidenceId
              ? uuid(stone.consentEvidenceId)
              : undefined,
          };
        })
      : undefined;
    if (
      choices &&
      (request.decision !== 'APPROVE_REMAKE' ||
        new Set(choices.map(({ sourceAllocationId }) => sourceAllocationId))
          .size !== choices.length)
    ) {
      throw new BadRequestException(
        'Certified stone decisions must be distinct and belong to a remake decision',
      );
    }
    const command = {
      certifiedStoneDecisions: choices,
      claimId: uuid(request.claimId),
      requestId: uuid(request.requestId),
      userId,
      expectedDecisionVersion: version(request.expectedDecisionVersion),
      expectedEvidenceRevision: evidenceRevision(
        request.expectedEvidenceRevision,
      ),
      decision: request.decision,
      refundTransactionId:
        request.refundTransactionId === undefined
          ? undefined
          : uuid(request.refundTransactionId),
      reason: requiredText(request.reason),
      serviceCode,
      requestedSize: request.requestedSize,
      amount: request.amount,
      targetCompletionAt: this.targetCompletion(request),
    };
    const replay = await this.repository.getDecisionReplay(command);
    if (replay) {
      await this.applyScrap(request, replay.processingStatus, userId);
      return replay;
    }
    if (request.decision === 'APPROVE_REMAKE') {
      const context = await this.repository.getContext(command.claimId);
      const order = await this.orders.getProductionContext(context.orderId);
      const ring = order.items?.find(
        (item) =>
          item.ringItemId === context.ringItemId &&
          item.ringItemVersionId === context.ringItemVersionId,
      );
      const count =
        ring?.gemstones?.filter((stone) => stone.certifiedGemstoneId).length ??
        0;
      if (
        !ring ||
        order.status !== 'COMPLETED' ||
        count !== (choices?.length ?? 0)
      )
        throw new ConflictException(
          'Select recovery for every certified stone on the sold ring',
        );
    }
    let maintenancePlanId: string | undefined;
    if (request.decision === 'APPROVE_PLAN_MAINTENANCE') {
      if (!serviceCode)
        throw new BadRequestException('A covered service code is required');
      const context = await this.repository.getContext(command.claimId);
      const eligible = await this.maintenance.getClaimEligibility(
        command.claimId,
        context.ownerIdentityId,
        serviceCode,
      );
      if (!eligible.eligible || !eligible.plan)
        throw new ConflictException(
          eligible.reason === 'QUOTA_EXHAUSTED'
            ? MAINTENANCE_PLAN_QUOTA_EXHAUSTED
            : 'The maintenance plan does not cover this service',
        );
      maintenancePlanId = eligible.plan.maintenancePlanId;
    }
    if (request.decision === 'APPROVE_WARRANTY') {
      const context = await this.intake.getTriageContext(command.claimId);
      const start = new Date(context.origin.handedOverAt);
      const submittedAt = new Date(context.submittedAt);
      if (
        submittedAt < start ||
        (submittedAt > addHoChiMinhCalendarMonths(start, 12) &&
          !(await this.repository.hasRepairWarranty(
            command.claimId,
            serviceCode,
          )))
      ) {
        throw new ConflictException(
          'The claim was submitted outside the warranty period',
        );
      }
    }
    if (request.decision === 'REJECT') {
      const finance = await this.orders.getClaimFinanceStatus(command.claimId);
      if (
        finance.hasPendingRefund ||
        (finance.quoteStatus &&
          ['ACCEPTED', 'ISSUED'].includes(finance.quoteStatus))
      ) {
        throw new ConflictException(
          'Resolve the service quote and any pending refund before rejection',
        );
      }
    }
    const result = await this.repository.decide({
      ...command,
      maintenancePlanId,
    });
    await this.applyScrap(request, result.processingStatus, userId);
    return result;
  }

  /**
   * Work decisions must carry the target completion (SLA COMPLETION); other decisions must not.
   * CONFIRM_PROPOSAL (legacy proposals) may carry one. Returned as canonical ISO-8601.
   */
  private targetCompletion(
    request: RecordClaimDecisionRequest,
    now: Date = new Date(),
  ): string | undefined {
    const raw = request.targetCompletionAt?.trim() || undefined;
    if (raw === undefined) {
      if (requiresTargetCompletion(request.decision))
        throw new BadRequestException(
          ClaimReason.CLAIM_TARGET_COMPLETION_REQUIRED,
        );
      return undefined;
    }
    if (
      request.decision !== 'CONFIRM_PROPOSAL' &&
      !requiresTargetCompletion(request.decision)
    )
      throw new BadRequestException(
        ClaimReason.CLAIM_TARGET_COMPLETION_INVALID,
      );
    const at = parseTargetCompletion(raw, now);
    if (at === undefined)
      throw new BadRequestException(
        ClaimReason.CLAIM_TARGET_COMPLETION_INVALID,
      );
    return at.toISOString();
  }

  private async applyScrap(
    request: RecordClaimDecisionRequest,
    processingStatus: string,
    userId: string,
  ) {
    if (
      (request.decision !== 'CONFIRM_PROPOSAL' &&
        request.decision !== 'APPROVE_SCRAP') ||
      processingStatus !== 'SCRAP_AUTHORIZED'
    )
      return;
    const claimId = uuid(request.claimId);
    const scope = await this.repository.getScrapTarget(claimId);
    if (!scope) return;
    const proof = scope.materials.length
      ? await this.materials.writeOff({
          ...scope,
          materials: [...scope.materials],
          claimId,
          actor: request.actor,
          evidenceNote: 'Claim QC ' + scope.qcResultId,
        })
      : undefined;
    const ids = proof?.writeOffs?.map((row) => row.movementId) ?? [];
    if (ids.length !== scope.materials.length)
      throw new ConflictException('Inventory write-off evidence is incomplete');
    await this.repository.recordScrap(claimId, scope.attemptId, userId, ids);
  }

  async receive(request: ReceiveClaimRingRequest, userId: string) {
    if (
      !['INSPECTION', 'SERVICE', 'RETURN', 'STONE_CONSENT'].includes(
        request.purpose,
      )
    ) {
      throw new BadRequestException('Invalid intake purpose');
    }
    // Every purpose needs at least one photo or document: RETURN_RECEIVED uses it as the custody evidence asset.
    const uploadIds = (request.uploadIds ?? []).map((id) =>
      normalizedId(id, '4'),
    );
    if (
      uploadIds.length < 1 ||
      uploadIds.length > CLAIM_EVIDENCE_MAX_UPLOADS ||
      new Set(uploadIds).size !== uploadIds.length
    ) {
      throw new BadRequestException('Invalid intake photos');
    }
    const command = {
      claimId: uuid(request.claimId),
      requestId: uuid(request.requestId),
      ringItemId: uuid(request.ringItemId),
      userId,
      purpose: request.purpose,
      conditionNote: requiredText(request.conditionNote),
      location: requiredText(request.location, 150),
      certificateNo:
        request.certificateNo === undefined
          ? undefined
          : requiredText(request.certificateNo, 150),
    };
    const context = await this.repository.getContext(command.claimId);
    if (context.ringItemId !== command.ringItemId)
      throw new ConflictException('Ring does not match the claim');
    if (request.purpose === 'STONE_CONSENT') {
      const inspectionEventId = uuid(request.inspectionEventId ?? '');
      const replacementGemstoneId = uuid(request.replacementGemstoneId ?? '');
      const replacementCertificateNumber = requiredText(
        request.replacementCertificateNumber,
        150,
      );
      if (context.holder !== 'STORE' || context.custodyId !== inspectionEventId)
        throw new ConflictException(
          'The current Store inspection is required for replacement consent',
        );
      const [evidence] = await this.uploads.verifyUploads(
        command.claimId,
        uploadIds,
        CLAIM_STAFF_EVIDENCE_CONTENT_TYPES,
      );
      return this.repository.recordStoneConsent({
        claimId: command.claimId,
        ringItemId: command.ringItemId,
        userId,
        requestId: command.requestId,
        inspectionEventId,
        replacementGemstoneId,
        replacementCertificateNumber,
        note: command.conditionNote,
        evidence,
      });
    }
    if (
      request.inspectionEventId ||
      request.replacementGemstoneId ||
      request.replacementCertificateNumber
    )
      throw new BadRequestException(
        'Replacement consent fields require the consent action',
      );
    const order = await this.orders.getContext(context.orderId);
    const item = order.items?.find(
      (ring) =>
        ring.ringItemId === context.ringItemId &&
        ring.ringItemVersionId === context.ringItemVersionId,
    );
    if (order.status !== 'COMPLETED' || !item)
      throw new ConflictException(
        'The original sold ring does not match the claim',
      );
    const handedBackCertificates =
      await this.repository.findHandedBackCertificateNumbers(
        context.orderId,
        context.ringItemId,
      );
    const required = [
      ...(handedBackCertificates ?? item.saleCertificateNos ?? []),
    ]
      .map((value) => value.toUpperCase().trim())
      .sort();
    const photographed =
      command.certificateNo
        ?.split(',')
        .map((value) => value.toUpperCase().trim())
        .sort() ?? [];
    if (
      required.length &&
      (required.length !== photographed.length ||
        required.some((value, index) => value !== photographed[index]))
    ) {
      throw new ConflictException(
        'Certificate number does not match the original sold ring',
      );
    }
    const photos = await this.uploads.verifyUploads(
      command.claimId,
      uploadIds,
      CLAIM_STAFF_EVIDENCE_CONTENT_TYPES,
    );
    return this.repository.receive({ ...command, photos });
  }

  move(request: Omit<CustodyCommand, 'userId'>, userId: string) {
    if (!['TO_JEWELER', 'TO_STORE', 'RETAIN_RETURN'].includes(request.action)) {
      throw new BadRequestException('Invalid custody action');
    }
    if (request.action === 'TO_JEWELER' && !request.holderId)
      throw new BadRequestException('Recipient is required');
    return this.repository.move({
      claimId: uuid(request.claimId),
      requestId: uuid(request.requestId),
      expectedCustodyEventId: uuid(request.expectedCustodyEventId),
      userId,
      action: request.action,
      location: requiredText(request.location, 150),
      conditionNote: requiredText(request.conditionNote),
      holderId:
        request.holderId === undefined ? undefined : uuid(request.holderId),
      expectedWorkOrderId:
        request.expectedWorkOrderId === undefined
          ? undefined
          : uuid(request.expectedWorkOrderId),
    });
  }

  authorizeRefund(request: AuthorizeClaimRefundRequest, managerId: string) {
    return this.repository.authorizeRefund({
      claimId: uuid(request.claimId),
      requestId: uuid(request.requestId),
      managerId,
      inspectionNote: requiredText(request.inspectionNote, 1000),
    });
  }

  async close(request: CloseClaimRequest, userId: string) {
    const claimId = uuid(request.claimId);
    const requestId = uuid(request.requestId);
    const context = await this.repository.getContext(claimId);
    const note = request.closingNote ?? request.resolutionNote;
    const closingNote =
      note === undefined ? undefined : requiredText(note, 1000);
    const refundTransactionRef =
      request.refundTransactionRef === undefined
        ? undefined
        : requiredText(request.refundTransactionRef, 120);
    if (context.decisionVersion === undefined) {
      // B2: a RETURN claim (refund authorized) closes only once the ring refund is paid out (BR28).
      // An already closed claim skips the check so a replay still returns the stored result.
      if (
        context.status !== 'CLOSED' &&
        LEGACY_REFUND_PROCESSING_STATUSES.includes(
          context.processingStatus ?? '',
        )
      ) {
        const finance = await this.orders.getClaimFinanceStatus(claimId);
        if (finance.hasPendingRefund || !finance.ringRefundSettled) {
          throw new ConflictException(
            obligationsPendingMessage(['REFUND_SETTLEMENT']),
          );
        }
      }
      return this.repository.closeStandardClaim({
        claimId,
        requestId,
        managerId: userId,
        closingNote,
        refundTransactionRef,
      });
    }
    const finance = await this.orders.getClaimFinanceStatus(claimId);
    if (context.status !== 'CLOSED' && finance.hasPendingRefund) {
      throw new ConflictException(
        'Complete refund settlement before closing the claim',
      );
    }
    return this.repository.close({
      claimId,
      requestId,
      userId,
      expectedDecisionVersion:
        request.expectedDecisionVersion ?? context.decisionVersion,
      resolutionNote: closingNote ?? 'Claim closed',
      refundSettled: finance.ringRefundSettled,
    });
  }

  async timeline(request: ListClaimTimelineRequest) {
    if (!isValidPagination(request.page, request.limit))
      throw new BadRequestException('Invalid timeline pagination');
    const claimId = uuid(request.claimId);
    const page = await this.repository.timeline(claimId, {
      page: request.page,
      limit: request.limit,
    });
    return {
      ...page,
      items: await Promise.all(
        (page.items ?? []).map(async ({ consentDocument, ...item }) => {
          if (!consentDocument) return item;
          const consentEvidenceUrl = await this.evidence.downloadStoneConsent(
            claimId,
            consentDocument.key,
            consentDocument.contentType,
          );
          return { ...item, consentEvidenceUrl };
        }),
      ),
    };
  }
}
