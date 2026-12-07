import { Inject, Injectable } from '@nestjs/common';
import {
  parseVerifiedActor,
  requireCustomerIdentity,
  requireUserActor,
  type VerifiedActorWire,
} from '@app/common';
import {
  CHANGE_REQUEST_DECISIONS,
  CHANGE_REQUEST_STATUSES,
  type ChangeRequest,
  type ChangeRequestDecision,
  type CreateChangeRequestRequest,
  type DecideChangeRequestRequest,
  type ListChangeRequestsRequest,
  type ListChangeRequestsResponse,
} from '@app/contracts';
import {
  ORDER_PERSONALIZATION_CONTEXT_PORT,
  type OrderPersonalizationContextPort,
} from '../../shared/order-context/order-personalization-context.port';
import {
  RING_ITEM_VERSION_PORT,
  type RingItemVersionPort,
} from '../../shared/order-context/ring-item-version.port';
import {
  changeRequestErrors,
  ChangeRequestReason,
} from './change-request.errors';
import { toChangeRequest } from './change-request.mapper';
import {
  CHANGE_REQUEST_REPOSITORY,
  ChangeRequestAlreadySubmittedError,
  type ChangeRequestRecord,
  type ChangeRequestRepository,
} from './change-request.repository';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_REASON = 1000;
const MAX_NOTE = 1000;
const MAX_CHANGES_JSON = 20_000;

const SUBMITTED = 'SUBMITTED';
const APPROVING = 'APPROVING';
/** D-P-20: a customer edits DRAFT / READY_FOR_REVIEW / CHANGES_REQUESTED directly; only these need a request. */
const REQUESTABLE_STATUSES: readonly string[] = [
  'SUBMITTED',
  'MANAGER_APPROVED',
];
const TARGET_STATUS: Record<ChangeRequestDecision, 'APPLIED' | 'REJECTED'> = {
  APPROVE: 'APPLIED',
  REJECT: 'REJECTED',
};

/**
 * PERSO-023. The caller must own the order (owner mismatch is 404, as in PERSO-015..019); the
 * ring item must belong to it. `from_version_id` is the current version read from Commerce,
 * never a client value. Allowed only while that version is SUBMITTED or MANAGER_APPROVED and
 * the order has no ACTIVE production design lock. One SUBMITTED request per ring item.
 */
@Injectable()
export class CreateChangeRequestUseCase {
  constructor(
    @Inject(CHANGE_REQUEST_REPOSITORY)
    private readonly repository: ChangeRequestRepository,
    @Inject(ORDER_PERSONALIZATION_CONTEXT_PORT)
    private readonly orders: OrderPersonalizationContextPort,
  ) {}

  async execute(request: CreateChangeRequestRequest): Promise<ChangeRequest> {
    const customerIdentityId = requireCustomerIdentity(
      parseVerifiedActor(request.actor),
    );
    const orderId = requireId(
      request.orderId,
      ChangeRequestReason.INVALID_ORDER_ID,
    );
    const ringItemId = requireId(
      request.ringItemId,
      ChangeRequestReason.INVALID_RING_ITEM_ID,
    );
    const reason = parseReason(request.reason);
    const requestedChanges = parseRequestedChanges(
      request.requestedChangesJson,
    );

    const order = await this.orders.getOrderPersonalizationContext(orderId);
    if (
      order === undefined ||
      order.ownerCustomerIdentityId.toLowerCase() !==
        customerIdentityId.toLowerCase()
    ) {
      throw changeRequestErrors.notFound(ChangeRequestReason.ORDER_NOT_FOUND);
    }
    const item = order.ringItems.find(
      (candidate) => candidate.ringItemId.toLowerCase() === ringItemId,
    );
    if (item === undefined) {
      throw changeRequestErrors.notFound(
        ChangeRequestReason.RING_ITEM_NOT_FOUND,
      );
    }
    if (await this.repository.hasActiveDesignLock(orderId)) {
      throw changeRequestErrors.conflict(ChangeRequestReason.ORDER_LOCKED);
    }
    if (
      item.currentVersionId === undefined ||
      !REQUESTABLE_STATUSES.includes(item.versionStatus)
    ) {
      throw changeRequestErrors.conflict(
        ChangeRequestReason.CHANGE_REQUEST_NOT_ALLOWED,
      );
    }
    if (
      (await this.repository.findSubmittedByRingItem(ringItemId)) !== undefined
    ) {
      throw changeRequestErrors.conflict(
        ChangeRequestReason.CHANGE_REQUEST_ALREADY_SUBMITTED,
      );
    }
    try {
      const created = await this.repository.create({
        orderId,
        ringItemId,
        fromVersionId: item.currentVersionId.toLowerCase(),
        customerIdentityId,
        reason,
        requestedChanges,
      });
      return toChangeRequest(created);
    } catch (error: unknown) {
      if (error instanceof ChangeRequestAlreadySubmittedError) {
        throw changeRequestErrors.conflict(
          ChangeRequestReason.CHANGE_REQUEST_ALREADY_SUBMITTED,
        );
      }
      throw error;
    }
  }
}

/** PERSO-024. Manager queue; default SUBMITTED, oldest first. One Store, so no Store filter. */
@Injectable()
export class ListChangeRequestsUseCase {
  constructor(
    @Inject(CHANGE_REQUEST_REPOSITORY)
    private readonly repository: ChangeRequestRepository,
  ) {}

  async execute(
    request: ListChangeRequestsRequest,
  ): Promise<ListChangeRequestsResponse> {
    requireManagerUserId(request.actor);
    const status = parseStatus(request.status);
    const page = positiveInt(request.page, 1);
    const limit = Math.min(
      positiveInt(request.limit, DEFAULT_LIMIT),
      MAX_LIMIT,
    );
    const orderId =
      request.orderId === undefined || request.orderId === ''
        ? undefined
        : requireId(request.orderId, ChangeRequestReason.INVALID_ORDER_ID);
    const result = await this.repository.list({
      status,
      orderId,
      offset: (page - 1) * limit,
      limit,
    });
    return {
      items: result.items.map(toChangeRequest),
      total: result.total,
      page,
      limit,
    };
  }
}

/**
 * PERSO-025. Only SUBMITTED can be decided. REJECT (note required) is a compare-and-set to
 * REJECTED. APPROVE (G05.2b) is two steps so no lock is held across the Commerce call: under the
 * short per-request advisory lock the decision is stored as APPROVING (approver and note, no
 * version yet); then Commerce `CreateRingItemVersionFromCurrent` (itself idempotent) creates
 * version N+1 and the request moves to APPLIED with that version id. A retry that finds
 * APPROVING resumes with the stored approver; any Manager can continue it. Repeating the same
 * decision returns the stored state; the other decision on a decided or APPROVING request is
 * CHANGE_REQUEST_ALREADY_DECIDED. A base version that is no longer current in Commerce is
 * CHANGE_REQUEST_STALE: the request goes back to SUBMITTED so the Manager can still reject.
 */
@Injectable()
export class DecideChangeRequestUseCase {
  constructor(
    @Inject(CHANGE_REQUEST_REPOSITORY)
    private readonly repository: ChangeRequestRepository,
    @Inject(RING_ITEM_VERSION_PORT)
    private readonly versions: RingItemVersionPort,
  ) {}

  async execute(request: DecideChangeRequestRequest): Promise<ChangeRequest> {
    const userId = requireManagerUserId(request.actor);
    const id = requireId(
      request.changeRequestId,
      ChangeRequestReason.INVALID_CHANGE_REQUEST_ID,
    );
    const decision = parseDecision(request.decision);
    const note = parseNote(decision, request.note);

    // Short critical section: the status is re-read after the lock, so a decision that lost the
    // race sees the winner's result.
    const step = await this.repository.runExclusive(id, () =>
      this.decideLocked(id, userId, decision, note),
    );
    return 'done' in step ? step.done : this.finishApproval(step.approving);
  }

  private async decideLocked(
    id: string,
    userId: string,
    decision: ChangeRequestDecision,
    note: string | undefined,
  ): Promise<{ done: ChangeRequest } | { approving: ChangeRequestRecord }> {
    const current = await this.repository.findById(id);
    if (current === undefined) {
      throw changeRequestErrors.notFound(
        ChangeRequestReason.CHANGE_REQUEST_NOT_FOUND,
      );
    }
    const target = TARGET_STATUS[decision];
    if (decision === 'APPROVE' && current.status === APPROVING) {
      return { approving: current };
    }
    if (current.status !== SUBMITTED) {
      return { done: sameDecisionOrConflict(current, target) };
    }

    if (decision === 'REJECT') {
      const rejected = await this.repository.decide({
        changeRequestId: id,
        reviewerUserId: userId,
        note,
      });
      return { done: await this.settled(id, rejected, target) };
    }

    // The order may have been locked after the customer submitted.
    if (await this.repository.hasActiveDesignLock(current.orderId)) {
      throw changeRequestErrors.conflict(ChangeRequestReason.ORDER_LOCKED);
    }
    const approving = await this.repository.beginApproval({
      changeRequestId: id,
      reviewerUserId: userId,
      note,
    });
    if (approving === undefined) {
      return { done: await this.settled(id, undefined, target) };
    }
    return { approving };
  }

  /** Runs outside the lock: Commerce is idempotent per request, so concurrent resumes agree. */
  private async finishApproval(
    record: ChangeRequestRecord,
  ): Promise<ChangeRequest> {
    const outcome = await this.versions.createVersionFromCurrent({
      ringItemId: record.ringItemId,
      baseVersionId: record.fromVersionId,
      changeReason: record.reason,
      createdByUserId: record.reviewedByUserId ?? '',
    });
    if (outcome.kind === 'STALE') {
      await this.repository.revertApproval(record.changeRequestId);
      throw changeRequestErrors.conflict(
        ChangeRequestReason.CHANGE_REQUEST_STALE,
      );
    }
    const applied = await this.repository.completeApproval(
      record.changeRequestId,
      outcome.versionId.toLowerCase(),
    );
    return this.settled(record.changeRequestId, applied, 'APPLIED');
  }

  /** The updated row, or after a lost compare-and-set the stored one when it is the same decision. */
  private async settled(
    id: string,
    updated: ChangeRequestRecord | undefined,
    target: 'APPLIED' | 'REJECTED',
  ): Promise<ChangeRequest> {
    if (updated !== undefined) {
      return toChangeRequest(updated);
    }
    const decided = await this.repository.findById(id);
    if (decided === undefined) {
      throw changeRequestErrors.notFound(
        ChangeRequestReason.CHANGE_REQUEST_NOT_FOUND,
      );
    }
    return sameDecisionOrConflict(decided, target);
  }
}

function sameDecisionOrConflict(
  record: ChangeRequestRecord,
  target: 'APPLIED' | 'REJECTED',
): ChangeRequest {
  if (record.status === target) {
    return toChangeRequest(record);
  }
  throw changeRequestErrors.conflict(
    ChangeRequestReason.CHANGE_REQUEST_ALREADY_DECIDED,
  );
}

/** The caller must be a signed-in user; the Gateway already checked DESIGN_CHANGE_APPROVE. */
function requireManagerUserId(actor: VerifiedActorWire | undefined): string {
  return requireUserActor(parseVerifiedActor(actor)).userId;
}

function requireId(value: unknown, reason: string): string {
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw changeRequestErrors.invalid(reason);
  }
  return value.toLowerCase();
}

function parseReason(value: unknown): string {
  const reason = typeof value === 'string' ? value.trim() : '';
  if (reason === '' || reason.length > MAX_REASON) {
    throw changeRequestErrors.invalid(ChangeRequestReason.INVALID_REASON);
  }
  return reason;
}

/** The table CHECK needs a JSON object that is not `{}`. */
function parseRequestedChanges(value: unknown): Record<string, unknown> {
  if (typeof value !== 'string' || value.length > MAX_CHANGES_JSON) {
    throw changeRequestErrors.invalid(
      ChangeRequestReason.INVALID_REQUESTED_CHANGES,
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw changeRequestErrors.invalid(
      ChangeRequestReason.INVALID_REQUESTED_CHANGES,
    );
  }
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    Array.isArray(parsed) ||
    Object.keys(parsed).length === 0
  ) {
    throw changeRequestErrors.invalid(
      ChangeRequestReason.INVALID_REQUESTED_CHANGES,
    );
  }
  return parsed as Record<string, unknown>;
}

function parseStatus(value: unknown): string {
  if (value === undefined || value === null || value === '') {
    return SUBMITTED;
  }
  const status = CHANGE_REQUEST_STATUSES.find((known) => known === value);
  if (status === undefined) {
    throw changeRequestErrors.invalid(ChangeRequestReason.INVALID_STATUS);
  }
  return status;
}

function parseDecision(value: unknown): ChangeRequestDecision {
  const decision = CHANGE_REQUEST_DECISIONS.find((known) => known === value);
  if (decision === undefined) {
    throw changeRequestErrors.invalid(ChangeRequestReason.INVALID_DECISION);
  }
  return decision;
}

function parseNote(
  decision: ChangeRequestDecision,
  value: unknown,
): string | undefined {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    throw changeRequestErrors.invalid(ChangeRequestReason.INVALID_NOTES);
  }
  const note = value?.trim() ?? '';
  if (note.length > MAX_NOTE) {
    throw changeRequestErrors.invalid(ChangeRequestReason.INVALID_NOTES);
  }
  if (decision === 'REJECT' && note.length === 0) {
    throw changeRequestErrors.invalid(ChangeRequestReason.NOTES_REQUIRED);
  }
  return note.length === 0 ? undefined : note;
}

function positiveInt(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
    ? value
    : fallback;
}
