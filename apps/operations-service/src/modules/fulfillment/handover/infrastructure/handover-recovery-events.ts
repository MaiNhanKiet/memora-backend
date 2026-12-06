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

export function readHandoverRecoveryPayload(value: Prisma.JsonValue) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    typeof value.deliveryId !== 'string' ||
    typeof value.tripId !== 'string' ||
    typeof value.finalConfirmationId !== 'string' ||
    !Array.isArray(value.targets)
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
  return {
    targets,
    tripId: value.tripId,
    deliveryId: value.deliveryId,
    finalConfirmationId: value.finalConfirmationId,
  };
}
