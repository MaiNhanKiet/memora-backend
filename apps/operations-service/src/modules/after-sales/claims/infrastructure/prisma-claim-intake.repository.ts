import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CLAIM_TRIAGE_STATUSES } from '@app/contracts';
import type {
  AddOwnClaimEvidenceResponse,
  CancelOwnClaimResponse,
  ClaimDecision,
  ClaimEligibilityPreview,
  DecideClaimResponse,
  ClaimSummary,
  ListClaimTriageQueueRequest,
  ListOwnClaimsRequest,
  SubmitOwnClaimResponse,
  TriageClaimResponse,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  openClaimExistsMessage,
  ClaimReason,
} from '../application/claim.errors';
import type {
  ClaimAutoTriage,
  ClaimEvidenceInput,
  ClaimDecisionContext,
  ClaimDecisionInput,
  ClaimEligibilityInput,
  ClaimIntakeRepository,
  ClaimOrigin,
  ClaimRequester,
  ClaimSubmission,
  ClaimSubmitter,
  ClaimTriageContext,
  ClaimTriageDecision,
  StoredClaimEvidence,
  StoredEvidencePhoto,
  StoredOwnClaimDetails,
} from '../application/claim-intake.repository';
import {
  decisionOutcome,
  TERMINAL_CLAIM_STATUSES,
  claimOpenKey,
  isCancellableClaimStatus,
  isTerminalClaimStatus,
} from '../domain/claim-policy';

const SUBMISSION_EVENT = {
  event_type: 'STATUS_CHANGED',
  from_status: 'DRAFT',
  to_status: 'SUBMITTED',
} as const;
const SUGGESTION_CODE = 'TYPE_SUGGESTION';
/** Statuses that accept an AFTER-007 suggestion. SUBMITTED and TRIAGE_PENDING are legacy. */
const TRIAGE_SUGGESTION_STATUSES = [
  'SUBMITTED',
  'TRIAGE_PENDING',
  'DECISION_PENDING',
] as const;
const AUTO_TRIAGE_EVENT = {
  event_type: 'STATUS_CHANGED',
  from_status: 'SUBMITTED',
  to_status: 'DECISION_PENDING',
} as const;
const HANDOVER_SOURCES = ['SALE_PICKUP', 'SALE_DELIVERY'] as const;
/** The submission event carries the handover origin (store pickup, or delivery once FULFI-012 exists). */
const HANDOVER_SUBMISSION = {
  ...SUBMISSION_EVENT,
  OR: HANDOVER_SOURCES.map((source) => ({
    metadata_json: { path: ['source'], equals: source },
  })),
} satisfies Prisma.claim_eventsWhereInput;
const HANDOVER_CLAIMS = {
  claim_events: { some: HANDOVER_SUBMISSION },
} satisfies Prisma.claimsWhereInput;
const CLAIM_SUMMARY = {
  id: true,
  claim_no: true,
  order_id: true,
  ring_item_id: true,
  claim_type: true,
  status: true,
  submitted_at: true,
} satisfies Prisma.claimsSelect;
type SummaryRow = Prisma.claimsGetPayload<{ select: typeof CLAIM_SUMMARY }>;
const EVENTS_ASC = [
  { occurred_at: 'asc' },
  { id: 'asc' },
] satisfies Prisma.claim_eventsOrderByWithRelationInput[];
const EVENTS_DESC = [
  { occurred_at: 'desc' },
  { id: 'desc' },
] satisfies Prisma.claim_eventsOrderByWithRelationInput[];

export function objectData(
  value: Prisma.JsonValue | undefined,
): Prisma.JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
}

/**
 * RETURN is stored as RETURN_APPROVED: the ring-return receipt contract (findReturnReceipt)
 * needs that approval to come before the RETURN_RECEIVED custody event (MF04 5.1).
 */
function decisionCode(decision: ClaimDecision): string {
  return decision === 'RETURN' ? 'RETURN_APPROVED' : decision;
}

function summary(row: SummaryRow): ClaimSummary {
  if (!row.submitted_at)
    throw new ConflictException('Claim submission is incomplete');
  return {
    claimId: row.id,
    claimNo: row.claim_no,
    orderId: row.order_id,
    ringItemId: row.ring_item_id,
    claimType: row.claim_type,
    status: row.status,
    submittedAt: row.submitted_at.toISOString(),
  };
}

function cancelled(claimId: string, at: Date): CancelOwnClaimResponse {
  return { claimId, status: 'CANCELLED', cancelledAt: at.toISOString() };
}

function originFromEvent(value: Prisma.JsonValue | undefined): ClaimOrigin {
  const data = objectData(value);
  if (
    (data?.source !== 'SALE_PICKUP' && data?.source !== 'SALE_DELIVERY') ||
    typeof data.handoverId !== 'string' ||
    typeof data.handedOverAt !== 'string' ||
    !Number.isFinite(Date.parse(data.handedOverAt)) ||
    typeof data.finalConfirmationId !== 'string' ||
    typeof data.ringItemVersionId !== 'string'
  ) {
    throw new ConflictException('The claim has no valid original handover');
  }
  return {
    source: data.source,
    handoverId: data.handoverId,
    handedOverAt: data.handedOverAt,
    finalConfirmationId: data.finalConfirmationId,
    ringItemVersionId: data.ringItemVersionId,
  };
}

export function readPhotos(
  value: Prisma.JsonValue | undefined,
): StoredEvidencePhoto[] {
  const photos = objectData(value)?.photos;
  if (!Array.isArray(photos)) return [];
  return photos.flatMap((photo) => {
    const data = objectData(photo);
    return typeof data?.uploadId === 'string' &&
      typeof data.key === 'string' &&
      typeof data.contentType === 'string'
      ? [
          {
            uploadId: data.uploadId,
            key: data.key,
            contentType: data.contentType,
          },
        ]
      : [];
  });
}

function readEligibility(
  value: Prisma.JsonValue | undefined,
): ClaimEligibilityPreview | undefined {
  const data = objectData(objectData(value)?.eligibility);
  if (
    typeof data?.warrantyUntil !== 'string' ||
    typeof data.withinWarrantyWindow !== 'boolean' ||
    typeof data.directReturnUntil !== 'string' ||
    typeof data.withinDirectReturnWindow !== 'boolean' ||
    data.maintenancePlanCoverage !== 'NOT_EVALUATED'
  )
    return undefined;
  return {
    warrantyUntil: data.warrantyUntil,
    withinWarrantyWindow: data.withinWarrantyWindow,
    directReturnUntil: data.directReturnUntil,
    withinDirectReturnWindow: data.withinDirectReturnWindow,
    maintenancePlanCoverage: data.maintenancePlanCoverage,
  };
}

@Injectable()
export class PrismaClaimIntakeRepository implements ClaimIntakeRepository {
  constructor(private readonly prisma: PrismaService) {}

  findSubmissionReplay(
    requestId: string,
    submitter: ClaimSubmitter,
    fingerprint: string,
  ) {
    return this.readSubmissionReplay(
      this.prisma,
      requestId,
      submitter,
      fingerprint,
    );
  }

  submit(
    claim: ClaimSubmission,
    submitter: ClaimSubmitter,
    requesterCustomerIdentityId: string,
    fingerprint: string,
    origin: ClaimOrigin,
    autoTriage: ClaimAutoTriage,
    submittedAt: Date,
  ): Promise<SubmitOwnClaimResponse> {
    const onBehalf = submitter.mode === 'ON_BEHALF';
    const actor = onBehalf
      ? { actor_user_id: submitter.staffUserId }
      : {
          actor_user_id: submitter.requester.userId,
          actor_customer_identity_id: submitter.requester.customerIdentityId,
        };
    return this.prisma.$transaction(async (tx) => {
      // One open claim per ring: serialise every submission (self, guest, staff) on the ring.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${claimOpenKey(claim.ringItemId)}::text, 0))`;
      // A replay must win over the open-claim conflict, so it is checked first.
      const stored = await this.readSubmissionReplay(
        tx,
        claim.requestId,
        submitter,
        fingerprint,
      );
      if (stored) return stored;
      const open = await tx.claims.findFirst({
        where: {
          ring_item_id: claim.ringItemId,
          status: { notIn: [...TERMINAL_CLAIM_STATUSES] },
        },
        select: { id: true },
      });
      if (open) throw new ConflictException(openClaimExistsMessage(open.id));
      const claimNo = `CLM-${claim.requestId.toUpperCase()}`;
      const { count } = await tx.claims.createMany({
        skipDuplicates: true,
        data: {
          id: claim.requestId,
          claim_no: claimNo,
          claim_type: claim.claimType,
          order_id: claim.orderId,
          ring_item_id: claim.ringItemId,
          requester_customer_identity_id: requesterCustomerIdentityId,
          created_by_customer_identity_id: onBehalf
            ? null
            : requesterCustomerIdentityId,
          created_by_user_id: onBehalf
            ? submitter.staffUserId
            : submitter.requester.userId,
          issue_category: claim.issueCategory,
          description: claim.description,
          discovered_at: claim.discoveredAt,
          requested_resolution: claim.requestedResolution,
          status: 'SUBMITTED',
          submitted_at: submittedAt,
        },
      });
      if (count === 0) {
        const raced = await this.readSubmissionReplay(
          tx,
          claim.requestId,
          submitter,
          fingerprint,
        );
        if (raced) return raced;
        throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
      }
      await tx.claim_events.create({
        data: {
          ...SUBMISSION_EVENT,
          claim_id: claim.requestId,
          ...actor,
          occurred_at: submittedAt,
          metadata_json: {
            ...origin,
            fingerprint,
            ...(claim.evidenceNote && { evidenceNote: claim.evidenceNote }),
            ...(submitter.mode === 'ON_BEHALF' && {
              createdOnBehalf: true,
              customerVerificationNote: submitter.customerVerificationNote,
            }),
          },
        },
      });
      // Automatic triage (P4): straight to DECISION_PENDING with a system suggestion.
      // claim_type stays what the customer asked for until the Manager decides.
      const triagedAt = new Date(
        Math.max(Date.now(), submittedAt.getTime() + 1),
      );
      await tx.claims.update({
        where: { id: claim.requestId },
        data: { status: 'DECISION_PENDING', updated_at: triagedAt },
      });
      await tx.claim_events.create({
        data: {
          ...AUTO_TRIAGE_EVENT,
          claim_id: claim.requestId,
          reason: 'Automatic triage',
          occurred_at: triagedAt,
          metadata_json: {
            automatic: true,
            systemSuggestion: autoTriage.suggestion,
            eligibility: { ...autoTriage.eligibility },
          },
        },
      });
      return {
        claimId: claim.requestId,
        claimNo,
        submittedAt: submittedAt.toISOString(),
        status: 'DECISION_PENDING',
        eligibility: autoTriage.eligibility,
      };
    });
  }

  private async readSubmissionReplay(
    db: Prisma.TransactionClient,
    requestId: string,
    submitter: ClaimSubmitter,
    fingerprint: string,
  ): Promise<SubmitOwnClaimResponse | undefined> {
    const row = await db.claims.findUnique({
      where: { id: requestId },
      select: {
        ...CLAIM_SUMMARY,
        requester_customer_identity_id: true,
        created_by_user_id: true,
        claim_events: {
          where: {
            OR: [HANDOVER_SUBMISSION, AUTO_TRIAGE_EVENT],
          },
          orderBy: EVENTS_ASC,
        },
      },
    });
    if (!row) return undefined;
    const submission = row.claim_events.find(
      (event) => event.to_status === 'SUBMITTED',
    );
    const auto = row.claim_events.find(
      (event) => event.to_status === 'DECISION_PENDING',
    );
    const sameSubmitter =
      submitter.mode === 'SELF'
        ? row.requester_customer_identity_id ===
          submitter.requester.customerIdentityId
        : row.created_by_user_id === submitter.staffUserId &&
          objectData(submission?.metadata_json)?.createdOnBehalf === true;
    if (
      !sameSubmitter ||
      objectData(submission?.metadata_json)?.fingerprint !== fingerprint
    ) {
      throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
    }
    const { claimId, claimNo, submittedAt } = summary(row);
    return {
      claimId,
      claimNo,
      submittedAt,
      status: auto ? 'DECISION_PENDING' : 'SUBMITTED',
      eligibility: readEligibility(auto?.metadata_json),
    };
  }

  async listOwn(
    customerIdentityId: string,
    { page, limit, status }: Omit<ListOwnClaimsRequest, 'actor'>,
  ) {
    const where = {
      ...HANDOVER_CLAIMS,
      requester_customer_identity_id: customerIdentityId,
      status,
    };
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.claims.findMany({
          where,
          select: CLAIM_SUMMARY,
          orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.claims.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { items: rows.map(summary), total, page, limit };
  }

  async getOwn(
    claimId: string,
    customerIdentityId: string,
  ): Promise<StoredOwnClaimDetails> {
    const row = await this.prisma.claims.findFirst({
      where: {
        id: claimId,
        requester_customer_identity_id: customerIdentityId,
        ...HANDOVER_CLAIMS,
      },
      include: {
        handover_sessions: {
          where: {
            handover_type: 'AFTER_SALES_RETURN',
            status: { in: ['CREATED', 'VERIFIED'] },
            expires_at: { gt: new Date() },
          },
          orderBy: { created_at: 'desc' },
          take: 1,
          select: { id: true },
        },
        claim_events: {
          where: {
            event_type: {
              in: ['STATUS_CHANGED', 'EVIDENCE_ADDED', 'MANAGER_DECISION'],
            },
          },
          orderBy: EVENTS_ASC,
        },
      },
    });
    if (!row) throw new NotFoundException('Claim not found');
    const requestedInfo = row.claim_events
      .filter(
        (event) =>
          event.decision_code === 'REQUEST_INFO' ||
          event.decision_code === 'REQUEST_MORE_INFO',
      )
      .at(-1);
    const requiredInfo = objectData(requestedInfo?.metadata_json)?.requiredInfo;
    const submission = row.claim_events.find(
      (event) =>
        event.from_status === 'DRAFT' && event.to_status === 'SUBMITTED',
    );
    const { handedOverAt } = originFromEvent(submission?.metadata_json);
    const eligibility = row.claim_events
      .map((event) => readEligibility(event.metadata_json))
      .find((value) => value !== undefined);
    const evidence: StoredClaimEvidence[] = row.claim_events.flatMap(
      (event) => {
        if (event !== submission && event.event_type !== 'EVIDENCE_ADDED')
          return [];
        const note = objectData(event.metadata_json)?.evidenceNote;
        const photos = readPhotos(event.metadata_json);
        if (typeof note !== 'string' && photos.length === 0) return [];
        return [
          {
            evidenceId: event.id,
            evidenceNote: typeof note === 'string' ? note : '',
            createdAt: event.occurred_at.toISOString(),
            photos,
          },
        ];
      },
    );
    return {
      summary: summary(row),
      handbackSessionId: row.handover_sessions[0]?.id,
      issueCategory: row.issue_category ?? '',
      description: row.description,
      discoveredAt: row.discovered_at?.toISOString(),
      requestedResolution: row.requested_resolution ?? undefined,
      handedOverAt,
      timeline: row.claim_events.flatMap((event) =>
        event.event_type === 'STATUS_CHANGED' && event.to_status
          ? [
              {
                status: event.to_status,
                occurredAt: event.occurred_at.toISOString(),
              },
            ]
          : [],
      ),
      evidence,
      eligibility,
      evidenceRevision: row.claim_events.filter(
        (event) => event.event_type === 'EVIDENCE_ADDED',
      ).length,
      requiredInfo:
        row.status === 'NEED_MORE_INFO' && typeof requiredInfo === 'string'
          ? requiredInfo
          : undefined,
    };
  }

  async getOwnStatus(
    claimId: string,
    customerIdentityId: string,
  ): Promise<string> {
    const claim = await this.prisma.claims.findFirst({
      where: {
        id: claimId,
        requester_customer_identity_id: customerIdentityId,
        ...HANDOVER_CLAIMS,
      },
      select: { status: true },
    });
    if (!claim) throw new NotFoundException('Claim not found');
    return claim.status;
  }

  appendEvidence(
    claimId: string,
    requestId: string,
    evidence: ClaimEvidenceInput,
    requester: ClaimRequester,
  ): Promise<AddOwnClaimEvidenceResponse> {
    const uploadIds = evidence.photos.map(({ uploadId }) => uploadId).sort();
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM after_sales.claims
        WHERE id = ${claimId}::uuid AND requester_customer_identity_id = ${requester.customerIdentityId}::uuid
        FOR UPDATE`;
      const claim = await tx.claims.findFirst({
        where: {
          id: claimId,
          requester_customer_identity_id: requester.customerIdentityId,
          ...HANDOVER_CLAIMS,
        },
        select: { id: true, status: true },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const event = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (event) {
        const stored = objectData(event.metadata_json);
        const storedIds = readPhotos(event.metadata_json)
          .map(({ uploadId }) => uploadId)
          .sort();
        if (
          event.claim_id !== claim.id ||
          event.event_type !== 'EVIDENCE_ADDED' ||
          event.actor_customer_identity_id !== requester.customerIdentityId ||
          (typeof stored?.evidenceNote === 'string'
            ? stored.evidenceNote
            : undefined) !== evidence.evidenceNote ||
          storedIds.join() !== uploadIds.join()
        ) {
          throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
        }
        return {
          evidenceId: event.id,
          createdAt: event.occurred_at.toISOString(),
          evidenceRevision: await tx.claim_events.count({
            where: {
              claim_id: claim.id,
              event_type: 'EVIDENCE_ADDED',
              occurred_at: { lte: event.occurred_at },
            },
          }),
        };
      }
      if (isTerminalClaimStatus(claim.status)) {
        throw new ConflictException(ClaimReason.CLAIM_NOT_OPEN);
      }
      const occurredAt = new Date();
      const { count } = await tx.claim_events.createMany({
        skipDuplicates: true,
        data: {
          id: requestId,
          claim_id: claim.id,
          event_type: 'EVIDENCE_ADDED',
          actor_user_id: requester.userId,
          actor_customer_identity_id: requester.customerIdentityId,
          metadata_json: {
            ...(evidence.evidenceNote && {
              evidenceNote: evidence.evidenceNote,
            }),
            ...(evidence.photos.length > 0 && {
              photos: evidence.photos.map(({ uploadId, key, contentType }) => ({
                uploadId,
                key,
                contentType,
              })),
            }),
          },
          occurred_at: occurredAt,
        },
      });
      if (count === 0)
        throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
      if (claim.status === 'NEED_MORE_INFO') {
        // The customer answered the Manager: the claim returns to the decision queue.
        await tx.claims.update({
          where: { id: claim.id },
          data: { status: 'DECISION_PENDING', updated_at: occurredAt },
        });
        await tx.claim_events.create({
          data: {
            claim_id: claim.id,
            event_type: 'STATUS_CHANGED',
            from_status: 'NEED_MORE_INFO',
            to_status: 'DECISION_PENDING',
            actor_user_id: requester.userId,
            actor_customer_identity_id: requester.customerIdentityId,
            occurred_at: new Date(occurredAt.getTime() + 1),
            metadata_json: { evidenceId: requestId },
          },
        });
      }
      return {
        evidenceId: requestId,
        createdAt: occurredAt.toISOString(),
        evidenceRevision: await tx.claim_events.count({
          where: { claim_id: claim.id, event_type: 'EVIDENCE_ADDED' },
        }),
      };
    });
  }

  cancelOwn(
    claimId: string,
    requestId: string,
    reason: string | undefined,
    requester: ClaimRequester,
  ): Promise<CancelOwnClaimResponse> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM after_sales.claims
        WHERE id = ${claimId}::uuid AND requester_customer_identity_id = ${requester.customerIdentityId}::uuid
        FOR UPDATE`;
      const claim = await tx.claims.findFirst({
        where: {
          id: claimId,
          requester_customer_identity_id: requester.customerIdentityId,
          ...HANDOVER_CLAIMS,
        },
        select: { id: true, status: true, closed_at: true },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const event = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (event) {
        if (
          event.claim_id !== claim.id ||
          event.event_type !== 'STATUS_CHANGED' ||
          event.to_status !== 'CANCELLED' ||
          event.actor_customer_identity_id !== requester.customerIdentityId
        ) {
          throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
        }
        return cancelled(claim.id, event.occurred_at);
      }
      if (claim.status === 'CANCELLED') {
        return cancelled(claim.id, claim.closed_at ?? new Date());
      }
      const custody = await tx.chain_of_custody_events.count({
        where: { claim_id: claim.id },
      });
      if (!isCancellableClaimStatus(claim.status) || custody > 0) {
        throw new ConflictException(ClaimReason.CLAIM_NOT_CANCELLABLE);
      }
      const cancelledAt = new Date();
      await tx.claims.update({
        where: { id: claim.id },
        data: {
          status: 'CANCELLED',
          cancellation_reason: reason ?? null,
          closed_at: cancelledAt,
          updated_at: cancelledAt,
        },
      });
      await tx.claim_events.create({
        data: {
          id: requestId,
          claim_id: claim.id,
          event_type: 'STATUS_CHANGED',
          from_status: claim.status,
          to_status: 'CANCELLED',
          actor_user_id: requester.userId,
          actor_customer_identity_id: requester.customerIdentityId,
          reason: reason ?? null,
          occurred_at: cancelledAt,
          metadata_json: { cancelledByRequester: true },
        },
      });
      return cancelled(claim.id, cancelledAt);
    });
  }

  async listQueue({
    page,
    limit,
    status,
    claimType,
  }: Omit<ListClaimTriageQueueRequest, 'actor'>) {
    const where: Prisma.claimsWhereInput = {
      ...HANDOVER_CLAIMS,
      status: status ?? { in: [...CLAIM_TRIAGE_STATUSES] },
      claim_type: claimType,
    };
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.claims.findMany({
          where,
          select: {
            ...CLAIM_SUMMARY,
            issue_category: true,
            description: true,
            _count: {
              select: {
                claim_events: { where: { event_type: 'EVIDENCE_ADDED' } },
              },
            },
            claim_events: {
              where: {
                OR: [HANDOVER_SUBMISSION, { event_type: 'EVIDENCE_ADDED' }],
              },
              orderBy: EVENTS_DESC,
              take: 1,
              select: { metadata_json: true },
            },
          },
          orderBy: [{ submitted_at: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        this.prisma.claims.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: rows.map((row) => {
        const note = objectData(
          row.claim_events[0]?.metadata_json,
        )?.evidenceNote;
        return {
          summary: summary(row),
          issueCategory: row.issue_category ?? '',
          description: row.description,
          latestEvidenceNote: typeof note === 'string' ? note : undefined,
          evidenceRevision: row._count.claim_events,
        };
      }),
      page,
      limit,
      total,
    };
  }

  findTriageReplay(decision: ClaimTriageDecision) {
    return this.readTriageReplay(this.prisma, decision);
  }

  async getTriageContext(claimId: string): Promise<ClaimTriageContext> {
    const row = await this.prisma.claims.findFirst({
      where: { id: claimId, ...HANDOVER_CLAIMS },
      select: {
        ...CLAIM_SUMMARY,
        claim_events: {
          where: HANDOVER_SUBMISSION,
          orderBy: EVENTS_ASC,
          take: 1,
        },
      },
    });
    if (!row) throw new NotFoundException('Claim not found');
    const { orderId, ringItemId, submittedAt } = summary(row);
    return {
      orderId,
      ringItemId,
      submittedAt,
      origin: originFromEvent(row.claim_events[0]?.metadata_json),
    };
  }

  /**
   * AFTER-007 (P4): the classification is an optional suggestion. A claim already in
   * DECISION_PENDING only gets a suggestion event; a legacy SUBMITTED or TRIAGE_PENDING
   * claim also moves to DECISION_PENDING.
   */
  triage(
    decision: ClaimTriageDecision,
    context: ClaimTriageContext,
    eligibility: ClaimEligibilityPreview,
  ): Promise<TriageClaimResponse> {
    const { claimId, managerId, proposedClaimType, reason } = decision;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM after_sales.claims WHERE id = ${claimId}::uuid FOR UPDATE`;
      const replay = await this.readTriageReplay(tx, decision);
      if (replay) return replay;
      const row = await tx.claims.findFirst({
        where: { id: claimId, ...HANDOVER_CLAIMS },
        select: { ...CLAIM_SUMMARY },
      });
      if (!row) throw new NotFoundException('Claim not found');
      if (
        !(TRIAGE_SUGGESTION_STATUSES as readonly string[]).includes(
          row.status,
        ) ||
        row.order_id !== context.orderId ||
        row.ring_item_id !== context.ringItemId ||
        row.submitted_at?.toISOString() !== context.submittedAt
      ) {
        throw new ConflictException(ClaimReason.INVALID_CLAIM_TRANSITION);
      }
      await this.assertEvidenceRevision(
        tx,
        claimId,
        decision.expectedEvidenceRevision,
      );
      const occurredAt = new Date();
      if (row.status !== 'DECISION_PENDING') {
        await tx.claims.update({
          where: { id: claimId },
          data: {
            status: 'DECISION_PENDING',
            assigned_manager_id: managerId,
            updated_at: occurredAt,
          },
        });
        await tx.claim_events.create({
          data: {
            event_type: 'STATUS_CHANGED',
            from_status: row.status,
            to_status: 'DECISION_PENDING',
            claim_id: claimId,
            actor_user_id: managerId,
            reason,
            occurred_at: occurredAt,
            metadata_json: { source: 'TYPE_SUGGESTION' },
          },
        });
      }
      await tx.claim_events.create({
        data: {
          event_type: 'MANAGER_DECISION',
          decision_code: SUGGESTION_CODE,
          claim_id: claimId,
          actor_user_id: managerId,
          reason,
          occurred_at: new Date(occurredAt.getTime() + 1),
          metadata_json: {
            proposedClaimType,
            eligibility: { ...eligibility },
            evidenceRevision: decision.expectedEvidenceRevision,
          },
        },
      });
      return {
        claimId,
        proposedClaimType,
        status: 'DECISION_PENDING',
        triagedAt: occurredAt.toISOString(),
      };
    });
  }

  private async readTriageReplay(
    db: Prisma.TransactionClient,
    decision: ClaimTriageDecision,
  ): Promise<TriageClaimResponse | undefined> {
    const event = await db.claim_events.findFirst({
      where: {
        claim_id: decision.claimId,
        event_type: 'MANAGER_DECISION',
        decision_code: SUGGESTION_CODE,
        actor_user_id: decision.managerId,
        reason: decision.reason,
        claims: HANDOVER_CLAIMS,
      },
      orderBy: EVENTS_ASC,
    });
    const data = objectData(event?.metadata_json);
    if (
      !event ||
      data?.proposedClaimType !== decision.proposedClaimType ||
      data?.evidenceRevision !== decision.expectedEvidenceRevision
    ) {
      return undefined;
    }
    return {
      claimId: decision.claimId,
      proposedClaimType: decision.proposedClaimType,
      status: 'DECISION_PENDING',
      triagedAt: event.occurred_at.toISOString(),
    };
  }

  private async assertEvidenceRevision(
    db: Prisma.TransactionClient,
    claimId: string,
    expected: number,
  ): Promise<void> {
    const current = await db.claim_events.count({
      where: { claim_id: claimId, event_type: 'EVIDENCE_ADDED' },
    });
    if (current !== expected) {
      throw new ConflictException(ClaimReason.EVIDENCE_CHANGED);
    }
  }

  async decide(
    input: ClaimDecisionInput,
    rules: (context: ClaimDecisionContext) => void,
  ): Promise<DecideClaimResponse> {
    const { claimId, requestId, managerId, decision } = input;
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM after_sales.claims WHERE id = ${claimId}::uuid FOR UPDATE`;
      const row = await tx.claims.findFirst({
        where: { id: claimId, ...HANDOVER_CLAIMS },
        select: { ...CLAIM_SUMMARY, processing_status: true },
      });
      if (!row) throw new NotFoundException('Claim not found');
      const existing = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (existing) {
        const stored = objectData(existing.metadata_json);
        if (
          existing.claim_id !== claimId ||
          existing.event_type !== 'MANAGER_DECISION' ||
          existing.actor_user_id !== managerId ||
          existing.decision_code !== decisionCode(decision) ||
          existing.reason !== input.reason ||
          typeof stored?.statusAfter !== 'string' ||
          typeof stored.claimTypeAfter !== 'string'
        ) {
          throw new ConflictException(ClaimReason.REQUEST_ID_IN_USE);
        }
        return {
          claimId,
          status: stored.statusAfter as DecideClaimResponse['status'],
          claimType: stored.claimTypeAfter,
          decisionId: existing.id,
          decidedAt: existing.occurred_at.toISOString(),
        };
      }
      if (
        row.processing_status === 'DECISION_PROPOSED' ||
        row.processing_status === 'SCRAP_AUTHORIZED'
      ) {
        throw new ConflictException(ClaimReason.INVALID_CLAIM_TRANSITION);
      }
      const outcome = decisionOutcome(row.status, decision);
      if (!outcome) {
        throw new ConflictException(ClaimReason.INVALID_CLAIM_TRANSITION);
      }
      const submission = await tx.claim_events.findFirst({
        where: { claim_id: claimId, ...HANDOVER_SUBMISSION },
        orderBy: EVENTS_ASC,
      });
      rules({
        submittedAt: row.submitted_at?.toISOString() ?? '',
        handedOverAt: originFromEvent(submission?.metadata_json).handedOverAt,
      });
      await this.assertEvidenceRevision(
        tx,
        claimId,
        input.expectedEvidenceRevision,
      );
      const custody =
        decision === 'REJECT'
          ? await tx.chain_of_custody_events.findFirst({
              where: { claim_id: claimId },
              orderBy: [{ handoff_at: 'desc' }, { id: 'desc' }],
              select: { to_holder_type: true },
            })
          : undefined;
      if (custody?.to_holder_type === 'JEWELER') {
        throw new ConflictException(ClaimReason.INVALID_CLAIM_TRANSITION);
      }
      const decidedAt = new Date();
      const claimTypeAfter = outcome.claimType ?? row.claim_type;
      await tx.claims.update({
        where: { id: claimId },
        data: {
          status: outcome.status,
          claim_type: claimTypeAfter,
          assigned_manager_id: managerId,
          updated_at: decidedAt,
          ...(decision === 'WARRANTY' && {
            processing_status: 'WARRANTY_AUTHORIZED',
          }),
          ...(outcome.status === 'REJECTED' && {
            processing_status:
              custody?.to_holder_type === 'STORE'
                ? 'HAND_BACK_WITHOUT_SERVICE'
                : 'REJECTED',
            resolved_at: decidedAt,
            closed_at: decidedAt,
          }),
        },
      });
      await tx.claim_events.create({
        data: {
          id: requestId,
          claim_id: claimId,
          event_type: 'MANAGER_DECISION',
          from_status: row.status,
          to_status: outcome.status,
          decision_code: decisionCode(decision),
          actor_user_id: managerId,
          reason: input.reason,
          policy_basis: input.policyBasis ?? null,
          occurred_at: decidedAt,
          metadata_json: {
            statusAfter: outcome.status,
            claimTypeBefore: row.claim_type,
            claimTypeAfter,
            expectedEvidenceRevision: input.expectedEvidenceRevision,
            ...(decision === 'WARRANTY' && { decisionVersion: 0 }),
            ...(input.requiredInfo && { requiredInfo: input.requiredInfo }),
          },
        },
      });
      await tx.claim_events.create({
        data: {
          claim_id: claimId,
          event_type: 'STATUS_CHANGED',
          from_status: row.status,
          to_status: outcome.status,
          actor_user_id: managerId,
          reason: input.reason,
          occurred_at: new Date(decidedAt.getTime() + 1),
          metadata_json: { decisionId: requestId, decision },
        },
      });
      return {
        claimId,
        status: outcome.status,
        claimType: claimTypeAfter,
        decisionId: requestId,
        decidedAt: decidedAt.toISOString(),
      };
    });
  }

  async getEligibilityInput(
    claimId: string,
    customerIdentityId: string | undefined,
  ): Promise<ClaimEligibilityInput> {
    const row = await this.prisma.claims.findFirst({
      where: {
        id: claimId,
        ...(customerIdentityId && {
          requester_customer_identity_id: customerIdentityId,
        }),
        ...HANDOVER_CLAIMS,
      },
      select: {
        ...CLAIM_SUMMARY,
        claim_events: {
          where: HANDOVER_SUBMISSION,
          orderBy: EVENTS_ASC,
          take: 1,
        },
      },
    });
    if (!row) throw new NotFoundException('Claim not found');
    const { ringItemId, submittedAt } = summary(row);
    const plans = await this.prisma.maintenance_plans.findMany({
      where: { ring_item_id: ringItemId },
      orderBy: [{ created_at: 'desc' }, { id: 'asc' }],
    });
    const plan = plans.find((item) => item.status === 'ACTIVE') ?? plans[0];
    return {
      submittedAt,
      handedOverAt: originFromEvent(row.claim_events[0]?.metadata_json)
        .handedOverAt,
      plan: plan && {
        id: plan.id,
        planCode: plan.plan_code,
        status: plan.status,
        startsAt: (plan.starts_at ?? plan.activated_at)?.toISOString(),
        endsAt: plan.ends_at?.toISOString(),
      },
    };
  }

  countClosedPlanClaims(planId: string, from: Date, to: Date) {
    return this.prisma.claims.count({
      where: {
        maintenance_plan_id: planId,
        status: 'CLOSED',
        submitted_at: { gte: from, lt: to },
      },
    });
  }
}
