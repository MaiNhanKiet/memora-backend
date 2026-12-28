import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { ClaimActiveDecision } from '@app/contracts';
import type {
  ClaimCustodyRepository,
  StoredClaimTimeline,
} from '../application/claim-custody.repository';
import { claimLockKey } from '../domain/claim-policy';
import { toClaimSla } from '../../claim-sla/domain/claim-sla.view';
import { objectData, readPhotos } from './prisma-claim-intake.repository';

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

interface DecisionEventRow {
  id: string;
  event_type: string;
  decision_code: string | null;
  actor_user_id: string | null;
  occurred_at: Date;
  metadata_json: Prisma.JsonValue;
}

/**
 * The decision in effect uses the same rule as the claim execution context:
 * the newest non-proposal manager decision other than SERVICE_REFUND_APPROVED.
 * `decisionVersion` is the latest version number on the claim, as the context reports it.
 * Events are in ascending order.
 */
export function readActiveDecision(
  events: readonly DecisionEventRow[],
): ClaimActiveDecision | undefined {
  const decided = events.filter(
    (event) =>
      event.event_type === 'MANAGER_DECISION' &&
      typeof objectData(event.metadata_json)?.decisionVersion === 'number',
  );
  const active = [...decided]
    .reverse()
    .find(
      (event) =>
        objectData(event.metadata_json)?.proposal !== true &&
        event.decision_code !== 'SERVICE_REFUND_APPROVED',
    );
  if (!active?.decision_code) return undefined;
  const data = objectData(active.metadata_json);
  const latest = objectData(decided[decided.length - 1]?.metadata_json);
  const requestedSize =
    typeof data?.requestedSize === 'number'
      ? data.requestedSize
      : active.decision_code === 'REWORK_APPROVED'
        ? [...decided]
            .reverse()
            .map((event) => objectData(event.metadata_json)?.requestedSize)
            .find((size): size is number => typeof size === 'number')
        : undefined;
  return {
    decisionEventId: active.id,
    decisionVersion:
      typeof latest?.decisionVersion === 'number' ? latest.decisionVersion : 0,
    decisionCode:
      active.decision_code === 'WARRANTY'
        ? 'WARRANTY_APPROVED'
        : active.decision_code,
    serviceCode: text(data?.serviceCode),
    requestedSize,
    approvedAmount: typeof data?.amount === 'number' ? data.amount : undefined,
    decidedByUserId: active.actor_user_id ?? undefined,
    decidedAt: active.occurred_at.toISOString(),
  };
}

@Injectable()
export class PrismaClaimCustodyRepository implements ClaimCustodyRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async getStatus(claimId: string): Promise<string> {
    const claim = await this.prisma.claims.findUnique({
      where: { id: claimId },
      select: { status: true },
    });
    if (!claim) throw new NotFoundException('Claim not found');
    return claim.status;
  }

  async readTimeline(claimId: string): Promise<StoredClaimTimeline> {
    const claim = await this.prisma.claims.findUnique({
      where: { id: claimId },
      include: {
        claim_events: { orderBy: [{ occurred_at: 'asc' }, { id: 'asc' }] },
        claim_sla_milestones: true,
        chain_of_custody_events: {
          orderBy: [
            { handoff_at: 'asc' },
            { created_at: 'asc' },
            { id: 'asc' },
          ],
        },
        work_orders: {
          orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
          include: {
            production_attempts: true,
            work_order_assignments: {
              where: { status: 'ACTIVE' },
              select: { jeweler_user_id: true },
              take: 1,
            },
          },
        },
        qc_results: {
          orderBy: [{ inspected_at: 'asc' }, { id: 'asc' }],
        },
        handover_records: {
          orderBy: [{ completed_at: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!claim) throw new NotFoundException('Claim not found');
    const decided = claim.claim_events.filter(
      (event) =>
        event.event_type === 'MANAGER_DECISION' &&
        typeof objectData(event.metadata_json)?.decisionVersion === 'number',
    );
    const latestDecision = decided[decided.length - 1];
    const latestData = objectData(latestDecision?.metadata_json);
    const proposedDecision = text(latestData?.proposedDecision);
    const currentProposal =
      latestDecision &&
      latestData?.proposal === true &&
      proposedDecision &&
      latestDecision.actor_user_id
        ? {
            decision: proposedDecision,
            decisionVersion: latestData.decisionVersion as number,
            evidenceRevision: claim.claim_events.filter(
              (event) => event.event_type === 'EVIDENCE_ADDED',
            ).length,
            proposedBy: latestDecision.actor_user_id,
            proposedAt: latestDecision.occurred_at.toISOString(),
          }
        : undefined;
    return {
      currentProposal,
      activeDecision: readActiveDecision(claim.claim_events),
      claim: {
        claimId: claim.id,
        claimNo: claim.claim_no,
        orderId: claim.order_id,
        ringItemId: claim.ring_item_id,
        claimType: claim.claim_type,
        status: claim.status,
        submittedAt: (claim.submitted_at ?? claim.created_at).toISOString(),
      },
      processingStatus: claim.processing_status ?? undefined,
      sla: toClaimSla(
        claim.claim_sla_milestones.map((row) => ({
          milestone: row.milestone,
          startedAt: row.started_at,
          dueAt: row.due_at,
          metAt: row.met_at,
          overdueAt: row.overdue_at,
          pausedAt: row.paused_at,
          pauseReason: row.pause_reason,
        })),
        claim.status,
      ),
      events: claim.claim_events.map((event) => {
        const data = objectData(event.metadata_json);
        return {
          eventId: event.id,
          eventType: event.event_type,
          fromStatus: event.from_status ?? undefined,
          toStatus: event.to_status ?? undefined,
          decisionCode: event.decision_code ?? undefined,
          actorUserId: event.actor_user_id ?? undefined,
          reason: event.reason ?? undefined,
          note:
            text(data?.evidenceNote) ??
            text(data?.conditionNote) ??
            text(data?.notes),
          identityCheckNote: text(data?.identityCheckNote),
          stoneCertificateRef: text(data?.stoneCertificateRef),
          photos: readPhotos(event.metadata_json),
          occurredAt: event.occurred_at.toISOString(),
        };
      }),
      custody: claim.chain_of_custody_events.map((event) => ({
        custodyEventId: event.id,
        eventType: event.event_type,
        fromHolderType: event.from_holder_type ?? undefined,
        toHolderType: event.to_holder_type,
        toHolderUserId: event.to_holder_id ?? undefined,
        workOrderId: event.work_order_id ?? undefined,
        conditionNote: event.condition_note ?? undefined,
        location: event.to_location ?? undefined,
        evidenceAssetId: event.evidence_asset_id ?? undefined,
        performedByUserId: event.performed_by_user_id,
        receivedByUserId: event.received_by_user_id ?? undefined,
        handoffAt: event.handoff_at.toISOString(),
      })),
      workOrders: claim.work_orders.map((work) => ({
        workOrderId: work.id,
        workOrderNo: work.work_order_no,
        status: work.status,
        productionAttemptId: work.production_attempt_id,
        attemptNo: work.production_attempts.attempt_no,
        attemptType: work.production_attempts.attempt_type,
        attemptStatus: work.production_attempts.status,
        attemptReason: work.production_attempts.reason ?? undefined,
        jewelerUserId: work.work_order_assignments[0]?.jeweler_user_id,
        createdAt: work.created_at.toISOString(),
        startedAt: work.started_at?.toISOString(),
        completedAt: work.completed_at?.toISOString(),
      })),
      qcResults: claim.qc_results.map((qc) => ({
        qcResultId: qc.id,
        productionAttemptId: qc.production_attempt_id,
        workOrderId: qc.work_order_id ?? undefined,
        result: qc.result,
        disposition: qc.disposition ?? undefined,
        notes: qc.notes ?? undefined,
        reviewerUserId: qc.reviewer_user_id,
        inspectedAt: qc.inspected_at.toISOString(),
      })),
      handovers: claim.handover_records.map((record) => ({
        handoverRecordId: record.id,
        handoverSessionId: record.handover_session_id,
        handoverType: record.handover_type,
        handoverScope: record.handover_scope,
        ringItemId: record.ring_item_id ?? undefined,
        handoverActorUserId: record.handover_actor_user_id,
        completedAt: record.completed_at.toISOString(),
      })),
    };
  }

  private lock(tx: Prisma.TransactionClient, claimId: string) {
    return tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${claimLockKey(claimId)}::text, 0))`;
  }
}
