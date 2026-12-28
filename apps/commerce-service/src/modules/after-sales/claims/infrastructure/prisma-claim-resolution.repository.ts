import { addHoChiMinhCalendarMonths } from '@app/common';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import type {
  AuthorizeClaimRefundResponse,
  ClaimCustodyResponse,
  ClaimCertifiedStoneDecision,
  ClaimResolutionDecision,
  ClaimDecisionResponse,
  ClaimExecutionContext,
  ClaimPage,
  CloseClaimResponse,
  FinalQcErrorCode,
} from '@app/contracts';
import { CLAIM_RESOLUTION_DECISIONS } from '@app/contracts';

/** C-12: a claim QC that failed the engraving is fixed by REMAKE, never REWORK (as sales F2). */
const ENGRAVING_REMAKE_ONLY: FinalQcErrorCode =
  'FINAL_QC_ENGRAVING_REMAKE_ONLY';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import { lockMaintenancePlanQuota } from '../../maintenance/infrastructure/prisma-maintenance.repository';
import type {
  ClaimScrapTarget,
  ClaimResolutionRepository,
  CloseCommand,
  CloseClaimCommand,
  RefundAuthorizationCommand,
  CustodyCommand,
  DecisionCommand,
  IntakeCommand,
  StoneConsentCommand,
} from '../application/claim-resolution.repository';
import {
  claimDecisionOutcome,
  isReturnAllowed,
  planUseAfterDecision,
} from '../domain/claim-resolution.policy';
import {
  ClaimReason,
  obligationsPendingMessage,
} from '../application/claim.errors';
import {
  claimLockKey,
  currentHolder,
  isTerminalClaimStatus,
} from '../domain/claim-policy';
import {
  findValidReturnReceipt,
  RETURN_RECEIPT_SELECT,
} from './prisma-claim-access.repository';
import { objectData } from './prisma-claim-intake.repository';

const REFUND_AUTHORIZED = 'REFUND_AUTHORIZED';
const REFUND_COMPLETED = 'REFUND_COMPLETED';

const decisionOrder = [
  { occurred_at: 'desc' as const },
  { id: 'desc' as const },
];
const custodyOrder = [{ handoff_at: 'desc' as const }, { id: 'desc' as const }];
const terminal = ['DRAFT', 'CLOSED', 'CANCELLED', 'REJECTED'];

function data(value: Prisma.JsonValue | undefined | null) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}
function string(value: Prisma.JsonValue | undefined) {
  return typeof value === 'string' ? value : undefined;
}
function decision(
  value: Prisma.JsonValue | undefined,
): ClaimResolutionDecision | undefined {
  return CLAIM_RESOLUTION_DECISIONS.find((code) => code === value);
}
function readCertifiedStoneDecisions(
  value: Prisma.JsonValue | undefined,
): ClaimCertifiedStoneDecision[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const fields = data(entry);
    const action = fields?.action;
    const sourceAllocationId = string(fields?.sourceAllocationId);
    const inspectionNote = string(fields?.inspectionNote);
    const certificateNumber = string(fields?.certificateNumber);
    if (
      (action !== 'REUSE_ORIGINAL' && action !== 'REPLACE_EQUIVALENT') ||
      !sourceAllocationId ||
      !inspectionNote ||
      !certificateNumber
    ) {
      throw new ConflictException(
        'Recorded certified stone decision is incomplete',
      );
    }
    return [
      {
        action,
        sourceAllocationId,
        inspectionNote,
        certificateNumber,
        replacementGemstoneId: string(fields?.replacementGemstoneId),
        consentEvidenceId: string(fields?.consentEvidenceId),
      },
    ];
  });
}

function hash(command: object) {
  return createHash('sha256').update(JSON.stringify(command)).digest('hex');
}
function custodyReceipt(row: {
  id: string;
  to_holder_type: string;
  handoff_at: Date;
}): ClaimCustodyResponse {
  return {
    custodyEventId: row.id,
    holder: row.to_holder_type,
    occurredAt: row.handoff_at.toISOString(),
  };
}

@Injectable()
export class PrismaClaimResolutionRepository implements ClaimResolutionRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async getContext(claimId: string): Promise<ClaimExecutionContext> {
    const row = await this.prisma.claims.findUnique({
      where: { id: claimId },
      include: {
        qc_results: {
          where: { qc_type: 'AFTER_SALES', result: 'FAIL' },
          orderBy: [{ inspected_at: 'desc' }, { id: 'desc' }],
          take: 1,
        },
        claim_events: {
          where: {
            OR: [
              { event_type: 'MANAGER_DECISION' },
              { from_status: 'DRAFT', to_status: 'SUBMITTED' },
            ],
          },
          orderBy: decisionOrder,
        },
        chain_of_custody_events: { orderBy: custodyOrder, take: 1 },
        work_orders: {
          where: { status: 'IN_PROGRESS' },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!row) throw new NotFoundException('Claim not found');
    const submission = row.claim_events.find(
      (event) =>
        event.from_status === 'DRAFT' && event.to_status === 'SUBMITTED',
    );
    const version = string(data(submission?.metadata_json)?.ringItemVersionId);
    if (!version)
      throw new ConflictException('Verified original ring version is required');
    const decisions = row.claim_events.filter(
      (event) =>
        event.event_type === 'MANAGER_DECISION' &&
        typeof data(event.metadata_json)?.decisionVersion === 'number',
    );
    const approved = decisions.find(
      (event) =>
        data(event.metadata_json)?.proposal !== true &&
        event.decision_code !== 'SERVICE_REFUND_APPROVED',
    );
    const metadata = data(approved?.metadata_json);
    const latestVersion = data(decisions[0]?.metadata_json)?.decisionVersion;
    const custody = row.chain_of_custody_events[0];
    return {
      claimId: row.id,
      orderId: row.order_id,
      ringItemId: row.ring_item_id,
      ringItemVersionId: version,
      status: row.status,
      processingStatus: row.processing_status ?? undefined,
      approvedServiceRefundId: string(
        data(
          decisions.find(
            (event) => event.decision_code === 'SERVICE_REFUND_APPROVED',
          )?.metadata_json,
        )?.refundTransactionId,
      ),
      decisionEventId: approved?.id,
      decisionCode:
        approved?.decision_code === 'WARRANTY'
          ? 'WARRANTY_APPROVED'
          : (approved?.decision_code ?? undefined),
      decisionReason: approved?.reason ?? undefined,
      decisionVersion: typeof latestVersion === 'number' ? latestVersion : 0,
      requestedSize:
        typeof metadata?.requestedSize === 'number'
          ? metadata.requestedSize
          : approved?.decision_code === 'REWORK_APPROVED'
            ? decisions
                .map((event) => data(event.metadata_json)?.requestedSize)
                .find((size): size is number => typeof size === 'number')
            : undefined,
      serviceCode: string(metadata?.serviceCode),
      certifiedStoneDecisions: readCertifiedStoneDecisions(
        metadata?.certifiedStoneDecisions,
      ),
      certifiedInspectionEventId: string(metadata?.certifiedInspectionEventId),
      approvedAmount:
        typeof metadata?.amount === 'number' ? metadata.amount : undefined,
      ownerIdentityId: row.requester_customer_identity_id,
      scrapAttemptId: row.qc_results[0]?.production_attempt_id,
      scrapQcResultId: row.qc_results[0]?.id,
      custodyId: custody?.id,
      holder: custody?.to_holder_type,
      holderUserId: custody?.to_holder_id ?? undefined,
      workOrderInProgress: row.work_orders.length > 0,
    };
  }

  async findHandedBackCertificateNumbers(
    orderId: string,
    ringItemId: string,
  ): Promise<string[] | undefined> {
    const [record] = await this.prisma.$queryRaw<
      { metadata_json: Prisma.JsonValue }[]
    >`
      SELECT decision.metadata_json
      FROM fulfillment.handover_records handback
      JOIN production.qc_results qc ON qc.claim_id = handback.claim_id
        AND qc.ring_item_id = handback.ring_item_id
        AND qc.qc_type = 'AFTER_SALES' AND qc.result = 'PASS'
        AND qc.inspected_at <= handback.completed_at
      JOIN after_sales.claim_events decision ON decision.id = qc.production_attempt_id
        AND decision.claim_id = handback.claim_id
        AND decision.decision_code = 'REMAKE_APPROVED'
      WHERE handback.order_id = ${orderId}::uuid AND handback.ring_item_id = ${ringItemId}::uuid
        AND handback.handover_type = 'AFTER_SALES_RETURN' AND handback.verification_method = 'QR'
        AND decision.metadata_json ? 'certifiedStoneDecisions'
      ORDER BY handback.completed_at DESC, qc.inspected_at DESC, decision.id DESC
      LIMIT 1
    `;
    const stones = readCertifiedStoneDecisions(
      data(record?.metadata_json)?.certifiedStoneDecisions,
    );
    return stones.length
      ? stones.map((stone) => stone.certificateNumber)
      : undefined;
  }

  async hasRepairWarranty(claimId: string, serviceCode: string | undefined) {
    const claim = await this.prisma.claims.findUnique({
      where: { id: claimId },
      select: { ring_item_id: true, submitted_at: true, issue_category: true },
    });
    if (!claim?.submitted_at || !claim.issue_category) return false;
    const submitted = claim.submitted_at.toISOString();
    return !!(await this.prisma.claim_events.findFirst({
      where: {
        decision_code: 'CLAIM_CLOSED',
        occurred_at: { lte: claim.submitted_at },
        claims: {
          id: { not: claimId },
          ring_item_id: claim.ring_item_id,
          issue_category: claim.issue_category,
        },
        AND: [
          {
            metadata_json: {
              path: ['repairWarranty', 'endsAt'],
              gte: submitted,
            },
          },
          ...(serviceCode
            ? [
                {
                  metadata_json: {
                    path: ['repairWarranty', 'serviceCode'],
                    equals: serviceCode,
                  },
                },
              ]
            : []),
        ],
      },
      select: { id: true },
    }));
  }

  async getScrapTarget(claimId: string): Promise<ClaimScrapTarget | undefined> {
    const context = await this.getContext(claimId);
    if (
      context.processingStatus !== 'SCRAP_AUTHORIZED' ||
      !context.scrapAttemptId ||
      !context.scrapQcResultId
    )
      return undefined;
    const qc = await this.prisma.qc_results.findUnique({
      where: { id: context.scrapQcResultId },
      select: {
        work_orders: {
          select: {
            work_order_steps: {
              where: { status: 'COMPLETED' },
              select: { step_snapshot_json: true },
            },
            production_packages: {
              select: {
                design_locks: { select: { final_confirmation_id: true } },
              },
            },
          },
        },
      },
    });
    const confirmation =
      qc?.work_orders?.production_packages?.design_locks.final_confirmation_id;
    if (!confirmation)
      throw new ConflictException('Approved scrap has no verified work order');
    const materialsById = new Map<string, number>();
    for (const step of qc?.work_orders?.work_order_steps ?? []) {
      const materials = data(step.step_snapshot_json)?.materials;
      if (!Array.isArray(materials)) continue;
      for (const item of materials) {
        const entry = data(item);
        if (
          typeof entry?.allocationId === 'string' &&
          typeof entry.quantity === 'number'
        ) {
          materialsById.set(entry.allocationId, entry.quantity);
        }
      }
    }
    return {
      orderId: context.orderId,
      ringItemId: context.ringItemId,
      ringItemVersionId: context.ringItemVersionId,
      finalConfirmationId: confirmation,
      attemptId: context.scrapAttemptId,
      qcResultId: context.scrapQcResultId,
      reason: context.decisionReason ?? 'Approved after-sales QC scrap',
      materials: [...materialsById].map(([allocationId, quantity]) => ({
        allocationId,
        quantity,
      })),
    };
  }

  recordScrap(
    claimId: string,
    attemptId: string,
    userId: string,
    movementIds: readonly string[],
  ) {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, claimId);
      const attempt = await tx.production_attempts.findUnique({
        where: { id: attemptId },
      });
      if (attempt?.claim_id !== claimId)
        throw new ConflictException(
          'Scrap attempt does not belong to this claim',
        );
      if (attempt.status === 'SCRAPPED') return;
      const changed = await tx.claims.updateMany({
        where: { id: claimId, processing_status: 'SCRAP_AUTHORIZED' },
        data: {
          status: 'DECISION_PENDING',
          processing_status: 'SCRAP_RECORDED',
          updated_at: new Date(),
        },
      });
      if (changed.count !== 1 || attempt.status !== 'FAILED')
        throw new ConflictException('Scrap decision changed');
      await tx.production_attempts.update({
        where: { id: attemptId },
        data: { status: 'SCRAPPED' },
      });
      await tx.claim_events.create({
        data: {
          claim_id: claimId,
          event_type: 'RESOLUTION',
          decision_code: 'SCRAP_RECORDED',
          actor_user_id: userId,
          metadata_json: { attemptId, movementIds: [...movementIds] },
        },
      });
    });
  }

  getDecisionReplay(command: DecisionCommand) {
    return this.readDecision(this.prisma, command);
  }

  decide(command: DecisionCommand): Promise<ClaimDecisionResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, command.claimId);
      const retry = await this.readDecision(tx, command);
      if (retry) return retry;
      const row = await tx.claims.findUniqueOrThrow({
        where: { id: command.claimId },
        include: {
          claim_events: {
            where: { event_type: 'MANAGER_DECISION' },
            orderBy: decisionOrder,
          },
          chain_of_custody_events: { orderBy: custodyOrder, take: 1 },
        },
      });
      if (
        ![
          'TRIAGE_PENDING',
          'DECISION_PENDING',
          'NEED_MORE_INFO',
          'RESOLUTION_IN_PROGRESS',
        ].includes(row.status)
      ) {
        throw new ConflictException('Claim is outside manager decision');
      }
      if (row.status === 'NEED_MORE_INFO' && command.decision !== 'REJECT') {
        throw new ConflictException(
          'Resolve the evidence request before choosing a resolution',
        );
      }
      if (row.processing_status === 'SCRAP_AUTHORIZED')
        throw new ConflictException(
          'Complete the authorized material write-off first',
        );
      const latest = row.claim_events.find(
        (e) => typeof data(e.metadata_json)?.decisionVersion === 'number',
      );
      const latestData = data(latest?.metadata_json);
      const currentVersion =
        typeof latestData?.decisionVersion === 'number'
          ? latestData.decisionVersion
          : 0;
      if (currentVersion !== command.expectedDecisionVersion)
        throw new ConflictException('Claim decision version changed');
      // Same transaction and claim row lock as the version check above.
      const currentEvidenceRevision = await tx.claim_events.count({
        where: { claim_id: command.claimId, event_type: 'EVIDENCE_ADDED' },
      });
      if (currentEvidenceRevision !== command.expectedEvidenceRevision)
        throw new ConflictException(
          `${ClaimReason.CLAIM_EVIDENCE_CHANGED}:${currentEvidenceRevision}`,
        );
      // One manager decides: every decision takes effect immediately. A proposal can only be
      // left over from before that rule; any manager (the proposer included) may confirm it,
      // and a new decision supersedes it.
      const legacyProposal = latestData?.proposal === true;
      const confirming = command.decision === 'CONFIRM_PROPOSAL';
      let chosen = command.decision;
      if (confirming) {
        const proposed = decision(latestData?.proposedDecision);
        if (!legacyProposal || !proposed) {
          throw new ConflictException(
            'There is no pending proposal to confirm',
          );
        }
        chosen = proposed;
      }
      if (
        chosen === 'APPROVE_REWORK' &&
        row.processing_status !== 'QC_FAILED'
      ) {
        throw new ConflictException(
          'Failed claim QC is required before authorizing rework',
        );
      }
      if (chosen === 'APPROVE_REWORK') {
        const failed = await tx.qc_results.findFirst({
          where: { claim_id: row.id, qc_type: 'AFTER_SALES' },
          orderBy: [{ inspected_at: 'desc' }, { created_at: 'desc' }],
          select: { checklist_json: true },
        });
        if (data(failed?.checklist_json)?.engraving === false)
          throw new ConflictException(ENGRAVING_REMAKE_ONLY);
      }
      if (
        chosen === 'APPROVE_REMAKE' &&
        (await tx.production_attempts.findFirst({
          where: {
            claim_id: row.id,
            status: { in: ['CREATED', 'IN_PROGRESS', 'AWAITING_QC'] },
          },
          select: { id: true },
        }))
      ) {
        throw new ConflictException(
          'Complete active claim work before approving a remake',
        );
      }
      const result = claimDecisionOutcome(chosen);
      if (!result)
        throw new ConflictException('Claim decision is not actionable');
      const holder = row.chain_of_custody_events[0]?.to_holder_type;
      const hasCustody = holder === 'STORE' || holder === 'JEWELER';
      if (
        chosen === 'REJECT' &&
        (holder === 'JEWELER' ||
          (await tx.production_attempts.count({
            where: {
              claim_id: row.id,
              status: { in: ['CREATED', 'IN_PROGRESS', 'AWAITING_QC'] },
            },
          })) > 0)
      ) {
        throw new ConflictException(
          'Resolve outstanding work and jeweler custody before rejection',
        );
      }
      if (
        chosen === 'APPROVE_SCRAP' &&
        (holder !== 'STORE' ||
          (!confirming && row.processing_status !== 'QC_FAILED'))
      ) {
        throw new ConflictException(
          'Store custody is required before authorizing scrap',
        );
      }
      if (chosen === 'APPROVE_RETURN') {
        if (
          holder === 'JEWELER' ||
          (await tx.production_attempts.count({
            where: {
              claim_id: row.id,
              status: { in: ['CREATED', 'IN_PROGRESS', 'AWAITING_QC'] },
            },
          })) > 0
        ) {
          throw new ConflictException(
            'Resolve outstanding work and jeweler custody before approving a return',
          );
        }
        const submission = await tx.claim_events.findFirst({
          where: {
            claim_id: row.id,
            event_type: 'STATUS_CHANGED',
            from_status: 'DRAFT',
            to_status: 'SUBMITTED',
          },
          orderBy: { occurred_at: 'asc' },
          select: { metadata_json: true },
        });
        const origin = data(submission?.metadata_json);
        if (
          !isReturnAllowed({
            handedOverAtMs: Date.parse(string(origin?.handedOverAt) ?? ''),
            submittedAtMs: row.submitted_at?.getTime() ?? Number.NaN,
            holder,
            warrantyApproved: row.claim_events.some(
              (event) =>
                event.decision_code === 'WARRANTY_APPROVED' ||
                event.decision_code === 'WARRANTY',
            ),
          })
        ) {
          throw new ConflictException(
            'Returns outside the seven-day window require an approved warranty resolution with Store custody',
          );
        }
      }
      const certifiedStoneDecisions =
        chosen === 'APPROVE_REMAKE'
          ? confirming
            ? readCertifiedStoneDecisions(latestData?.certifiedStoneDecisions)
            : (command.certifiedStoneDecisions ?? [])
          : [];
      const inspection = row.chain_of_custody_events[0];
      if (certifiedStoneDecisions.length) {
        if (
          inspection?.to_holder_type !== 'STORE' ||
          (confirming &&
            latestData?.certifiedInspectionEventId !== inspection.id)
        )
          throw new ConflictException(
            'The certified stone inspection has changed',
          );
        await this.verifyStoneConsent(
          tx,
          row.id,
          inspection.id,
          certifiedStoneDecisions,
        );
      }
      const planUse = planUseAfterDecision(chosen);
      if (planUse === 'RESERVE') {
        // C5: the approval reserves a plan use; lock the plan and recount before recording it.
        const planId = command.maintenancePlanId ?? row.maintenance_plan_id;
        if (planId)
          await lockMaintenancePlanQuota(tx, planId, row.id, row.submitted_at);
      }
      const returnWithoutService = chosen === 'REJECT' && hasCustody;
      // Rejection while the Store holds the ring waits for the QR hand-back (READY_FOR_RETURN);
      // the hand-back completion closes the claim as REJECTED_AFTER_HANDBACK.
      const status = returnWithoutService ? 'READY_FOR_RETURN' : result.status;
      const processingStatus = returnWithoutService
        ? 'HAND_BACK_WITHOUT_SERVICE'
        : result.processing;
      const decisionVersion = currentVersion + 1;
      const now = new Date();
      await tx.claim_events.create({
        data: {
          id: command.requestId,
          claim_id: row.id,
          event_type: 'MANAGER_DECISION',
          decision_code: result.code,
          actor_user_id: command.userId,
          from_status: row.status,
          to_status: status,
          reason: command.reason,
          occurred_at: now,
          metadata_json: {
            inputFingerprint: this.decisionFingerprint(command),
            decisionVersion,
            proposal: false,
            proposedDecision: chosen,
            ...(certifiedStoneDecisions.length &&
              inspection && {
                certifiedStoneDecisions: certifiedStoneDecisions.map(
                  (stone) => ({ ...stone }),
                ),
                certifiedInspectionEventId: inspection.id,
              }),
            processingStatus,
            ...(chosen === 'REQUEST_MORE_INFO' && {
              requiredInfo: command.reason,
            }),
            ...(chosen === 'APPROVE_SERVICE_REFUND' && {
              refundTransactionId: confirming
                ? string(latestData?.refundTransactionId)
                : command.refundTransactionId,
            }),
            ...(command.requestedSize !== undefined && {
              requestedSize: command.requestedSize,
            }),
            ...(command.serviceCode && { serviceCode: command.serviceCode }),
            ...(command.amount !== undefined && { amount: command.amount }),
            ...(command.targetCompletionAt !== undefined && {
              targetCompletionAt: command.targetCompletionAt,
            }),
            ...(confirming && { proposalId: latest?.id }),
            ...(!confirming &&
              legacyProposal && { supersededProposalId: latest?.id }),
          },
        },
      });
      await tx.claims.update({
        where: { id: row.id },
        data: {
          assigned_manager_id: command.userId,
          status,
          processing_status: processingStatus,
          updated_at: now,
          claim_type: result.claimType,
          // KEEP leaves the column as is: the claim still holds its plan use.
          maintenance_plan_id:
            planUse === 'RESERVE'
              ? command.maintenancePlanId
              : planUse === 'RELEASE'
                ? null
                : undefined,
          resolved_at: status === 'REJECTED' ? now : undefined,
          closed_at: status === 'REJECTED' ? now : undefined,
          // SLA COMPLETION milestone; the 15-minute scan picks the new due time up.
          target_completion_at:
            command.targetCompletionAt === undefined
              ? undefined
              : new Date(command.targetCompletionAt),
        },
      });
      return {
        claimEventId: command.requestId,
        status,
        processingStatus,
        decisionVersion,
      };
    });
  }

  recordStoneConsent(
    command: StoneConsentCommand,
  ): Promise<ClaimCustodyResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, command.claimId);
      const claim = await tx.claims.findUnique({
        where: { id: command.claimId },
      });
      if (!claim || claim.ring_item_id !== command.ringItemId)
        throw new NotFoundException('Claim ring not found');
      const previous = await tx.claim_events.findUnique({
        where: { id: command.requestId },
      });
      if (previous) {
        if (
          previous.claim_id !== claim.id ||
          previous.decision_code !== 'STONE_REPLACEMENT_CONSENT' ||
          data(previous.metadata_json)?.fingerprint !== hash(command)
        )
          throw new ConflictException(
            'Consent request identifier has already been used',
          );
        return {
          custodyEventId: command.inspectionEventId,
          holder: 'STORE',
          evidenceId: previous.id,
          occurredAt: previous.occurred_at.toISOString(),
        };
      }
      const custody = await tx.chain_of_custody_events.findFirst({
        where: { claim_id: claim.id },
        orderBy: custodyOrder,
      });
      if (
        !['DECISION_PENDING', 'RESOLUTION_IN_PROGRESS'].includes(
          claim.status,
        ) ||
        custody?.to_holder_type !== 'STORE' ||
        custody.id !== command.inspectionEventId
      )
        throw new ConflictException('Store custody or inspection changed');
      const event = await tx.claim_events.create({
        data: {
          id: command.requestId,
          claim_id: claim.id,
          event_type: 'RESOLUTION',
          decision_code: 'STONE_REPLACEMENT_CONSENT',
          actor_user_id: command.userId,
          reason: command.note,
          metadata_json: {
            fingerprint: hash(command),
            inspectionEventId: custody.id,
            replacementGemstoneId: command.replacementGemstoneId,
            certificateNumber: command.replacementCertificateNumber,
            document: {
              ...command.evidence,
              checksum: command.evidence.key.split('/').at(-1),
            },
          },
        },
      });
      return {
        ...custodyReceipt(custody),
        evidenceId: event.id,
        occurredAt: event.occurred_at.toISOString(),
      };
    });
  }

  private async verifyStoneConsent(
    tx: Prisma.TransactionClient,
    claimId: string,
    inspectionEventId: string,
    choices: readonly ClaimCertifiedStoneDecision[],
  ) {
    const replacing = choices.filter(
      (choice) => choice.action === 'REPLACE_EQUIVALENT',
    );
    if (!replacing.length) return;
    const events = await tx.claim_events.findMany({
      where: {
        id: { in: replacing.map((choice) => choice.consentEvidenceId ?? '') },
        claim_id: claimId,
        decision_code: 'STONE_REPLACEMENT_CONSENT',
        event_type: 'RESOLUTION',
      },
    });
    for (const choice of replacing) {
      const proof = data(
        events.find((event) => event.id === choice.consentEvidenceId)
          ?.metadata_json,
      );
      const document = data(proof?.document);
      if (
        proof?.inspectionEventId !== inspectionEventId ||
        proof.replacementGemstoneId !== choice.replacementGemstoneId ||
        proof.certificateNumber !== choice.certificateNumber ||
        typeof document?.key !== 'string' ||
        typeof document.checksum !== 'string'
      )
        throw new ConflictException(
          'Customer consent does not match the replacement and current inspection',
        );
    }
  }

  receive(command: IntakeCommand): Promise<ClaimCustodyResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, command.claimId);
      const row = await tx.claims.findUniqueOrThrow({
        where: { id: command.claimId },
        include: {
          chain_of_custody_events: { orderBy: custodyOrder, take: 1 },
        },
      });
      if (row.ring_item_id !== command.ringItemId)
        throw new ConflictException('Ring does not match claim');
      const retry = await this.readMovement(tx, command);
      if (retry) return retry;
      const previous = row.chain_of_custody_events[0];
      const purpose = command.purpose;
      if (purpose === 'INSPECTION' && row.status !== 'INSPECTION_REQUIRED') {
        throw new ConflictException('Inspection must be requested first');
      }
      if (
        purpose === 'SERVICE' &&
        (row.status !== 'RESOLUTION_IN_PROGRESS' ||
          ![
            'WARRANTY_AUTHORIZED',
            'PLAN_AUTHORIZED',
            'WAITING_SERVICE_QUOTE',
            'REMAKE_AUTHORIZED',
          ].includes(row.processing_status ?? ''))
      )
        throw new ConflictException(
          'Approved service is required before intake',
        );
      if (
        purpose === 'RETURN' &&
        row.processing_status !== 'WAITING_RETURN_INTAKE'
      ) {
        throw new ConflictException(
          'Approved return and intake proof are required',
        );
      }
      if (
        previous &&
        !['CUSTOMER', 'STORE'].includes(previous.to_holder_type)
      ) {
        throw new ConflictException('Ring is held elsewhere');
      }
      if (previous?.to_holder_type === 'STORE' && purpose !== 'RETURN') {
        throw new ConflictException('Store already holds this ring');
      }
      const occurredAt = new Date();
      // The first photo is the custody evidence; findReturnReceipt needs it for RETURN_RECEIVED.
      const evidenceAssetId = command.photos[0]?.uploadId;
      const record = await tx.chain_of_custody_events.create({
        data: {
          id: command.requestId,
          claim_id: row.id,
          ring_item_id: row.ring_item_id,
          event_type:
            purpose === 'RETURN' ? 'RETURN_RECEIVED' : 'RING_RECEIVED',
          from_holder_type: previous?.to_holder_type ?? 'CUSTOMER',
          from_holder_id:
            previous?.to_holder_id ?? row.requester_customer_identity_id,
          to_holder_type: 'STORE',
          to_holder_id: command.userId,
          from_location: previous?.to_location,
          to_location: command.location,
          condition_note: command.conditionNote,
          performed_by_user_id: command.userId,
          received_by_user_id: command.userId,
          evidence_asset_id: evidenceAssetId,
          handoff_at: occurredAt,
        },
      });
      const toStatus =
        purpose === 'INSPECTION' ? 'DECISION_PENDING' : row.status;
      await tx.claim_events.create({
        data: {
          claim_id: row.id,
          event_type: 'STATUS_CHANGED',
          from_status: row.status,
          to_status: toStatus,
          decision_code: record.event_type,
          actor_user_id: command.userId,
          occurred_at: occurredAt,
          metadata_json: {
            custodyEventId: record.id,
            inputFingerprint: hash(command),
            photos: command.photos.map(({ uploadId, key, contentType }) => ({
              uploadId,
              key,
              contentType,
            })),
            ...(command.certificateNo && {
              certificateNo: command.certificateNo,
            }),
          },
        },
      });
      await tx.claims.update({
        where: { id: row.id },
        data: {
          status: toStatus,
          updated_at: occurredAt,
          processing_status:
            purpose === 'RETURN'
              ? 'RETURN_RECEIVED'
              : purpose === 'INSPECTION'
                ? 'INSPECTION_RECEIVED'
                : undefined,
        },
      });
      return custodyReceipt(record);
    });
  }

  move(command: CustodyCommand): Promise<ClaimCustodyResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, command.claimId);
      const retry = await this.readMovement(tx, command);
      if (retry) return retry;
      const row = await tx.claims.findUniqueOrThrow({
        where: { id: command.claimId },
        include: {
          chain_of_custody_events: { orderBy: custodyOrder, take: 1 },
        },
      });
      const previous = row.chain_of_custody_events[0];
      if (
        !previous ||
        previous.id !== command.expectedCustodyEventId ||
        terminal.includes(row.status)
      ) {
        throw new ConflictException('Claim custody changed');
      }
      const from = command.action === 'TO_STORE' ? 'JEWELER' : 'STORE';
      const to =
        command.action === 'TO_JEWELER'
          ? 'JEWELER'
          : command.action === 'RETAIN_RETURN'
            ? 'RETAINED'
            : 'STORE';
      if (
        previous.to_holder_type !== from ||
        (to === 'RETAINED' &&
          !['REFUND_AUTHORIZED', 'REFUND_PENDING'].includes(
            row.processing_status ?? '',
          ))
      ) {
        throw new ConflictException('Custody transition is not allowed');
      }
      const work = await tx.work_orders.findFirst({
        where: {
          claim_id: row.id,
          status: { in: ['ASSIGNED', 'IN_PROGRESS'] },
          work_order_assignments: {
            some: { jeweler_user_id: command.holderId, status: 'ACTIVE' },
          },
        },
        orderBy: { created_at: 'desc' },
        select: { id: true, production_attempt_id: true },
      });
      if (to === 'JEWELER' && !work)
        throw new ConflictException(
          'Recipient must hold an active claim work order',
        );
      if (
        to === 'JEWELER' &&
        command.expectedWorkOrderId !== undefined &&
        work?.id !== command.expectedWorkOrderId
      )
        throw new ConflictException(`WORK_ORDER_CHANGED:${work?.id}`);
      const now = new Date();
      const result = await tx.chain_of_custody_events.create({
        data: {
          id: command.requestId,
          claim_id: row.id,
          ring_item_id: row.ring_item_id,
          work_order_id: work?.id,
          production_attempt_id: work?.production_attempt_id,
          event_type: command.action,
          from_holder_type: previous.to_holder_type,
          from_holder_id: previous.to_holder_id,
          from_location: previous.to_location,
          to_holder_type: to,
          to_holder_id: command.holderId ?? command.userId,
          to_location: command.location,
          condition_note: command.conditionNote,
          performed_by_user_id: command.userId,
          handoff_at: now,
        },
      });
      await tx.claim_events.create({
        data: {
          claim_id: row.id,
          event_type: 'RESOLUTION',
          decision_code: command.action,
          actor_user_id: command.userId,
          occurred_at: now,
          metadata_json: {
            custodyEventId: result.id,
            inputFingerprint: hash(command),
          },
        },
      });
      return custodyReceipt(result);
    });
  }

  authorizeRefund(
    command: RefundAuthorizationCommand,
  ): Promise<AuthorizeClaimRefundResponse> {
    const { claimId, requestId, managerId, inspectionNote } = command;
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, claimId);
      const claim = await tx.claims.findUnique({
        where: { id: claimId },
        select: {
          status: true,
          claim_type: true,
          processing_status: true,
          ...RETURN_RECEIPT_SELECT,
        },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const event = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (event) {
        if (
          event.claim_id !== claimId ||
          event.event_type !== 'RESOLUTION' ||
          event.decision_code !== REFUND_AUTHORIZED ||
          event.actor_user_id !== managerId ||
          event.reason !== inspectionNote
        ) {
          throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
        }
        return {
          claimId,
          processingStatus: REFUND_AUTHORIZED,
          authorizedAt: event.occurred_at.toISOString(),
        };
      }
      if (
        claim.status !== 'RESOLUTION_IN_PROGRESS' ||
        claim.claim_type !== 'RETURN' ||
        claim.processing_status === REFUND_AUTHORIZED
      ) {
        throw new ConflictException(ClaimReason.INVALID_CLAIM_TRANSITION);
      }
      // The same approval and receipt rules as the refund receipt contract.
      if (!findValidReturnReceipt(claim)) {
        throw new ConflictException(ClaimReason.RETURN_NOT_RECEIVED);
      }
      const authorizedAt = new Date();
      await tx.claims.update({
        where: { id: claimId },
        data: {
          processing_status: REFUND_AUTHORIZED,
          updated_at: authorizedAt,
        },
      });
      await tx.claim_events.create({
        data: {
          id: requestId,
          claim_id: claimId,
          event_type: 'RESOLUTION',
          decision_code: REFUND_AUTHORIZED,
          actor_user_id: managerId,
          reason: inspectionNote,
          occurred_at: authorizedAt,
          metadata_json: { processingStatus: REFUND_AUTHORIZED },
        },
      });
      return {
        claimId,
        processingStatus: REFUND_AUTHORIZED,
        authorizedAt: authorizedAt.toISOString(),
      };
    });
  }

  closeStandardClaim(command: CloseClaimCommand): Promise<CloseClaimResponse> {
    const { claimId, requestId, managerId } = command;
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, claimId);
      const claim = await tx.claims.findUnique({
        where: { id: claimId },
        select: {
          status: true,
          claim_type: true,
          processing_status: true,
        },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const event = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (event) {
        const stored = objectData(event.metadata_json);
        if (
          event.claim_id !== claimId ||
          event.event_type !== 'STATUS_CHANGED' ||
          event.to_status !== 'CLOSED' ||
          event.actor_user_id !== managerId ||
          (event.reason ?? undefined) !== command.closingNote ||
          (typeof stored?.refundTransactionRef === 'string'
            ? stored.refundTransactionRef
            : undefined) !== command.refundTransactionRef
        ) {
          throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
        }
        return {
          claimId,
          status: 'CLOSED',
          closedAt: event.occurred_at.toISOString(),
        };
      }
      if (isTerminalClaimStatus(claim.status)) {
        throw new ConflictException(ClaimReason.CLAIM_NOT_OPEN);
      }
      const isReturn = claim.claim_type === 'RETURN';
      if (
        (!isReturn && claim.claim_type !== 'WARRANTY') ||
        !['RESOLUTION_IN_PROGRESS', 'READY_FOR_RETURN'].includes(claim.status)
      ) {
        throw new ConflictException(ClaimReason.INVALID_CLAIM_TRANSITION);
      }
      if (isReturn && !command.refundTransactionRef) {
        throw new BadRequestException(
          'refundTransactionRef is required to close a RETURN claim',
        );
      }
      if (!isReturn && command.refundTransactionRef) {
        throw new BadRequestException(
          'refundTransactionRef applies to RETURN claims only',
        );
      }
      const missing = isReturn
        ? this.missingForReturn(claim.processing_status)
        : await this.missingForWarranty(tx, claimId);
      if (missing.length > 0) {
        throw new ConflictException(obligationsPendingMessage(missing));
      }
      const closedAt = new Date();
      await tx.claims.update({
        where: { id: claimId },
        data: {
          status: 'CLOSED',
          closed_at: closedAt,
          resolved_at: closedAt,
          updated_at: closedAt,
          ...(isReturn && { processing_status: REFUND_COMPLETED }),
        },
      });
      await tx.claim_events.create({
        data: {
          id: requestId,
          claim_id: claimId,
          event_type: 'STATUS_CHANGED',
          from_status: claim.status,
          to_status: 'CLOSED',
          actor_user_id: managerId,
          reason: command.closingNote ?? null,
          occurred_at: closedAt,
          metadata_json: {
            ...(command.refundTransactionRef && {
              refundTransactionRef: command.refundTransactionRef,
            }),
          },
        },
      });
      return {
        claimId,
        status: 'CLOSED',
        closedAt: closedAt.toISOString(),
      };
    });
  }

  /** RETURN: the Manager authorized the refund (AFTER-023); the transfer reference is checked by the caller. */
  private missingForReturn(processingStatus: string | null): string[] {
    return processingStatus === REFUND_AUTHORIZED ||
      processingStatus === 'REFUND_PENDING'
      ? []
      : ['REFUND_AUTHORIZATION'];
  }

  /** WARRANTY: latest after-sales QC is PASS, the ring was handed back, and the customer holds it. */
  private async missingForWarranty(
    tx: Prisma.TransactionClient,
    claimId: string,
  ): Promise<string[]> {
    const [qc, handback, custody] = await Promise.all([
      tx.qc_results.findFirst({
        where: { claim_id: claimId, qc_type: 'AFTER_SALES' },
        orderBy: [{ inspected_at: 'desc' }, { id: 'desc' }],
        select: { result: true },
      }),
      tx.handover_records.findFirst({
        where: { claim_id: claimId, handover_type: 'AFTER_SALES_RETURN' },
        select: { id: true },
      }),
      tx.chain_of_custody_events.findFirst({
        where: { claim_id: claimId },
        orderBy: [
          { handoff_at: 'desc' },
          { created_at: 'desc' },
          { id: 'desc' },
        ],
        select: { to_holder_type: true },
      }),
    ]);
    const missing: string[] = [];
    if (qc?.result !== 'PASS') missing.push('QC_PASS');
    if (!handback) missing.push('HANDBACK_RECORD');
    if (!custody || currentHolder(custody.to_holder_type) !== 'CUSTOMER') {
      missing.push('RING_RETURNED_TO_CUSTOMER');
    }
    return missing;
  }

  close(command: CloseCommand): Promise<CloseClaimResponse> {
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, command.claimId);
      const retry = await tx.claim_events.findUnique({
        where: { id: command.requestId },
      });
      if (retry) {
        if (
          retry.claim_id !== command.claimId ||
          retry.decision_code !== 'CLAIM_CLOSED' ||
          data(retry.metadata_json)?.inputFingerprint !== hash(command)
        ) {
          throw new ConflictException(
            'Close request identifier has already been used',
          );
        }
        return {
          claimId: retry.claim_id,
          status: 'CLOSED',
          closedAt: retry.occurred_at.toISOString(),
          resolutionOutcome: string(data(retry.metadata_json)?.outcome) ?? '',
        };
      }
      const row = await tx.claims.findUniqueOrThrow({
        where: { id: command.claimId },
        include: {
          handover_records: {
            where: { handover_type: 'AFTER_SALES_RETURN' },
            take: 1,
          },
          chain_of_custody_events: { orderBy: custodyOrder, take: 1 },
        },
      });
      const decisions = await tx.claim_events.findMany({
        where: { claim_id: row.id, event_type: 'MANAGER_DECISION' },
        orderBy: decisionOrder,
      });
      const activeDecision = decisions.find(
        (e) => typeof data(e.metadata_json)?.decisionVersion === 'number',
      );
      if (
        data(activeDecision?.metadata_json)?.decisionVersion !==
          command.expectedDecisionVersion ||
        data(activeDecision?.metadata_json)?.proposal === true
      ) {
        throw new ConflictException('Claim decision changed');
      }
      const isReturn = activeDecision?.decision_code === 'RETURN_APPROVED';
      const custody = row.chain_of_custody_events[0];
      const handed = row.handover_records.some(
        (record) =>
          record.ring_item_id === row.ring_item_id &&
          record.verification_method === 'QR',
      );
      if (
        isReturn
          ? row.status !== 'RESOLUTION_IN_PROGRESS' ||
            !command.refundSettled ||
            custody?.to_holder_type !== 'RETAINED'
          : row.status !== 'READY_FOR_RETURN' ||
            !handed ||
            custody?.to_holder_type !== 'CUSTOMER'
      ) {
        throw new ConflictException(
          'Claim still has outstanding handover, custody or payment',
        );
      }
      const now = new Date();
      const outcome = isReturn
        ? 'REFUNDED'
        : row.processing_status === 'HAND_BACK_WITHOUT_SERVICE'
          ? 'REJECTED_AFTER_HANDBACK'
          : 'HANDED_BACK';
      const handback = row.handover_records.find(
        (record) =>
          record.ring_item_id === row.ring_item_id &&
          record.verification_method === 'QR',
      );
      const warrantyService =
        activeDecision?.decision_code === 'WARRANTY_APPROVED' ||
        activeDecision?.decision_code === 'WARRANTY' ||
        (activeDecision?.decision_code === 'REMAKE_APPROVED' &&
          row.claim_type === 'WARRANTY');
      const submission =
        warrantyService &&
        (await tx.claim_events.findFirst({
          where: {
            claim_id: row.id,
            from_status: 'DRAFT',
            to_status: 'SUBMITTED',
          },
          select: { metadata_json: true },
        }));
      const originalDate = submission
        ? string(data(submission.metadata_json)?.handedOverAt)
        : undefined;
      const warrantyStart = originalDate ? new Date(originalDate) : undefined;
      const extendedUntil =
        handback &&
        warrantyStart &&
        !Number.isNaN(warrantyStart.getTime()) &&
        new Date(handback.completed_at.getTime() + 30 * 86_400_000);
      const repairWarranty =
        extendedUntil &&
        warrantyStart &&
        extendedUntil > addHoChiMinhCalendarMonths(warrantyStart, 12)
          ? {
              endsAt: extendedUntil.toISOString(),
              issueCategory: row.issue_category,
              serviceCode:
                string(data(activeDecision?.metadata_json)?.serviceCode) ??
                null,
            }
          : undefined;
      if (isReturn) {
        await tx.maintenance_plans.updateMany({
          where: {
            ring_item_id: row.ring_item_id,
            status: { not: 'CANCELLED' },
          },
          data: { status: 'CANCELLED' },
        });
      }
      await tx.claims.update({
        where: { id: row.id },
        data: {
          status: 'CLOSED',
          processing_status: outcome,
          closed_at: now,
          resolved_at: now,
          updated_at: now,
        },
      });
      await tx.claim_events.create({
        data: {
          id: command.requestId,
          claim_id: row.id,
          event_type: 'RESOLUTION',
          decision_code: 'CLAIM_CLOSED',
          from_status: row.status,
          to_status: 'CLOSED',
          actor_user_id: command.userId,
          reason: command.resolutionNote,
          occurred_at: now,
          metadata_json: {
            inputFingerprint: hash(command),
            outcome,
            ...(repairWarranty && { repairWarranty }),
          },
        },
      });
      return {
        claimId: row.id,
        status: 'CLOSED',
        closedAt: now.toISOString(),
        resolutionOutcome: outcome,
      };
    });
  }

  async timeline(claimId: string, { page, limit }: ClaimPage) {
    const where = { claim_id: claimId };
    const [claim, events, total] = await this.prisma.$transaction(
      [
        this.prisma.claims.findUnique({
          where: { id: claimId },
          select: { id: true },
        }),
        this.prisma.claim_events.findMany({
          where,
          orderBy: decisionOrder,
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.claim_events.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    if (!claim) throw new NotFoundException('Claim not found');
    return {
      page,
      limit,
      total,
      items: events.map((event) => {
        const metadata =
          event.decision_code === 'STONE_REPLACEMENT_CONSENT'
            ? data(event.metadata_json)
            : undefined;
        const document = data(metadata?.document);
        const key = string(document?.key);
        const contentType = string(document?.contentType);
        return {
          eventId: event.id,
          eventType: event.event_type,
          occurredAt: event.occurred_at.toISOString(),
          decisionCode: event.decision_code ?? undefined,
          fromStatus: event.from_status ?? undefined,
          toStatus: event.to_status ?? undefined,
          reason: event.reason ?? undefined,
          actorUserId: event.actor_user_id ?? undefined,
          replacementCertificateNumber: string(metadata?.certificateNumber),
          consentDocument:
            key && contentType ? { key, contentType } : undefined,
        };
      }),
    };
  }

  private async lock(tx: Prisma.TransactionClient, claimId: string) {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${claimLockKey(claimId)}::text, 0))`;
    const ids = await tx.$queryRaw<
      Array<{ id: string }>
    >`SELECT id FROM after_sales.claims WHERE id = ${claimId}::uuid FOR UPDATE`;
    if (!ids.length) throw new NotFoundException('Claim not found');
  }

  private decisionFingerprint(command: DecisionCommand) {
    return hash({
      claimId: command.claimId,
      requestId: command.requestId,
      userId: command.userId,
      expectedDecisionVersion: command.expectedDecisionVersion,
      decision: command.decision,
      reason: command.reason,
      requestedSize: command.requestedSize,
      serviceCode: command.serviceCode,
      amount: command.amount,
      refundTransactionId: command.refundTransactionId,
      certifiedStoneDecisions: command.certifiedStoneDecisions,
      // Absent for decisions without work, so older fingerprints stay identical.
      targetCompletionAt: command.targetCompletionAt,
    });
  }

  private async readDecision(
    tx: Prisma.TransactionClient,
    command: DecisionCommand,
  ) {
    const row = await tx.claim_events.findUnique({
      where: { id: command.requestId },
    });
    if (!row) return undefined;
    const info = data(row.metadata_json);
    if (
      row.claim_id !== command.claimId ||
      row.event_type !== 'MANAGER_DECISION' ||
      info?.inputFingerprint !== this.decisionFingerprint(command) ||
      typeof info.decisionVersion !== 'number' ||
      typeof info.processingStatus !== 'string' ||
      !row.to_status
    ) {
      throw new ConflictException(
        'Decision request identifier has already been used',
      );
    }
    return {
      claimEventId: row.id,
      status: row.to_status,
      processingStatus: info.processingStatus,
      decisionVersion: info.decisionVersion,
    };
  }

  private async readMovement(
    tx: Prisma.TransactionClient,
    command: IntakeCommand | CustodyCommand,
  ) {
    const row = await tx.chain_of_custody_events.findUnique({
      where: { id: command.requestId },
    });
    if (!row) return undefined;
    const event = await tx.claim_events.findFirst({
      where: {
        claim_id: command.claimId,
        metadata_json: { path: ['custodyEventId'], equals: row.id },
      },
      select: { metadata_json: true },
    });
    if (
      row.claim_id !== command.claimId ||
      data(event?.metadata_json)?.inputFingerprint !== hash(command)
    ) {
      throw new ConflictException(
        'Custody request identifier has already been used',
      );
    }
    return custodyReceipt(row);
  }
}
