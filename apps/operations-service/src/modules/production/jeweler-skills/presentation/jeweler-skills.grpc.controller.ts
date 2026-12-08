import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  PRODUCTION_SETUP_SERVICE_NAME,
  type ListJewelerSkillsRequest,
  type UpsertJewelerSkillRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { JewelerSkillsUseCases } from '../application/jeweler-skills.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class JewelerSkillsGrpcController {
  constructor(private readonly skills: JewelerSkillsUseCases) {}

  @GrpcMethod(PRODUCTION_SETUP_SERVICE_NAME, 'ListJewelerSkills')
  listJewelerSkills(request: ListJewelerSkillsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.skills.list(request);
  }

  @GrpcMethod(PRODUCTION_SETUP_SERVICE_NAME, 'UpsertJewelerSkill')
  upsertJewelerSkill(request: UpsertJewelerSkillRequest) {
    return this.skills.upsert(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }
}
