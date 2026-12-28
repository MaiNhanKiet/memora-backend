import type {
  DeliveryIncidentNextAction,
  DeliveryIncidentStatus,
} from '@app/contracts';

/**
 * DEL-BE-02: where a trip incident stands, from the records that really exist.
 * - A Manager RESOLVE_INCIDENT writes DELIVERY_OPERATIONAL_RETURN for each affected delivery
 *   (RETURN_DECIDED); the Store receipt of each on this trip ends it (RETURNED).
 * - A DISPATCH_EXCEPTION processed without an operational return was cleared (CLEARED).
 * - Anything else has no decision yet (OPEN). Only a DISPATCH_EXCEPTION blocks custody, so only
 *   it tells the shipper to wait; an open REPORT_INCIDENT gives no instruction.
 */
export interface IncidentProgressInput {
  readonly type: string;
  readonly processedAt?: Date;
  /** DELIVERY_OPERATIONAL_RETURN rows of this incident. */
  readonly returns: readonly { deliveryId: string; at: Date }[];
  /** STORE_RETURN_RECEIVE on this trip, by delivery. */
  readonly receipts: ReadonlyMap<string, Date>;
}

export interface IncidentProgress {
  readonly status: DeliveryIncidentStatus;
  readonly nextAction?: DeliveryIncidentNextAction;
  readonly decidedAt?: string;
  readonly resolvedAt?: string;
  readonly affectedDeliveryIds?: readonly string[];
  readonly pendingReturnDeliveryIds?: readonly string[];
}

export function incidentProgress(
  input: IncidentProgressInput,
): IncidentProgress {
  if (input.returns.length) {
    const affected = [...new Set(input.returns.map((row) => row.deliveryId))];
    const pending = affected.filter((id) => !input.receipts.has(id));
    const decidedAt = new Date(
      Math.min(...input.returns.map((row) => row.at.getTime())),
    ).toISOString();
    if (pending.length)
      return {
        status: 'RETURN_DECIDED',
        nextAction: 'RETURN_TO_STORE',
        decidedAt,
        affectedDeliveryIds: affected,
        pendingReturnDeliveryIds: pending,
      };
    const resolvedAt = new Date(
      Math.max(...affected.map((id) => input.receipts.get(id)?.getTime() ?? 0)),
    ).toISOString();
    return {
      status: 'RETURNED',
      decidedAt,
      resolvedAt,
      affectedDeliveryIds: affected,
      pendingReturnDeliveryIds: [],
    };
  }
  if (input.type === 'DISPATCH_EXCEPTION' && input.processedAt)
    return { status: 'CLEARED', resolvedAt: input.processedAt.toISOString() };
  return input.type === 'DISPATCH_EXCEPTION'
    ? { status: 'OPEN', nextAction: 'WAIT_FOR_OPERATIONS' }
    : { status: 'OPEN' };
}
