import { createHash } from 'node:crypto';
import type { RequeueEligibility } from '@app/contracts';

/** Delivery statuses an incident resolution moves back to the Store. */
export const INCIDENT_RESOLVABLE_DELIVERY_STATUSES = [
  'ASSIGNED',
  'READY_FOR_PICKUP',
  'PICKED_UP',
  'OUT_FOR_DELIVERY',
] as const;

/** QR sessions that are still usable and therefore revoked by a resolution. */
export const REVOCABLE_HANDOVER_SESSION_STATUSES = [
  'CREATED',
  'VERIFIED',
] as const;

export interface IncidentScopeDelivery {
  readonly id: string;
  readonly orderId: string;
  readonly status: string;
  readonly handoverSessionId: string | null;
}

export interface IncidentScopeSession {
  readonly id: string;
  readonly deliveryId: string;
  readonly status: string;
}

/**
 * Deterministic token of everything RESOLVE_INCIDENT would change: the sorted
 * affected packages with their statuses and the sorted revoked QR sessions.
 */
export function incidentScopeToken(
  tripId: string,
  incidentId: string,
  deliveries: readonly IncidentScopeDelivery[],
  sessions: readonly IncidentScopeSession[],
): string {
  const byId = (a: { id: string }, b: { id: string }) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  const payload = {
    tripId,
    incidentId,
    deliveries: [...deliveries]
      .sort(byId)
      .map((d) => [d.id, d.orderId, d.status, d.handoverSessionId]),
    sessions: [...sessions]
      .sort(byId)
      .map((s) => [s.id, s.deliveryId, s.status]),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export interface RequeueEligibilityInput {
  readonly tripStatus: string;
  /** Trip day, YYYY-MM-DD. */
  readonly tripDate: string;
  /** Current Vietnam day, YYYY-MM-DD. */
  readonly today: string;
  readonly deliveryStatus: string;
  /** DELIVERY_OPERATIONAL_RETURN of this delivery in this trip. */
  readonly operationalReturnAt?: Date;
  /** STORE_RETURN_RECEIVE of this delivery in this trip. */
  readonly storeReceivedAt?: Date;
  readonly handoverBlocked: boolean;
}

/**
 * The REQUEUE_DELIVERY rule shared by the staff trip read and the write path.
 * The delivery must already be a stop of the trip.
 */
export function evaluateRequeueEligibility(
  input: RequeueEligibilityInput,
): RequeueEligibility {
  const evidence = {
    ...(input.operationalReturnAt && {
      operationalReturnAt: input.operationalReturnAt.toISOString(),
    }),
    ...(input.storeReceivedAt && {
      storeReceivedAt: input.storeReceivedAt.toISOString(),
    }),
    requiresNewDate: input.tripDate !== input.today,
  };
  const refuse = (reason: NonNullable<RequeueEligibility['reason']>) => ({
    eligible: false,
    reason,
    ...evidence,
  });
  if (input.tripStatus !== 'CLOSED') return refuse('TRIP_NOT_CLOSED');
  if (input.deliveryStatus !== 'RETURNED_TO_STORE')
    return refuse('DELIVERY_NOT_RETURNED_TO_STORE');
  if (!input.operationalReturnAt)
    return refuse('OPERATIONAL_RETURN_NOT_RECORDED');
  if (!input.storeReceivedAt) return refuse('STORE_RECEIPT_NOT_RECORDED');
  if (input.storeReceivedAt < input.operationalReturnAt)
    return refuse('STORE_RECEIPT_BEFORE_OPERATIONAL_RETURN');
  if (input.handoverBlocked) return refuse('HANDOVER_BLOCKED');
  return { eligible: true, ...evidence };
}
