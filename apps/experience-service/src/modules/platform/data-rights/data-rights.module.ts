import { Module } from '@nestjs/common';
import { DATA_RIGHTS_REPOSITORY } from './application/data-rights.repository';
import { DataRightsUseCases } from './application/data-rights.use-cases';
import { PrismaDataRightsRepository } from './infrastructure/prisma-data-rights.repository';
import { DataRightsGrpcController } from './presentation/data-rights.grpc.controller';

@Module({
  controllers: [DataRightsGrpcController],
  providers: [
    { provide: DATA_RIGHTS_REPOSITORY, useClass: PrismaDataRightsRepository },
    DataRightsUseCases,
  ],
})
export class DataRightsModule {}
