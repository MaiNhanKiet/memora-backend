import {
  BadRequestException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';
import { ReasonedException } from '@app/common';
import {
  ORDER_LIMITS,
  ORDER_REASONS,
  type DepositOpenRequest,
  type DepositPayment,
  type OrderCancelRequest,
  type OrderDetail,
  type OrderPayment,
  type OrderPaymentListResponse,
  type OrderPaymentRequest,
  type OrderRequest,
  type OrderStatus,
  type PayosNoticeRequest,
  type PayosNoticeResponse,
} from '@app/contracts';
import { BalanceSettlement } from '../../balances/application/balance-settlement';
import { BalanceUseCases } from '../../balances/application/balance.use-cases';
import { ClaimFeeSettlement } from '../../claim-fees/application/claim-fee-settlement';
import { requireBuyer } from '../../../shared/buyer';
import { refusal } from '../../shared/application/order-errors';
import { toOrderPayment } from '../../shared/application/order-view';
import { OrderViews } from '../../shared/application/order-views';
import {
  PAYMENT_LINKS,
  type PaymentLink,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
import {
  PaymentQrs,
  type PaymentToPay,
  type ReturnUrls,
} from '../../shared/application/payment-qrs';
import type { ReceivedMoney } from '../../shared/application/received-money';
import {
  depositOfOrder,
  type StoredOrder,
} from '../../shared/domain/stored-order';
import { DepositSettlement } from './deposit-settlement';
import {
  DEPOSIT_REPOSITORY,
  type DepositRepository,
} from './deposit.repository';

const CANCELLED_BY_CUSTOMER = 'Khách hủy trước khi đặt cọc';
/** With REFUND_PENDING there is money that goes back. */
const OVER: ReadonlySet<OrderStatus> = new Set(['CANCELLED', 'REFUND_PENDING']);

@Injectable()
export class DepositUseCases {
  constructor(
    private readonly orders: OrderViews,
    private readonly qrs: PaymentQrs,
    private readonly settlement: DepositSettlement,
    private readonly balances: BalanceUseCases,
    private readonly balanceSettlement: BalanceSettlement,
    private readonly feeSettlement: ClaimFeeSettlement,
    @Inject(DEPOSIT_REPOSITORY) private readonly deposits: DepositRepository,
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
  ) {}

  /** The deposit, or with rings that are ready the balance. */
  async open(request: DepositOpenRequest): Promise<DepositPayment> {
    const { customerId } = requireBuyer(request.actor);
    this.links.requireConfigured();
    const order = await this.orders.require(request.orderId, customerId);
    if (order.status === 'READY_FOR_FULFILLMENT') {
      const actor = { userId: customerId, isStaff: false };
      return this.balances.open(order.id, request, actor);
    }
    const deposit = requireOpenDeposit(order, new Date());
    const link = await this.linkOf(order.id, deposit, request);
    const { payments } = await this.orders.require(order.id, customerId);
    const payment = payments.find(({ id }) => id === deposit.paymentId);
    if (!payment) throw refusal(ORDER_REASONS.PAYMENT_NOT_FOUND);
    return { payment: toOrderPayment(payment), ...link };
  }

  async list({
    actor,
    orderId,
  }: OrderRequest): Promise<OrderPaymentListResponse> {
    const { customerId } = requireBuyer(actor);
    const { payments } = await this.orders.require(orderId, customerId);
    return { items: payments.map((payment) => toOrderPayment(payment)) };
  }

  async get({
    actor,
    orderId,
    paymentId,
  }: OrderPaymentRequest): Promise<OrderPayment> {
    const { customerId } = requireBuyer(actor);
    const { payments } = await this.orders.require(orderId, customerId);
    const payment = payments.find(({ id }) => id === paymentId.toLowerCase());
    if (!payment) throw refusal(ORDER_REASONS.PAYMENT_NOT_FOUND);
    return toOrderPayment(payment);
  }

  /** The order is cancelled only when nobody can pay it any more. Again: the same answer. */
  async cancel(request: OrderCancelRequest): Promise<OrderDetail> {
    const { customerId } = requireBuyer(request.actor);
    const reason = request.reason?.trim() || CANCELLED_BY_CUSTOMER;
    if (reason.length > ORDER_LIMITS.REASON_LENGTH) {
      throw new BadRequestException('The reason is too long');
    }
    const order = await this.orders.require(request.orderId, customerId);
    if (OVER.has(order.status)) return this.orders.detail(order);
    const requestCode = depositOfOrder(order)?.requestCode;
    if (order.status !== 'PENDING_DEPOSIT' || !requestCode) {
      throw refusal(ORDER_REASONS.ALREADY_PAID);
    }
    await this.settlement.close(
      { orderId: order.id, requestCode, reason, actorUserId: customerId },
      new Date(),
    );
    const after = await this.orders.require(order.id, customerId);
    if (!OVER.has(after.status)) throw refusal(ORDER_REASONS.ALREADY_PAID);
    return this.orders.detail(after);
  }

  /** Every signed notice is accepted, so PayOS stops sending it. An outage of ours is not. */
  async takeNotice({
    dataJson,
    signature,
  }: PayosNoticeRequest): Promise<PayosNoticeResponse> {
    const notice = this.links.readNotice(dataJson, signature);
    if (!notice) return { applied: false };
    const now = new Date();
    const receipt = await this.receive(notice, now);
    if (receipt.kind !== 'APPLIED') return { applied: false };
    return {
      applied: true,
      orderId: receipt.order.orderId,
      paymentId: receipt.paymentId,
      amountVnd: String(notice.amountVnd),
    };
  }

  /** A code belongs to one payment; only the right kind knows it. */
  private async receive(money: ReceivedMoney, now: Date) {
    const deposit = await this.settlement.receive(money, now);
    if (deposit.kind !== 'UNKNOWN') return deposit;
    const balance = await this.balanceSettlement.receive(money, now);
    if (balance.kind !== 'UNKNOWN') return balance;
    return this.feeSettlement.receive(money, now);
  }

  private async linkOf(
    orderId: string,
    deposit: PaymentToPay,
    urls: ReturnUrls,
  ): Promise<PaymentLink> {
    const link = await this.qrs.open(deposit, urls, async () => {
      const shortages = await this.deposits.shortages(orderId);
      if (shortages.length > 0) {
        throw new ReasonedException(
          HttpStatus.PRECONDITION_FAILED,
          ORDER_REASONS.ITEMS_NOT_AVAILABLE,
          shortages,
        );
      }
    });
    if (!('received' in link)) return link;
    const { kind } = await this.settlement.receive(link.received, new Date());
    // With a new code nobody would find that money again. It goes back when the order is closed.
    throw refusal(
      kind === 'OTHER_AMOUNT'
        ? ORDER_REASONS.DEPOSIT_CLOSED
        : ORDER_REASONS.ALREADY_PAID,
    );
  }
}

function requireOpenDeposit(order: StoredOrder, now: Date): PaymentToPay {
  const deposit = depositOfOrder(order);
  if (deposit?.status === 'SUCCEEDED') {
    throw refusal(ORDER_REASONS.ALREADY_PAID);
  }
  const { requestCode, expiresAt } = deposit ?? {};
  if (
    deposit?.status !== 'PENDING' ||
    order.status !== 'PENDING_DEPOSIT' ||
    !requestCode ||
    !expiresAt ||
    expiresAt <= now
  ) {
    throw refusal(ORDER_REASONS.DEPOSIT_CLOSED);
  }
  return {
    type: 'DEPOSIT',
    paymentId: deposit.id,
    orderCode: order.orderCode,
    requestCode,
    amountVnd: deposit.amountVnd,
    expiresAt,
  };
}
