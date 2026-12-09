import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  ClaimFinanceRepository,
  ClaimQuoteCommand,
  ClaimQuotePreviewCommand,
  RefundTarget,
} from '../application/claim-finance.repository';
import type {
  ClaimServiceQuotePreview,
  ListAdminPaymentsRequest,
  RefundSettlementResponse,
  StoredRefundEvidence,
} from '@app/contracts';
import {
  lockCurrentServiceQuote,
  readCurrentServiceQuote,
} from './prisma-ordering-quotes.delegate';
import {
  assertQuoteActionAllowed,
  isOpenQuote,
  planServiceQuote,
  serviceQuotePreviewToken,
} from './claim-service-pricing';
import {
  readClaimFeeLedger,
  reserveServiceFeeRefund,
} from './claim-fee-ledger';
import { toQuoteRecord } from './prisma-ordering.mappers';

const quoteItems = { quote_items: { orderBy: { created_at: 'asc' as const } } };
function object(value: Prisma.JsonValue | undefined | null) {
  return value && !Array.isArray(value) && typeof value === 'object'
    ? value
    : undefined;
}
function text(value: Prisma.JsonValue | undefined) {
  return typeof value === 'string' ? value : undefined;
}

@Injectable()
export class PrismaClaimFinanceRepository implements ClaimFinanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  manageQuote(command: ClaimQuoteCommand) {
    return this.prisma.$transaction(async (tx) => {
      const current = await lockCurrentServiceQuote(tx, command.claimId);
      const fingerprint = createHash('sha256')
        .update(
          JSON.stringify({
            action: command.action,
            claimId: command.claimId,
            userId: command.userId,
            previous: command.expectedQuoteId,
            decision: command.decisionEventId,
            quantity: command.quantity,
            reason: command.reason,
          }),
        )
        .digest('hex');
      if (command.action !== 'VOID') {
        const existing = await tx.quotes.findUnique({
          where: { id: command.requestId },
          include: quoteItems,
        });
        if (existing) {
          if (
            existing.claim_id !== command.claimId ||
            object(existing.quote_items[0]?.metadata_json)
              ?.requestFingerprint !== fingerprint
          ) {
            throw new ConflictException(
              'Quote request identifier already used',
            );
          }
          return toQuoteRecord(existing);
        }
      }
      if (command.action === 'VOID') {
        if (!current || current.id !== command.expectedQuoteId)
          throw new ConflictException('The current service quote has changed');
      } else {
        assertQuoteActionAllowed(
          command.action,
          current,
          command.expectedQuoteId,
        );
      }
      if (command.action === 'VOID' && current) {
        if (current.status === 'CANCELLED') return toQuoteRecord(current);
        if (!isOpenQuote(current.status))
          throw new ConflictException('The quote can no longer be cancelled');
        const cancelled = await tx.quotes.update({
          where: { id: current.id },
          data: { status: 'CANCELLED' },
          include: quoteItems,
        });
        await reserveServiceFeeRefund(
          tx,
          command.claimId,
          current.id,
          new Prisma.Decimal(0),
        );
        return toQuoteRecord(cancelled);
      }

      const context = command.context;
      const now = new Date();
      const plan = await planServiceQuote(tx, context, command.quantity, now);
      if (command.expectedPreviewToken !== undefined) {
        const ledger = await readClaimFeeLedger(tx, command.claimId);
        const token = serviceQuotePreviewToken(context, plan, current, ledger);
        if (token !== command.expectedPreviewToken)
          throw new ConflictException(`QUOTE_PREVIEW_CHANGED:${token}`);
      }
      const total = plan.total;
      const metadata = {
        requestFingerprint: fingerprint,
        decisionEventId: context.decisionEventId,
        ringItemVersionId: context.ringItemVersionId,
        reason: command.reason ?? context.decisionReason,
      };

      if (current && isOpenQuote(current.status)) {
        await tx.quotes.update({
          where: { id: current.id },
          data: { status: 'SUPERSEDED' },
        });
      }
      const created = await tx.quotes.create({
        data: {
          id: command.requestId,
          quote_no: 'SQ-' + command.requestId,
          claim_id: command.claimId,
          order_id: context.orderId,
          quote_type: 'SERVICE',
          version_no: (current?.version_no ?? 0) + 1,
          supersedes_quote_id: current?.id,
          status: 'ISSUED',
          issued_at: now,
          created_by_user_id: command.userId,
          total_amount: total,
          subtotal_amount: total,
          quote_items: {
            create: plan.lines.map((line) => ({
              ring_item_id: context.ringItemId,
              component_type: 'SERVICE',
              description: line.description,
              quantity: line.quantity,
              unit_amount: line.unitAmount,
              line_amount: line.amount,
              price_source_type: line.priceSource,
              price_version_id: line.priceVersionId,
              metadata_json: metadata,
            })),
          },
        },
        include: quoteItems,
      });
      return toQuoteRecord(created);
    });
  }

  /** Read-only: same plan as the write path, no claim lock and no writes. */
  previewQuote(
    command: ClaimQuotePreviewCommand,
  ): Promise<ClaimServiceQuotePreview> {
    return this.prisma.$transaction(
      async (tx) => {
        const current = await readCurrentServiceQuote(tx, command.claimId);
        assertQuoteActionAllowed(
          command.action,
          current,
          command.expectedQuoteId,
        );
        const context = command.context;
        const plan = await planServiceQuote(
          tx,
          context,
          command.quantity,
          new Date(),
        );
        const ledger = await readClaimFeeLedger(tx, command.claimId);
        const credit = ledger.netCredit;
        const total = plan.total;
        const open = current && isOpenQuote(current.status) ? current : null;
        const impact = !open
          ? 'NEW'
          : total.gt(open.total_amount)
            ? 'INCREASE'
            : total.lt(open.total_amount)
              ? 'DECREASE'
              : 'SAME';
        return {
          claimId: command.claimId,
          ringItemId: context.ringItemId,
          ringItemVersionId: context.ringItemVersionId,
          decisionEventId: context.decisionEventId ?? '',
          decisionVersion: context.decisionVersion ?? 0,
          decisionCode: context.decisionCode ?? '',
          serviceCode: context.serviceCode ?? '',
          requestedSize: context.requestedSize,
          lines: plan.lines.map((line) => ({
            code: line.code,
            description: line.description,
            quantity: line.quantity,
            unitAmount: line.unitAmount.toNumber(),
            amount: line.amount.toNumber(),
          })),
          totalAmount: total.toNumber(),
          currency: 'VND',
          creditApplied: Prisma.Decimal.min(credit, total).toNumber(),
          amountDue: Prisma.Decimal.max(0, total.minus(credit)).toNumber(),
          surplusAmount: Prisma.Decimal.max(0, credit.minus(total)).toNumber(),
          impact,
          currentQuoteId: current?.id,
          currentQuoteVersion: current?.version_no,
          currentQuoteTotal: current?.total_amount.toNumber(),
          previewToken: serviceQuotePreviewToken(
            context,
            plan,
            current,
            ledger,
          ),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  declineQuote(
    claimId: string,
    quoteId: string,
    ownerId: string,
    reason?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const quote = await lockCurrentServiceQuote(tx, claimId);
      if (!quote || quote.id !== quoteId)
        throw new ConflictException('The service quote has changed');
      if (quote.status === 'DECLINED') return toQuoteRecord(quote);
      if (quote.status !== 'ISSUED')
        throw new ConflictException('Only an issued quote can be declined');
      await tx.quote_items.updateMany({
        where: { quote_id: quote.id, component_type: 'SERVICE' },
        data: {
          metadata_json: {
            ...object(quote.quote_items[0]?.metadata_json),
            declinedBy: ownerId,
            declinedReason: reason ?? null,
            declinedAt: new Date().toISOString(),
          },
        },
      });
      const updated = await tx.quotes.update({
        where: { id: quote.id },
        data: { status: 'DECLINED' },
        include: quoteItems,
      });
      await reserveServiceFeeRefund(
        tx,
        claimId,
        quote.id,
        new Prisma.Decimal(0),
      );
      return toQuoteRecord(updated);
    });
  }

  async listPayments({
    orderId,
    claimId,
    page,
    limit,
    status,
    stages,
    transactionType,
  }: Omit<ListAdminPaymentsRequest, 'actor'>) {
    const where: Prisma.payment_transactionsWhereInput = {
      claim_id: claimId,
      status,
      transaction_type: transactionType,
      payment_stage: stages?.length ? { in: [...stages] } : undefined,
      ...(orderId && {
        OR: [{ order_id: orderId }, { quotes: { order_id: orderId } }],
      }),
    };
    const [rows, total] = await this.prisma.$transaction(
      [
        this.prisma.payment_transactions.findMany({
          where,
          orderBy: [{ requested_at: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * limit,
          take: limit,
          include: { quotes: { select: { order_id: true } } },
        }),
        this.prisma.payment_transactions.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const refundable = await this.readRefundable(
      rows.filter(
        (row) =>
          row.transaction_type === 'PAYMENT' &&
          row.status === 'SUCCEEDED' &&
          row.order_id,
      ),
    );
    return {
      page,
      limit,
      total,
      items: rows.map((row) => ({
        ...refundable.get(row.id),
        transactionId: row.id,
        orderId: row.order_id ?? row.quotes?.order_id ?? undefined,
        claimId: row.claim_id ?? undefined,
        quoteId: row.quote_id ?? undefined,
        stage: row.payment_stage,
        transactionType: row.transaction_type,
        amount: row.amount.toNumber(),
        currency: row.currency,
        status: row.status,
        payosOrderCode: row.provider_order_code?.toString(),
        providerReference: row.provider_reference ?? undefined,
        statusBeforeReconcile: text(
          object(row.metadata_json)?.statusBeforeReconcile,
        ),
        statusAfterReconcile: text(
          object(row.metadata_json)?.statusAfterReconcile,
        ),
        requestedAt: row.requested_at.toISOString(),
        completedAt: row.completed_at?.toISOString(),
      })),
    };
  }

  /**
   * Remaining transaction balance and paid allocations per ring for succeeded order payments.
   * Pending and succeeded refunds count; refunds without allocations are applied in allocation
   * ID order. Creating a return refund additionally checks the receipt and the locked quote cap.
   */
  private async readRefundable(
    payments: readonly { id: string; amount: Prisma.Decimal }[],
  ) {
    const result = new Map<
      string,
      {
        refundable: number;
        refundableByRingItem: { ringItemId: string; amount: number }[];
      }
    >();
    if (!payments.length) return result;
    const ids = payments.map(({ id }) => id);
    const [refunds, allocations] = await Promise.all([
      this.prisma.payment_transactions.findMany({
        where: {
          related_transaction_id: { in: ids },
          transaction_type: 'REFUND',
          status: { in: ['PENDING', 'SUCCEEDED'] },
        },
        select: {
          related_transaction_id: true,
          amount: true,
          payment_item_allocations: { select: { allocated_amount: true } },
        },
      }),
      this.prisma.payment_item_allocations.findMany({
        where: {
          payment_transaction_id: { in: ids },
          allocation_kind: 'RING_ITEM',
          original_allocation_id: null,
          ring_item_id: { not: null },
        },
        orderBy: { id: 'asc' },
        include: {
          other_payment_item_allocations: {
            where: {
              payment_transactions: {
                transaction_type: 'REFUND',
                status: { in: ['PENDING', 'SUCCEEDED'] },
              },
            },
            select: { allocated_amount: true },
          },
        },
      }),
    ]);
    for (const payment of payments) {
      const own = refunds.filter(
        (refund) => refund.related_transaction_id === payment.id,
      );
      const remaining = own.reduce(
        (left, refund) => left.minus(refund.amount),
        payment.amount,
      );
      let unattributed = own.reduce((total, refund) => {
        const rest = refund.payment_item_allocations.reduce(
          (left, allocation) => left.minus(allocation.allocated_amount),
          refund.amount,
        );
        return total.plus(Prisma.Decimal.max(0, rest));
      }, new Prisma.Decimal(0));
      const byRing = new Map<string, Prisma.Decimal>();
      for (const source of allocations.filter(
        (allocation) => allocation.payment_transaction_id === payment.id,
      )) {
        const available = Prisma.Decimal.max(
          0,
          source.other_payment_item_allocations.reduce(
            (net, refund) => net.minus(refund.allocated_amount),
            source.allocated_amount,
          ),
        );
        const unknownRefund = Prisma.Decimal.min(available, unattributed);
        unattributed = unattributed.minus(unknownRefund);
        const ringItemId = source.ring_item_id as string;
        byRing.set(
          ringItemId,
          (byRing.get(ringItemId) ?? new Prisma.Decimal(0)).plus(
            available.minus(unknownRefund),
          ),
        );
      }
      result.set(payment.id, {
        refundable: Prisma.Decimal.max(0, remaining).toNumber(),
        refundableByRingItem: [...byRing].map(([ringItemId, amount]) => ({
          ringItemId,
          amount: amount.toNumber(),
        })),
      });
    }
    return result;
  }

  status(claimId: string) {
    return this.prisma.$transaction(async (tx) => {
      const quote = await lockCurrentServiceQuote(tx, claimId);
      const ledger = await readClaimFeeLedger(tx, claimId);
      const refunds = await tx.payment_transactions.findMany({
        where: {
          claim_id: claimId,
          transaction_type: 'REFUND',
          status: { in: ['PENDING', 'SUCCEEDED'] },
        },
        select: {
          status: true,
          payment_stage: true,
          amount: true,
          metadata_json: true,
        },
      });
      const accepted = quote?.status === 'ACCEPTED';
      const hasPendingRefund = refunds.some((row) => row.status === 'PENDING');
      const ringRefunds = refunds.filter(
        (row) => row.payment_stage !== 'SERVICE_FEE',
      );
      const target = ringRefunds
        .map((row) => text(object(row.metadata_json)?.expectedRingRefundTotal))
        .filter((total): total is string => total !== undefined);
      const settled = ringRefunds
        .filter((row) => row.status === 'SUCCEEDED')
        .reduce((sum, row) => sum.plus(row.amount), new Prisma.Decimal(0));
      return {
        quoteId: quote?.id,
        quoteStatus: quote?.status,
        accepted,
        decisionEventId: text(
          object(quote?.quote_items[0]?.metadata_json)?.decisionEventId,
        ),
        paid:
          accepted &&
          !ledger.pending.length &&
          ledger.netCredit.gte(quote.total_amount),
        hasPendingRefund,
        ringRefundSettled:
          !hasPendingRefund &&
          target.length > 0 &&
          target.every((total) => settled.gte(total)),
      };
    });
  }

  async findRefundEvidence(transactionId: string) {
    const row = await this.prisma.payment_transactions.findFirst({
      where: {
        id: transactionId,
        transaction_type: 'REFUND',
      },
      select: { claim_id: true, order_id: true, metadata_json: true },
    });
    if (!row || (!row.claim_id && !this.cancellationId(row))) return undefined;
    const info = object(object(row?.metadata_json)?.settlement);
    if (
      typeof info?.requestId !== 'string' ||
      typeof info.reference !== 'string' ||
      typeof info.key !== 'string' ||
      typeof info.contentType !== 'string'
    )
      return undefined;
    return {
      requestId: info.requestId,
      reference: info.reference,
      key: info.key,
      contentType: info.contentType,
    };
  }

  async findRefund(transactionId: string): Promise<RefundTarget> {
    const row = await this.prisma.payment_transactions.findUnique({
      where: { id: transactionId },
    });
    if (row?.transaction_type === 'REFUND') {
      if (row.claim_id)
        return {
          kind: 'CLAIM',
          claimId: row.claim_id,
          stage: row.payment_stage,
          status: row.status,
        };
      const cancellationId = this.cancellationId(row);
      if (cancellationId) {
        await this.cancellationForRefund(this.prisma, row, cancellationId);
        return { kind: 'ORDER_CANCELLATION', status: row.status };
      }
    }
    throw new NotFoundException('Refund not found');
  }

  recordEvidence(
    transactionId: string,
    requestId: string,
    staffId: string,
    reference: string,
    evidence: StoredRefundEvidence,
    expectedEvidenceRequestId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const { row } = await this.lockRefund(tx, transactionId);
      const metadata = object(row.metadata_json) ?? {};
      const previous = object(metadata.settlement);
      if (previous?.requestId === requestId) {
        if (
          previous.staffId !== staffId ||
          previous.reference !== reference ||
          previous.checksum !== evidence.checksum
        ) {
          throw new ConflictException(
            'Evidence request identifier has already been used',
          );
        }
        return this.settlementView(row, requestId);
      }
      if (row.status !== 'PENDING')
        throw new ConflictException('The refund no longer accepts evidence');
      const previousRequestId =
        typeof previous?.requestId === 'string'
          ? previous.requestId
          : undefined;
      if (previous && previousRequestId !== expectedEvidenceRequestId) {
        throw new ConflictException(
          `EVIDENCE_EXISTS:${previousRequestId ?? ''}`,
        );
      }
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('claim-refund-reference:' || ${reference}, 0))`;
      const matches = await tx.payment_transactions.findFirst({
        where: {
          id: { not: row.id },
          transaction_type: 'REFUND',
          metadata_json: {
            path: ['settlement', 'reference'],
            equals: reference,
          },
        },
        select: { id: true },
      });
      if (matches)
        throw new ConflictException('Bank reference belongs to another refund');
      await tx.payment_transactions.update({
        where: { id: row.id },
        data: {
          metadata_json: {
            ...metadata,
            ...(previous
              ? {
                  settlementHistory: [
                    ...(Array.isArray(metadata.settlementHistory)
                      ? (metadata.settlementHistory as Prisma.InputJsonValue[])
                      : []),
                    previous as Prisma.InputJsonValue,
                  ],
                }
              : {}),
            settlement: {
              ...evidence,
              method: 'BANK_TRANSFER',
              requestId,
              staffId,
              reference,
              recordedAt: new Date().toISOString(),
            },
          },
        },
      });
      return this.settlementView(row, requestId);
    });
  }

  confirm(transactionId: string, expectedId: string, managerId: string) {
    return this.prisma.$transaction(async (tx) => {
      const { row, cancellation } = await this.lockRefund(tx, transactionId);
      const metadata = object(row.metadata_json) ?? {};
      const evidence = object(metadata.settlement);
      if (
        !evidence ||
        evidence.requestId !== expectedId ||
        typeof evidence.staffId !== 'string' ||
        typeof evidence.reference !== 'string' ||
        typeof evidence.key !== 'string' ||
        evidence.staffId === managerId
      ) {
        throw new ConflictException(
          'A different manager must confirm the current evidence',
        );
      }
      if (row.status === 'SUCCEEDED')
        return this.settlementView(row, expectedId);
      if (row.status !== 'PENDING')
        throw new ConflictException(
          'The refund no longer accepts confirmation',
        );
      const now = new Date();
      const updated = await tx.payment_transactions.update({
        where: { id: row.id },
        data: {
          status: 'SUCCEEDED',
          completed_at: now,
          metadata_json: {
            ...metadata,
            settlement: {
              ...evidence,
              managerId,
              confirmedAt: now.toISOString(),
            },
          },
        },
      });
      if (cancellation) {
        await tx.order_cancellation_requests.update({
          where: { id: cancellation.id },
          data: { status: 'CANCELLED' },
        });
        await tx.orders.update({
          where: { id: cancellation.order_id },
          data: {
            status: 'CANCELLED',
            cancelled_at: now,
            cancellation_reason: cancellation.decision_reason,
          },
        });
      }
      return this.settlementView(updated, expectedId);
    });
  }

  private cancellationId(row: {
    claim_id: string | null;
    order_id: string | null;
    metadata_json: Prisma.JsonValue;
  }) {
    return row.order_id && !row.claim_id
      ? text(object(row.metadata_json)?.orderCancellationRequestId)
      : undefined;
  }

  private async cancellationForRefund(
    tx: Prisma.TransactionClient,
    row: { order_id: string | null; amount: Prisma.Decimal; status: string },
    cancellationId: string,
  ) {
    if (!row.order_id)
      throw new NotFoundException('Cancellation refund not found');
    const cancellation = await tx.order_cancellation_requests.findFirst({
      where: { id: cancellationId, order_id: row.order_id },
    });
    if (!cancellation)
      throw new NotFoundException('Cancellation refund not found');
    if (
      !cancellation.refund_amount?.eq(row.amount) ||
      cancellation.status !==
        (row.status === 'SUCCEEDED' ? 'CANCELLED' : 'REFUND_PENDING')
    )
      throw new ConflictException(
        'Cancellation no longer matches the approved refund',
      );
    return cancellation;
  }

  private async lockRefund(tx: Prisma.TransactionClient, id: string) {
    const source = await tx.payment_transactions.findUnique({ where: { id } });
    if (source?.transaction_type !== 'REFUND')
      throw new NotFoundException('Refund not found');
    const cancellationId = this.cancellationId(source);
    if (cancellationId && source.order_id) {
      await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${source.order_id}::uuid FOR UPDATE`;
    }
    await tx.$queryRaw`SELECT id FROM ordering.payment_transactions WHERE id = ${id}::uuid FOR UPDATE`;
    const row = await tx.payment_transactions.findUniqueOrThrow({
      where: { id },
    });
    if (
      row.transaction_type !== 'REFUND' ||
      (!row.claim_id && !cancellationId) ||
      this.cancellationId(row) !== cancellationId ||
      source.order_id !== row.order_id
    )
      throw new NotFoundException('Refund not found');
    const cancellation = cancellationId
      ? await this.cancellationForRefund(tx, row, cancellationId)
      : undefined;
    return { row, cancellation };
  }

  private settlementView(
    row: { id: string; status: string; completed_at: Date | null },
    evidenceRequestId: string,
  ): RefundSettlementResponse {
    return {
      refundTransactionId: row.id,
      status: row.status,
      evidenceRequestId,
      confirmedAt: row.completed_at?.toISOString(),
    };
  }
}
