import { NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/prisma/client';
import {
  INCIDENT_RESOLVABLE_DELIVERY_STATUSES,
  REVOCABLE_HANDOVER_SESSION_STATUSES,
  incidentScopeToken,
  type IncidentScopeDelivery,
  type IncidentScopeSession,
} from '../application/delivery-trip-rules';

export interface IncidentScope {
  readonly incident: {
    readonly id: string;
    readonly deliveryId: string | null;
    readonly processedAt: Date | null;
    readonly eventType: string;
  };
  readonly deliveries: readonly IncidentScopeDelivery[];
  readonly sessions: readonly IncidentScopeSession[];
  readonly scopeToken: string;
}

/**
 * The one place that decides which packages RESOLVE_INCIDENT returns to the
 * Store and which QR sessions it revokes. Used by the preview and the write.
 */
export async function loadIncidentScope(
  db: Prisma.TransactionClient,
  trip: { id: string; stops: readonly { delivery_id: string }[] },
  incidentId: string,
): Promise<IncidentScope> {
  const incident = await db.fulfillment_events.findFirst({
    where: {
      id: incidentId,
      event_type: { in: ['REPORT_INCIDENT', 'DISPATCH_EXCEPTION'] },
      payload_json: { path: ['tripId'], equals: trip.id },
    },
    select: {
      id: true,
      delivery_id: true,
      processed_at: true,
      event_type: true,
    },
  });
  if (!incident) throw new NotFoundException('Delivery incident not found');
  const rows = await db.deliveries.findMany({
    where: {
      id: {
        in: trip.stops.map((stop) => stop.delivery_id),
        ...(incident.delivery_id && { equals: incident.delivery_id }),
      },
      status: { in: [...INCIDENT_RESOLVABLE_DELIVERY_STATUSES] },
      handover_record_id: null,
    },
    select: {
      id: true,
      order_id: true,
      handover_session_id: true,
      status: true,
    },
  });
  const deliveries = rows.map((row): IncidentScopeDelivery => ({
    id: row.id,
    orderId: row.order_id,
    status: row.status,
    handoverSessionId: row.handover_session_id,
  }));
  const sessionIds = deliveries.flatMap((row) =>
    row.handoverSessionId ? [row.handoverSessionId] : [],
  );
  const sessionRows = sessionIds.length
    ? await db.handover_sessions.findMany({
        where: {
          id: { in: sessionIds },
          status: { in: [...REVOCABLE_HANDOVER_SESSION_STATUSES] },
        },
        select: { id: true, status: true },
      })
    : [];
  const sessions = sessionRows.map((session): IncidentScopeSession => ({
    id: session.id,
    status: session.status,
    deliveryId:
      deliveries.find((row) => row.handoverSessionId === session.id)?.id ?? '',
  }));
  return {
    incident: {
      id: incident.id,
      deliveryId: incident.delivery_id,
      processedAt: incident.processed_at,
      eventType: incident.event_type,
    },
    deliveries,
    sessions,
    scopeToken: incidentScopeToken(trip.id, incident.id, deliveries, sessions),
  };
}

export interface RequeueEvidence {
  operationalReturnAt?: Date;
  storeReceivedAt?: Date;
}

/**
 * Operational return and Store receipt of each delivery inside one trip only;
 * events of another trip never count. The newest event of each kind wins.
 */
export async function loadRequeueEvidence(
  db: Prisma.TransactionClient,
  tripId: string,
  deliveryIds: readonly string[],
): Promise<Map<string, RequeueEvidence>> {
  const evidence = new Map<string, RequeueEvidence>();
  if (!deliveryIds.length) return evidence;
  const events = await db.fulfillment_events.findMany({
    where: {
      delivery_id: { in: [...deliveryIds] },
      event_type: {
        in: ['DELIVERY_OPERATIONAL_RETURN', 'STORE_RETURN_RECEIVE'],
      },
      payload_json: { path: ['tripId'], equals: tripId },
    },
    select: { delivery_id: true, event_type: true, created_at: true },
    orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
  });
  for (const event of events) {
    if (!event.delivery_id) continue;
    const entry = evidence.get(event.delivery_id) ?? {};
    if (event.event_type === 'DELIVERY_OPERATIONAL_RETURN') {
      entry.operationalReturnAt ??= event.created_at;
    } else {
      entry.storeReceivedAt ??= event.created_at;
    }
    evidence.set(event.delivery_id, entry);
  }
  return evidence;
}
