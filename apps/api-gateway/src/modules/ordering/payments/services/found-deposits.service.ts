import { HttpException, Injectable } from '@nestjs/common';
import { isRecord } from '@app/common';
import { ORDER_REASONS, type OrderRequest } from '@app/contracts';
import { OrdersGrpcClient } from '../../clients/orders-grpc.client';
import { PaymentEventsService } from './payment-events.service';

/**
 * A call can find the money before the webhook of PayOS comes, which then changes nothing any more.
 * The page that waits on the stream has to hear of it all the same.
 */
@Injectable()
export class FoundDepositsService {
  constructor(
    private readonly orders: OrdersGrpcClient,
    private readonly events: PaymentEventsService,
  ) {}

  async watch<T>(order: OrderRequest, call: Promise<T>): Promise<T> {
    try {
      return await call;
    } catch (error: unknown) {
      if (isAlreadyPaid(error)) await this.tell(order);
      throw error;
    }
  }

  private async tell(order: OrderRequest): Promise<void> {
    try {
      const { items = [] } = await this.orders.listOrderPayments(order);
      // Oldest first: the balance comes after the deposit.
      const paid = items.filter(
        ({ paymentType, status }) =>
          (paymentType === 'DEPOSIT' || paymentType === 'BALANCE') &&
          status === 'SUCCEEDED',
      );
      const last = paid.at(-1);
      if (!last) return;
      this.events.emitPaymentSucceeded({
        orderId: order.orderId,
        transactionId: last.paymentId,
        status: last.status,
        amount: Number(last.amountVnd),
      });
    } catch {
      // The answer of the call itself matters more; the page can still ask for the order.
    }
  }
}

function isAlreadyPaid(error: unknown): boolean {
  const body = error instanceof HttpException ? error.getResponse() : undefined;
  return isRecord(body) && body.message === ORDER_REASONS.ALREADY_PAID;
}
