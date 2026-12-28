import {
  Controller,
  Param,
  ParseUUIDPipe,
  Sse,
  type MessageEvent,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Observable } from 'rxjs';
import type { AuthenticatedPrincipal } from '@app/auth';
import { CurrentUser } from '../../../../common/decorators/current-user.decorator';
import { toVerifiedActor } from '../../../../common/grpc/verified-actor';
import { OrdersGrpcClient } from '../../clients/orders-grpc.client';
import { ApiPaymentSseStreamDocs } from '../docs/order-payments.swagger';
import { PaymentEventsService } from '../services/payment-events.service';

@ApiTags('commerce-orders')
@Controller('orders')
export class OrderPaymentsSseController {
  constructor(
    private readonly orders: OrdersGrpcClient,
    private readonly paymentEvents: PaymentEventsService,
  ) {}

  @Sse(':orderId/payments/stream')
  @ApiPaymentSseStreamDocs()
  async paymentStream(
    @CurrentUser() user: AuthenticatedPrincipal,
    @Param('orderId', ParseUUIDPipe) orderId: string,
  ): Promise<Observable<MessageEvent>> {
    // Not found when the order is of somebody else.
    await this.orders.listOrderPayments({
      actor: toVerifiedActor(user),
      orderId,
    });
    return this.paymentEvents.subscribePaymentEvents(orderId);
  }
}
