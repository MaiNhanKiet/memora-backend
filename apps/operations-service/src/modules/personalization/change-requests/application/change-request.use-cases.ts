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
 * PERSO-025. Only SUBMITTED can be decided. APPROVE creates version N+1 in Commerce
 * (`CreateRingItemVersionFromCurrent`, itself idempotent) and then marks the request APPLIED
 * with that version id; REJECT (note required) marks it REJECTED. The status change is a
 * compare-and-set on SUBMITTED. Repeating the same decision returns the stored state; the other
 * decision on a decided request is CHANGE_REQUEST_ALREADY_DECIDED. A base version that is no
 * longer current in Commerce is CHANGE_REQUEST_STALE (the Manager can still reject).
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

    // Serialize decisions on this request: the status is re-read after the lock, so a decision
    // that lost the race sees the winner's result instead of calling Commerce for nothing.
    return this.repository.runExclusive(id, () =>
      this.decideLocked(id, userId, decision, note),
    );
  }

  private async decideLocked(
    id: string,
    userId: string,
    decision: ChangeRequestDecision,
    note: string | undefined,
  ): Promise<ChangeRequest> {
    const current = await this.repository.findById(id);
    if (current === undefined) {
      throw changeRequestErrors.notFound(
        ChangeRequestReason.CHANGE_REQUEST_NOT_FOUND,
      );
    }
    const target = TARGET_STATUS[decision];
    if (current.status !== SUBMITTED) {
      return sameDecisionOrConflict(current, target);
    }

    let createdVersionId: string | undefined;
    if (decision === 'APPROVE') {
      // The order may have been locked after the customer submitted.
      if (await this.repository.hasActiveDesignLock(current.orderId)) {
        throw changeRequestErrors.conflict(ChangeRequestReason.ORDER_LOCKED);
      }
      const outcome = await this.versions.createVersionFromCurrent({
        ringItemId: current.ringItemId,
        baseVersionId: current.fromVersionId,
        changeReason: current.reason,
        createdByUserId: userId,
      });
      if (outcome.kind === 'STALE') {
        throw changeRequestErrors.conflict(
          ChangeRequestReason.CHANGE_REQUEST_STALE,
        );
      }
      createdVersionId = outcome.versionId.toLowerCase();
    }

    const updated = await this.repository.decide({
      changeRequestId: id,
      status: target,
      reviewerUserId: userId,
      note,
      createdVersionId,
    });
    if (updated !== undefined) {
      return toChangeRequest(updated);
    }
    // Lost the compare-and-set: somebody decided it between the read and the write.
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
