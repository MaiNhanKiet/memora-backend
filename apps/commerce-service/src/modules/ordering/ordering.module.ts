import { Module } from '@nestjs/common';
import { BalancesModule } from './balances/balances.module';
import { OpenBalancesModule } from './balances/open-balances.module';
import { ClaimFeesModule } from './claim-fees/claim-fees.module';
import { OpenClaimFeesModule } from './claim-fees/open-claim-fees.module';
import { CancellationModule } from './cancellation/cancellation.module';
import { CheckoutModule } from './checkout/checkout.module';
import { DeliveryFailuresModule } from './delivery-failures/delivery-failures.module';
import { DepositsModule } from './deposits/deposits.module';
import { HandoverModule } from './handover/handover.module';
import { MemoryRingsModule } from './memory-rings/memory-rings.module';
import { OrdersModule } from './orders/orders.module';
import { RefundsModule } from './refunds/refunds.module';
import { ShortagesModule } from './shortages/shortages.module';

@Module({
  imports: [
    CheckoutModule,
    DepositsModule,
    BalancesModule,
    OpenBalancesModule,
    ClaimFeesModule,
    OpenClaimFeesModule,
    OrdersModule,
    HandoverModule,
    DeliveryFailuresModule,
    ShortagesModule,
    CancellationModule,
    RefundsModule,
    MemoryRingsModule,
  ],
})
export class OrderingModule {}
