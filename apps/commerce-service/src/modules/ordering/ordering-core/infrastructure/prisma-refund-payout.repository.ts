import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import type { RefundTarget } from '../application/claim-finance.repository';
import type {
  NewRefundPayout,
  PayoutRefund,
  RefundPayoutRecord,
  RefundPayoutRepository,
  RefundScope,
  ScopeLedger,
} from '../application/refund-payout.repository';
import {
  UNRESOLVED_PAYOUT_STATUSES,
  isFailedPayout,
  isUnresolvedPayout,
  type PayoutUpdate,
  type RefundPayoutStatus,
} from '../domain/refund-payout-status';
import {
  cancellationForRefund,
  findAutomaticPayoutStatus,
  jsonObject,
  lockRefund,
  refundCancellationId,
  settleRefund,
} from './refund-settlement';
import { refundPaidNotice } from '../application/customer-notifier.port';
import { customerNotificationOutbox } from './prisma-customer-notification-outbox';

const withRefundStatus = {
  refund: { select: { status: true, order_id: true, claim_id: true } },
} as const;
type PayoutRow = Prisma.refund_payoutsGetPayload<{
  include: typeof withRefundStatus;
}>;
type Client = Prisma.TransactionClient | LegacyPrismaService;

function toRecord(row: PayoutRow): RefundPayoutRecord {
  return {
    id: row.id,
    refundTransactionId: row.refund_transaction_id,
    refundStatus: row.refund.status,
    sourceTransactionId: row.source_transaction_id,
    referenceId: row.reference_id,
    idempotencyKey: row.idempotency_key,
    requestFingerprint: row.request_fingerprint,
    providerPayoutId: row.payout_id ?? undefined,
    amount: row.amount.toNumber(),
    currency: row.currency,
    estimatedFee: row.estimated_fee?.toNumber(),
    toBin: row.to_bin,
    accountLast4: row.account_last4,
    recipientName: row.recipient_name ?? undefined,
    lookupVerified: row.lookup_verified,
    status: row.status as RefundPayoutStatus,
    approvalState: row.approval_state ?? undefined,
    errorCode: row.error_code ?? undefined,
    bankReference: row.bank_reference ?? undefined,
    requestedByUserId: row.requested_by_user_id,
    checkAttempts: row.check_attempts,
    nextCheckAt: row.next_check_at ?? undefined,
    reconcileStoppedAt: row.reconcile_stopped_at ?? undefined,
    attentionReason: row.attention_reason ?? undefined,
    submittedAt: row.submitted_at ?? undefined,
    completedAt: row.completed_at ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ...(row.refund.order_id && { orderId: row.refund.order_id }),
    ...(row.refund.claim_id && { claimId: row.refund.claim_id }),
  };
}

function scopePayments(
  scope: RefundScope,
): Prisma.payment_transactionsWhereInput {
  return scope.kind === 'ORDER'
    ? { order_id: scope.orderId, claim_id: null, transaction_type: 'PAYMENT' }
    : {
        claim_id: scope.claimId,
        payment_stage: 'SERVICE_FEE',
        transaction_type: 'PAYMENT',
      };
}

/** Order scope includes ring return refunds (claim id + order id) of the order's payments. */
function scopeRefunds(
  scope: RefundScope,
): Prisma.payment_transactionsWhereInput {
  return scope.kind === 'ORDER'
    ? { order_id: scope.orderId, transaction_type: 'REFUND' }
    : {
        claim_id: scope.claimId,
        payment_stage: 'SERVICE_FEE',
        transaction_type: 'REFUND',
      };
}

function scopeOf(row: {
  claim_id: string | null;
  order_id: string | null;
  payment_stage: string;
}): RefundScope {
  if (row.claim_id && row.payment_stage === 'SERVICE_FEE')
    return { kind: 'CLAIM_SERVICE_FEE', claimId: row.claim_id };
  if (row.order_id) return { kind: 'ORDER', orderId: row.order_id };
  throw new NotFoundException('Refund not found');
}

function sum(value: Prisma.Decimal | null | undefined): number {
  return value?.toNumber() ?? 0;
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}

@Injectable()
export class PrismaRefundPayoutRepository implements RefundPayoutRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async orderExists(orderId: string): Promise<boolean> {
    return Boolean(
      await this.prisma.orders.findUnique({
        where: { id: orderId },
        select: { id: true },
      }),
    );
  }

  async findRefund(refundTransactionId: string): Promise<PayoutRefund> {
    const row = await this.prisma.payment_transactions.findUnique({
      where: { id: refundTransactionId },
    });
    if (row?.transaction_type !== 'REFUND')
      throw new NotFoundException('Refund not found');
    const metadata = jsonObject(row.metadata_json) ?? {};
    let target: RefundTarget;
    let destination: PayoutRefund['destination'];
    const cancellationId = refundCancellationId(row);
    if (row.claim_id) {
      target = {
        kind: 'CLAIM',
        claimId: row.claim_id,
        stage: row.payment_stage,
        status: row.status,
      };
    } else if (cancellationId) {
      const cancellation = await cancellationForRefund(
        this.prisma,
        row,
        cancellationId,
      );
      target = { kind: 'ORDER_CANCELLATION', status: row.status };
      if (cancellation.refund_destination_payment_id)
        destination = {
          sourceTransactionId: cancellation.refund_destination_payment_id,
          chosenBy: 'CUSTOMER',
        };
    } else {
      throw new NotFoundException('Refund not found');
    }
    const staffChoice = jsonObject(metadata.refundDestination);
    if (typeof staffChoice?.sourceTransactionId === 'string')
      destination = {
        sourceTransactionId: staffChoice.sourceTransactionId,
        chosenBy: 'STAFF',
        confirmationNote:
          typeof staffChoice.confirmationNote === 'string'
            ? staffChoice.confirmationNote
            : undefined,
      };
    return {
      id: row.id,
      status: row.status,
      amount: row.amount.toNumber(),
      currency: row.currency,
      target,
      scope: scopeOf(row),
      manualSettlementStarted: Boolean(jsonObject(metadata.settlement)),
      destination,
    };
  }

  async listSourcePayments(scope: RefundScope) {
    const rows = await this.prisma.payment_transactions.findMany({
      where: {
        ...scopePayments(scope),
        status: 'SUCCEEDED',
        provider: 'PAYOS',
        provider_order_code: { not: null },
      },
      orderBy: [
        { completed_at: 'asc' },
        { requested_at: 'asc' },
        { id: 'asc' },
      ],
      select: {
        id: true,
        provider_order_code: true,
        amount: true,
        currency: true,
        payment_stage: true,
        completed_at: true,
      },
    });
    return rows.flatMap((row) => {
      const code = Number(row.provider_order_code);
      return Number.isSafeInteger(code) && code > 0
        ? [
            {
              transactionId: row.id,
              providerOrderCode: code,
              amount: row.amount.toNumber(),
              currency: row.currency,
              paymentStage: row.payment_stage,
              completedAt: row.completed_at ?? undefined,
            },
          ]
        : [];
    });
  }

  readLedger(scope: RefundScope, excludeRefundId?: string) {
    return this.ledger(this.prisma, scope, excludeRefundId);
  }

  async findPayout(id: string) {
    const row = await this.prisma.refund_payouts.findUnique({
      where: { id },
      include: withRefundStatus,
    });
    return row ? toRecord(row) : undefined;
  }

  async findByIdempotencyKey(key: string) {
    const row = await this.prisma.refund_payouts.findUnique({
      where: { idempotency_key: key },
      include: withRefundStatus,
    });
    return row ? toRecord(row) : undefined;
  }

  async listPayouts(statuses: readonly string[], skip: number, take: number) {
    const where = { status: { in: [...statuses] } };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.refund_payouts.findMany({
        where,
        // Oldest first: the payout waiting longest is reconciled first.
        orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
        skip,
        take,
        include: withRefundStatus,
      }),
      this.prisma.refund_payouts.count({ where }),
    ]);
    return { items: rows.map(toRecord), total };
  }

  countPayouts(statuses: readonly string[]) {
    return this.prisma.refund_payouts.count({
      where: { status: { in: [...statuses] } },
    });
  }

  async findLatestPayout(refundTransactionId: string) {
    const row = await this.prisma.refund_payouts.findFirst({
      where: { refund_transaction_id: refundTransactionId },
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      include: withRefundStatus,
    });
    return row ? toRecord(row) : undefined;
  }

  async begin(input: NewRefundPayout) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const { row } = await lockRefund(tx, input.refundTransactionId);
        // Read after the lock: a concurrent request with the same key has committed by now.
        const existing = await tx.refund_payouts.findUnique({
          where: { idempotency_key: input.idempotencyKey },
          include: withRefundStatus,
        });
        if (existing) return { existing: toRecord(existing) };
        const scope = scopeOf(row);
        const scopeKey =
          scope.kind === 'ORDER'
            ? `refund-payout:order:${scope.orderId}`
            : `refund-payout:claim:${scope.claimId}`;
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${scopeKey}, 0))`;
        if (row.status !== 'PENDING')
          throw new ConflictException('REFUND_NOT_PENDING');
        if (jsonObject(jsonObject(row.metadata_json)?.settlement))
          throw new ConflictException('MANUAL_SETTLEMENT_IN_PROGRESS');
        const open = await findAutomaticPayoutStatus(tx, row.id);
        if (open)
          throw new ConflictException(
            open === 'SUCCEEDED'
              ? 'REFUND_ALREADY_PAID_OUT'
              : 'PAYOUT_UNRESOLVED',
          );
        if (!row.amount.eq(input.amount))
          throw new ConflictException('REFUND_AMOUNT_CHANGED');
        const ledger = await this.ledger(tx, scope, row.id);
        if (input.amount > ledger.collected - ledger.refunded - ledger.inFlight)
          throw new ConflictException('REFUND_EXCEEDS_COLLECTED');
        const created = await tx.refund_payouts.create({
          data: {
            id: input.id,
            refund_transaction_id: input.refundTransactionId,
            source_transaction_id: input.sourceTransactionId,
            reference_id: input.referenceId,
            idempotency_key: input.idempotencyKey,
            request_fingerprint: input.requestFingerprint,
            amount: input.amount,
            currency: input.currency,
            estimated_fee: input.estimatedFee,
            to_bin: input.toBin,
            account_last4: input.accountLast4,
            recipient_name: input.recipientName?.slice(0, 200),
            lookup_verified: input.lookupVerified,
            status: 'SUBMITTING',
            requested_by_user_id: input.requestedByUserId,
            next_check_at: input.nextCheckAt,
          },
          include: withRefundStatus,
        });
        return { created: toRecord(created) };
      });
    } catch (error: unknown) {
      if (!isUniqueViolation(error)) throw error;
      const existing = await this.findByIdempotencyKey(input.idempotencyKey);
      if (existing) return { existing };
      throw new ConflictException('PAYOUT_UNRESOLVED');
    }
  }

  apply(
    id: string,
    update: PayoutUpdate,
    options: { now: Date; nextCheckAt?: Date; countCheck: boolean },
  ) {
    const { now } = options;
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.refund_payouts.findUnique({
        where: { id },
        select: { refund_transaction_id: true },
      });
      if (!current) throw new NotFoundException('Payout not found');
      // Same lock order as manual settlement: order, refund, then the payout.
      const locked = await lockRefund(tx, current.refund_transaction_id);
      await tx.$queryRaw`SELECT id FROM ordering.refund_payouts WHERE id = ${id}::uuid FOR UPDATE`;
      const payout = await tx.refund_payouts.findUniqueOrThrow({
        where: { id },
      });
      const checkAttempts =
        payout.check_attempts + (options.countCheck ? 1 : 0);
      if (!isUnresolvedPayout(payout.status)) {
        // Final already: never reopen the refund; flag a different later answer.
        const changed = update.status !== payout.status;
        const saved = await tx.refund_payouts.update({
          where: { id },
          data: {
            last_checked_at: now,
            check_attempts: checkAttempts,
            updated_at: now,
            ...(changed && {
              attention_reason: `PROVIDER_STATE_${update.status}`,
            }),
          },
          include: withRefundStatus,
        });
        return this.refundPaid(tx, toRecord(saved));
      }
      const final = !isUnresolvedPayout(update.status);
      let attention: string | undefined;
      if (update.status === 'SUCCEEDED') {
        if (locked.row.status === 'PENDING')
          await settleRefund(
            tx,
            locked,
            {
              method: 'PAYOS_PAYOUT',
              payoutId: id,
              providerPayoutId:
                update.providerPayoutId ?? payout.payout_id ?? null,
              referenceId: payout.reference_id,
              reference: update.bankReference ?? null,
              managerId: payout.requested_by_user_id,
              confirmedAt: now.toISOString(),
            },
            now,
          );
        else attention = 'REFUND_NOT_PENDING_AT_SUCCESS';
      } else if (isFailedPayout(update.status)) {
        // Back to the manual path (Store staff transfer + evidence, Manager confirms).
        const metadata = jsonObject(locked.row.metadata_json) ?? {};
        await tx.payment_transactions.update({
          where: { id: locked.row.id },
          data: {
            metadata_json: {
              ...metadata,
              payoutFallback: {
                payoutId: id,
                status: update.status,
                errorCode: update.errorCode ?? null,
                at: now.toISOString(),
              },
            },
          },
        });
      }
      const saved = await tx.refund_payouts.update({
        where: { id },
        data: {
          status: update.status,
          payout_id: update.providerPayoutId ?? payout.payout_id,
          approval_state: update.approvalState ?? payout.approval_state,
          bank_reference:
            update.bankReference?.slice(0, 150) ?? payout.bank_reference,
          recipient_name:
            payout.recipient_name ?? update.recipientName?.slice(0, 200),
          error_code: update.errorCode?.slice(0, 60) ?? null,
          error_message: update.errorMessage?.slice(0, 500) ?? null,
          submitted_at: payout.submitted_at ?? payout.created_at,
          completed_at: final ? now : null,
          next_check_at: final
            ? null
            : (options.nextCheckAt ?? payout.next_check_at),
          last_checked_at: now,
          check_attempts: checkAttempts,
          updated_at: now,
          ...(attention && { attention_reason: attention }),
        },
        include: withRefundStatus,
      });
      return this.refundPaid(tx, toRecord(saved));
    });
  }

  /**
   * REFUND_PAID when the refund row is SUCCEEDED (settled by this apply or an earlier one),
   * recorded in the outbox in the apply's transaction (same event id, stored once).
   */
  private async refundPaid(
    tx: Prisma.TransactionClient,
    record: RefundPayoutRecord,
  ): Promise<RefundPayoutRecord> {
    await customerNotificationOutbox(tx).notify(refundPaidNotice(record));
    return record;
  }

  async claimDue(now: Date, limit: number, leaseUntil: Date) {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE ordering.refund_payouts SET next_check_at = ${leaseUntil}, updated_at = ${now}
      WHERE id IN (
        SELECT id FROM ordering.refund_payouts
        WHERE status IN ('SUBMITTING', 'PROCESSING', 'UNKNOWN')
          AND reconcile_stopped_at IS NULL
          AND next_check_at <= ${now}
        ORDER BY next_check_at, id
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING id`;
    if (!rows.length) return [];
    const payouts = await this.prisma.refund_payouts.findMany({
      where: { id: { in: rows.map((row) => row.id) } },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
      include: withRefundStatus,
    });
    return payouts.map(toRecord);
  }

  async reschedule(id: string, options: { now: Date; nextCheckAt: Date }) {
    await this.prisma.$transaction(async (tx) => {
      await tx.refund_payouts.updateMany({
        where: { id, status: { in: [...UNRESOLVED_PAYOUT_STATUSES] } },
        data: {
          next_check_at: options.nextCheckAt,
          last_checked_at: options.now,
          check_attempts: { increment: 1 },
          updated_at: options.now,
        },
      });
      // The create call of a SUBMITTING row never returned: the outcome is unknown.
      await tx.refund_payouts.updateMany({
        where: { id, status: 'SUBMITTING' },
        data: { status: 'UNKNOWN', error_code: 'PAYOS_NO_ANSWER' },
      });
    });
  }

  async stopReconcile(id: string, now: Date) {
    const result = await this.prisma.refund_payouts.updateMany({
      where: {
        id,
        status: { in: [...UNRESOLVED_PAYOUT_STATUSES] },
        reconcile_stopped_at: null,
      },
      data: {
        reconcile_stopped_at: now,
        attention_reason: 'RECONCILE_TIMEOUT',
        next_check_at: null,
        updated_at: now,
      },
    });
    return result.count ? this.findPayout(id) : undefined;
  }

  private async ledger(
    client: Client,
    scope: RefundScope,
    excludeRefundId?: string,
  ): Promise<ScopeLedger> {
    const paid = await client.payment_transactions.aggregate({
      _sum: { amount: true },
      where: { ...scopePayments(scope), status: 'SUCCEEDED' },
    });
    const refunded = await client.payment_transactions.aggregate({
      _sum: { amount: true },
      where: {
        ...scopeRefunds(scope),
        status: 'SUCCEEDED',
        ...(excludeRefundId && { id: { not: excludeRefundId } }),
      },
    });
    const inFlight = await client.refund_payouts.aggregate({
      _sum: { amount: true },
      where: {
        status: { in: [...UNRESOLVED_PAYOUT_STATUSES] },
        ...(excludeRefundId && {
          refund_transaction_id: { not: excludeRefundId },
        }),
        refund: scopeRefunds(scope),
      },
    });
    return {
      collected: sum(paid._sum.amount),
      refunded: sum(refunded._sum.amount),
      inFlight: sum(inFlight._sum.amount),
    };
  }
}
