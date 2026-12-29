import type {
  delivery_requests,
  Prisma,
} from '../../../../generated/prisma/client';
import { recordAudit } from '../audit-trail/record-audit';

/** One of them for an order (UNIQUE). PROPOSED also while the day the customer took waits for its money. */
export const OPEN_REQUEST: string[] = ['PENDING', 'PROPOSED'];

/** What the customer reads when nobody of the store wrote an answer. */
export const REQUEST_ENDS = {
  HOLD_ENDED: 'Hết thời gian giữ chỗ',
  DECLINED: 'Khách không đồng ý lịch đề xuất',
  NOT_ANSWERED: 'Đã quá hạn trả lời lịch đề xuất',
  NO_ROOM: 'Lịch đề xuất không còn chỗ',
  DAY_CLOSED: 'Ngày đề xuất không còn nhận đặt giao',
  NOT_DECIDED: 'Cửa hàng chưa kịp xếp chuyến giao trong ngày',
} as const;

type Row = Pick<delivery_requests, 'id' | 'status' | 'delivery_id'>;

interface Closing {
  readonly orderId: string;
  readonly now: Date;
  readonly actorUserId?: string;
}

function openRequestOf(tx: Prisma.TransactionClient, orderId: string) {
  return tx.delivery_requests.findFirst({
    where: { order_id: orderId, status: { in: OPEN_REQUEST } },
  });
}

/**
 * What the order asked for does not matter any more: it is over, its rings leave, or the customer chose
 * alone. The order is locked. Nothing without an open request. `requestType`: only when it is this one.
 */
export async function withdrawRequest(
  tx: Prisma.TransactionClient,
  {
    orderId,
    requestType,
    now,
    actorUserId,
  }: Closing & { readonly requestType?: 'SUPPORT' },
): Promise<void> {
  const request = await openRequestOf(tx, orderId);
  if (!request || (requestType && request.request_type !== requestType)) {
    return;
  }
  await endProposal(tx, request, now);
  await tx.delivery_requests.update({
    where: { id: request.id },
    data: { status: 'CANCELLED', updated_at: now },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'DELIVERY_REQUEST_CANCELLED',
    entityType: 'delivery_requests',
    entityId: request.id,
    changes: { status: [request.status, 'CANCELLED'] },
  });
}

/** The order of the open `request` is locked. `repliedBy`: absent when nobody of the store said it. */
export async function rejectRequest(
  tx: Prisma.TransactionClient,
  request: Row,
  {
    replyNote,
    repliedBy,
    actorUserId = repliedBy,
    now,
  }: {
    readonly replyNote: string;
    readonly repliedBy?: string;
    readonly actorUserId?: string;
    readonly now: Date;
  },
): Promise<void> {
  await endProposal(tx, request, now);
  await tx.delivery_requests.update({
    where: { id: request.id },
    data: {
      status: 'REJECTED',
      reply_note: replyNote,
      replied_by_user_id: repliedBy ?? null,
      replied_at: now,
      updated_at: now,
    },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'DELIVERY_REQUEST_REJECTED',
    entityType: 'delivery_requests',
    entityId: request.id,
    changes: { status: [request.status, 'REJECTED'], reply_note: replyNote },
  });
}

/**
 * The hold of the order was paid, or ended. A proposal that became this hold is confirmed or rejected with
 * it. Whoever paid for another day chose alone, so what they had asked for is over.
 */
export async function settleHeldRequest(
  tx: Prisma.TransactionClient,
  {
    orderId,
    deliveryId,
    isBooked,
    now,
  }: Closing & { readonly deliveryId: string; readonly isBooked: boolean },
): Promise<void> {
  const request = await openRequestOf(tx, orderId);
  if (!request) return;
  if (request.delivery_id !== deliveryId) {
    if (isBooked) await withdrawRequest(tx, { orderId, now });
    return;
  }
  if (isBooked) await confirmRequest(tx, request, { deliveryId, now });
  else {
    await rejectRequest(tx, request, {
      replyNote: REQUEST_ENDS.HOLD_ENDED,
      now,
    });
  }
}

/** `deliveryId` is BOOKED now. `repliedBy`: when this is the answer of the store. */
export async function confirmRequest(
  tx: Prisma.TransactionClient,
  request: Row,
  {
    deliveryId,
    repliedBy,
    actorUserId = repliedBy,
    now,
  }: {
    readonly deliveryId: string;
    readonly repliedBy?: string;
    readonly actorUserId?: string;
    readonly now: Date;
  },
): Promise<void> {
  await tx.delivery_requests.update({
    where: { id: request.id },
    data: {
      status: 'CONFIRMED',
      delivery_id: deliveryId,
      ...(repliedBy && { replied_by_user_id: repliedBy, replied_at: now }),
      updated_at: now,
    },
  });
  await recordAudit(tx, {
    actorUserId,
    action: 'DELIVERY_REQUEST_CONFIRMED',
    entityType: 'delivery_requests',
    entityId: request.id,
    changes: {
      status: [request.status, 'CONFIRMED'],
      delivery_id: [request.delivery_id, deliveryId],
    },
  });
}

/** The day it offered is free again. A hold that came out of it has its own end. */
async function endProposal(
  tx: Prisma.TransactionClient,
  { delivery_id }: Row,
  now: Date,
): Promise<void> {
  if (!delivery_id) return;
  await tx.deliveries.updateMany({
    where: { id: delivery_id, status: 'PROPOSED' },
    data: { status: 'CANCELLED', updated_at: now },
  });
}
