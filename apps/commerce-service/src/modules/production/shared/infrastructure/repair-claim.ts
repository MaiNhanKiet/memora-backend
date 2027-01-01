import type { claims, Prisma } from '../../../../../generated/prisma/client';
import {
  CLAIM_ACTION,
  lockClaim,
  recordClaim,
} from '../../../shared/claims/claim-log';
import { CLOSING_TIME } from '../../../shared/claims/working-days';
import { momentOn } from '../../../shared/deliveries/delivery-days';
import { takeSerialNo } from '../../../shared/ring-production/take-serial-no';
import type { RepairedClaim } from '../application/production-notices';
import type { WorkOrderRow } from './work-order-row';

type Transaction = Prisma.TransactionClient;

/**
 * The work is good: its claim waits for the customer. The order of the ring is locked. A ring that was made
 * again takes its number now; the ring row keeps the old one until it is handed over.
 */
export async function finishRepair(
  tx: Transaction,
  work: WorkOrderRow,
  actorUserId: string,
  now: Date,
): Promise<RepairedClaim | undefined> {
  const claim = await claimInRepair(tx, work);
  if (!claim) return undefined;
  const newSerialNo =
    claim.resolution === 'EXCHANGE' ? await takeSerialNo(tx) : undefined;
  await tx.claims.update({
    where: { id: claim.id },
    data: {
      status: 'READY_FOR_HANDOVER',
      new_serial_no: newSerialNo,
      due_at: null,
      updated_at: now,
    },
  });
  await recordClaim(
    tx,
    claim.id,
    [
      {
        action: CLAIM_ACTION.WORK_PASSED,
        facts: {
          work_order: work.work_order_code,
          ...(newSerialNo && { new_serial_no: newSerialNo }),
          status: [claim.status, 'READY_FOR_HANDOVER'],
        },
      },
    ],
    { actorUserId, now },
  );
  return toRepaired(claim, now);
}

/** The day of the work order is what the claim promises. `day`: `YYYY-MM-DD`. */
export async function moveRepair(
  tx: Transaction,
  work: WorkOrderRow,
  day: string,
  actorUserId: string,
  now: Date,
): Promise<RepairedClaim | undefined> {
  const claim = await claimInRepair(tx, work);
  if (!claim) return undefined;
  const dueAt = momentOn(day, CLOSING_TIME);
  await tx.claims.update({
    where: { id: claim.id },
    data: { due_at: dueAt, updated_at: now },
  });
  await recordClaim(
    tx,
    claim.id,
    [
      {
        action: CLAIM_ACTION.WORK_MOVED,
        facts: {
          work_order: work.work_order_code,
          due_at: [claim.due_at?.toISOString() ?? null, dueAt.toISOString()],
        },
      },
    ],
    { actorUserId, now },
  );
  return toRepaired(claim, now);
}

async function claimInRepair(
  tx: Transaction,
  { id }: WorkOrderRow,
): Promise<claims | undefined> {
  const claim = await lockClaim(tx, { work_order_id: id });
  return claim?.status === 'IN_PROCESS' ? claim : undefined;
}

function toRepaired(claim: claims, updatedAt: Date): RepairedClaim {
  return {
    id: claim.id,
    code: claim.claim_code,
    requesterId: claim.requester_user_id,
    amountVnd: claim.amount_vnd,
    isExchange: claim.resolution === 'EXCHANGE',
    updatedAt,
  };
}
