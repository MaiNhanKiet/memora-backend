import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  UNCLAIMED_CASE_DECISIONS,
  UNCLAIMED_CASE_DISPOSITIONS,
  type DecideUnclaimedCaseRequest,
  type ListUnclaimedCasesRequest,
  type UnclaimedCase,
  type UnclaimedCaseDecision,
  type UnclaimedCaseReminder,
  type UnclaimedCaseDecisionCode,
  type UnclaimedCaseDisposition,
  type UnclaimedCaseDecisionResponse,
} from '@app/contracts';
import {
  ORDER_MILESTONES,
  type OrderMilestones,
} from '../../../shared/order-milestones/order-milestones.port';
import {
  UNCLAIMED_CASES,
  type UnclaimedCaseRepository,
} from './unclaimed-case.repository';
import {
  deriveUnclaimedState,
  isExtensionDeadlineValid,
  latestDecision,
  planExtension,
  type UnclaimedCaseRecord,
  type UnclaimedDecisionRecord,
} from './unclaimed-case.state';
import {
  UNCLAIMED_ORDER_CANCELLATION,
  type UnclaimedOrderCancellation,
} from './unclaimed-order-cancellation.port';

const MAX_PAGE_SIZE = 100;
const LISTED_STATES = ['OPEN', 'EXTENDED'] as const;

export function toUnclaimedDecision(
  record: UnclaimedDecisionRecord,
): UnclaimedCaseDecision {
  return {
    requestId: record.requestId,
    decision: record.decision,
    reason: record.reason,
    decidedAt: record.decidedAt.toISOString(),
    decidedByUserId: record.decidedByUserId,
    ...(record.extendedUntil && {
      extendedUntil: record.extendedUntil.toISOString(),
    }),
    ...(record.disposition && { disposition: record.disposition }),
  };
}

export function toUnclaimedReminders(
  record: Pick<UnclaimedCaseRecord, 'reminders'>,
): UnclaimedCaseReminder[] {
  return [...record.reminders]
    .sort((left, right) => left.sentAt.getTime() - right.sentAt.getTime())
    .map(({ type, sentAt }) => ({ type, sentAt: sentAt.toISOString() }));
}

@Injectable()
export class UnclaimedCaseUseCases {
  constructor(
    @Inject(UNCLAIMED_CASES)
    private readonly repository: UnclaimedCaseRepository,
    @Inject(ORDER_MILESTONES) private readonly orders: OrderMilestones,
    @Inject(UNCLAIMED_ORDER_CANCELLATION)
    private readonly cancellation: UnclaimedOrderCancellation,
  ) {}

  async list(request: ListUnclaimedCasesRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    const wanted = request.state?.trim().toUpperCase();
    if (
      wanted &&
      wanted !== 'ALL' &&
      !(LISTED_STATES as readonly string[]).includes(wanted)
    )
      throw new BadRequestException('state must be OPEN, EXTENDED or all');
    const page = Math.max(1, Math.trunc(request.page) || 1);
    const limit = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, Math.trunc(request.limit) || 20),
    );
    const now = new Date();
    const cases = (await this.repository.listCases())
      .map((record) => ({ record, state: deriveUnclaimedState(record, now) }))
      .filter(({ state }) =>
        wanted && wanted !== 'ALL'
          ? state === wanted
          : (LISTED_STATES as readonly string[]).includes(state),
      );
    const slice = cases.slice((page - 1) * limit, page * limit);
    const contexts = await Promise.allSettled(
      slice.map(({ record }) => this.orders.getContext(record.orderId)),
    );
    const items: UnclaimedCase[] = slice.map(({ record, state }, index) => {
      const context = contexts[index];
      const order = context.status === 'fulfilled' ? context.value : undefined;
      const latest = latestDecision(record);
      return {
        orderId: record.orderId,
        orderNumber: order?.orderNumber,
        openedAt: record.openedAt.toISOString(),
        state,
        latestDecision: latest && toUnclaimedDecision(latest),
        readyEmailSentAt: record.readyEmailSentAt,
        orderStatus: order?.status,
        fullyPaid: order?.finalPaymentSatisfied,
        reminders: toUnclaimedReminders(record),
      };
    });
    return { items, total: cases.length, page, limit };
  }

  async decide(
    request: DecideUnclaimedCaseRequest,
    now = new Date(),
  ): Promise<UnclaimedCaseDecisionResponse> {
    const { userId } = requireUserActor(parseVerifiedActor(request.actor));
    const input = this.validate(request, now);
    const record = await this.repository.getCase(input.orderId);
    if (!record) throw new NotFoundException('UNCLAIMED_CASE_NOT_FOUND');

    const replay = record.decisions.find(
      (item) => item.requestId === input.requestId,
    );
    if (replay) {
      if (replay.decision !== input.decision)
        throw new ConflictException('UNCLAIMED_REQUEST_ID_IN_USE');
      return this.respond(record, replay, now);
    }

    // A CANCEL retry sees the order the first attempt already cancelled, so ignore that signal.
    if (
      deriveUnclaimedState(record, now, {
        ignoreCancellationStarted: input.decision === 'CANCEL',
      }) !== 'OPEN'
    )
      throw new ConflictException('UNCLAIMED_CASE_NOT_OPEN');
    const order = await this.orders.getContext(input.orderId);
    if (order.fulfillmentMode !== 'PICKUP') {
      // A DELIVERY order is decided like a PICKUP one only while the Store holds it.
      if (order.fulfillmentMode !== 'DELIVERY')
        throw new ConflictException('UNCLAIMED_CASE_NOT_OPEN');
      if (!record.storeHeld)
        throw new ConflictException('UNCLAIMED_CASE_NOT_STORE_HELD');
    }

    let cancellation: { id: string; status: string } | undefined;
    if (input.decision === 'CANCEL') {
      if (order.finalPaymentSatisfied)
        throw new ConflictException('ORDER_FULLY_PAID');
      const summary = await this.cancellation.cancel({
        actor: request.actor,
        orderId: input.orderId,
        requestId: input.requestId,
        reason: input.reason,
        approvedCost: input.approvedCost,
        costEvidence: input.costEvidence,
      });
      cancellation = { id: summary.requestId, status: summary.status };
    } else if (order.status !== 'READY_FOR_HANDOVER' || order.pickupBlocked)
      throw new ConflictException('UNCLAIMED_CASE_NOT_OPEN');

    const plan =
      input.decision === 'EXTEND' && input.extendedUntil
        ? planExtension(input.extendedUntil, now)
        : undefined;
    const stored = await this.repository.recordDecision({
      decision: {
        requestId: input.requestId,
        orderId: input.orderId,
        decision: input.decision,
        reason: input.reason,
        decidedAt: now,
        decidedByUserId: userId,
        extendedUntil: input.extendedUntil,
        disposition: input.disposition,
        cancellationRequestId: cancellation?.id,
        cancellationStatus: cancellation?.status,
      },
      // Commerce already cancelled for CANCEL: the decision must be kept even if state moved.
      requireOpenAt: input.decision === 'CANCEL' ? undefined : now,
      extensionReminderAt: plan?.reminderAt,
      extensionReviewAt: plan?.reviewAt,
    });
    const after = await this.repository.getCase(input.orderId);
    return this.respond(after ?? record, stored, now);
  }

  private respond(
    record: UnclaimedCaseRecord,
    decision: UnclaimedDecisionRecord,
    now: Date,
  ): UnclaimedCaseDecisionResponse {
    return {
      orderId: record.orderId,
      state: deriveUnclaimedState(record, now),
      decision: toUnclaimedDecision(decision),
      cancellationRequestId: decision.cancellationRequestId,
      cancellationStatus: decision.cancellationStatus,
    };
  }

  private validate(request: DecideUnclaimedCaseRequest, now: Date) {
    const reason = request.reason?.trim();
    const decision = request.decision as UnclaimedCaseDecisionCode;
    const costEvidence = request.costEvidence?.trim() || undefined;
    const fail = (message: string): never => {
      throw new BadRequestException(message);
    };
    if (!isUUID(request.orderId)) fail('Invalid order id');
    if (!(UNCLAIMED_CASE_DECISIONS as readonly string[]).includes(decision))
      fail('decision must be EXTEND, FOLLOW_UP or CANCEL');
    if (!reason || reason.length > 1000)
      fail('A reason of 1 to 1000 characters is required');
    if (request.requestId !== undefined && !isUUID(request.requestId))
      fail('Invalid request id');
    let extendedUntil: Date | undefined;
    if (decision === 'EXTEND') {
      extendedUntil = request.extendedUntil
        ? new Date(request.extendedUntil)
        : undefined;
      if (!extendedUntil || !isExtensionDeadlineValid(extendedUntil, now))
        fail('extendedUntil must be in the future and within 30 days');
    } else if (request.extendedUntil !== undefined)
      fail('extendedUntil is only allowed for EXTEND');
    let disposition: UnclaimedCaseDisposition | undefined;
    if (decision === 'CANCEL') {
      if (
        !(UNCLAIMED_CASE_DISPOSITIONS as readonly string[]).includes(
          request.disposition ?? '',
        )
      )
        fail('disposition must be HOLD, SCRAP or RECYCLE_MATERIAL');
      disposition = request.disposition as UnclaimedCaseDisposition;
      const cost = request.approvedCost ?? 0;
      if (
        !Number.isSafeInteger(cost) ||
        cost < 0 ||
        (cost > 0 && !costEvidence) ||
        (costEvidence?.length ?? 0) > 1000
      )
        fail('Invalid approved cost or cost evidence');
    } else if (
      request.disposition !== undefined ||
      request.approvedCost !== undefined ||
      costEvidence !== undefined
    )
      fail('disposition, approvedCost and costEvidence are only for CANCEL');
    return {
      orderId: request.orderId.toLowerCase(),
      requestId: (request.requestId ?? randomUUID()).toLowerCase(),
      decision,
      reason,
      extendedUntil,
      disposition,
      approvedCost:
        decision === 'CANCEL' ? (request.approvedCost ?? 0) : undefined,
      costEvidence,
    };
  }
}
