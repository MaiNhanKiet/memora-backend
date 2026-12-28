import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../../../generated/legacy/client';
import { LegacyPrismaService } from '../../../../persistence/legacy-prisma/legacy-prisma.service';
import {
  FINAL_PAYMENT_CREDIT_STAGES,
  finalPaymentTransactions,
  isFinalPaymentSatisfied,
  resolvePaymentCredit,
} from '../application/ordering-state';
import type {
  IssuedSalesDocument,
  SalesDocumentJob,
  SalesDocumentSnapshot,
  SalesDocumentsRepository,
  SalesInvoiceSnapshot,
  SalesReceiptSnapshot,
} from '../application/sales-documents.repository';
import {
  ORDER_WITH_RELATIONS_INCLUDE,
  toOrderDetailRecord,
  toPaymentTransactionRecord,
} from './prisma-ordering.mappers';

export const SALES_DOCUMENTS_CHANNEL = 'commerce_sales_documents';

type Transaction = Prisma.TransactionClient;
type JobTarget = Pick<SalesDocumentJob, 'orderId' | 'transactionId'>;

export async function getConfirmedSalesVersions(
  tx: Transaction,
  order: {
    id: string;
    owner_customer_identity_id: string;
    current_quote_id: string | null;
    ring_items: readonly { id: string; current_version_id: string | null }[];
  },
) {
  if (!order.current_quote_id) return undefined;
  const confirmation = await tx.final_confirmations.findFirst({
    where: {
      order_id: order.id,
      status: 'ACTIVE',
      quote_id: order.current_quote_id,
      confirmed_by_customer_identity_id: order.owner_customer_identity_id,
    },
    select: {
      id: true,
      final_confirmation_items: {
        select: { ring_item_id: true, ring_item_version_id: true },
      },
    },
  });
  if (
    !confirmation ||
    order.ring_items.length < 1 ||
    order.ring_items.length > 2
  ) {
    return undefined;
  }
  const versions = new Map(
    confirmation.final_confirmation_items.map((item) => [
      item.ring_item_id,
      item.ring_item_version_id,
    ]),
  );
  const items = order.ring_items.flatMap(({ id, current_version_id }) =>
    current_version_id && versions.get(id) === current_version_id
      ? [{ ringItemId: id, ringItemVersionId: current_version_id }]
      : [],
  );
  if (
    items.length === versions.size &&
    items.length === order.ring_items.length
  ) {
    return { id: confirmation.id, items };
  }
}

type ReceiptEligibility = {
  order_id: string | null;
  claim_id: string | null;
  provider: string | null;
  payment_method: string;
  transaction_type: string;
  payment_stage: string;
  status: string;
  amount: { gt(value: number): boolean };
};

function isEligibleReceipt<T extends ReceiptEligibility>(
  payment: T,
): payment is T & { order_id: string } {
  return (
    Boolean(payment.order_id) &&
    payment.claim_id === null &&
    ((payment.provider === 'PAYOS' && payment.payment_method === 'PAYOS') ||
      // G10.2: Store cash has no provider and gets the same receipt and invoice.
      (payment.provider === null && payment.payment_method === 'STORE_CASH')) &&
    payment.transaction_type === 'PAYMENT' &&
    payment.status === 'SUCCEEDED' &&
    payment.amount.gt(0) &&
    FINAL_PAYMENT_CREDIT_STAGES.has(payment.payment_stage)
  );
}

export async function enqueueSalesPaymentDocuments(
  tx: Transaction,
  payment: ReceiptEligibility & { id: string },
): Promise<void> {
  if (!isEligibleReceipt(payment)) return;
  await tx.$executeRaw`
    INSERT INTO ordering.sales_document_jobs (document_kind, order_id, transaction_id)
    VALUES ('RECEIPT', ${payment.order_id}::uuid, ${payment.id}::uuid)
    ON CONFLICT (transaction_id) DO NOTHING
  `;
  await enqueueSalesInvoice(tx, payment.order_id);
  await tx.$queryRaw`SELECT pg_notify(${SALES_DOCUMENTS_CHANNEL}, '')::text`;
}

export async function enqueueSalesInvoice(
  tx: Transaction,
  orderId: string,
): Promise<void> {
  if (!(await readInvoiceSnapshot(tx, orderId))) return;
  await tx.$executeRaw`
    INSERT INTO ordering.sales_document_jobs (document_kind, order_id)
    VALUES ('INVOICE', ${orderId}::uuid)
    ON CONFLICT DO NOTHING
  `;
  await tx.$queryRaw`SELECT pg_notify(${SALES_DOCUMENTS_CHANNEL}, '')::text`;
}

function receiptNumber(transactionId: string): string {
  return `REC-${transactionId.toUpperCase()}`;
}

async function readReceiptSnapshot(
  tx: Transaction,
  orderId: string,
  transactionId: string,
): Promise<SalesReceiptSnapshot | undefined> {
  const payment = await tx.payment_transactions.findUnique({
    where: { id: transactionId, order_id: orderId },
    include: { orders: { select: { order_no: true, recipient_name: true } } },
  });
  if (!payment || !payment.orders || !isEligibleReceipt(payment))
    return undefined;
  return {
    kind: 'RECEIPT',
    data: {
      receiptNo: receiptNumber(payment.id),
      transactionId: payment.id,
      orderId,
      orderNo: payment.orders.order_no,
      paymentStage: payment.payment_stage,
      amount: Number(payment.amount),
      currency: payment.currency.trim(),
      paymentMethod: payment.payment_method,
      completedAt: (payment.completed_at ?? payment.requested_at).toISOString(),
      recipientName: payment.orders.recipient_name ?? '',
    },
    providerReference:
      payment.provider_reference ??
      payment.provider_transaction_id ??
      payment.provider_order_code?.toString(),
  };
}

async function readInvoiceSnapshot(
  tx: Transaction,
  orderId: string,
): Promise<SalesInvoiceSnapshot | undefined> {
  const order = await tx.orders.findUnique({
    where: { id: orderId },
    include: {
      ...ORDER_WITH_RELATIONS_INCLUDE,
      quotes_orders_current_quote_idToquotes: {
        include: {
          quote_items: { orderBy: [{ created_at: 'asc' }, { id: 'asc' }] },
        },
      },
      payment_transactions: {
        where: { status: 'SUCCEEDED' },
        orderBy: [{ completed_at: 'asc' }, { id: 'asc' }],
      },
    },
  });
  const quote = order?.quotes_orders_current_quote_idToquotes;
  if (
    !order ||
    order.status !== 'READY_FOR_HANDOVER' ||
    order.invoice_issued_at ||
    !quote
  ) {
    return undefined;
  }
  const orderDetails = toOrderDetailRecord(order);
  const payments = order.payment_transactions.map((row) =>
    toPaymentTransactionRecord(row),
  );
  if (!isFinalPaymentSatisfied(orderDetails, payments)) return undefined;
  const confirmed = await getConfirmedSalesVersions(tx, order);
  if (!confirmed) return undefined;

  const currency = quote.currency.trim();
  const quoteKey = { id: quote.id, currency };
  const totalAmount = Number(quote.total_amount);
  const eligiblePayments = finalPaymentTransactions(orderDetails, payments);
  const eligiblePaymentIds = new Set(eligiblePayments.map(({ id }) => id));
  const totalPaidAmount = resolvePaymentCredit(
    eligiblePayments,
    quoteKey,
    FINAL_PAYMENT_CREDIT_STAGES,
    false,
  );
  return {
    kind: 'INVOICE',
    quoteId: quote.id,
    finalConfirmationId: confirmed.id,
    subtotal: Number(quote.subtotal_amount),
    deliveryFee: Number(quote.delivery_amount),
    adjustment: Number(quote.adjustment_amount),
    data: {
      invoiceNo: `INV-${order.order_no}`,
      orderId,
      orderNo: order.order_no,
      totalAmount,
      totalPaidAmount,
      remainingAmount: Math.max(0, Math.round(totalAmount) - totalPaidAmount),
      currency,
      recipientName: order.recipient_name ?? '',
      recipientPhone: order.recipient_phone ?? undefined,
      deliveryAddressJson: order.delivery_address_json
        ? JSON.stringify(order.delivery_address_json)
        : undefined,
      items: quote.quote_items.map((item) => ({
        componentType: item.component_type,
        description: item.description ?? '',
        quantity: Number(item.quantity),
        unitAmount: Number(item.unit_amount),
        lineAmount: Number(item.line_amount),
      })),
      paymentTransactions: order.payment_transactions
        .filter(
          (payment) =>
            payment.transaction_type === 'PAYMENT' &&
            eligiblePaymentIds.has(payment.id) &&
            payment.currency.trim() === currency &&
            FINAL_PAYMENT_CREDIT_STAGES.has(payment.payment_stage),
        )
        .map((payment) => ({
          paymentStage: payment.payment_stage,
          amount: Number(payment.amount),
          completedAt: (
            payment.completed_at ?? payment.requested_at
          ).toISOString(),
          receiptNo: isEligibleReceipt(payment)
            ? receiptNumber(payment.id)
            : undefined,
        })),
    },
  };
}

function readSnapshot(tx: Transaction, job: JobTarget) {
  return job.transactionId
    ? readReceiptSnapshot(tx, job.orderId, job.transactionId)
    : readInvoiceSnapshot(tx, job.orderId);
}

function toSnapshotJson(
  snapshot: SalesDocumentSnapshot,
): Prisma.InputJsonObject {
  if (snapshot.kind === 'RECEIPT') return snapshot;
  return {
    ...snapshot,
    data: {
      ...snapshot.data,
      items: snapshot.data.items.map((item) => ({ ...item })),
      paymentTransactions: snapshot.data.paymentTransactions.map((payment) => ({
        ...payment,
      })),
    },
  };
}

function toIssuedDocument<K extends SalesDocumentSnapshot['kind']>(
  kind: K,
  row:
    | { published_at: Date | null; snapshot: Prisma.JsonValue }
    | null
    | undefined,
  assetKey: string | null | undefined,
):
  IssuedSalesDocument<Extract<SalesDocumentSnapshot, { kind: K }>> | undefined {
  const snapshot = row?.snapshot;
  if (
    !row?.published_at ||
    !assetKey ||
    !snapshot ||
    typeof snapshot !== 'object' ||
    Array.isArray(snapshot) ||
    snapshot.kind !== kind ||
    !snapshot.data
  ) {
    return undefined;
  }
  // The versioned shape is written only together with published_at by publish().
  return {
    snapshot: snapshot as Extract<SalesDocumentSnapshot, { kind: K }>,
    assetKey,
    issuedAt: row.published_at,
  };
}

@Injectable()
export class PrismaSalesDocumentsRepository implements SalesDocumentsRepository {
  constructor(private readonly prisma: LegacyPrismaService) {}

  async claim(): Promise<SalesDocumentJob | undefined> {
    const leaseId = randomUUID();
    const [row] = await this.prisma.$queryRaw<
      Array<{
        id: string;
        orderId: string;
        transactionId: string | null;
        previousLeaseId: string | null;
        attemptCount: number;
      }>
    >`
      WITH due AS (
        SELECT id, lease_id FROM ordering.sales_document_jobs
        WHERE published_at IS NULL AND run_at <= now()
        ORDER BY run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
      )
      UPDATE ordering.sales_document_jobs AS job SET
        lease_id = ${leaseId}::uuid, run_at = now() + interval '2 minutes',
        attempt_count = job.attempt_count + 1
      FROM due WHERE job.id = due.id
      RETURNING job.id, job.order_id AS "orderId", job.transaction_id AS "transactionId",
        job.attempt_count AS "attemptCount", due.lease_id AS "previousLeaseId"
    `;
    if (row)
      return {
        ...row,
        transactionId: row.transactionId ?? undefined,
        previousLeaseId: row.previousLeaseId ?? undefined,
        leaseId,
      };
  }

  async nextRunAt(): Promise<Date | undefined> {
    const row = await this.prisma.sales_document_jobs.findFirst({
      where: { published_at: null },
      orderBy: { run_at: 'asc' },
      select: { run_at: true },
    });
    return row?.run_at;
  }

  prepare(job: SalesDocumentJob): Promise<SalesDocumentSnapshot | undefined> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await this.lockJob(tx, job))) return undefined;
      const snapshot = await readSnapshot(tx, job);
      if (!snapshot)
        await tx.sales_document_jobs.delete({ where: { id: job.id } });
      return snapshot;
    });
  }

  publish(
    job: SalesDocumentJob,
    snapshot: SalesDocumentSnapshot,
    assetKey: string,
    issuedAt: Date,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      if (!(await this.lockJob(tx, job))) return false;
      const current = await readSnapshot(tx, job);
      if (!current) {
        await tx.sales_document_jobs.delete({ where: { id: job.id } });
        return false;
      }
      if (!isDeepStrictEqual(current, snapshot)) {
        await tx.sales_document_jobs.update({
          where: { id: job.id },
          data: { lease_id: null, run_at: new Date() },
        });
        return false;
      }

      if (snapshot.kind === 'RECEIPT') {
        await tx.payment_transactions.update({
          where: { id: snapshot.data.transactionId },
          data: {
            receipt_no: snapshot.data.receiptNo,
            receipt_asset_key: assetKey,
            receipt_issued_at: issuedAt,
          },
        });
      } else {
        await tx.orders.update({
          where: { id: job.orderId },
          data: {
            invoice_no: snapshot.data.invoiceNo,
            invoice_asset_key: assetKey,
            invoice_issued_at: issuedAt,
          },
        });
      }
      await tx.sales_document_jobs.update({
        where: { id: job.id },
        data: {
          published_at: issuedAt,
          lease_id: null,
          snapshot: toSnapshotJson(snapshot),
        },
      });
      return true;
    });
  }

  async retry(job: SalesDocumentJob, runAt: Date): Promise<void> {
    await this.prisma.sales_document_jobs.updateMany({
      where: { id: job.id, lease_id: job.leaseId, published_at: null },
      data: { lease_id: null, run_at: runAt },
    });
  }

  async findReceipt(orderId: string, transactionId: string) {
    const row = await this.prisma.payment_transactions.findUnique({
      where: { id: transactionId, order_id: orderId },
      select: {
        receipt_asset_key: true,
        sales_document_job: { select: { published_at: true, snapshot: true } },
      },
    });
    return toIssuedDocument(
      'RECEIPT',
      row?.sales_document_job,
      row?.receipt_asset_key,
    );
  }

  async findInvoice(orderId: string) {
    const row = await this.prisma.sales_document_jobs.findFirst({
      where: {
        order_id: orderId,
        document_kind: 'INVOICE',
        published_at: { not: null },
      },
      select: {
        published_at: true,
        snapshot: true,
        order: { select: { invoice_asset_key: true } },
      },
    });
    return toIssuedDocument('INVOICE', row, row?.order.invoice_asset_key);
  }

  async isPublishedAsset(
    job: SalesDocumentJob,
    assetKey: string,
  ): Promise<boolean> {
    const record = job.transactionId
      ? await this.findReceipt(job.orderId, job.transactionId)
      : await this.findInvoice(job.orderId);
    return record?.assetKey === assetKey;
  }

  private async lockJob(
    tx: Transaction,
    job: SalesDocumentJob,
  ): Promise<boolean> {
    await tx.$queryRaw`SELECT id FROM ordering.orders WHERE id = ${job.orderId}::uuid FOR UPDATE`;
    if (job.transactionId) {
      await tx.$queryRaw`
        SELECT id FROM ordering.payment_transactions WHERE id = ${job.transactionId}::uuid FOR NO KEY UPDATE
      `;
    }
    const [row] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM ordering.sales_document_jobs
      WHERE id = ${job.id}::uuid AND lease_id = ${job.leaseId}::uuid
        AND published_at IS NULL AND run_at > clock_timestamp()
      FOR UPDATE
    `;
    return Boolean(row);
  }
}
