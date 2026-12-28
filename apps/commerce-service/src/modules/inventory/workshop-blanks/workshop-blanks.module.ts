import { Module } from '@nestjs/common';
import { ExperienceGrpcModule } from '../../shared/experience-grpc/experience-grpc.module';
import { WORKSHOP_BLANK_REPOSITORY } from './application/workshop-blank.repository';
import { WorkshopBlanksUseCases } from './application/workshop-blanks.use-cases';
import { PrismaWorkshopBlankRepository } from './infrastructure/prisma-workshop-blank.repository';
import { WorkshopBlankGrpcController } from './presentation/workshop-blank.grpc.controller';

/** `inventory.custom_blank_orders`: blanks that never enter the stock. */
@Module({
  imports: [ExperienceGrpcModule],
  controllers: [WorkshopBlankGrpcController],
  providers: [
    WorkshopBlanksUseCases,
    {
      provide: WORKSHOP_BLANK_REPOSITORY,
      useClass: PrismaWorkshopBlankRepository,
    },
  ],
})
export class WorkshopBlanksModule {}
