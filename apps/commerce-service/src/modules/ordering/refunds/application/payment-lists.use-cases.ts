import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { computeTotalPages, getPaginationOffset } from '@app/common';
import {
  ORDER_LIMITS,
  ORDER_PAYMENT_STATUSES,
  ORDER_PAYMENT_TYPES,
  type OrderPaymentType,
  type PaginatedGrpcResult,
  type PaymentListRequest,
  type PaymentSummary,
  type PaymentSummaryRequest,
  type PaymentTotal,
  type StaffPayment,
} from '@app/contracts';
import { vietnamPeriod } from '../domain/vietnam-period';
import { toStaffPayment } from './payment-view';
import {
  PAYMENT_RECORDS,
  type PaymentRecords,
  type Total,
} from './payment-records.port';

const NOTHING: Total = { count: 0, amountVnd: 0n };

/** The Gateway has checked `order.read`. */
@Injectable()
export class PaymentListsUseCases {
  constructor(
    @Inject(PAYMENT_RECORDS) private readonly payments: PaymentRecords,
  ) {}

  async list({
    pagination: { page, limit },
    paymentType,
    status,
    search,
    from,
    to,
  }: PaymentListRequest): Promise<PaginatedGrpcResult<StaffPayment>> {
    const text = search?.trim();
    const period = vietnamPeriod(from, to);
    if (
      !period ||
      (paymentType && !ORDER_PAYMENT_TYPES.includes(paymentType)) ||
      (status && !ORDER_PAYMENT_STATUSES.includes(status)) ||
      (text && text.length > ORDER_LIMITS.SEARCH_LENGTH)
    ) {
      throw new BadRequestException('Invalid filter');
    }
    const { items, total } = await this.payments.list(
      {
        ...period,
        type: paymentType || undefined,
        status: status || undefined,
        search: text || undefined,
      },
      getPaginationOffset(page, limit),
    );
    return {
      data: items.map(toStaffPayment),
      pagination: {
        page,
        limit,
        total,
        totalPages: computeTotalPages(total, limit),
      },
    };
  }

  async summary({ from, to }: PaymentSummaryRequest): Promise<PaymentSummary> {
    const period = from && to ? vietnamPeriod(from, to) : undefined;
    if (!period) throw new BadRequestException('Invalid period');
    const totals = await this.payments.totals(period);
    const { toSend, sent } = await this.payments.openRefunds();
    const of = (type: OrderPaymentType) => totals.get(type) ?? NOTHING;
    const inVnd =
      of('DEPOSIT').amountVnd +
      of('BALANCE').amountVnd +
      of('SERVICE_FEE').amountVnd;
    const outVnd = of('REFUND').amountVnd;
    return {
      deposits: toTotal(of('DEPOSIT')),
      balances: toTotal(of('BALANCE')),
      serviceFees: toTotal(of('SERVICE_FEE')),
      refunds: toTotal(of('REFUND')),
      inVnd: String(inVnd),
      outVnd: String(outVnd),
      netVnd: String(inVnd - outVnd),
      refundsToSend: toTotal(toSend),
      refundsSent: toTotal(sent),
    };
  }
}

function toTotal({ count, amountVnd }: Total): PaymentTotal {
  return { count, amountVnd: String(amountVnd) };
}
