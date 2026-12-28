import { Injectable } from '@nestjs/common';
import type {
  OrderPaymentStatus,
  OrderPaymentType,
  OrderStatus,
} from '@app/contracts';
import { Prisma } from '../../../../../generated/prisma/client';
import { PrismaService } from '../../../../persistence/prisma/prisma.service';
import type {
  PaymentFilter,
  PaymentRecords,
  Total,
} from '../application/payment-records.port';
import type { PaymentRecord } from '../domain/payment-record';
import type { Period } from '../domain/vietnam-period';
import { readPayout } from './payout-json';

interface Row {
  id: string;
  order_id: string;
  order_code: string;
  order_status: string;
  payment_type: string;
  amount_vnd: bigint;
  status: string;
  request_code: bigint | null;
  transaction_code: string | null;
  expires_at: Date | null;
  paid_at: Date | null;
  reason: string | null;
  created_by_user_id: string | null;
  opened_by: string | null;
  source_payment_id: string | null;
  payout_snapshot: unknown;
  payout_id: string | null;
  failure_reason: string | null;
  evidence_asset_id: string | null;
  created_at: Date;
}

const ROWS = Prisma.sql`
  SELECT p.id, p.order_id, o.order_code, o.status AS order_status,
    p.payment_type, p.amount_vnd, p.status, p.request_code, p.transaction_code,
    p.expires_at, p.paid_at, p.reason, p.created_by_user_id,
    u.full_name AS opened_by, p.source_payment_id, p.payout_snapshot, p.payout_id,
    p.failure_reason, p.evidence_asset_id, p.created_at
  FROM ordering.payments p
  JOIN ordering.orders o ON o.id = p.order_id
  LEFT JOIN iam.users u ON u.id = p.created_by_user_id`;

/** When the money moved, or since when it is waited for. */
const MOMENT = Prisma.sql`coalesce(p.paid_at, p.created_at)`;

const SENT = Prisma.sql`(
  p.payment_type = 'REFUND' AND p.status = 'PENDING' AND p.payout_snapshot IS NOT NULL)`;

@Injectable()
export class PrismaPaymentRecords implements PaymentRecords {
  constructor(private readonly prisma: PrismaService) {}

  async find(paymentId: string): Promise<PaymentRecord | undefined> {
    const [row] = await this.prisma.$queryRaw<Row[]>`
      ${ROWS} WHERE p.id = ${paymentId}::uuid`;
    return row && toRecord(row);
  }

  async list(
    filter: PaymentFilter,
    { skip, take }: { skip: number; take: number },
  ): Promise<{ items: PaymentRecord[]; total: number }> {
    const where = toWhere(filter);
    const [rows, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<Row[]>`
        ${ROWS} WHERE ${where}
        ORDER BY ${MOMENT} DESC, p.id DESC
        LIMIT ${take} OFFSET ${skip}`,
      this.prisma.$queryRaw<[{ total: number }]>`
        SELECT count(*)::int AS total
        FROM ordering.payments p
        JOIN ordering.orders o ON o.id = p.order_id
        WHERE ${where}`,
    ]);
    return { items: rows.map(toRecord), total };
  }

  async totals(period: Period): Promise<ReadonlyMap<OrderPaymentType, Total>> {
    const rows = await this.prisma.payments.groupBy({
      by: ['payment_type'],
      where: {
        status: 'SUCCEEDED',
        paid_at: { gte: period.from, lt: period.until },
      },
      _count: { _all: true },
      _sum: { amount_vnd: true },
    });
    return new Map(
      rows.map(({ payment_type, _count, _sum }) => [
        payment_type as OrderPaymentType,
        { count: _count._all, amountVnd: _sum.amount_vnd ?? 0n },
      ]),
    );
  }

  async openRefunds(): Promise<{ toSend: Total; sent: Total }> {
    const rows = await this.prisma.$queryRaw<
      { is_sent: boolean; count: number; amount_vnd: bigint }[]
    >`
      SELECT ${SENT} AS is_sent, count(*)::int AS count,
        sum(p.amount_vnd)::bigint AS amount_vnd
      FROM ordering.payments p
      WHERE p.payment_type = 'REFUND' AND p.status = 'PENDING'
      GROUP BY 1`;
    const of = (isSent: boolean): Total => {
      const row = rows.find((item) => item.is_sent === isSent);
      return { count: row?.count ?? 0, amountVnd: row?.amount_vnd ?? 0n };
    };
    return { toSend: of(false), sent: of(true) };
  }

  async listSent(limit: number): Promise<PaymentRecord[]> {
    const rows = await this.prisma.$queryRaw<Row[]>`
      ${ROWS} WHERE ${SENT}
      ORDER BY p.payout_snapshot->>'submitted_at', p.id
      LIMIT ${limit}`;
    return rows.map(toRecord);
  }
}

function toWhere({
  type,
  status,
  search,
  from,
  until,
}: PaymentFilter): Prisma.Sql {
  const conditions = [Prisma.sql`TRUE`];
  if (type) conditions.push(Prisma.sql`p.payment_type = ${type}`);
  if (status) conditions.push(Prisma.sql`p.status = ${status}`);
  if (search) {
    // `%` and `_` are letters like any other here.
    const text = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    conditions.push(
      Prisma.sql`(o.order_code ILIKE ${text} OR p.transaction_code ILIKE ${text})`,
    );
  }
  if (from) conditions.push(Prisma.sql`${MOMENT} >= ${from}`);
  if (until) conditions.push(Prisma.sql`${MOMENT} < ${until}`);
  return Prisma.join(conditions, ' AND ');
}

function toRecord(row: Row): PaymentRecord {
  return {
    id: row.id,
    orderId: row.order_id,
    orderCode: row.order_code,
    orderStatus: row.order_status as OrderStatus,
    type: row.payment_type as OrderPaymentType,
    amountVnd: row.amount_vnd,
    status: row.status as OrderPaymentStatus,
    requestCode: row.request_code?.toString(),
    transactionCode: row.transaction_code ?? undefined,
    expiresAt: row.expires_at ?? undefined,
    paidAt: row.paid_at ?? undefined,
    createdAt: row.created_at,
    // CHECK payments_refund_ck: a refund has all of them.
    refund:
      row.payment_type === 'REFUND'
        ? {
            reason: row.reason ?? '',
            sourcePaymentId: row.source_payment_id ?? '',
            openedBy: {
              userId: row.created_by_user_id ?? '',
              fullName: row.opened_by ?? '',
            },
            payout: readPayout(row.payout_snapshot),
            payoutId: row.payout_id ?? undefined,
            failureReason: row.failure_reason ?? undefined,
            evidenceAssetId: row.evidence_asset_id ?? undefined,
          }
        : undefined,
  };
}
