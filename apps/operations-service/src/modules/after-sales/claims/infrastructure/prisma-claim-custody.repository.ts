import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  ClaimCustodyRepository,
  StoredClaimTimeline,
} from '../application/claim-custody.repository';
import { claimLockKey } from '../domain/claim-policy';
import { objectData, readPhotos } from './prisma-claim-intake.repository';

function text(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

@Injectable()
export class PrismaClaimCustodyRepository implements ClaimCustodyRepository {
  constructor(private readonly prisma: PrismaService) {}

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
