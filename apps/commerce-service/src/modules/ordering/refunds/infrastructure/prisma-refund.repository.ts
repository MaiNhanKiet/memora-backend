import { Injectable } from '@nestjs/common';
import { REFUND_REASONS, type OrderStatus } from '@app/contracts';
import type {
  orders,
  payments,
  Prisma,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import {
  recordAudit,
  recordAuditOnce,
} from '../../../shared/audit-trail/record-audit';
import { totalOf } from '../../../shared/orders/remaining';
import {
  readFeesBack,
  readPaidFees,
} from '../../../shared/refunds/repair-fees';
import { refundableOf } from '../../shared/domain/refundable';
import {
  extraOfFee,
  readClaimOfFee,
} from '../../shared/infrastructure/claim-fees';
import { lockOrder } from '../../shared/infrastructure/lock-order';
import {
  agreedRefundId,
  openRefund,
  toStored,
} from '../../shared/infrastructure/open-refund';
import type {
  NoticedRefund,
  RefundChange,
  RefundRepository,
} from '../application/refund.repository';
import type { PayoutOutcome } from '../domain/payout';
import type { PayoutRecord } from '../domain/payment-record';
import { refundLimit } from '../domain/refund-limit';
import { payoutJson } from './payout-json';
import { closeReturn, readReturns, renewReturn } from './returned-rings';

type Transaction = Prisma.TransactionClient;
type PaidByHand = ReturnType<RefundRepository['payByHand']>;

/** A refund with its order, both locked. */
interface Locked {
  readonly tx: Transaction;
  readonly order: orders;
  readonly payments: readonly payments[];
  readonly refund: payments;
}

@Injectable()
export class PrismaRefundRepository implements RefundRepository {
  constructor(private readonly prisma: PrismaService) {}

  open(
    input: Parameters<RefundRepository['open']>[0],
  ): ReturnType<RefundRepository['open']> {
    return this.prisma.$transaction(async (tx) => {
      const { order, payments } = await lockOrder(tx, input.orderId);
      const source = payments.find(({ id }) => id === input.sourcePaymentId);
      const feesBack = await readFeesBack(tx, order.id);
      const stored = toStored(payments, feesBack);
      const { returnedVnd, failed } = await readReturns(
        tx,
        order.id,
        payments,
        feesBack,
      );
      const owed =
        source?.payment_type === 'SERVICE_FEE'
          ? undefined
          : failed.find(({ amount_vnd }) => amount_vnd === input.amountVnd);
      if (owed) {
        // It takes the place of the one that failed, with the same fee in it.
        const feeBackVnd = feesBack.get(owed.payment_id ?? '') ?? 0n;
        const leftVnd = refundableOf(stored) + feeBackVnd;
        const opened = await openRefund(tx, {
          ...input,
          payments,
          feeBackVnd,
          limitVnd: owed.amount_vnd < leftVnd ? owed.amount_vnd : leftVnd,
        });
        if ('refundId' in opened) {
          await renewReturn(tx, owed, opened.refundId, input);
        }
        return opened;
      }
      // Money for a fee is no money of the order: only what is too much of that one payment goes back.
      const limitVnd =
        source?.payment_type === 'SERVICE_FEE'
          ? await extraOf(tx, source, payments)
          : refundLimit({
              status: order.status as OrderStatus,
              totalVnd: await totalOf(tx, order),
              payments: stored,
              returnedVnd,
            });
      return openRefund(tx, { ...input, payments, limitVnd });
    });
  }

  async begin(
    refundId: string,
    payout: PayoutRecord,
    actorUserId: string,
  ): Promise<boolean> {
    const isBegun = await this.locked(refundId, async ({ tx, refund }) => {
      if (
        refund.status !== 'PENDING' ||
        refund.payout_snapshot !== null ||
        refund.evidence_asset_id !== null
      ) {
        return false;
      }
      await tx.payments.update({
        where: { id: refundId },
        data: { payout_snapshot: payoutJson(payout) },
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'ORDER_REFUND_SENT',
        entityType: 'orders',
        entityId: refund.order_id,
        changes: {
          refund_id: [null, refundId],
          amount_vnd: [null, Number(refund.amount_vnd)],
          bank_name: [null, payout.bankName],
          account_last4: [null, payout.accountLast4],
        },
      });
      return true;
    });
    return isBegun === true;
  }

  async apply(
    refundId: string,
    outcome: PayoutOutcome,
    { now, actorUserId }: Parameters<RefundRepository['apply']>[2],
  ): Promise<RefundChange | undefined> {
    if (outcome.kind === 'UNCLEAR') return undefined;
    return this.locked(refundId, async (locked) => {
      const { tx, refund } = locked;
      if (refund.status !== 'PENDING') return contradict(locked, outcome);
      if (outcome.kind === 'PROCESSING') {
        if (refund.payout_id === null) {
          await tx.payments.update({
            where: { id: refundId },
            data: { payout_id: outcome.payoutId },
          });
        }
        return undefined;
      }
      if (outcome.kind === 'SUCCEEDED') {
        return succeed(
          locked,
          {
            payout_id: outcome.payoutId,
            transaction_code: outcome.transactionCode,
            paid_at: outcome.paidAt ?? now,
          },
          { now, actorUserId },
        );
      }
      // Somebody heard of the payout after this was asked: it was made.
      if (refund.payout_id !== null && refund.payout_id !== outcome.payoutId) {
        return undefined;
      }
      await tx.payments.update({
        where: { id: refundId },
        data: {
          status: 'FAILED',
          payout_id: outcome.payoutId,
          failure_reason: outcome.reason,
        },
      });
      await recordAudit(tx, {
        actorUserId,
        action: 'ORDER_REFUND_FAILED',
        entityType: 'orders',
        entityId: refund.order_id,
        changes: {
          refund_id: [null, refundId],
          failure_reason: [null, outcome.reason],
        },
      });
      return { kind: 'FAILED', refund: await noticed(locked) };
    });
  }

  async payByHand({
    refundId,
    transactionCode,
    evidenceAssetId,
    actorUserId,
    now,
  }: Parameters<RefundRepository['payByHand']>[0]): PaidByHand {
    const paid = await this.locked(refundId, async (locked): PaidByHand => {
      const { refund } = locked;
      if (refund.payout_snapshot !== null) {
        return { refused: REFUND_REASONS.PAYOUT_SENT };
      }
      if (refund.status !== 'PENDING') {
        return { refused: REFUND_REASONS.CLOSED };
      }
      return succeed(
        locked,
        {
          evidence_asset_id: evidenceAssetId,
          transaction_code: transactionCode,
          paid_at: now,
        },
        { now, actorUserId },
      );
    });
    return paid ?? { refused: REFUND_REASONS.NOT_A_REFUND };
  }

  /** Undefined: no such refund. */
  private async locked<T>(
    refundId: string,
    work: (locked: Locked) => Promise<T>,
  ): Promise<T | undefined> {
    // The order of a payment never changes, so it can be read before the lock.
    const found = await this.prisma.payments.findFirst({
      where: { id: refundId, payment_type: 'REFUND' },
      select: { order_id: true },
    });
    if (!found) return undefined;
    return this.prisma.$transaction(async (tx) => {
      const { order, payments } = await lockOrder(tx, found.order_id);
      const refund = payments.find(({ id }) => id === refundId);
      return refund && work({ tx, order, payments, refund });
    });
  }
}

async function extraOf(
  tx: Transaction,
  fee: payments,
  known: readonly payments[],
): Promise<bigint> {
  const claim = await readClaimOfFee(tx, fee);
  return extraOfFee(
    fee,
    claim,
    known,
    await readPaidFees(tx, claim ? [claim.id] : []),
  );
}

/** The money is back. Of an order that is being cancelled this can be the end, and so it is of a claim. */
async function succeed(
  { tx, order, payments, refund }: Locked,
  data: Pick<
    Prisma.paymentsUncheckedUpdateInput,
    'payout_id' | 'evidence_asset_id' | 'transaction_code' | 'paid_at'
  >,
  { now, actorUserId }: { readonly now: Date; readonly actorUserId?: string },
): Promise<RefundChange> {
  await tx.payments.update({
    where: { id: refund.id },
    data: { ...data, status: 'SUCCEEDED' },
  });
  const paid = { ...refund, status: 'SUCCEEDED' };
  const isOver =
    order.status === 'REFUND_PENDING' &&
    (await isAllBack(
      tx,
      order.id,
      payments.map((item) => (item === refund ? paid : item)),
    ));
  if (isOver) {
    await tx.orders.update({
      where: { id: order.id },
      data: {
        status: 'CANCELLED',
        // Of a cancel it is there already.
        cancel_reason: order.cancel_reason ?? refund.reason,
        updated_at: now,
      },
    });
  }
  await recordAudit(tx, {
    actorUserId,
    action: 'ORDER_REFUND_PAID',
    entityType: 'orders',
    entityId: order.id,
    changes: {
      refund_id: [null, refund.id],
      amount_vnd: [null, Number(refund.amount_vnd)],
      ...(isOver && { status: [order.status, 'CANCELLED'] }),
    },
  });
  const returned = await closeReturn(tx, refund.id, { now, actorUserId });
  return {
    kind: 'SUCCEEDED',
    refund: await noticed({ tx, order, payments, refund }),
    closedClaim: returned && {
      id: returned.id,
      code: returned.claim_code,
      requesterId: returned.requester_user_id,
    },
  };
}

/**
 * Nothing is left, or as much as the cancel agreed on was paid: by that refund, or by the ones a
 * Manager opened after it failed. Money that came in after the cancel was not part of it and goes back too.
 */
async function isAllBack(
  tx: Transaction,
  orderId: string,
  payments: readonly payments[],
): Promise<boolean> {
  const stored = toStored(payments);
  if (refundableOf(stored) === 0n) return true;
  const agreedId = await agreedRefundId(tx, orderId);
  const agreed = payments.find(({ id }) => id === agreedId);
  if (!agreed) return false;
  const paid = payments.filter(({ status }) => status === 'SUCCEEDED');
  const backVnd = sumOf(
    paid.filter(
      // What goes back of a fee is no money of the order.
      ({ id, payment_type, created_at }) =>
        payment_type === 'REFUND' &&
        created_at >= agreed.created_at &&
        stored.find((item) => item.id === id)?.refundOf !== 'SERVICE_FEE',
    ),
  );
  const lateVnd = sumOf(
    paid.filter(
      ({ payment_type, paid_at }) =>
        payment_type === 'BALANCE' &&
        paid_at !== null &&
        paid_at > agreed.created_at,
    ),
  );
  return backVnd >= agreed.amount_vnd + lateVnd;
}

function sumOf(payments: readonly payments[]): bigint {
  return payments.reduce((sum, { amount_vnd }) => sum + amount_vnd, 0n);
}

/**
 * A refund that is closed stays as it is: another one may be open or paid by now. What PayOS says
 * against it is written down once, and a Manager looks at it.
 */
async function contradict(
  locked: Locked,
  outcome: Exclude<PayoutOutcome, { kind: 'UNCLEAR' }>,
): Promise<RefundChange | undefined> {
  const { tx, order, refund } = locked;
  const isAgainst =
    (refund.status === 'SUCCEEDED') === (outcome.kind === 'FAILED');
  if (!isAgainst) return undefined;
  await recordAuditOnce(tx, {
    action: 'ORDER_REFUND_CONTRADICTED',
    entityType: 'orders',
    entityId: order.id,
    changes: {
      refund_id: [null, refund.id],
      payout_state: [refund.status, outcome.kind],
    },
  });
  return { kind: 'CONTRADICTED', refund: await noticed(locked) };
}

async function noticed({
  tx,
  order,
  payments,
  refund,
}: Locked): Promise<NoticedRefund> {
  const source = payments.find(({ id }) => id === refund.source_payment_id);
  const claim = source && (await readClaimOfFee(tx, source));
  return {
    refundId: refund.id,
    orderId: order.id,
    orderCode: order.order_code,
    customerId: order.customer_id,
    claim: claim && {
      id: claim.id,
      code: claim.claim_code,
      requesterId: claim.requester_user_id,
    },
    amountVnd: refund.amount_vnd,
  };
}
