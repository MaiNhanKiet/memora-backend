import { Module } from '@nestjs/common';
import { CancellationModule } from './cancellation/cancellation.module';
import { CheckoutModule } from './checkout/checkout.module';
import { DepositsModule } from './deposits/deposits.module';
import { OrdersModule } from './orders/orders.module';
import { ShortagesModule } from './shortages/shortages.module';

@Module({
  imports: [
    CheckoutModule,
    DepositsModule,
    OrdersModule,
    ShortagesModule,
    CancellationModule,
  ],
})
export class OrderingModule {}
