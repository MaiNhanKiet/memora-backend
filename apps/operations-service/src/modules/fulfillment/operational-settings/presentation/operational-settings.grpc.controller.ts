import { Controller, UseGuards } from '@nestjs/common';
import { GrpcMethod } from '@nestjs/microservices';
import { parseVerifiedActor, requireUserActor } from '@app/common';
import {
  OPERATIONAL_SETTING_SERVICE_NAME,
  type ListOperationalSettingsRequest,
  type OperationalSettingServiceHandler,
  type UpdateOperationalSettingRequest,
} from '@app/contracts';
import { OperationsInternalGrpcAuthGuard } from '../../../../grpc/operations-internal-grpc-auth.guard';
import { OperationalSettingsUseCases } from '../application/operational-settings.use-cases';

@Controller()
@UseGuards(OperationsInternalGrpcAuthGuard)
export class OperationalSettingsGrpcController implements OperationalSettingServiceHandler {
  constructor(private readonly settings: OperationalSettingsUseCases) {}

  @GrpcMethod(OPERATIONAL_SETTING_SERVICE_NAME, 'ListOperationalSettings')
  listOperationalSettings(request: ListOperationalSettingsRequest) {
    requireUserActor(parseVerifiedActor(request.actor));
    return this.settings.list();
  }

  @GrpcMethod(OPERATIONAL_SETTING_SERVICE_NAME, 'UpdateOperationalSetting')
  updateOperationalSetting(request: UpdateOperationalSettingRequest) {
    const actor = requireUserActor(parseVerifiedActor(request.actor));
    return this.settings.update(request, actor.userId);
  }
}
