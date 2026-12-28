import { Module } from '@nestjs/common';
import { CheckoutModule } from './checkout/checkout.module';
import { DepositsModule } from './deposits/deposits.module';
import { OrdersModule } from './orders/orders.module';
import { RefundsModule } from './refunds/refunds.module';

@Module({
  imports: [CheckoutModule, DepositsModule, OrdersModule, RefundsModule],
})
export class OrderingModule {}
