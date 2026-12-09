import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  PRODUCTION_SETUP_SERVICE_NAME,
  type ApproveLaserProfileRequest,
  type CreateLaserProfileRequest,
  type ListLaserProfilesRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { LaserProfileUseCases } from '../application/laser-profile.use-cases';

/** PRODU-005/006/007. The Gateway enforces PRODUCTION_PLAN; this checks a verified user. */
@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class LaserProfilesGrpcController {
  constructor(private readonly profiles: LaserProfileUseCases) {}

  @GrpcMethod(PRODUCTION_SETUP_SERVICE_NAME, 'ListLaserProfiles')
  listLaserProfiles(request: ListLaserProfilesRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.profiles.list(request);
  }

  @GrpcMethod(PRODUCTION_SETUP_SERVICE_NAME, 'CreateLaserProfile')
  createLaserProfile(request: CreateLaserProfileRequest) {
    return this.profiles.create(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }

  @GrpcMethod(PRODUCTION_SETUP_SERVICE_NAME, 'ApproveLaserProfile')
  approveLaserProfile(request: ApproveLaserProfileRequest) {
    return this.profiles.approve(
      request,
      requireUserActor(parseVerifiedActor(request.actor)).userId,
    );
  }
}
