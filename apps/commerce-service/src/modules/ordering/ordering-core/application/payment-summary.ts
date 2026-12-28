import { BadRequestException } from '@nestjs/common';
import {
  ADMIN_PAYMENT_STAGES,
  ADMIN_PAYMENT_SUMMARY_GROUPS,
  ADMIN_PAYMENT_SUMMARY_MAX_DAYS,
  type AdminPaymentSummary,
  type AdminPaymentSummaryBucket,
  type AdminPaymentSummaryGroup,
} from '@app/contracts';

/** receipts-summary: SUCCEEDED transactions grouped by their Vietnam settlement date. */
export interface PaymentSummaryRow {
  /** YYYY-MM-DD, Asia/Ho_Chi_Minh date of completed_at (requested_at when absent). */
  readonly day: string;
  readonly transactionType: string;
  readonly stage: string;
  /** Linked to an after-sales claim. */
  readonly afterSales: boolean;
  readonly count: number;
  readonly amount: number;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Vietnam has no daylight saving time: UTC+07:00 all year. */
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

function parseDate(value: unknown): number | undefined {
  if (typeof value !== 'string' || !DATE.test(value)) return undefined;
  const time = Date.UTC(
    Number(value.slice(0, 4)),
    Number(value.slice(5, 7)) - 1,
    Number(value.slice(8, 10)),
  );
  return new Date(time).toISOString().slice(0, 10) === value ? time : undefined;
}

const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * Validates the inclusive Vietnam date range and returns its UTC bounds: from 00:00 (+07:00) of
 * `from` to 00:00 (+07:00) of the day after `to` (exclusive).
 */
export function paymentSummaryRange(
  from: unknown,
  to: unknown,
  groupBy: unknown,
): {
  readonly from: string;
  readonly to: string;
  readonly groupBy: AdminPaymentSummaryGroup;
  readonly startUtc: Date;
  readonly endUtc: Date;
} {
  const start = parseDate(from);
  const end = parseDate(to);
  if (
    start === undefined ||
    end === undefined ||
    end < start ||
    (end - start) / DAY_MS + 1 > ADMIN_PAYMENT_SUMMARY_MAX_DAYS ||
    !(ADMIN_PAYMENT_SUMMARY_GROUPS as readonly unknown[]).includes(groupBy)
  ) {
    throw new BadRequestException(
      `Invalid payment summary range: from <= to (YYYY-MM-DD), at most ${ADMIN_PAYMENT_SUMMARY_MAX_DAYS} days, groupBy day | week | month`,
    );
  }
  return {
    from: iso(start),
    to: iso(end),
    groupBy: groupBy as AdminPaymentSummaryGroup,
    startUtc: new Date(start - VN_OFFSET_MS),
    endUtc: new Date(end + DAY_MS - VN_OFFSET_MS),
  };
}

/** First day of the bucket that holds `time` (ISO weeks start on Monday). */
function bucketStart(time: number, groupBy: AdminPaymentSummaryGroup): number {
  const date = new Date(time);
  if (groupBy === 'week') return time - ((date.getUTCDay() + 6) % 7) * DAY_MS;
  if (groupBy === 'month')
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  return time;
}

function nextBucket(start: number, groupBy: AdminPaymentSummaryGroup): number {
  if (groupBy === 'week') return start + 7 * DAY_MS;
  if (groupBy === 'month') {
    const date = new Date(start);
    return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
  }
  return start + DAY_MS;
}

const money = (value: number) => Math.round(value * 100) / 100;

/**
 * receipts-summary: received = SUCCEEDED PAYMENT, refunded = SUCCEEDED REFUND, net = received -
 * refunded. Every bucket of the range is returned (empty ones with 0), clipped to from / to.
 */
export function summarizePayments(
  rows: readonly PaymentSummaryRow[],
  range: Pick<
    ReturnType<typeof paymentSummaryRange>,
    'from' | 'to' | 'groupBy'
  >,
): AdminPaymentSummary {
  const first = parseDate(range.from) as number;
  const last = parseDate(range.to) as number;
  const buckets: ({
    -readonly [
      K in keyof AdminPaymentSummaryBucket
    ]: AdminPaymentSummaryBucket[K];
  } & { key: number })[] = [];
  for (
    let start = bucketStart(first, range.groupBy);
    start <= last;
    start = nextBucket(start, range.groupBy)
  ) {
    buckets.push({
      key: start,
      start: iso(Math.max(start, first)),
      end: iso(Math.min(nextBucket(start, range.groupBy) - DAY_MS, last)),
      received: 0,
      refunded: 0,
      net: 0,
      transactions: 0,
    });
  }
  const byKey = new Map(buckets.map((bucket) => [bucket.key, bucket]));
  const byStage = new Map<string, number>(
    ADMIN_PAYMENT_STAGES.map((stage) => [stage, 0]),
  );
  let received = 0;
  let refunded = 0;
  let afterSales = 0;
  let transactions = 0;
  for (const row of rows) {
    const day = parseDate(row.day);
    if (day === undefined || day < first || day > last) continue;
    const bucket = byKey.get(bucketStart(day, range.groupBy));
    if (!bucket) continue;
    const refund = row.transactionType === 'REFUND';
    bucket.transactions += row.count;
    transactions += row.count;
    if (refund) {
      bucket.refunded += row.amount;
      refunded += row.amount;
    } else {
      bucket.received += row.amount;
      received += row.amount;
      byStage.set(row.stage, (byStage.get(row.stage) ?? 0) + row.amount);
      if (row.afterSales) afterSales += row.amount;
    }
  }
  return {
    currency: 'VND',
    from: range.from,
    to: range.to,
    groupBy: range.groupBy,
    totals: {
      received: money(received),
      refunded: money(refunded),
      net: money(received - refunded),
      transactions,
      byStage: [...byStage].map(([stage, amount]) => ({
        stage,
        amount: money(amount),
      })),
      afterSales: money(afterSales),
    },
    buckets: buckets.map(({ key: _key, ...bucket }) => ({
      ...bucket,
      received: money(bucket.received),
      refunded: money(bucket.refunded),
      net: money(bucket.received - bucket.refunded),
    })),
  };
}
