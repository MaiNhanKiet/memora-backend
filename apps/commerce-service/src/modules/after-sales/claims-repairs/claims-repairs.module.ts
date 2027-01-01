import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { IamGrpcModule } from '../../shared/iam-grpc/iam-grpc.module';
import { WithdrawnWorkNotices } from '../../shared/ring-production/withdrawn-work-notices';
import { ShortageNotices } from '../../shared/stock-levels/shortage-notices';
import { ClaimsSharedModule } from '../claims-shared/claims-shared.module';
import { REPAIRS } from './application/repairs.port';
import { StartRepairsUseCase } from './application/start-repairs.use-case';
import { StopRepairUseCase } from './application/stop-repair.use-case';
import { PrismaRepairs } from './infrastructure/prisma-repairs';
import { StartRepairsTimer } from './infrastructure/start-repairs.timer';

/** The work order of a claim, from the agreement of the customer until Production has it. */
@Module({
  imports: [ClaimsSharedModule, ExperienceGrpcModule, IamGrpcModule],
  providers: [
    StartRepairsUseCase,
    StartRepairsTimer,
    StopRepairUseCase,
    WithdrawnWorkNotices,
    ShortageNotices,
    { provide: REPAIRS, useClass: PrismaRepairs },
  ],
  exports: [ShortageNotices, StartRepairsUseCase, StopRepairUseCase],
})
export class ClaimsRepairsModule {}
