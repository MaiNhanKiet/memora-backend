import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  RecordClaimCustodyEventResponse,
  RecordClaimIntakeResponse,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { ClaimReason } from '../application/claim.errors';
import type {
  ClaimCustodyCommand,
  ClaimCustodyRepository,
  ClaimIntakeCommand,
  StoredClaimTimeline,
} from '../application/claim-custody.repository';
import {
  canReceiveRing,
  claimLockKey,
  currentHolder,
  intakeEventType,
  isOpenClaimWork,
  isTerminalClaimStatus,
  isValidCustodyTransfer,
} from '../domain/claim-policy';
import { objectData, readPhotos } from './prisma-claim-intake.repository';

const CUSTODY_ORDER = [
  { handoff_at: 'desc' },
  { created_at: 'desc' },
  { id: 'desc' },
] satisfies Prisma.chain_of_custody_eventsOrderByWithRelationInput[];
const INTAKE_DECISIONS = ['INTAKE_RECEIVED', 'RETURN_RECEIVED'];
const CUSTODY_DECISION = 'CUSTODY_TRANSFERRED';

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

  recordIntake(
    command: ClaimIntakeCommand,
  ): Promise<RecordClaimIntakeResponse> {
    const { claimId, requestId, staffUserId, photos } = command;
    const uploadIds = photos.map(({ uploadId }) => uploadId);
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, claimId);
      const claim = await tx.claims.findUnique({
        where: { id: claimId },
        select: { status: true, claim_type: true, ring_item_id: true },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const event = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (event) {
        const stored = objectData(event.metadata_json);
        const storedIds = readPhotos(event.metadata_json).map(
          ({ uploadId }) => uploadId,
        );
        if (
          event.claim_id !== claimId ||
          event.event_type !== 'RESOLUTION' ||
          !INTAKE_DECISIONS.includes(event.decision_code ?? '') ||
          event.actor_user_id !== staffUserId ||
          text(stored?.conditionNote) !== command.conditionNote ||
          text(stored?.identityCheckNote) !== command.identityCheckNote ||
          text(stored?.stoneCertificateRef) !== command.stoneCertificateRef ||
          storedIds.join() !== uploadIds.join()
        ) {
          throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
        }
        return {
          custodyEventId: event.id,
          eventType: event.decision_code ?? '',
          holder: 'STORE',
          receivedAt: event.occurred_at.toISOString(),
        };
      }
      if (!canReceiveRing(claim.status, claim.claim_type)) {
        throw new ConflictException(ClaimReason.CLAIM_NOT_READY_FOR_INTAKE);
      }
      const latest = await tx.chain_of_custody_events.findFirst({
        where: { claim_id: claimId },
        orderBy: CUSTODY_ORDER,
        select: { to_holder_type: true },
      });
      if (currentHolder(latest?.to_holder_type) !== 'CUSTOMER') {
        throw new ConflictException(ClaimReason.ALREADY_IN_CUSTODY);
      }
      const eventType = intakeEventType(claim.claim_type);
      const receivedAt = new Date();
      await tx.chain_of_custody_events.create({
        data: {
          id: requestId,
          claim_id: claimId,
          ring_item_id: claim.ring_item_id,
          event_type: eventType,
          from_holder_type: 'CUSTOMER',
          to_holder_type: 'STORE',
          condition_note: command.conditionNote,
          // The first photo is the custody evidence; findReturnReceipt needs it for RETURN_RECEIVED.
          evidence_asset_id: uploadIds[0],
          performed_by_user_id: staffUserId,
          received_by_user_id: staffUserId,
          handoff_at: receivedAt,
        },
      });
      await tx.claim_events.create({
        data: {
          id: requestId,
          claim_id: claimId,
          event_type: 'RESOLUTION',
          decision_code: eventType,
          actor_user_id: staffUserId,
          occurred_at: receivedAt,
          metadata_json: {
            custodyEventId: requestId,
            conditionNote: command.conditionNote,
            identityCheckNote: command.identityCheckNote,
            ...(command.stoneCertificateRef && {
              stoneCertificateRef: command.stoneCertificateRef,
            }),
            photos: photos.map(({ uploadId, key, contentType }) => ({
              uploadId,
              key,
              contentType,
            })),
          },
        },
      });
      return {
        custodyEventId: requestId,
        eventType,
        holder: 'STORE',
        receivedAt: receivedAt.toISOString(),
      };
    });
  }

  recordCustody(
    command: ClaimCustodyCommand,
  ): Promise<RecordClaimCustodyEventResponse> {
    const { claimId, requestId, staffUserId, toHolderType } = command;
    return this.prisma.$transaction(async (tx) => {
      await this.lock(tx, claimId);
      const claim = await tx.claims.findUnique({
        where: { id: claimId },
        select: { status: true, ring_item_id: true },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const event = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (event) {
        const stored = objectData(event.metadata_json);
        if (
          event.claim_id !== claimId ||
          event.event_type !== 'RESOLUTION' ||
          event.decision_code !== CUSTODY_DECISION ||
          event.actor_user_id !== staffUserId ||
          stored?.toHolderType !== toHolderType ||
          text(stored.toHolderUserId) !== command.toHolderUserId ||
          text(stored.workOrderId) !== command.workOrderId
        ) {
          throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
        }
        const done = await tx.chain_of_custody_events.findUnique({
          where: { id: requestId },
        });
        if (!done) throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
        return {
          custodyEventId: done.id,
          from: done.from_holder_type ?? '',
          to: done.to_holder_type,
          handoffAt: done.handoff_at.toISOString(),
        };
      }
      if (isTerminalClaimStatus(claim.status)) {
        throw new ConflictException(ClaimReason.CLAIM_NOT_OPEN);
      }
      const latest = await tx.chain_of_custody_events.findFirst({
        where: { claim_id: claimId },
        orderBy: CUSTODY_ORDER,
      });
      const holder = currentHolder(latest?.to_holder_type);
      if (holder === 'CUSTOMER') {
        throw new ConflictException(ClaimReason.NOT_IN_CUSTODY);
      }
      if (!isValidCustodyTransfer(holder, toHolderType)) {
        throw new ConflictException(ClaimReason.INVALID_CUSTODY_TRANSFER);
      }
      // A work order named in the request must belong to this claim.
      const work = command.workOrderId
        ? await tx.work_orders.findFirst({
            where: { id: command.workOrderId, claim_id: claimId },
            select: {
              id: true,
              status: true,
              production_attempt_id: true,
              production_attempts: { select: { status: true } },
              work_order_assignments: {
                where: { status: 'ACTIVE' },
                select: { jeweler_user_id: true },
              },
            },
          })
        : null;
      if (command.workOrderId && !work) {
        throw new ConflictException(ClaimReason.INVALID_CUSTODY_TRANSFER);
      }
      if (toHolderType === 'JEWELER') {
        if (
          !work ||
          claim.status !== 'RESOLUTION_IN_PROGRESS' ||
          !isOpenClaimWork(work.status, work.production_attempts.status) ||
          !work.work_order_assignments.some(
            ({ jeweler_user_id }) => jeweler_user_id === command.toHolderUserId,
          )
        ) {
          throw new ConflictException(ClaimReason.INVALID_CUSTODY_TRANSFER);
        }
      }
      const handoffAt = new Date();
      const eventType =
        toHolderType === 'JEWELER' ? 'HANDED_TO_JEWELER' : 'RETURNED_TO_STORE';
      const workOrderId = work?.id ?? latest?.work_order_id ?? undefined;
      const attemptId =
        work?.production_attempt_id ??
        latest?.production_attempt_id ??
        undefined;
      await tx.chain_of_custody_events.create({
        data: {
          id: requestId,
          claim_id: claimId,
          ring_item_id: claim.ring_item_id,
          work_order_id: workOrderId,
          production_attempt_id: attemptId,
          event_type: eventType,
          from_holder_type: holder,
          from_holder_id: latest?.to_holder_id,
          to_holder_type: toHolderType,
          to_holder_id: command.toHolderUserId,
          to_location: command.location,
          condition_note: command.conditionNote,
          performed_by_user_id: staffUserId,
          received_by_user_id:
            toHolderType === 'JEWELER' ? command.toHolderUserId : staffUserId,
          handoff_at: handoffAt,
        },
      });
      await tx.claim_events.create({
        data: {
          id: requestId,
          claim_id: claimId,
          event_type: 'RESOLUTION',
          decision_code: CUSTODY_DECISION,
          actor_user_id: staffUserId,
          occurred_at: handoffAt,
          metadata_json: {
            custodyEventId: requestId,
            from: holder,
            toHolderType,
            ...(command.toHolderUserId && {
              toHolderUserId: command.toHolderUserId,
            }),
            ...(workOrderId && { workOrderId }),
            ...(command.conditionNote && {
              conditionNote: command.conditionNote,
            }),
          },
        },
      });
      return {
        custodyEventId: requestId,
        from: holder,
        to: toHolderType,
        handoffAt: handoffAt.toISOString(),
      };
    });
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
    return {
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
