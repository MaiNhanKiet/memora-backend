import { Module } from '@nestjs/common';
import { COMMERCE_DATA_SUBJECT_EXPORT_REPOSITORY } from './application/data-subject-export.repository';
import { ExportCommerceDataSubjectUseCase } from './application/export-commerce-data-subject.use-case';
import { PrismaCommerceDataSubjectExportRepository } from './infrastructure/prisma-commerce-data-subject-export.repository';
import { CommerceDataRightsGrpcController } from './presentation/commerce-data-rights.grpc.controller';

/** DATA-01 (WP-C3): read-only export of a customer's orders and payments. */
@Module({
  controllers: [CommerceDataRightsGrpcController],
  providers: [
    ExportCommerceDataSubjectUseCase,
    {
      provide: COMMERCE_DATA_SUBJECT_EXPORT_REPOSITORY,
      useClass: PrismaCommerceDataSubjectExportRepository,
    },
  ],
})
export class DataSubjectExportModule {}
