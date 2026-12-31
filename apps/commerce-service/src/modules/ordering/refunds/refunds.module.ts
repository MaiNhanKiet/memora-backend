import { Module } from '@nestjs/common';
import { BalancesModule } from '../balances/balances.module';
import { ClaimFeesModule } from '../claim-fees/claim-fees.module';
import { DepositsModule } from '../deposits/deposits.module';
import { OrderDocumentsModule } from '../order-documents/order-documents.module';
import { OrderingSharedModule } from '../shared/ordering-shared.module';
import { AskPayoutsUseCase } from './application/ask-payouts.use-case';
import {
  ACCOUNT_NAMES,
  BANK_DIRECTORY,
} from './application/bank-accounts.port';
import { DocumentUseCases } from './application/document.use-cases';
import { Payers } from './application/payers';
import { PaymentListsUseCases } from './application/payment-lists.use-cases';
import { PAYMENT_RECORDS } from './application/payment-records.port';
import { PayoutCheck } from './application/payout-check';
import { PAYOUT_CLAIMS } from './application/payout-claims.port';
import { PayoutSettlement } from './application/payout-settlement';
import { PAYOUTS } from './application/payouts.port';
import { RefundNotices } from './application/refund-notices';
import { REFUND_REPOSITORY } from './application/refund.repository';
import { RefundUseCases } from './application/refund.use-cases';
import { AskPayoutsTimer } from './infrastructure/ask-payouts.timer';
import { BankAccountNames } from './infrastructure/bank-account-names';
import { PayosPayouts } from './infrastructure/payos-payouts';
import { PrismaPaymentRecords } from './infrastructure/prisma-payment-records';
import { PrismaRefundRepository } from './infrastructure/prisma-refund.repository';
import { RedisPayoutClaims } from './infrastructure/redis-payout-claims';
import { VietqrBanks } from './infrastructure/vietqr-banks';
import { RefundGrpcController } from './presentation/refund.grpc.controller';

/** Money that goes back, the payments the staff see, and the documents of a buyer. */
@Module({
  imports: [
    OrderingSharedModule,
    OrderDocumentsModule,
    DepositsModule,
    BalancesModule,
    ClaimFeesModule,
  ],
  controllers: [RefundGrpcController],
  providers: [
    PaymentListsUseCases,
    RefundUseCases,
    DocumentUseCases,
    AskPayoutsUseCase,
    AskPayoutsTimer,
    PayoutSettlement,
    PayoutCheck,
    Payers,
    RefundNotices,
    { provide: PAYMENT_RECORDS, useClass: PrismaPaymentRecords },
    { provide: REFUND_REPOSITORY, useClass: PrismaRefundRepository },
    { provide: PAYOUTS, useClass: PayosPayouts },
    { provide: PAYOUT_CLAIMS, useClass: RedisPayoutClaims },
    { provide: BANK_DIRECTORY, useClass: VietqrBanks },
    { provide: ACCOUNT_NAMES, useClass: BankAccountNames },
  ],
})
export class RefundsModule {}
