import { Module } from '@nestjs/common';
import { CheckoutModule } from './checkout/checkout.module';
import { DepositsModule } from './deposits/deposits.module';
import { OrdersModule } from './orders/orders.module';

@Module({ imports: [CheckoutModule, DepositsModule, OrdersModule] })
export class OrderingModule {}
