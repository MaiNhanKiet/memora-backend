import { Module } from '@nestjs/common';
import { ProductionSharedModule } from '../shared/production-shared.module';
import { JEWELER_WORK_REPOSITORY } from './application/jeweler-work.repository';
import { JewelerWorkUseCases } from './application/jeweler-work.use-cases';
import { PrismaJewelerWorkRepository } from './infrastructure/prisma-jeweler-work.repository';
import { JewelerWorkGrpcController } from './presentation/jeweler-work.grpc.controller';

/** A Jeweler receives the parts of a ring, makes it and sends it to the check. */
@Module({
  imports: [ProductionSharedModule],
  controllers: [JewelerWorkGrpcController],
  providers: [
    JewelerWorkUseCases,
    { provide: JEWELER_WORK_REPOSITORY, useClass: PrismaJewelerWorkRepository },
  ],
})
export class JewelerWorkModule {}
