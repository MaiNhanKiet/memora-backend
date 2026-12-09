import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/prisma/client';

export const HANDOVER_DAMAGE_EXCEPTION = 'HANDOVER_DAMAGE_EXCEPTION';

export function activeHandoverRecovery(
  db: Prisma.TransactionClient,
  orderId: string,
) {
  return db.fulfillment_events.findFirst({
    where: {
      order_id: orderId,
      event_type: HANDOVER_DAMAGE_EXCEPTION,
      processed_at: null,
    },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
}

export async function requireHandoverUnblocked(
  db: Prisma.TransactionClient,
  orderId: string,
) {
  if (await activeHandoverRecovery(db, orderId))
    throw new ConflictException('Handover is blocked by a ring exception');
}

export async function requireDispatchUnblocked(
  db: Prisma.TransactionClient,
  deliveryId: string,
  tripId: string,
) {
  const incident = await db.fulfillment_events.findFirst({
    where: {
      delivery_id: deliveryId,
      event_type: 'DISPATCH_EXCEPTION',
      processed_at: null,
      payload_json: { path: ['tripId'], equals: tripId },
    },
    select: { id: true },
  });
  if (incident)
    throw new ConflictException(
      'Package custody is blocked by a dispatch exception',
    );
}

export interface HandoverRecoveryTarget {
  readonly exceptionId: string;
  readonly ringItemId: string;
  readonly ringItemVersionId: string;
  readonly priorQcId: string;
}

/** Where the ring exception that opened the recovery was found. */
export type HandoverRecoverySource = 'DISPATCH' | 'PICKUP';

interface HandoverRecoveryBase {
  readonly targets: HandoverRecoveryTarget[];
  readonly finalConfirmationId: string;
}

/** A delivery dispatch exception: the package went back to the Store through its trip. */
export interface DispatchHandoverRecovery extends HandoverRecoveryBase {
  readonly source: 'DISPATCH';
  readonly deliveryId: string;
  readonly tripId: string;
}

/** A Store pickup exception: the ring never left the Store; no delivery or trip. */
export interface PickupHandoverRecovery extends HandoverRecoveryBase {
  readonly source: 'PICKUP';
  readonly pickupExceptionId?: string;
}

export type HandoverRecoveryPayload =
  DispatchHandoverRecovery | PickupHandoverRecovery;

/**
 * Reads a HANDOVER_DAMAGE_EXCEPTION payload. A payload without `source` was
 * written before pickup exceptions existed and is a DISPATCH recovery.
 */
export function readHandoverRecoveryPayload(
  value: Prisma.JsonValue,
): HandoverRecoveryPayload | undefined {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    typeof value.finalConfirmationId !== 'string' ||
    !Array.isArray(value.targets)
  )
    return undefined;
  const source = value.source ?? 'DISPATCH';
  if (source === 'DISPATCH') {
    if (
      typeof value.deliveryId !== 'string' ||
      typeof value.tripId !== 'string'
    )
      return undefined;
  } else if (
    source !== 'PICKUP' ||
    value.deliveryId !== undefined ||
    value.tripId !== undefined ||
    (value.pickupExceptionId !== undefined &&
      typeof value.pickupExceptionId !== 'string')
  )
    return undefined;
  const targets: HandoverRecoveryTarget[] = [];
  for (const target of value.targets) {
    if (
      !target ||
      typeof target !== 'object' ||
      Array.isArray(target) ||
      typeof target.exceptionId !== 'string' ||
      typeof target.ringItemId !== 'string' ||
      typeof target.ringItemVersionId !== 'string' ||
      typeof target.priorQcId !== 'string'
    )
      return undefined;
    targets.push({
      exceptionId: target.exceptionId,
      ringItemId: target.ringItemId,
      ringItemVersionId: target.ringItemVersionId,
      priorQcId: target.priorQcId,
    });
  }
  if (!targets.length || targets.length > 2) return undefined;
  const finalConfirmationId = value.finalConfirmationId;
  if (source === 'PICKUP')
    return {
      source,
      targets,
      finalConfirmationId,
      ...(typeof value.pickupExceptionId === 'string' && {
        pickupExceptionId: value.pickupExceptionId,
      }),
    };
  return {
    source,
    targets,
    finalConfirmationId,
    tripId: value.tripId as string,
    deliveryId: value.deliveryId as string,
  };
}

/** Conflict messages of `openHandoverRecovery`; callers may replace them with error codes. */
export interface HandoverRecoveryErrors {
  readonly alreadyOpen: string;
  readonly handedOver: string;
  readonly missingLock: string;
  readonly ringNotInOrder: string;
  readonly ringNotPassed: string;
}

const DEFAULT_RECOVERY_ERRORS: HandoverRecoveryErrors = {
  alreadyOpen: 'There is already an open ring exception for this order',
  handedOver: 'The sale handover is already complete',
  missingLock: 'The confirmed ring versions are missing',
  ringNotInOrder: 'The ring does not belong to the confirmed order',
  ringNotPassed: 'The ring does not have a current passed Final QC',
};

export interface OpenHandoverRecovery {
  readonly orderId: string;
  readonly actorId: string;
  readonly note: string;
  readonly ringItemIds: readonly string[];
  /** Id of the report that opened the recovery; keys the event's dedupe. */
  readonly reportId: string;
  readonly now: Date;
  readonly scope:
    | { source: 'DISPATCH'; deliveryId: string; tripId: string }
    | { source: 'PICKUP'; pickupExceptionId: string };
  readonly errors?: HandoverRecoveryErrors;
}

/**
 * Opens a handover recovery for the named rings of an order that has not been
 * handed over: one HANDOVER_DAMAGE_EXCEPTION production exception per ring and
 * one order-level HANDOVER_DAMAGE_EXCEPTION event, and cancels every open sale
 * handover session (and with it its QR). Runs inside the caller's transaction.
 */
export async function openHandoverRecovery(
  tx: Prisma.TransactionClient,
  input: OpenHandoverRecovery,
) {
  const errors = input.errors ?? DEFAULT_RECOVERY_ERRORS;
  const { orderId } = input;
  if (await activeHandoverRecovery(tx, orderId))
    throw new ConflictException(errors.alreadyOpen);
  const receipt = await tx.handover_records.findFirst({
    where: { order_id: orderId, claim_id: null, handover_scope: 'ORDER' },
    select: { id: true },
  });
  if (receipt) throw new ConflictException(errors.handedOver);
  const lock = await tx.design_locks.findFirst({
    where: { order_id: orderId, status: 'ACTIVE' },
    include: { design_lock_items: true },
  });
  if (!lock) throw new ConflictException(errors.missingLock);
  const targets: HandoverRecoveryTarget[] = [];
  for (const ringItemId of input.ringItemIds) {
    const item = lock.design_lock_items.find(
      (entry) => entry.ring_item_id === ringItemId,
    );
    if (!item) throw new ConflictException(errors.ringNotInOrder);
    const qc = await tx.qc_results.findFirst({
      where: {
        ring_item_id: ringItemId,
        claim_id: null,
        qc_type: 'FINAL',
        work_orders: {
          order_id: orderId,
          ring_item_id: ringItemId,
          claim_id: null,
          status: 'COMPLETED',
          production_packages: {
            design_lock_id: lock.id,
            ring_item_version_id: item.ring_item_version_id,
            status: 'CURRENT',
          },
        },
      },
      orderBy: [{ inspected_at: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        result: true,
        disposition: true,
        work_order_id: true,
        production_attempt_id: true,
      },
    });
    if (!qc?.work_order_id || qc.result !== 'PASS' || qc.disposition !== null)
      throw new ConflictException(errors.ringNotPassed);
    const exception = await tx.production_exceptions.create({
      data: {
        exception_type: HANDOVER_DAMAGE_EXCEPTION,
        work_order_id: qc.work_order_id,
        production_attempt_id: qc.production_attempt_id,
        requested_by_user_id: input.actorId,
        reason: input.note,
      },
      select: { id: true },
    });
    targets.push({
      exceptionId: exception.id,
      ringItemId,
      ringItemVersionId: item.ring_item_version_id,
      priorQcId: qc.id,
    });
  }
  const event = await tx.fulfillment_events.create({
    data: {
      order_id: orderId,
      ...(input.scope.source === 'DISPATCH' && {
        delivery_id: input.scope.deliveryId,
      }),
      event_type: HANDOVER_DAMAGE_EXCEPTION,
      dedupe_key: 'handover-damage:' + input.reportId,
      created_at: input.now,
      payload_json: {
        ...input.scope,
        targets: targets.map((target) => ({ ...target })),
        finalConfirmationId: lock.final_confirmation_id,
      },
    },
  });
  const cancelled = await tx.handover_sessions.findMany({
    where: {
      order_id: orderId,
      claim_id: null,
      status: { in: ['CREATED', 'VERIFIED'] },
    },
    select: { id: true },
  });
  if (cancelled.length)
    await tx.handover_sessions.updateMany({
      where: { id: { in: cancelled.map(({ id }) => id) } },
      data: { status: 'CANCELLED' },
    });
  return {
    recoveryId: event.id,
    productionExceptionIds: targets.map((target) => target.exceptionId),
    revokedSessionIds: cancelled.map(({ id }) => id),
  };
}
