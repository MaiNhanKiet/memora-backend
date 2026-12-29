import { Global, Module } from '@nestjs/common';
import { OPEN_BALANCES } from '../../shared/orders/open-balances.port';
import { BalanceSettlement } from './application/balance-settlement';
import { BalancesModule } from './balances.module';

/** Global: a domain that ends the QR of a balance knows the port, not this domain. */
@Global()
@Module({
  imports: [BalancesModule],
  providers: [{ provide: OPEN_BALANCES, useExisting: BalanceSettlement }],
  exports: [OPEN_BALANCES],
})
export class OpenBalancesModule {}
