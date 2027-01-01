import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '@app/common';
import { OrdersGrpcClient } from '../../clients/orders-grpc.client';
import { ApiPayosWebhookDocs } from '../docs/order-payments.swagger';
import {
  PayosWebhookBodyDto,
  type PayosWebhookResponseDto,
} from '../dto/payos-webhook.dto';
import { PaymentEventsService } from '../services/payment-events.service';

@ApiTags('commerce-payments')
@Controller('payments')
export class PaymentsWebhookController {
  constructor(
    private readonly orders: OrdersGrpcClient,
    private readonly paymentEvents: PaymentEventsService,
  ) {}

  @Public()
  @Post('payos/webhook')
  @HttpCode(HttpStatus.OK)
  @ApiPayosWebhookDocs()
  async processPayosWebhook(
    @Body() { data, signature, webhookUrl }: PayosWebhookBodyDto,
  ): Promise<PayosWebhookResponseDto> {
    // PayOS tries the address when it is saved there.
    if (webhookUrl && !signature && !data) {
      return { success: true, message: 'Webhook URL verified successfully' };
    }
    const { applied, orderId, paymentId, amountVnd } =
      await this.orders.handlePayosWebhook({
        dataJson: JSON.stringify(data ?? {}),
        signature: signature ?? '',
      });
    if (applied && orderId) {
      this.paymentEvents.emitPaymentSucceeded({
        orderId,
        transactionId: paymentId,
        status: 'SUCCEEDED',
        amount: Number(amountVnd),
      });
    }
    return { success: true, message: 'Webhook processed successfully' };
  }
}
