import { Injectable } from '@nestjs/common';
import { CLAIM_REASONS } from '@app/contracts';
import type {
  claims,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { recordAudit } from '../../../shared/audit-trail/record-audit';
import {
  CLAIM_ACTION,
  lockClaim,
  recordClaim,
} from '../../../shared/claims/claim-log';
import type { PaidFeeFacts } from '../../../shared/refunds/repair-fees';
import { Refusal } from '../../../shared/refusal';
import { withNewCode } from '../../../shared/with-new-code';
import type { PaymentToPay } from '../../shared/application/payment-qrs';
import type { ReceivedMoney } from '../../shared/application/received-money';
import { newRequestCode } from '../../shared/domain/order-codes';
import {
  claimOfFee,
  readClaimOfFee,
} from '../../shared/infrastructure/claim-fees';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import {
  amountChange,
  noticedOrder,
  recordOtherAmount,
  takeMoney,
} from '../../shared/infrastructure/take-money';
import type {
  ClaimFeeRepository,
  ExtraMoney,
  FeeReceipt,
  OpenFee,
} from '../application/claim-fee.repository';

type Transaction = Prisma.TransactionClient;
type Input<K extends keyof ClaimFeeRepository> = Parameters<
  ClaimFeeRepository[K]
>[0];

const MINUTE_MS = 60_000;
const FEE = 'SERVICE_FEE';

@Injectable()
export class PrismaClaimFeeRepository implements ClaimFeeRepository {
  constructor(private readonly prisma: PrismaService) {}

  async open({
    claimId,
    requesterId,
    actorUserId,
    minutes,
    now,
  }: Input<'open'>): ReturnType<ClaimFeeRepository['open']> {
    // The ring of a claim, its order and its requester never change, so they are read before the lock.
    const found = await this.prisma.claims.findFirst({
      where: { id: claimId, requester_user_id: requesterId },
      select: { ring_items: { select: { order_id: true } } },
    });
    if (!found) throw new Refusal(CLAIM_REASONS.NOT_FOUND);
    const orderId = found.ring_items.order_id;
    return withNewCode(() =>
      this.prisma.$transaction(async (tx) => {
        const { payments } = await lockOrder(tx, orderId);
        const claim = await lockClaim(tx, { id: claimId });
        if (!claim || !isFeeOpen(claim, payments)) {
          throw new Refusal(CLAIM_REASONS.FEE_NOT_OPEN);
        }
        const known = openFeesOf(claim, payments).at(0);
        if (known) {
          const isCurrent =
            known.amount_vnd === claim.amount_vnd &&
            known.expires_at !== null &&
            known.expires_at > now;
          return isCurrent
            ? { payment: toPay(claim, known) }
            : { outdated: toOpenFee(known) };
        }
        const fee = await tx.payments.create({
          data: {
            order_id: orderId,
            payment_type: FEE,
            status: 'PENDING',
            amount_vnd: claim.amount_vnd,
            reason: claim.claim_code,
            request_code: BigInt(newRequestCode(now)),
            expires_at: new Date(now.getTime() + minutes * MINUTE_MS),
            created_by_user_id: actorUserId,
            created_at: now,
          },
        });
        await tx.claims.update({
          where: { id: claimId },
          data: { payment_id: fee.id, updated_at: now },
        });
        await recordAudit(tx, {
          actorUserId,
          action: 'ORDER_FEE_OPENED',
          entityType: 'orders',
          entityId: orderId,
          changes: {
            claim: claim.claim_code,
            fee_vnd: [null, Number(claim.amount_vnd)],
          },
        });
        return { payment: toPay(claim, fee) };
      }),
    );
  }

  async receive(
    money: ReceivedMoney,
    { isFinal, now }: Parameters<ClaimFeeRepository['receive']>[1],
  ): Promise<FeeReceipt> {
    // The order of a payment never changes, so it can be read before the lock.
    const found = await this.prisma.payments.findFirst({
      where: { request_code: BigInt(money.requestCode), payment_type: FEE },
      select: { id: true, order_id: true },
    });
    if (!found) return { kind: 'UNKNOWN' };
    return this.prisma.$transaction(async (tx): Promise<FeeReceipt> => {
      const { order, payments } = await lockOrder(tx, found.order_id);
      const fee = payments.find(({ id }) => id === found.id);
      if (!fee) return { kind: 'UNKNOWN' };
      const claim = await lockClaimOf(tx, fee);
      const isOther = fee.amount_vnd !== money.amountVnd;
      const isTaken = fee.status === 'SUCCEEDED';
      // The QR may still get the rest.
      if (isTaken || (isOther && fee.status === 'PENDING' && !isFinal)) {
        if (isOther) await recordOtherAmount(tx, fee, money);
        return { kind: isTaken ? 'REPEATED' : 'OTHER_AMOUNT' };
      }
      await takeMoney(tx, fee, money, now);
      const taken = { paymentId: fee.id, order: await noticedOrder(tx, order) };
      const extra = extraOf(claim, payments, money);
      if (!claim || extra?.amountVnd === money.amountVnd) {
        await keepExtra(tx, fee, claim, money, now);
        return {
          kind: 'EXTRA',
          ...taken,
          extra: extra ?? {
            amountVnd: money.amountVnd,
            cause: 'FEE_PAID_TWICE',
          },
        };
      }
      await payClaim(tx, fee, claim, payments, money, now);
      return {
        kind: 'APPLIED',
        ...taken,
        claim: {
          id: claim.id,
          code: claim.claim_code,
          requesterId: claim.requester_user_id,
        },
        extra,
      };
    });
  }

  async expire({ orderId, paymentId, requestCode }: OpenFee): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { payments } = await lockOrder(tx, orderId);
      const fee = payments.find(
        ({ id, status, request_code }) =>
          id === paymentId &&
          status === 'PENDING' &&
          // With another code there is a new link that can be paid.
          request_code === BigInt(requestCode),
      );
      if (!fee) return;
      await tx.payments.update({
        where: { id: paymentId },
        data: { status: 'EXPIRED' },
      });
      await recordAudit(tx, {
        action: 'ORDER_FEE_EXPIRED',
        entityType: 'orders',
        entityId: orderId,
        changes: {
          ...(fee.reason && { claim: fee.reason }),
          fee_vnd: [Number(fee.amount_vnd), null],
        },
      });
    });
  }

  async listExpired(now: Date, limit: number): Promise<OpenFee[]> {
    const rows = await this.prisma.payments.findMany({
      where: { payment_type: FEE, status: 'PENDING', expires_at: { lt: now } },
      orderBy: [{ expires_at: 'asc' }, { id: 'asc' }],
      take: limit,
    });
    return rows.map(toOpenFee);
  }

  find(paymentId: string): Promise<payments> {
    return this.prisma.payments.findUniqueOrThrow({ where: { id: paymentId } });
  }
}

/** Every payment of a fee changes under this lock, so a hand-over that holds it sees the last word. */
async function lockClaimOf(
  tx: Transaction,
  fee: payments,
): Promise<claims | undefined> {
  const claim = await readClaimOfFee(tx, fee);
  return claim && ((await lockClaim(tx, { id: claim.id })) ?? undefined);
}

function isPaid(claim: claims, known: readonly payments[]): boolean {
  return known.some(
    ({ id, status }) => id === claim.payment_id && status === 'SUCCEEDED',
  );
}

function isFeeOpen(claim: claims, known: readonly payments[]): boolean {
  return (
    claim.status === 'READY_FOR_HANDOVER' &&
    claim.resolution === 'REPAIR' &&
    claim.amount_vnd > 0n &&
    !isPaid(claim, known)
  );
}

function openFeesOf(claim: claims, known: readonly payments[]): payments[] {
  return known.filter(
    (row) => row.status === 'PENDING' && claimOfFee([claim], row) === claim,
  );
}

/** Too little pays nothing: the fee is paid in one piece, so all of it goes back. */
function extraOf(
  claim: claims | undefined,
  known: readonly payments[],
  { amountVnd }: ReceivedMoney,
): ExtraMoney | undefined {
  if (!claim || isPaid(claim, known)) {
    return { amountVnd, cause: 'FEE_PAID_TWICE' };
  }
  if (amountVnd < claim.amount_vnd) {
    return { amountVnd, cause: 'FEE_WRONG_AMOUNT' };
  }
  const moreVnd = amountVnd - claim.amount_vnd;
  return moreVnd > 0n
    ? { amountVnd: moreVnd, cause: 'FEE_WRONG_AMOUNT' }
    : undefined;
}

async function keepExtra(
  tx: Transaction,
  fee: payments,
  claim: claims | undefined,
  money: ReceivedMoney,
  now: Date,
): Promise<void> {
  if (claim?.payment_id === fee.id) {
    // A claim points only to what pays it.
    await tx.claims.update({
      where: { id: claim.id },
      data: { payment_id: null, updated_at: now },
    });
  }
  await recordAudit(tx, {
    action: 'ORDER_EXTRA_FEE_RECEIVED',
    entityType: 'orders',
    entityId: fee.order_id,
    changes: {
      ...(claim && { claim: claim.claim_code }),
      ...amountChange(fee, money),
    },
  });
}

async function payClaim(
  tx: Transaction,
  fee: payments,
  claim: claims,
  known: readonly payments[],
  money: ReceivedMoney,
  now: Date,
): Promise<void> {
  await tx.claims.update({
    where: { id: claim.id },
    data: { payment_id: fee.id, updated_at: now },
  });
  // Money of an earlier QR came late: nobody has to pay the newer one. The sweep closes it at PayOS.
  await tx.payments.updateMany({
    where: {
      id: { in: openFeesOf(claim, known).map(({ id }) => id) },
      status: 'PENDING',
    },
    data: { expires_at: now },
  });
  await recordClaim(
    tx,
    claim.id,
    [
      {
        action: CLAIM_ACTION.FEE_PAID,
        facts: {
          amount_vnd: Number(money.amountVnd),
          ...({
            payment_id: fee.id,
            fee_vnd: Number(claim.amount_vnd),
          } satisfies PaidFeeFacts),
        },
      },
    ],
    { now },
  );
  await recordAudit(tx, {
    action: 'ORDER_FEE_PAID',
    entityType: 'orders',
    entityId: fee.order_id,
    changes: {
      claim: claim.claim_code,
      ...(fee.amount_vnd === money.amountVnd
        ? { fee_vnd: [null, Number(money.amountVnd)] }
        : amountChange(fee, money)),
    },
  });
}

function toPay(claim: claims, fee: payments): PaymentToPay {
  return {
    type: FEE,
    paymentId: fee.id,
    orderCode: claim.claim_code,
    // A fee is only made with both.
    requestCode: String(fee.request_code),
    expiresAt: fee.expires_at as Date,
    amountVnd: fee.amount_vnd,
  };
}

function toOpenFee({ id, order_id, request_code }: payments): OpenFee {
  return {
    orderId: order_id,
    paymentId: id,
    requestCode: String(request_code),
  };
}
