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
import { outage } from '../../../shared/outage';
import { requireBuyer } from '../../shared/application/buyer';
import {
  DepositLinks,
  type DepositToPay,
  type ReturnUrls,
} from '../../shared/application/deposit-links';
import { refusal } from '../../shared/application/order-errors';
import { toOrderPayment } from '../../shared/application/order-view';
import { OrderViews } from '../../shared/application/order-views';
import {
  PAYMENT_LINKS,
  type PaymentLink,
  type PaymentLinks,
} from '../../shared/application/payment-links.port';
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
    private readonly depositLinks: DepositLinks,
    private readonly settlement: DepositSettlement,
    @Inject(DEPOSIT_REPOSITORY) private readonly deposits: DepositRepository,
    @Inject(PAYMENT_LINKS) private readonly links: PaymentLinks,
  ) {}

  async open(request: DepositOpenRequest): Promise<DepositPayment> {
    const { customerId } = requireBuyer(request.actor);
    this.links.requireConfigured();
    const order = await this.orders.require(request.orderId, customerId);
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
    const receipt = await this.settlement.receive(notice, new Date());
    if (receipt.kind !== 'APPLIED') return { applied: false };
    return {
      applied: true,
      orderId: receipt.order.orderId,
      paymentId: receipt.paymentId,
      amountVnd: String(notice.amountVnd),
    };
  }

  private async linkOf(
    orderId: string,
    deposit: DepositToPay,
    urls: ReturnUrls,
  ): Promise<PaymentLink> {
    const kept = await this.depositLinks.kept(deposit.paymentId);
    if (kept) return kept;
    const { requestCode, paymentId } = deposit;
    const state = await this.links.find(requestCode);
    if (state?.status === 'OPEN') return { checkoutUrl: state.checkoutUrl };
    if (state?.status === 'BUSY') {
      throw outage(ORDER_REASONS.PAYMENT_UNAVAILABLE);
    }
    const now = new Date();
    if (state && state.paidVnd > 0n) {
      const { kind } = await this.settlement.receive(
        { requestCode, amountVnd: state.paidVnd, ...state.transfer },
        now,
      );
      // With a new code nobody would find that money again. It goes back when the order is closed.
      throw refusal(
        kind === 'OTHER_AMOUNT'
          ? ORDER_REASONS.DEPOSIT_CLOSED
          : ORDER_REASONS.ALREADY_PAID,
      );
    }
    const shortages = await this.deposits.shortages(orderId);
    if (shortages.length > 0) {
      throw new ReasonedException(
        HttpStatus.PRECONDITION_FAILED,
        ORDER_REASONS.ITEMS_NOT_AVAILABLE,
        shortages,
      );
    }
    if (!state) return this.depositLinks.make(deposit, urls);
    // The customer closed it on the page of PayOS, which takes the same code never again.
    const next = await this.deposits.renewRequestCode(
      paymentId,
      requestCode,
      now,
    );
    if (!next) throw refusal(ORDER_REASONS.DEPOSIT_CLOSED);
    return this.depositLinks.make({ ...deposit, requestCode: next }, urls);
  }
}

function requireOpenDeposit(order: StoredOrder, now: Date): DepositToPay {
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
    paymentId: deposit.id,
    orderCode: order.orderCode,
    requestCode,
    amountVnd: deposit.amountVnd,
    expiresAt,
  };
}
