import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  ClaimEligibilityPreview,
  ClaimSummary,
  ListClaimTriageQueueRequest,
  ListOwnClaimsRequest,
  OwnClaimDetails,
  SubmitOwnClaimResponse,
  TriageClaimResponse,
} from '@app/contracts';
import type { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  ClaimIntakeRepository,
  ClaimOrigin,
  ClaimRequester,
  ClaimSubmission,
  ClaimTriageContext,
  ClaimTriageDecision,
} from '../application/claim-intake.repository';

const SUBMISSION_EVENT = {
  event_type: 'STATUS_CHANGED',
  from_status: 'DRAFT',
  to_status: 'SUBMITTED',
} as const;
const TRIAGE_EVENT = {
  event_type: 'STATUS_CHANGED',
  from_status: 'SUBMITTED',
  to_status: 'TRIAGE_PENDING',
} as const;
const PICKUP_SUBMISSION = {
  ...SUBMISSION_EVENT,
  metadata_json: { path: ['source'], equals: 'SALE_PICKUP' },
} satisfies Prisma.claim_eventsWhereInput;
const PICKUP_CLAIMS = {
  claim_events: { some: PICKUP_SUBMISSION },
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

function objectData(
  value: Prisma.JsonValue | undefined,
): Prisma.JsonObject | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : undefined;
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

function originFromEvent(value: Prisma.JsonValue | undefined): ClaimOrigin {
  const data = objectData(value);
  if (
    data?.source !== 'SALE_PICKUP' ||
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
    customerIdentityId: string,
    fingerprint: string,
  ) {
    return this.readSubmissionReplay(
      this.prisma,
      requestId,
      customerIdentityId,
      fingerprint,
    );
  }

  submit(
    claim: ClaimSubmission,
    requester: ClaimRequester,
    fingerprint: string,
    origin: ClaimOrigin,
    submittedAt: Date,
  ): Promise<SubmitOwnClaimResponse> {
    return this.prisma.$transaction(async (tx) => {
      const claimNo = `CLM-${claim.requestId.toUpperCase()}`;
      const { count } = await tx.claims.createMany({
        skipDuplicates: true,
        data: {
          id: claim.requestId,
          claim_no: claimNo,
          claim_type: claim.claimType,
          order_id: claim.orderId,
          ring_item_id: claim.ringItemId,
          requester_customer_identity_id: requester.customerIdentityId,
          created_by_customer_identity_id: requester.customerIdentityId,
          created_by_user_id: requester.userId,
          issue_category: claim.issueCategory,
          description: claim.description,
          discovered_at: claim.discoveredAt,
          requested_resolution: claim.requestedResolution,
          status: 'SUBMITTED',
          submitted_at: submittedAt,
        },
      });
      if (count === 0) {
        const stored = await this.readSubmissionReplay(
          tx,
          claim.requestId,
          requester.customerIdentityId,
          fingerprint,
        );
        if (stored) return stored;
        throw new ConflictException('The claim request ID is already in use');
      }
      await tx.claim_events.create({
        data: {
          ...SUBMISSION_EVENT,
          claim_id: claim.requestId,
          actor_user_id: requester.userId,
          actor_customer_identity_id: requester.customerIdentityId,
          occurred_at: submittedAt,
          metadata_json: {
            ...origin,
            fingerprint,
            ...(claim.evidenceNote && { evidenceNote: claim.evidenceNote }),
          },
        },
      });
      return {
        claimId: claim.requestId,
        claimNo,
        submittedAt: submittedAt.toISOString(),
        status: 'SUBMITTED',
      };
    });
  }

  private async readSubmissionReplay(
    db: Prisma.TransactionClient,
    requestId: string,
    customerIdentityId: string,
    fingerprint: string,
  ): Promise<SubmitOwnClaimResponse | undefined> {
    const row = await db.claims.findUnique({
      where: { id: requestId },
      select: {
        ...CLAIM_SUMMARY,
        requester_customer_identity_id: true,
        claim_events: {
          where: PICKUP_SUBMISSION,
          orderBy: EVENTS_ASC,
          take: 1,
        },
      },
    });
    if (!row) return undefined;
    if (
      row.requester_customer_identity_id !== customerIdentityId ||
      objectData(row.claim_events[0]?.metadata_json)?.fingerprint !==
        fingerprint
    ) {
      throw new ConflictException('The claim request ID is already in use');
    }
    const { claimId, claimNo, submittedAt } = summary(row);
    return { claimId, claimNo, submittedAt, status: 'SUBMITTED' };
  }

  async listOwn(
    customerIdentityId: string,
    { page, limit, status }: Omit<ListOwnClaimsRequest, 'actor'>,
  ) {
    const where = {
      ...PICKUP_CLAIMS,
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
  ): Promise<OwnClaimDetails> {
    const row = await this.prisma.claims.findFirst({
      where: {
        id: claimId,
        requester_customer_identity_id: customerIdentityId,
        ...PICKUP_CLAIMS,
      },
      include: {
        claim_events: {
          where: { event_type: { in: ['STATUS_CHANGED', 'EVIDENCE_ADDED'] } },
          orderBy: EVENTS_ASC,
        },
      },
    });
    if (!row) throw new NotFoundException('Claim not found');
    const submission = row.claim_events.find(
      (event) =>
        event.from_status === 'DRAFT' && event.to_status === 'SUBMITTED',
    );
    const triage = row.claim_events.find(
      (event) =>
        event.from_status === 'SUBMITTED' &&
        event.to_status === 'TRIAGE_PENDING',
    );
    const { handedOverAt } = originFromEvent(submission?.metadata_json);
    return {
      summary: summary(row),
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
      evidence: row.claim_events.flatMap((event) => {
        if (event !== submission && event.event_type !== 'EVIDENCE_ADDED')
          return [];
        const evidence = objectData(event.metadata_json)?.evidenceNote;
        return typeof evidence === 'string'
          ? [
              {
                evidenceId: event.id,
                evidenceNote: evidence,
                createdAt: event.occurred_at.toISOString(),
              },
            ]
          : [];
      }),
      eligibility: readEligibility(triage?.metadata_json),
    };
  }

  appendEvidence(
    claimId: string,
    requestId: string,
    evidenceNote: string,
    requester: ClaimRequester,
  ) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM after_sales.claims
        WHERE id = ${claimId}::uuid AND requester_customer_identity_id = ${requester.customerIdentityId}::uuid
        FOR UPDATE`;
      const claim = await tx.claims.findFirst({
        where: {
          id: claimId,
          requester_customer_identity_id: requester.customerIdentityId,
          ...PICKUP_CLAIMS,
        },
        select: { id: true, status: true },
      });
      if (!claim) throw new NotFoundException('Claim not found');
      const event = await tx.claim_events.findUnique({
        where: { id: requestId },
      });
      if (event) {
        if (
          event.claim_id !== claim.id ||
          event.event_type !== 'EVIDENCE_ADDED' ||
          event.actor_customer_identity_id !== requester.customerIdentityId ||
          objectData(event.metadata_json)?.evidenceNote !== evidenceNote
        ) {
          throw new ConflictException(
            'The evidence request ID is already in use',
          );
        }
        return {
          evidenceId: event.id,
          createdAt: event.occurred_at.toISOString(),
        };
      }
      if (claim.status !== 'SUBMITTED' && claim.status !== 'TRIAGE_PENDING') {
        throw new ConflictException('This claim no longer accepts evidence');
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
          metadata_json: { evidenceNote },
          occurred_at: occurredAt,
        },
      });
      if (count === 0)
        throw new ConflictException(
          'The evidence request ID is already in use',
        );
      return { evidenceId: requestId, createdAt: occurredAt.toISOString() };
    });
  }

  async listQueue({
    page,
    limit,
    status,
    claimType,
  }: Omit<ListClaimTriageQueueRequest, 'actor'>) {
    const where: Prisma.claimsWhereInput = {
      ...PICKUP_CLAIMS,
      status: status ?? { in: ['SUBMITTED', 'TRIAGE_PENDING'] },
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
            claim_events: {
              where: {
                OR: [PICKUP_SUBMISSION, { event_type: 'EVIDENCE_ADDED' }],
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
      where: { id: claimId, ...PICKUP_CLAIMS },
      select: {
        ...CLAIM_SUMMARY,
        claim_events: {
          where: PICKUP_SUBMISSION,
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
        where: { id: claimId, ...PICKUP_CLAIMS },
        select: { ...CLAIM_SUMMARY },
      });
      if (!row) throw new NotFoundException('Claim not found');
      if (
        row.status !== 'SUBMITTED' ||
        row.order_id !== context.orderId ||
        row.ring_item_id !== context.ringItemId ||
        row.submitted_at?.toISOString() !== context.submittedAt
      ) {
        throw new ConflictException(
          'The claim is no longer awaiting initial triage',
        );
      }
      const occurredAt = new Date();
      await tx.claims.update({
        where: { id: claimId },
        data: {
          status: 'TRIAGE_PENDING',
          assigned_manager_id: managerId,
          updated_at: occurredAt,
        },
      });
      await tx.claim_events.create({
        data: {
          ...TRIAGE_EVENT,
          claim_id: claimId,
          actor_user_id: managerId,
          reason,
          occurred_at: occurredAt,
          metadata_json: { proposedClaimType, eligibility: { ...eligibility } },
        },
      });
      return {
        claimId,
        proposedClaimType,
        status: 'TRIAGE_PENDING',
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
        ...TRIAGE_EVENT,
        claims: PICKUP_CLAIMS,
      },
      orderBy: EVENTS_ASC,
    });
    if (!event) return undefined;
    if (
      event.actor_user_id !== decision.managerId ||
      event.reason !== decision.reason ||
      objectData(event.metadata_json)?.proposedClaimType !==
        decision.proposedClaimType
    ) {
      throw new ConflictException('The claim has already been classified');
    }
    return {
      claimId: decision.claimId,
      proposedClaimType: decision.proposedClaimType,
      status: 'TRIAGE_PENDING',
      triagedAt: event.occurred_at.toISOString(),
    };
  }
}
