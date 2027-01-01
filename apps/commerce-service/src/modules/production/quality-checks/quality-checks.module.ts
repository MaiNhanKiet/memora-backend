import { Module } from '@nestjs/common';
import { ProductionSharedModule } from '../shared/production-shared.module';
import { QUALITY_CHECK_REPOSITORY } from './application/quality-check.repository';
import { RecordCheckUseCase } from './application/record-check.use-case';
import { PrismaQualityCheckRepository } from './infrastructure/prisma-quality-check.repository';
import { QualityCheckGrpcController } from './presentation/quality-check.grpc.controller';

/** `production.qc_checks`: what decides whether a ring and its order are done. */
@Module({
  imports: [ProductionSharedModule],
  controllers: [QualityCheckGrpcController],
  providers: [
    RecordCheckUseCase,
    {
      provide: QUALITY_CHECK_REPOSITORY,
      useClass: PrismaQualityCheckRepository,
    },
  ],
})
export class QualityChecksModule {}
