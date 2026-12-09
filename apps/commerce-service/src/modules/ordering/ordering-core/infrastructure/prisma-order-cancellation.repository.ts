import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  CancellationProductionSnapshot,
  CancellationSuggestedCost,
  OrderCancellationSummary,
} from '@app/contracts';
import {
  Prisma,
  type order_cancellation_requests,
} from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import { releaseCertifiedGemstoneAssignments } from '../../../inventory/inventory-core/infrastructure/prisma-certified-gemstone-allocations';
import { releaseOrderStockLotAllocations } from '../../../inventory/inventory-core/infrastructure/prisma-stock-lot-allocations';
import { readSuggestedCost } from './cancellation-suggested-cost';
import type {
  CancellationDecision,
  OrderCancellationRepository,
} from '../application/order-cancellation.repository';

const OPEN = ['REQUESTED', 'PROCESSING', 'REFUND_PENDING'];

export function orderCancellationSummary(
  row: order_cancellation_requests,
  orderStatus: string,
): OrderCancellationSummary {
  const requested = row.requested_snapshot;
  const decision = row.decision_snapshot;
  return {
    requestId: row.id,
    status: row.status,
    orderStatus,
    requestedAt: row.requested_at.toISOString(),
    reason: row.reason,
    requestedStage: readText(requested, 'stage'),
    decisionStage: readText(decision, 'stage'),
    decisionReason: row.decision_reason ?? undefined,
    decidedAt: row.decided_at?.toISOString(),
    paymentCredit: row.payment_credit?.toNumber(),
    deductionAmount: row.deduction_amount?.toNumber(),
    refundAmount: row.refund_amount?.toNumber(),
  };
}

export function cancellationStep(status: string): string {
  switch (status) {
    case 'REQUESTED':
      return 'AWAITING_DECISION';
    case 'PROCESSING':
      return 'STOPPING_PRODUCTION';
    case 'REFUND_PENDING':
      return 'AWAITING_REFUND';
    default:
      return 'DONE';
  }
}

function notStartedAttempts(snapshot: Prisma.JsonValue): string[] {
  const works = readObject(snapshot, 'workOrders');
  if (!Array.isArray(works)) return [];
  return works.flatMap((work) =>
    work &&
    typeof work === 'object' &&
    !Array.isArray(work) &&
    work.started === false &&
    typeof work.attemptId === 'string'
      ? [work.attemptId]
      : [],
  );
}

function suggestedJson(
  value: CancellationSuggestedCost,
): Prisma.InputJsonObject {
  return {
    amount: value.amount,
    currency: value.currency,
    items: value.items.map((item) => ({ ...item })),
    ...(value.note && { note: value.note }),
  };
}

function isSuggestedCost(
  value: Prisma.JsonValue,
): value is Prisma.JsonObject & CancellationSuggestedCost {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    typeof value.amount === 'number' &&
    typeof value.currency === 'string' &&
    Array.isArray(value.items)
  );
}

function readObject(value: Prisma.JsonValue, field: string): Prisma.JsonValue {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value[field] ?? null;
}

function readText(value: Prisma.JsonValue, field: string): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    return undefined;
  const item = value[field];
  return typeof item === 'string' ? item : undefined;
}

@Injectable()
export class PrismaOrderCancellationRepository implements OrderCancellationRepository {
  constructor(private readonly prisma: PrismaService) {}

  saveRequest(
    orderId: string,
    customerIdentityId: string,
    reason: string,
    snapshot: CancellationProductionSnapshot,
    unclaimedRequestId?: string,
    refundDestinationPaymentId?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrder(tx, orderId);
      if (order.owner_customer_identity_id !== customerIdentityId)
        throw new NotFoundException('Order not found');
      const existing = await tx.order_cancellation_requests.findFirst({
        where: { order_id: orderId, status: { in: OPEN } },
        orderBy: { requested_at: 'desc' },
      });
      if (existing && unclaimedRequestId && existing.id !== unclaimedRequestId)
        throw new ConflictException(
          'CANCELLATION_REQUEST_OPEN: decide the open cancellation request first',
        );
      if (existing) return orderCancellationSummary(existing, order.status);
      const ringItems = await tx.ring_items.findMany({
        where: { order_id: order.id },
        select: {
          ring_item_versions_ring_items_current_version_idToring_item_versions:
            { select: { personalization_package: true } },
        },
      });
      if (
        !ringItems.length ||
        ringItems.some(
          (ring) =>
            ring
              .ring_item_versions_ring_items_current_version_idToring_item_versions
              ?.personalization_package !== 'NONE',
        )
      )
        throw new ConflictException(
          'Post-lock cancellation is governed by the All-NONE policy',
        );
      const confirmationId = await this.confirmationId(
        tx,
        order.id,
        order.status,
      );
      if (confirmationId !== snapshot.finalConfirmationId)
        throw new ConflictException(
          'The Production Lock does not match the order',
        );
      const row = await tx.order_cancellation_requests.create({
        data: {
          ...(unclaimedRequestId && { id: unclaimedRequestId }),
          order_id: order.id,
          requester_customer_identity_id: customerIdentityId,
          reason,
          refund_destination_payment_id: refundDestinationPaymentId,
          requested_snapshot: {
            ...(unclaimedRequestId && { source: 'UNCLAIMED_CASE' }),
            orderStatus: order.status,
            stage: snapshot.stage,
            lockId: snapshot.lockId,
            finalConfirmationId: snapshot.finalConfirmationId,
            workOrders: snapshot.workOrders?.map((w) => ({ ...w })),
          },
        },
      });
      return orderCancellationSummary(row, order.status);
    });
  }

  async findUnclaimedContext(orderId: string, requestId: string) {
    const order = await this.prisma.orders.findUnique({
      where: { id: orderId },
      select: { owner_customer_identity_id: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    const row = await this.prisma.order_cancellation_requests.findUnique({
      where: { id: requestId },
      select: { order_id: true, requested_snapshot: true },
    });
    if (
      row &&
      (row.order_id !== orderId ||
        readText(row.requested_snapshot, 'source') !== 'UNCLAIMED_CASE')
    )
      throw new ConflictException(
        'UNCLAIMED_REQUEST_ID_IN_USE: the request id belongs to another request',
      );
    return {
      ownerCustomerIdentityId: order.owner_customer_identity_id,
      requestExists: Boolean(row),
    };
  }

  begin(input: CancellationDecision) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrder(tx, input.orderId);
      const row = await this.findRequest(tx, input);
      if (row.status !== 'REQUESTED') {
        // G07: the continuation is keyed on the request id, not on the approver. A repeat of the
        // stored decision, by any Manager, resumes with the stored decision (its approver, reason
        // and cost), so a request stuck after approval can be taken over.
        if ((row.status === 'REJECTED') !== (input.decision === 'REJECT'))
          throw new ConflictException(
            'Cancellation request already has a different decision',
          );
        const stored = this.storedDecision(row, input);
        if (row.status !== 'PROCESSING') {
          if (row.status === 'REFUND_PENDING' && row.refund_amount?.gt(0)) {
            await this.reserveRefund(
              tx,
              row.id,
              row.order_id,
              row.refund_amount,
              stored.managerId,
            );
          }
          return { done: orderCancellationSummary(row, order.status) };
        }
        const finalConfirmationId = readText(
          row.decision_snapshot,
          'finalConfirmationId',
        );
        if (!finalConfirmationId)
          throw new ConflictException(
            'Cancellation proof reference is missing',
          );
        return { finalConfirmationId, input: stored };
      }
      const finalConfirmationId = await this.confirmationId(
        tx,
        order.id,
        order.status,
      );
      if (input.decision === 'APPROVE')
        await this.assertNoOpenPayment(tx, order.id);
      // Audit: the suggestion at decision time is stored next to the approved cost.
      const suggested =
        input.decision === 'APPROVE'
          ? await readSuggestedCost(
              tx,
              order.id,
              notStartedAttempts(row.requested_snapshot),
            )
          : undefined;
      const updated = await tx.order_cancellation_requests.update({
        where: { id: row.id },
        data: {
          status: input.decision === 'APPROVE' ? 'PROCESSING' : 'REJECTED',
          decided_by_user_id: input.managerId,
          decided_at: new Date(),
          decision_reason: input.reason,
          approved_cost: input.approvedCost,
          cost_evidence: input.costEvidence,
          decision_snapshot: {
            orderStatus: order.status,
            finalConfirmationId,
            ...(suggested && { suggestedCost: suggestedJson(suggested) }),
          },
        },
      });
      return input.decision === 'APPROVE'
        ? { finalConfirmationId, input }
        : { done: orderCancellationSummary(updated, order.status) };
    });
  }

  async read(orderId: string, requestId: string) {
    const row = await this.prisma.order_cancellation_requests.findFirst({
      where: { id: requestId, order_id: orderId },
      include: { order: { select: { status: true } } },
    });
    if (!row) throw new NotFoundException('Cancellation request not found');
    const error = readObject(row.decision_snapshot, 'lastError');
    const stored = readObject(row.decision_snapshot, 'suggestedCost');
    const suggested =
      (isSuggestedCost(stored) ? stored : undefined) ??
      (row.status === 'REQUESTED'
        ? await readSuggestedCost(
            this.prisma,
            orderId,
            notStartedAttempts(row.requested_snapshot),
          )
        : undefined);
    return {
      ...(suggested && {
        suggestedCost: suggested.amount,
        suggestedCostCurrency: suggested.currency,
        suggestedCostItems: suggested.items,
        ...(suggested.note && { suggestedCostNote: suggested.note }),
      }),
      summary: orderCancellationSummary(row, row.order.status),
      step: cancellationStep(row.status),
      approvedCost: row.approved_cost?.toNumber(),
      lastError: readText(error, 'message'),
      lastErrorAt: readText(error, 'at'),
    };
  }

  async recordFailure(input: CancellationDecision, message: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, input.orderId);
      const row = await this.findRequest(tx, input);
      if (row.status !== 'PROCESSING') return;
      const snapshot =
        row.decision_snapshot &&
        typeof row.decision_snapshot === 'object' &&
        !Array.isArray(row.decision_snapshot)
          ? row.decision_snapshot
          : {};
      await tx.order_cancellation_requests.update({
        where: { id: row.id },
        data: {
          decision_snapshot: {
            ...snapshot,
            lastError: {
              message: message.slice(0, 500),
              at: new Date().toISOString(),
            },
          },
        },
      });
    });
  }

  finish(input: CancellationDecision, proof: CancellationProductionSnapshot) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrder(tx, input.orderId);
      const row = await this.findRequest(tx, input);
      if (!this.sameDecision(row, input))
        throw new ConflictException(
          'Cancellation request already has a different decision',
        );
      if (row.status !== 'PROCESSING')
        return orderCancellationSummary(row, order.status);
      const confirmationId = await this.confirmationId(
        tx,
        order.id,
        order.status,
      );
      if (
        proof.finalConfirmationId !== confirmationId ||
        proof.lockId !== readText(row.requested_snapshot, 'lockId')
      )
        throw new ConflictException(
          'The Operations proof does not match the Production Lock',
        );
      await this.assertNoOpenPayment(tx, order.id);
      const payments = await tx.payment_transactions.findMany({
        where: { order_id: order.id, claim_id: null, status: 'SUCCEEDED' },
        select: { amount: true, transaction_type: true },
      });
      const credit = Prisma.Decimal.max(
        0,
        payments.reduce(
          (total, payment) =>
            payment.transaction_type === 'REFUND'
              ? total.minus(payment.amount)
              : total.plus(payment.amount),
          new Prisma.Decimal(0),
        ),
      );
      const deduction = Prisma.Decimal.min(credit, row.approved_cost ?? 0);
      const refund = credit.minus(deduction);
      const items = await tx.ring_items.findMany({
        where: { order_id: order.id },
        select: { id: true },
      });
      const ids = items.map(({ id }) => id);
      const where = { ring_item_id: { in: ids } };
      const before = await tx.allocations.findMany({
        where,
        select: { id: true, status: true },
      });
      const unusedAttempts = (proof.workOrders ?? [])
        .filter((work) => !work.started)
        .map((work) => work.attemptId);
      await releaseCertifiedGemstoneAssignments(
        tx,
        ids,
        ['HOLD', 'RESERVED'],
        'Order cancellation approved',
        unusedAttempts,
      );
      await releaseOrderStockLotAllocations(tx, ids, unusedAttempts);
      const after = await tx.allocations.findMany({
        where,
        select: { id: true, status: true },
      });
      // Final suggestion from the Operations proof (which attempts really did not start).
      const suggested = await readSuggestedCost(
        tx,
        order.id,
        proof.workOrders
          ?.filter((work) => !work.started)
          .map((w) => w.attemptId) ?? [],
      );
      const status = refund.isZero() ? 'CANCELLED' : 'REFUND_PENDING';
      if (refund.gt(0)) {
        await this.reserveRefund(
          tx,
          row.id,
          row.order_id,
          refund,
          input.managerId,
        );
      }
      if (status === 'CANCELLED')
        await tx.orders.update({
          where: { id: order.id },
          data: {
            status,
            cancelled_at: new Date(),
            cancellation_reason: input.reason,
          },
        });
      const updated = await tx.order_cancellation_requests.update({
        where: { id: row.id },
        data: {
          status,
          payment_credit: credit,
          deduction_amount: deduction,
          refund_amount: refund,
          decision_snapshot: {
            orderStatus: order.status,
            stage: proof.stage,
            finalConfirmationId: proof.finalConfirmationId,
            workOrders: proof.workOrders?.map((w) => ({ ...w })),
            suggestedCost: suggestedJson(suggested),
            inventoryBefore: before,
            inventoryAfter: after,
          },
        },
      });
      return orderCancellationSummary(
        updated,
        status === 'CANCELLED' ? status : order.status,
      );
    });
  }

  private async reserveRefund(
    tx: Prisma.TransactionClient,
    requestId: string,
    orderId: string,
    amount: Prisma.Decimal,
    managerId: string,
  ) {
    const ledger = await tx.payment_transactions.findMany({
      where: {
        order_id: orderId,
        claim_id: null,
        status: { in: ['PENDING', 'SUCCEEDED'] },
      },
      orderBy: [{ requested_at: 'asc' }, { id: 'asc' }],
    });
    const refunds = ledger.filter((row) => row.transaction_type === 'REFUND');
    if (
      refunds.some(
        (row) =>
          readText(row.metadata_json, 'orderCancellationRequestId') ===
          requestId,
      )
    )
      return;
    const payments = ledger.filter(
      (row) => row.transaction_type === 'PAYMENT' && row.status === 'SUCCEEDED',
    );
    const availableBalance = payments
      .reduce((total, row) => total.plus(row.amount), new Prisma.Decimal(0))
      .minus(
        refunds.reduce(
          (total, row) => total.plus(row.amount),
          new Prisma.Decimal(0),
        ),
      );
    if (availableBalance.lt(amount))
      throw new ConflictException(
        'Refund exceeds the remaining order payment credit',
      );
    let outstanding = amount;
    const sourcePayments: { transactionId: string; amount: string }[] = [];
    for (const payment of payments) {
      if (!outstanding.gt(0)) break;
      const reserved = refunds
        .filter((row) => row.related_transaction_id === payment.id)
        .reduce((total, row) => total.plus(row.amount), new Prisma.Decimal(0));
      const available = Prisma.Decimal.min(
        outstanding,
        payment.amount.minus(reserved),
      );
      if (!available.gt(0)) continue;
      sourcePayments.push({
        transactionId: payment.id,
        amount: available.toString(),
      });
      outstanding = outstanding.minus(available);
    }
    const original = payments.find(
      (payment) => payment.id === sourcePayments[0]?.transactionId,
    );
    if (outstanding.gt(0) || !original)
      throw new ConflictException(
        'Refund cannot be traced to settled order payments',
      );
    await tx.payment_transactions.create({
      data: {
        order_id: orderId,
        quote_id: original.quote_id,
        related_transaction_id:
          sourcePayments.length === 1 ? original.id : undefined,
        payment_stage: original.payment_stage,
        transaction_type: 'REFUND',
        payment_method: original.payment_method,
        recorded_by_user_id: managerId,
        amount,
        currency: original.currency,
        status: 'PENDING',
        metadata_json: {
          orderCancellationRequestId: requestId,
          sourcePayments,
        },
      },
    });
  }

  async releaseDecision(input: CancellationDecision): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, input.orderId);
      const row = await this.findRequest(tx, input);
      if (row.status !== 'PROCESSING' || !this.sameDecision(row, input)) return;
      await tx.order_cancellation_requests.update({
        where: { id: row.id },
        data: {
          status: 'REQUESTED',
          decided_by_user_id: null,
          decided_at: null,
          decision_reason: null,
          approved_cost: null,
          cost_evidence: null,
          decision_snapshot: {
            handoverAlreadyRecorded: true,
            previousManagerId: input.managerId,
          },
        },
      });
    });
  }

  private async lockOrder(tx: Prisma.TransactionClient, orderId: string) {
    await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const order = await tx.orders.findUnique({
      where: { id: orderId },
      select: { id: true, status: true, owner_customer_identity_id: true },
    });
    if (!order) throw new NotFoundException('Order not found');
    return order;
  }

  private async confirmationId(
    tx: Prisma.TransactionClient,
    orderId: string,
    orderStatus: string,
  ) {
    if (
      ![
        'PRODUCTION_AUTHORIZED',
        'IN_PRODUCTION',
        'READY_FOR_HANDOVER',
      ].includes(orderStatus)
    )
      throw new ConflictException(
        'Order cannot be cancelled after Production Lock at its current status',
      );
    const confirmation = await tx.final_confirmations.findFirst({
      where: { order_id: orderId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!confirmation)
      throw new ConflictException('Order has no active Final Confirmation');
    return confirmation.id;
  }

  private async assertNoOpenPayment(
    tx: Prisma.TransactionClient,
    orderId: string,
  ) {
    if (
      await tx.payment_transactions.findFirst({
        where: { order_id: orderId, status: 'PENDING' },
        select: { id: true },
      })
    )
      throw new ConflictException(
        'Verify the pending PayOS link before cancelling',
      );
  }

  private async findRequest(
    tx: Prisma.TransactionClient,
    input: CancellationDecision,
  ) {
    const row = await tx.order_cancellation_requests.findFirst({
      where: { id: input.requestId, order_id: input.orderId },
    });
    if (!row) throw new NotFoundException('Cancellation request not found');
    return row;
  }

  /** The decision as stored on the row: its approver, reason and cost, whoever repeats it. */
  private storedDecision(
    row: order_cancellation_requests,
    input: CancellationDecision,
  ): CancellationDecision {
    return {
      orderId: row.order_id,
      requestId: row.id,
      managerId: row.decided_by_user_id ?? input.managerId,
      decision: input.decision,
      reason: row.decision_reason ?? input.reason,
      approvedCost: row.approved_cost?.toNumber(),
      costEvidence: row.cost_evidence ?? undefined,
    };
  }

  private sameDecision(
    row: order_cancellation_requests,
    input: CancellationDecision,
  ): boolean {
    return (
      row.decided_by_user_id === input.managerId &&
      row.decision_reason === input.reason &&
      (row.status === 'REJECTED') === (input.decision === 'REJECT') &&
      row.approved_cost?.toNumber() === input.approvedCost &&
      (row.cost_evidence ?? undefined) === input.costEvidence
    );
  }
}
