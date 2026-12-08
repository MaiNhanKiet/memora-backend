import { Module } from '@nestjs/common';
import { WorkOrdersModule } from '../work-orders/work-orders.module';
import { GrpcIamJewelerAuthorization } from '../work-orders/infrastructure/iam-jeweler-authorization.adapter';
import {
  JEWELER_SKILL_ELIGIBILITY,
  JEWELER_SKILLS_REPOSITORY,
} from './application/jeweler-skills.repository';
import { JewelerSkillsUseCases } from './application/jeweler-skills.use-cases';
import { PrismaJewelerSkillsRepository } from './infrastructure/prisma-jeweler-skills.repository';
import { JewelerSkillsGrpcController } from './presentation/jeweler-skills.grpc.controller';

@Module({
  imports: [WorkOrdersModule],
  controllers: [JewelerSkillsGrpcController],
  providers: [
    JewelerSkillsUseCases,
    {
      provide: JEWELER_SKILLS_REPOSITORY,
      useClass: PrismaJewelerSkillsRepository,
    },
    {
      provide: JEWELER_SKILL_ELIGIBILITY,
      useExisting: GrpcIamJewelerAuthorization,
    },
  ],
})
export class JewelerSkillsModule {}
