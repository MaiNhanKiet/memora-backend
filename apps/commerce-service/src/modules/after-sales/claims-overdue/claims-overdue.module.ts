import { Module } from '@nestjs/common';
import { ClaimsSharedModule } from '../claims-shared/claims-shared.module';
import { OVERDUE_CLAIMS } from './application/overdue-claims.port';
import { TellOverdueClaimsUseCase } from './application/tell-overdue-claims.use-case';
import { PrismaOverdueClaims } from './infrastructure/prisma-overdue-claims';
import { TellOverdueClaimsTimer } from './infrastructure/tell-overdue-claims.timer';

/** Tells the Manager about claims the store should have answered. */
@Module({
  imports: [ClaimsSharedModule],
  providers: [
    TellOverdueClaimsUseCase,
    TellOverdueClaimsTimer,
    { provide: OVERDUE_CLAIMS, useClass: PrismaOverdueClaims },
  ],
})
export class ClaimsOverdueModule {}
