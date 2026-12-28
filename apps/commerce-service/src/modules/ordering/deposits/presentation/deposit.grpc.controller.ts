import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import {
  ORDER_PAYMENT_SERVICE_NAME,
  ORDER_SERVICE_NAME,
  type DepositOpenRequest,
  type DepositPayment,
  type OrderCancelRequest,
  type OrderDetail,
  type OrderPayment,
  type OrderPaymentListResponse,
  type OrderPaymentRequest,
  type OrderRequest,
  type PayosNoticeRequest,
  type PayosNoticeResponse,
} from '@app/contracts';
import { CommerceInternalGrpcAuthGuard } from '../../../../grpc/commerce-internal-grpc-auth.guard';
import { DepositUseCases } from '../application/deposit.use-cases';

@Controller()
@UseGuards(CommerceInternalGrpcAuthGuard)
export class DepositGrpcController {
  constructor(private readonly deposits: DepositUseCases) {}

  @GrpcMethod(ORDER_PAYMENT_SERVICE_NAME, 'OpenDeposit')
  openDeposit(request: DepositOpenRequest): Promise<DepositPayment> {
    return this.deposits.open(request);
  }

  @GrpcMethod(ORDER_PAYMENT_SERVICE_NAME, 'ListOrderPayments')
  listOrderPayments(request: OrderRequest): Promise<OrderPaymentListResponse> {
    return this.deposits.list(request);
  }

  @GrpcMethod(ORDER_PAYMENT_SERVICE_NAME, 'GetOrderPayment')
  getOrderPayment(request: OrderPaymentRequest): Promise<OrderPayment> {
    return this.deposits.get(request);
  }

  @GrpcMethod(ORDER_PAYMENT_SERVICE_NAME, 'HandlePayosWebhook')
  handlePayosWebhook(
    request: PayosNoticeRequest,
  ): Promise<PayosNoticeResponse> {
    return this.deposits.takeNotice(request);
  }

  @GrpcMethod(ORDER_SERVICE_NAME, 'CancelOrder')
  cancelOrder(request: OrderCancelRequest): Promise<OrderDetail> {
    return this.deposits.cancel(request);
  }
}
